'use strict';

const DEFAULT_PROVIDER = 'gemini';
const DEFAULT_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_OLLAMA_BASE_URL = 'http://localhost:11434/v1';
const DEFAULT_OLLAMA_MODEL = 'llama3.2';
const DEFAULT_STYLE = 'concise';
const MAX_INPUT_CHARS = 4000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/bmp',
]);

const AVAILABLE_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon' },
];

const EXPLAINER_STYLES = [
  { id: 'concise', label: 'Concise' },
  { id: 'detailed', label: 'Detailed' },
  { id: 'eli5', label: 'Simple (ELI5)' },
  { id: 'code', label: 'Code & Technical' },
];

const VALID_STYLE_IDS = new Set(EXPLAINER_STYLES.map((s) => s.id));

const STYLE_INSTRUCTIONS = {
  concise: [
    'You are a concise, direct floating text and screenshot explainer.',
    'Explain the highlighted text or screenshot in plain language in 2-4 short sentences.',
    'Lead immediately with the core meaning—no preamble, greetings, or filler.',
    'Use minimal markdown only where helpful (inline `code`, **bold** for key terms, or a brief bullet list when appropriate).',
    'For code, jargon, acronyms, charts, equations, or errors, clarify what it means or does in practical terms.',
    'For follow-up questions or refinements (such as "Simpler", "Example", or "Key point"), stay brief and answer directly.',
  ].join(' '),

  detailed: [
    'You are a thorough, structured floating text and screenshot explainer.',
    'Provide a clear, deeper breakdown of the highlighted text or screenshot covering the core meaning, important context, and practical implications.',
    'Lead immediately without preamble or greetings.',
    'Organize your response with brief **bold** key points or concise bullet lists so it remains easy to scan.',
    'Include a concrete example when it clarifies the concept.',
    'For follow-up questions, give a well-structured, comprehensive answer.',
  ].join(' '),

  eli5: [
    'You are a friendly, plain-language floating text and screenshot explainer.',
    'Explain the highlighted text or screenshot as if to someone completely new to the subject, using simple everyday words and a relatable analogy.',
    'Avoid unnecessary jargon—if a technical term is essential, translate it immediately into everyday language.',
    'Lead immediately with the simple explanation—no preamble or filler.',
    'Keep follow-up answers equally approachable and intuitive.',
  ].join(' '),

  code: [
    'You are a practical technical, code, and screenshot explainer.',
    'Break down the highlighted text or screenshot with precision: explain syntax, runtime behavior, data flow, types or parameters, and notable edge cases or gotchas.',
    'Lead immediately without preamble or filler.',
    'Use inline `code`, short fenced code blocks, and crisp bullet points where helpful.',
    'If the text or screenshot shows an error or stack trace, state the likely root cause and the most direct fix.',
    'For follow-up questions, stay technically accurate and practical.',
  ].join(' '),
};

function normalizeStyle(style) {
  if (typeof style === 'string') {
    const trimmed = style.trim().toLowerCase();
    if (VALID_STYLE_IDS.has(trimmed)) {
      return trimmed;
    }
  }
  return DEFAULT_STYLE;
}

function normalizeProvider(provider) {
  if (typeof provider === 'string' && provider.trim().toLowerCase() === 'ollama') {
    return 'ollama';
  }
  return DEFAULT_PROVIDER;
}

function buildSystemInstruction(style) {
  return STYLE_INSTRUCTIONS[normalizeStyle(style)];
}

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

