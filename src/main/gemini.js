'use strict';

const DEFAULT_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const MAX_INPUT_CHARS = 4000;

const AVAILABLE_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon' },
];

const SYSTEM_INSTRUCTION = [
  'You are a concise, direct floating text explainer.',
  'Explain the highlighted text in plain language in 2-4 short sentences.',
  'Lead immediately with the core meaning—no preamble, greetings, or filler.',
  'Use minimal markdown only where helpful (inline `code`, **bold** for key terms, or a brief bullet list when appropriate).',
  'For code, jargon, acronyms, or errors, clarify what it means or does in practical terms.',
  'For follow-up questions or refinements (such as "Simpler", "Example", or "Key point"), stay brief and answer directly.',
].join(' ');

let cachedGoogleGenAI = null;

async function getGenAI() {
  if (!cachedGoogleGenAI) {
    const mod = await import('@google/genai');
    cachedGoogleGenAI = mod.GoogleGenAI;
  }
  return cachedGoogleGenAI;
}

/**
 * Unpacks Request objects into (url, init) with a plain string body and prefers
 * Electron's native net.fetch when available. Avoids Node/undici `TypeError: unusable`
 * errors when @google/genai passes cloned Request instances through fetch().
 */
async function safeFetch(input, init) {
  let fetchImpl = globalThis.fetch;
  try {
    const electron = require('electron');
    if (electron && electron.net && typeof electron.net.fetch === 'function') {
      fetchImpl = electron.net.fetch.bind(electron.net);
    }
  } catch (_) {
    // Plain Node.js runtime (outside Electron)
  }

  if (typeof Request !== 'undefined' && input instanceof Request) {
    const method = input.method || 'GET';
    const headers = {};
    input.headers.forEach((value, key) => {
      headers[key] = value;
    });
    const hasBody = method !== 'GET' && method !== 'HEAD';
    const body = hasBody ? await input.text() : undefined;
    const reqInit = {
      method,
      headers,
      signal: (init && init.signal) || input.signal,
    };
    if (body !== undefined && body.length > 0) {
      reqInit.body = body;
    }
    return fetchImpl(input.url, reqInit);
  }

  return init == null ? fetchImpl(input) : fetchImpl(input, init);
}

function sanitizeAndTruncate(text) {
  const cleaned = typeof text === 'string' ? text.trim() : '';
  if (cleaned.length <= MAX_INPUT_CHARS) {
    return { text: cleaned, truncated: false };
  }
  return {
    text: cleaned.slice(0, MAX_INPUT_CHARS),
    truncated: true,
  };
}

function isAbortError(err) {
  if (!err) return false;
  const name = err.name || '';
  const code = err.code || '';
  const message = typeof err.message === 'string' ? err.message : '';
  return (
    name === 'AbortError' ||
    name === 'APIUserAbortError' ||
    code === 'ABORT_ERR' ||
    /aborted/i.test(message)
  );
}

function formatErrorMessage(err) {
  if (!err) return 'Failed to get a response from Gemini.';
  if (err.code === 'MISSING_API_KEY') return err.message;

  const status = err.status || err.statusCode;
  const raw = typeof err.message === 'string' ? err.message : String(err);

  if (status === 401 || status === 403 || /API_KEY_INVALID|invalid api key|permission denied/i.test(raw)) {
    return 'Invalid Gemini API key. Check your key in Settings.';
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|rate limit|quota/i.test(raw)) {
    return 'Rate limit reached. Wait a moment and try again.';
  }
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed|network/i.test(raw)) {
    return 'Could not reach the Gemini API. Check your internet connection.';
  }
  return raw || 'Failed to get a response from Gemini.';
}

class GeminiExplainer {
  constructor({ apiKey = '', model = DEFAULT_MODEL } = {}) {
    this.apiKey = typeof apiKey === 'string' ? apiKey.trim() : '';
    this.model = (typeof model === 'string' && model.trim()) ? model.trim() : DEFAULT_MODEL;
    this.client = null;
    this.previousInteractionId = null;
    this.lastSelectedText = '';
    this.lastExplanation = '';
    this._abortController = null;
    this._activeStream = null;
    this._generation = 0;
  }

  updateConfig({ apiKey, model } = {}) {
    if (apiKey !== undefined) {
      const nextKey = typeof apiKey === 'string' ? apiKey.trim() : '';
      if (nextKey !== this.apiKey) {
        this.apiKey = nextKey;
        this.client = null;
      }
    }
    if (model !== undefined && typeof model === 'string' && model.trim()) {
      this.model = model.trim();
    }
  }

  abort() {
    this._generation += 1;

    if (this._abortController) {
      try {
        this._abortController.abort();
      } catch (_) {
        // Ignore abort cleanup errors.
      }
      this._abortController = null;
    }

    if (this._activeStream) {
      const stream = this._activeStream;
      this._activeStream = null;
      try {
        if (stream.controller && typeof stream.controller.abort === 'function') {
          stream.controller.abort();
        } else if (typeof stream.return === 'function') {
          Promise.resolve(stream.return()).catch(() => {});
        }
      } catch (_) {
        // Ignore stream teardown errors.
      }
    }
  }

  reset() {
    this.abort();
    this.previousInteractionId = null;
    this.lastSelectedText = '';
    this.lastExplanation = '';
  }