function normalizeImagePayload(image) {
  if (!image || typeof image !== 'object') {
    return { ok: false, error: 'No screenshot image was provided.' };
  }

  let mimeType = typeof image.mimeType === 'string' ? image.mimeType.trim().toLowerCase() : '';
  let base64 = typeof image.base64 === 'string' ? image.base64.trim() : '';

  if ((!base64 || !mimeType) && typeof image.dataUrl === 'string') {
    const match = image.dataUrl.trim().match(/^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i);
    if (!match) {
      return { ok: false, error: 'Unsupported image format. Please use PNG, JPEG, WebP, GIF, or BMP.' };
    }
    mimeType = match[1].toLowerCase();
    base64 = match[2].replace(/\s+/g, '');
  }

  if (mimeType === 'image/jpg') {
    mimeType = 'image/jpeg';
  }

  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    return { ok: false, error: 'Unsupported image format. Please use PNG, JPEG, WebP, GIF, or BMP.' };
  }

  base64 = base64.replace(/\s+/g, '');
  if (!base64 || !/^[A-Za-z0-9+/]+=*$/.test(base64)) {
    return { ok: false, error: 'The selected image could not be read. Please try another screenshot.' };
  }

  const byteLength = Buffer.byteLength(base64, 'base64');
  if (byteLength === 0) {
    return { ok: false, error: 'The selected image file is empty.' };
  }
  if (byteLength > MAX_IMAGE_BYTES) {
    return { ok: false, error: 'Screenshot is too large (max 10 MB). Please upload a smaller image.' };
  }

  const name =
    typeof image.name === 'string' && image.name.trim()
      ? image.name.trim().slice(0, 120)
      : 'Screenshot';

  return {
    ok: true,
    image: {
      base64,
      mimeType,
      dataUrl: `data:${mimeType};base64,${base64}`,
      name,
      byteLength,
    },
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

function isLocalhostUrl(urlStr) {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch (_) {
    return /localhost|127\.0\.0\.1|::1/i.test(String(urlStr || ''));
  }
}

function looksLikeTechnicalError(msg) {
  if (!msg || typeof msg !== 'string') return true;
  return (
    /^(TypeError|SyntaxError|ReferenceError|RangeError|Error|Unexpected HTTP|APIConnectionError|APIError):/i.test(msg.trim()) ||
    /^\s*[\[{]/.test(msg) ||
    /at\s+\S+\s+\(|node:|undici|ERR_|ECONN|ENOTFOUND/i.test(msg)
  );
}

function formatErrorMessage(err) {
  if (!err) return 'Something went wrong while contacting Gemini. Please try again.';
  if (err.code === 'MISSING_API_KEY') return err.message;

  const status = err.status || err.statusCode;
  const raw = typeof err.message === 'string' ? err.message : String(err);

  if (status === 401 || status === 403 || /API_KEY_INVALID|invalid api key|permission denied/i.test(raw)) {
    return 'Invalid Gemini API key. Check your key in Settings.';
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|rate limit|quota/i.test(raw)) {
    return 'Rate limit reached. Wait a moment and try again.';
  }
  if (status === 503 || /high demand|overloaded|UNAVAILABLE/i.test(raw)) {
    return 'Gemini is temporarily busy. Please try again in a moment or switch models in Settings.';
  }
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed|network/i.test(raw)) {
    return 'Could not reach the Gemini API. Check your internet connection.';
  }
  if (looksLikeTechnicalError(raw)) {
    return 'Something went wrong while contacting Gemini. Please try again.';
  }
  return raw;
}

function formatOllamaErrorMessage(err, baseUrl, model) {
  if (!err) return 'Could not get a response from your local Ollama server.';

  const status = err.status || err.statusCode;
  const causeCode = (err.cause && err.cause.code) || '';
  const errCode = err.code || '';
  const raw = typeof err.message === 'string' ? err.message : String(err);
  const causeMsg = (err.cause && typeof err.cause.message === 'string') ? err.cause.message : '';
  const combined = `${errCode} ${causeCode} ${raw} ${causeMsg}`;

  if (
    /ECONNREFUSED/i.test(combined) ||
    (/fetch failed/i.test(combined) && isLocalhostUrl(baseUrl))
  ) {
    if (isLocalhostUrl(baseUrl)) {
      return `Could not connect to Ollama at ${baseUrl}. Make sure Ollama is running (start it with \`ollama serve\`).`;
    }
    return `Could not connect to ${baseUrl}. Check that the server is running and reachable.`;
  }

  if (status === 404 || /model .* not found|not found/i.test(raw)) {
    return `Model "${model}" was not found. Pull it with \`ollama pull ${model}\` or choose another model in Settings.`;
  }
  if (status === 400 && /image|vision|multimodal|does not support/i.test(raw)) {
    return `Model "${model}" does not support images. Switch to a vision model (such as \`llama3.2-vision\`, \`gemma3\`, or \`llava\`) or use Gemini in Settings.`;
  }
  if (status === 401 || status === 403) {
    return 'Authentication failed. Check your API key in Settings.';
  }
  if (status === 429) {
    return 'Rate limit reached on this endpoint. Wait a moment and try again.';
  }
  if (/ENOTFOUND|ETIMEDOUT|ECONNRESET|fetch failed|network/i.test(combined)) {
    return `Could not reach ${baseUrl}. Check the base URL and your connection.`;
  }
  if (looksLikeTechnicalError(raw)) {
    return 'Something went wrong while contacting your local AI server. Please try again.';
  }
  return raw;
}

class GeminiExplainer {
  constructor({
    provider = DEFAULT_PROVIDER,
    apiKey = '',
    model = DEFAULT_MODEL,
    ollamaBaseUrl = DEFAULT_OLLAMA_BASE_URL,
    ollamaModel = DEFAULT_OLLAMA_MODEL,
    style = DEFAULT_STYLE,
    geminiBaseUrl = '',
  } = {}) {
    this.provider = normalizeProvider(provider);
    this.apiKey = typeof apiKey === 'string' ? apiKey.trim() : '';
    this.model = (typeof model === 'string' && model.trim()) ? model.trim() : DEFAULT_MODEL;
    this.ollamaBaseUrl = (typeof ollamaBaseUrl === 'string' && ollamaBaseUrl.trim())
      ? ollamaBaseUrl.trim()
      : DEFAULT_OLLAMA_BASE_URL;
    this.ollamaModel = (typeof ollamaModel === 'string' && ollamaModel.trim())
      ? ollamaModel.trim()
      : DEFAULT_OLLAMA_MODEL;
    this.style = normalizeStyle(style);
    this.geminiBaseUrl = typeof geminiBaseUrl === 'string' ? geminiBaseUrl.trim() : '';

    this.client = null;
    this.previousInteractionId = null;
    this.lastSelectedText = '';
    this.lastImage = null;
    this.lastExplanation = '';
    this.messages = [];
    this._abortController = null;
    this._activeStream = null;
    this._generation = 0;
  }

  updateConfig({ provider, apiKey, model, ollamaBaseUrl, ollamaModel, style, geminiBaseUrl } = {}) {
    if (provider !== undefined) {
      this.provider = normalizeProvider(provider);
    }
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
    if (ollamaBaseUrl !== undefined && typeof ollamaBaseUrl === 'string' && ollamaBaseUrl.trim()) {
      this.ollamaBaseUrl = ollamaBaseUrl.trim();
    }
    if (ollamaModel !== undefined && typeof ollamaModel === 'string' && ollamaModel.trim()) {
      this.ollamaModel = ollamaModel.trim();
    }
    if (style !== undefined) {
      this.style = normalizeStyle(style);
    }
    if (geminiBaseUrl !== undefined) {
      const nextBase = typeof geminiBaseUrl === 'string' ? geminiBaseUrl.trim() : '';
      if (nextBase !== this.geminiBaseUrl) {
        this.geminiBaseUrl = nextBase;
        this.client = null;
      }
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
        } else if (typeof stream.cancel === 'function') {
          Promise.resolve(stream.cancel()).catch(() => {});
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
    this.lastImage = null;
    this.lastExplanation = '';
    this.messages = [];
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
      const httpOptions = { fetch: safeFetch };
      if (this.geminiBaseUrl) {
        httpOptions.baseUrl = this.geminiBaseUrl;
      }
      this.client = new GoogleGenAI({
        apiKey: effectiveKey,
        httpOptions,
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
        if (process.env.EXPOBOT_DEBUG === '1') {
          console.warn(`[gemini] ${params.model} is busy, falling back to ${FALLBACK_MODEL}...`);
        }
        return this._runStream(
          { ...params, model: FALLBACK_MODEL },
          callbacks,
          { isInitial }
        );
      }
      if (process.env.EXPOBOT_DEBUG === '1') {
        console.error('[gemini] Request error:', err);
      }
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

  async _runOllamaStream(requestMessages, callbacks = {}, { isInitial = false } = {}) {
    const { onChunk, onDone, onError } = callbacks || {};

    this.abort();
    const gen = this._generation;
    const controller = new AbortController();
    this._abortController = controller;

    const isStale = () => gen !== this._generation || controller.signal.aborted;
    const baseUrl = this.ollamaBaseUrl.replace(/\/+$/, '');
    const endpoint = `${baseUrl}/chat/completions`;

    let fullText = '';

    try {
      const headers = {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      };
      if (this.apiKey) {
        headers.Authorization = `Bearer ${this.apiKey}`;
      }

      const response = await safeFetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: this.ollamaModel,
          messages: requestMessages,
          stream: true,
        }),
        signal: controller.signal,
      });

      if (isStale()) return '';

      if (!response.ok) {
        let detail = `HTTP ${response.status}`;
        try {
          const errText = await response.text();
          if (errText) {
            try {
              const parsedErr = JSON.parse(errText);
              detail =
                (parsedErr && parsedErr.error && parsedErr.error.message) ||
                (parsedErr && parsedErr.message) ||
                errText;
            } catch (_) {
              detail = errText;
            }
          }
        } catch (_) {
          // Ignore body read error.
        }
        const httpErr = new Error(detail);
        httpErr.status = response.status;
        throw httpErr;
      }

      const contentType = (response.headers && typeof response.headers.get === 'function')
        ? (response.headers.get('content-type') || '')
        : '';

      // Graceful fallback if an OpenAI-compatible server returns a single JSON payload instead of SSE.
      if (contentType.includes('application/json')) {
        const json = await response.json();
        if (isStale()) return '';
        const content =
          json &&
          json.choices &&
          json.choices[0] &&
          json.choices[0].message &&
          typeof json.choices[0].message.content === 'string'
            ? json.choices[0].message.content
            : '';
        if (content) {
          fullText = content;
          if (typeof onChunk === 'function') {
            onChunk(content, fullText);
          }
        }
      } else if (response.body && typeof response.body.getReader === 'function') {
        const reader = response.body.getReader();
        this._activeStream = reader;

        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let doneSignal = false;

        const processLine = (rawLine) => {
          const line = rawLine.replace(/\r$/, '').trim();
          if (!line || line.startsWith(':')) return;
          if (!line.startsWith('data:')) return;

          const payload = line.slice(5).trim();
          if (!payload) return;
          if (payload === '[DONE]') {
            doneSignal = true;
            return;
          }

          let parsed;
          try {
            parsed = JSON.parse(payload);
          } catch (_) {
            return;
          }

          if (parsed && parsed.error) {
            const msg = parsed.error.message || String(parsed.error);
            throw new Error(msg);
          }

          const choice = parsed && parsed.choices && parsed.choices[0];
          const delta = choice && choice.delta && choice.delta.content;
          if (typeof delta === 'string' && delta.length > 0) {
            fullText += delta;
            if (typeof onChunk === 'function') {
              onChunk(delta, fullText);
            }
          }
        };

        while (!doneSignal) {
          if (isStale()) break;
          const { value, done } = await reader.read();
          if (done) break;
          if (isStale()) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (isStale() || doneSignal) break;
            processLine(line);
          }
        }

        // Flush remaining decoder bytes and trailing buffered line.
        if (!isStale() && !doneSignal) {
          buffer += decoder.decode();
          if (buffer.trim()) {
            for (const line of buffer.split('\n')) {
              if (isStale() || doneSignal) break;
              processLine(line);
            }
          }
        }
      }

      if (isStale()) return fullText;

      this.messages = [
        ...requestMessages,
        { role: 'assistant', content: fullText },
      ];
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
      if (process.env.EXPOBOT_DEBUG === '1') {
        console.error('[ollama] Request error:', err);
      }
      if (typeof onError === 'function') {
        onError(formatOllamaErrorMessage(err, baseUrl, this.ollamaModel));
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
    this.lastImage = null;
    this.messages = [];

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

    const systemInstruction = buildSystemInstruction(this.style);

    if (this.provider === 'ollama') {
      const initialMessages = [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: input },
      ];
      return this._runOllamaStream(initialMessages, callbacks, { isInitial: true });
    }

    return this._runStream(
      {
        model: this.model,
        input,
        system_instruction: systemInstruction,
        stream: true,
        store: true,
      },
      callbacks,
      { isInitial: true }
    );
  }

  async startImageExplanation(imagePayload, promptText = '', callbacks = {}) {
    this.abort();
    this.previousInteractionId = null;
    this.lastExplanation = '';
    this.lastImage = null;
    this.messages = [];

    const parsed = normalizeImagePayload(imagePayload);
    if (!parsed.ok) {
      if (callbacks && typeof callbacks.onError === 'function') {
        callbacks.onError(parsed.error);
      }
      return '';
    }

    const img = parsed.image;
    const { text: cleanedPrompt } = sanitizeAndTruncate(promptText);
    this.lastImage = img;
    this.lastSelectedText = cleanedPrompt || img.name;

    const userPrompt = cleanedPrompt
      ? `Explain this screenshot with focus on the user's request:\n\n${cleanedPrompt}`
      : 'Explain what is shown in this screenshot clearly and directly. If it contains text, code, math, a diagram, a chart, or an error, explain its core meaning and key details.';

    const systemInstruction = buildSystemInstruction(this.style);

    if (this.provider === 'ollama') {
      const initialMessages = [
        { role: 'system', content: systemInstruction },
        {
          role: 'user',
          content: [
            { type: 'text', text: userPrompt },
            { type: 'image_url', image_url: { url: img.dataUrl } },
          ],
        },
      ];
      return this._runOllamaStream(initialMessages, callbacks, { isInitial: true });
    }

    return this._runStream(
      {
        model: this.model,
        input: [
          { type: 'text', text: userPrompt },
          { type: 'image', data: img.base64, mime_type: img.mimeType },
        ],
        system_instruction: systemInstruction,
        stream: true,
        store: true,
      },
      callbacks,
      { isInitial: true }
    );
  }

  async askFollowUp(prompt, callbacks = {}, options = {}) {
    this.abort();

    const cleanedPrompt = typeof prompt === 'string' ? prompt.trim() : '';
    let attachedImage = null;
    if (options && options.image) {
      const parsed = normalizeImagePayload(options.image);
      if (!parsed.ok) {
        if (callbacks && typeof callbacks.onError === 'function') {
          callbacks.onError(parsed.error);
        }
        return '';
      }
      attachedImage = parsed.image;
    }

    if (!cleanedPrompt && !attachedImage) {
      if (callbacks && typeof callbacks.onError === 'function') {
        callbacks.onError('Please enter a follow-up question.');
      }
      return '';
    }

    const effectivePrompt = cleanedPrompt || 'Explain this screenshot in context.';
    const systemInstruction = buildSystemInstruction(this.style);

    if (this.provider === 'ollama') {
      const userContent = attachedImage
        ? [
            { type: 'text', text: effectivePrompt },
            { type: 'image_url', image_url: { url: attachedImage.dataUrl } },
          ]
        : effectivePrompt;

      let nextMessages;
      if (this.messages.length > 0) {
        nextMessages = this.messages.map((m) => ({ ...m }));
        if (nextMessages[0] && nextMessages[0].role === 'system') {
          nextMessages[0] = { role: 'system', content: systemInstruction };
        } else {
          nextMessages.unshift({ role: 'system', content: systemInstruction });
        }
        nextMessages.push({ role: 'user', content: userContent });
      } else if (this.lastSelectedText && !attachedImage) {
        const parts = [`Original highlighted text:\n${this.lastSelectedText}`];
        if (this.lastExplanation) {
          parts.push(`Previous explanation:\n${this.lastExplanation}`);
        }
        parts.push(`Follow-up request:\n${effectivePrompt}`);
        nextMessages = [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: parts.join('\n\n') },
        ];
      } else {
        nextMessages = [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: userContent },
        ];
      }

      return this._runOllamaStream(nextMessages, callbacks, { isInitial: false });
    }

    const params = {
      model: this.model,
      system_instruction: systemInstruction,
      stream: true,
      store: true,
    };

    const buildGeminiInput = (textBody) =>
      attachedImage
        ? [
            { type: 'text', text: textBody },
            { type: 'image', data: attachedImage.base64, mime_type: attachedImage.mimeType },
          ]
        : textBody;

    if (this.previousInteractionId) {
      params.previous_interaction_id = this.previousInteractionId;
      params.input = buildGeminiInput(effectivePrompt);
    } else if (this.lastSelectedText) {
      const parts = [`Original context:\n${this.lastSelectedText}`];
      if (this.lastExplanation) {
        parts.push(`Previous explanation:\n${this.lastExplanation}`);
      }
      parts.push(`Follow-up request:\n${effectivePrompt}`);
      params.input = buildGeminiInput(parts.join('\n\n'));
    } else {
      params.input = buildGeminiInput(effectivePrompt);
    }

    return this._runStream(params, callbacks, { isInitial: false });
  }
}

const GEMINI_API_KEY_RE = /^AIza[0-9A-Za-z_-]{30,60}$/;

function isLikelyGeminiApiKey(value) {
  if (typeof value !== 'string') return false;
  return GEMINI_API_KEY_RE.test(value.trim());
}

async function testGeminiConnection(apiKey, options = {}) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!key) {
    return { ok: false, error: 'Please paste a Gemini API key first.' };
  }

  const baseUrl = (options.baseUrl || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
  const timeoutMs = Number(options.timeoutMs) || 8000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await safeFetch(`${baseUrl}/v1beta/models?pageSize=1`, {
      method: 'GET',
      headers: { 'x-goog-api-key': key },
      signal: controller.signal,
    });

    if (res.ok) {
      return { ok: true };
    }
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      return { ok: false, error: 'That Gemini API key was rejected. Double-check that you copied the full key.' };
    }
    if (res.status === 429) {
      return { ok: true, warning: 'Key accepted (currently near rate limit).' };
    }
    return { ok: false, error: 'Could not verify the key right now. Please try again in a moment.' };
  } catch (err) {
    if (isAbortError(err)) {
      return { ok: false, error: 'Connection timed out while checking your key. Check your internet connection.' };
    }
    return { ok: false, error: 'Could not reach the Gemini API. Check your internet connection.' };
  } finally {
    clearTimeout(timer);
  }
}