  async _getClient() {
    const effectiveKey = this.apiKey || (process.env.GEMINI_API_KEY || '').trim();
    if (!effectiveKey) {
      const err = new Error('Gemini API key is not configured. Open Settings to add your API key.');
      err.code = 'MISSING_API_KEY';
      throw err;
    }

    if (!this.client) {
      const GoogleGenAI = await getGenAI();
      this.client = new GoogleGenAI({
        apiKey: effectiveKey,
        httpOptions: { fetch: safeFetch },
      });
    }
    return this.client;
  }

  async _runStream(params, callbacks = {}, { isInitial = false } = {}) {
    const { onChunk, onDone, onError } = callbacks || {};

    this.abort();
    const gen = this._generation;
    const controller = new AbortController();
    this._abortController = controller;

    const isStale = () => gen !== this._generation || controller.signal.aborted;

    let fullText = '';
    let interactionId = null;

    try {
      const client = await this._getClient();
      if (isStale()) return '';

      const stream = await client.interactions.create(params, {
        signal: controller.signal,
      });

      if (isStale()) {
        try {
          if (stream && stream.controller && typeof stream.controller.abort === 'function') {
            stream.controller.abort();
          }
        } catch (_) {
          // Ignore teardown error.
        }
        return '';
      }

      this._activeStream = stream;

      for await (const event of stream) {
        if (isStale()) break;
        if (!event || typeof event !== 'object') continue;

        if (event.interaction && event.interaction.id) {
          interactionId = event.interaction.id;
        }

        if (event.event_type === 'step.delta' || event.event_type === 'content.delta') {
          if (event.delta && event.delta.type === 'text' && typeof event.delta.text === 'string' && event.delta.text.length > 0) {
            const delta = event.delta.text;
            fullText += delta;
            if (typeof onChunk === 'function') {
              onChunk(delta, fullText);
            }
          }
        } else if (event.event_type === 'error') {
          const msg = (event.error && event.error.message) || event.message || 'Streaming error from Gemini API.';
          throw new Error(msg);
        }
      }

      if (isStale()) return fullText;

      if (interactionId) {
        this.previousInteractionId = interactionId;
      }
      if (isInitial) {
        this.lastExplanation = fullText;
      }

      if (typeof onDone === 'function') {
        onDone(fullText);
      }
      return fullText;
    } catch (err) {
      if (isStale() || isAbortError(err)) {
        return '';
      }
      const status = err && (err.status || err.statusCode);
      const rawMsg = (err && err.message) || String(err || '');
      const isHighDemand = status === 503 || /high demand|overloaded|UNAVAILABLE/i.test(rawMsg);
      if (isHighDemand && !fullText && params.model !== FALLBACK_MODEL) {
        console.warn(`[gemini] ${params.model} is busy, falling back to ${FALLBACK_MODEL}...`);
        return this._runStream(
          { ...params, model: FALLBACK_MODEL },
          callbacks,
          { isInitial }
        );
      }
      console.error('[gemini] Request error:', err);
      if (typeof onError === 'function') {
        onError(formatErrorMessage(err));
      }
      return '';
    } finally {
      if (this._abortController === controller) {
        this._abortController = null;
      }
      if (gen === this._generation) {
        this._activeStream = null;
      }
    }
  }

  async startExplanation(selectedText, callbacks = {}) {
    this.abort();
    this.previousInteractionId = null;
    this.lastExplanation = '';

    const { text, truncated } = sanitizeAndTruncate(selectedText);
    this.lastSelectedText = text;

    if (!text) {
      if (callbacks && typeof callbacks.onError === 'function') {
        callbacks.onError('No text was selected to explain.');
      }
      return '';
    }

    const input = truncated
      ? `Explain this highlighted text (truncated to the first ${MAX_INPUT_CHARS} characters):\n\n${text}`
      : `Explain this highlighted text:\n\n${text}`;

    return this._runStream(
      {
        model: this.model,
        input,
        system_instruction: SYSTEM_INSTRUCTION,
        stream: true,
        store: true,
      },
      callbacks,
      { isInitial: true }
    );
  }

  async askFollowUp(prompt, callbacks = {}) {
    this.abort();

    const cleanedPrompt = typeof prompt === 'string' ? prompt.trim() : '';
    if (!cleanedPrompt) {
      if (callbacks && typeof callbacks.onError === 'function') {
        callbacks.onError('Please enter a follow-up question.');
      }
      return '';
    }

    const params = {
      model: this.model,
      system_instruction: SYSTEM_INSTRUCTION,
      stream: true,
      store: true,
    };

    if (this.previousInteractionId) {
      params.previous_interaction_id = this.previousInteractionId;
      params.input = cleanedPrompt;
    } else if (this.lastSelectedText) {
      const parts = [`Original highlighted text:\n${this.lastSelectedText}`];
      if (this.lastExplanation) {
        parts.push(`Previous explanation:\n${this.lastExplanation}`);
      }
      parts.push(`Follow-up request:\n${cleanedPrompt}`);
      params.input = parts.join('\n\n');
    } else {
      params.input = cleanedPrompt;
    }

    return this._runStream(params, callbacks, { isInitial: false });
  }
}

module.exports = {
  GeminiExplainer,
  AVAILABLE_MODELS,
};