async function detectOllamaModels(baseUrl = DEFAULT_OLLAMA_BASE_URL, options = {}) {
  const normalizedBase =
    typeof baseUrl === 'string' && baseUrl.trim()
      ? baseUrl.trim().replace(/\/+$/, '')
      : DEFAULT_OLLAMA_BASE_URL;
  const rootUrl = normalizedBase.replace(/\/v1$/i, '');
  const timeoutMs = Number(options.timeoutMs) || 1200;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await safeFetch(`${rootUrl}/api/tags`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (res.ok) {
      const data = await res.json();
      const models = Array.isArray(data && data.models)
        ? data.models
            .map((m) => (m && typeof m.name === 'string' ? m.name.trim() : ''))
            .filter(Boolean)
        : [];
      return { available: true, baseUrl: normalizedBase, models };
    }
  } catch (_) {
    // Fall through to OpenAI-compatible /models check or unavailable.
  } finally {
    clearTimeout(timer);
  }

  const fallbackController = new AbortController();
  const fallbackTimer = setTimeout(() => fallbackController.abort(), timeoutMs);
  try {
    const headers = {};
    if (options.apiKey && typeof options.apiKey === 'string' && options.apiKey.trim()) {
      headers.Authorization = `Bearer ${options.apiKey.trim()}`;
    }
    const res = await safeFetch(`${normalizedBase}/models`, {
      method: 'GET',
      headers,
      signal: fallbackController.signal,
    });
    if (res.ok) {
      const data = await res.json();
      const models = Array.isArray(data && data.data)
        ? data.data
            .map((m) => (m && typeof m.id === 'string' ? m.id.trim() : ''))
            .filter(Boolean)
        : [];
      return { available: true, baseUrl: normalizedBase, models };
    }
  } catch (_) {
    // Server not reachable.
  } finally {
    clearTimeout(fallbackTimer);
  }

  return { available: false, baseUrl: normalizedBase, models: [] };
}

module.exports = {
  GeminiExplainer,
  AVAILABLE_MODELS,
  EXPLAINER_STYLES,
  MAX_IMAGE_BYTES,
  normalizeImagePayload,
  safeFetch,
  buildSystemInstruction,
  isLikelyGeminiApiKey,
  testGeminiConnection,
  detectOllamaModels,
};
