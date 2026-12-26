#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CODE_BUG_SCENE, DOCS_SCENE, SCREENSHOT_SCENE } from './storyboard.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const BUILD_DIR = path.join(ROOT, 'demo-video', 'build');
const RAW_DIR = path.join(BUILD_DIR, 'raw');
const CLIPS_DIR = path.join(BUILD_DIR, 'clips');
const GATE1_DIR = path.join(BUILD_DIR, 'gate1');

fs.mkdirSync(RAW_DIR, { recursive: true });
fs.mkdirSync(CLIPS_DIR, { recursive: true });
fs.mkdirSync(GATE1_DIR, { recursive: true });

const require = createRequire(import.meta.url);
const { chromium } = require(path.join(ROOT, 'demo-video', 'remotion', 'node_modules', 'playwright-core'));
const { GeminiExplainer } = require(path.join(ROOT, 'src', 'main', 'gemini.js'));

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
};

function loadExpobotConfigSafe() {
  const cfgPath = path.join(os.homedir(), '.config', 'expobot', 'config.json');
  try {
    if (!fs.existsSync(cfgPath)) return null;
    return JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  } catch {
    return null;
  }
}

function splitIntoChunks(text, targetChunkSize = 14) {
  const words = text.split(/(\s+)/);
  const chunks = [];
  let buf = '';
  for (const w of words) {
    buf += w;
    if (buf.length >= targetChunkSize) {
      chunks.push(buf);
      buf = '';
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

async function generateLiveResponse(cfg, text, style, fallback) {
  if (!cfg || (cfg.provider !== 'ollama' && !cfg.apiKey)) {
    return { text: fallback, chunks: splitIntoChunks(fallback, 16), source: 'fallback-no-key', elapsedMs: 0 };
  }
  const explainer = new GeminiExplainer({
    provider: cfg.provider || 'gemini',
    apiKey: cfg.apiKey || '',
    model: cfg.model || 'gemini-3.5-flash-lite',
    ollamaBaseUrl: cfg.ollamaBaseUrl || 'http://localhost:11434/v1',
    ollamaModel: cfg.ollamaModel || 'llama3.2',
    style,
  });

  const t0 = Date.now();
  let captured = '';
  const chunks = [];
  try {
    const result = await Promise.race([
      explainer.startExplanation(text, {
        onChunk: (delta) => {
          if (delta) {
            captured += delta;
            chunks.push(delta);
          }
        },
        onError: () => {},
      }),
      new Promise((_, reject) => setTimeout(() => {
        explainer.abort();
        reject(new Error('timeout'));
      }, 15000)),
    ]);
    const finalText = (result || captured || '').trim();
    if (finalText.length > 20 && finalText.length < 750) {
      return {
        text: finalText,
        chunks: chunks.length >= 4 ? chunks : splitIntoChunks(finalText, 14),
        source: `live-${cfg.provider || 'gemini'}`,
        elapsedMs: Date.now() - t0,
      };
    }
  } catch (err) {
    console.warn(`[capture] Live API (${style}) unavailable (${err.message}); using concise storyboard fallback.`);
  }
  return { text: fallback, chunks: splitIntoChunks(fallback, 14), source: 'fallback', elapsedMs: Date.now() - t0 };
}

function makeErrorScreenshotDataUrl() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="320" viewBox="0 0 840 320">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#171216"/>
        <stop offset="100%" stop-color="#100d12"/>
      </linearGradient>
    </defs>
    <rect width="840" height="320" rx="18" fill="url(#bg)"/>
    <rect x="1" y="1" width="838" height="318" rx="17" fill="none" stroke="rgba(255,123,130,0.34)" stroke-width="2"/>
    <circle cx="38" cy="34" r="6" fill="#ff5f57"/>
    <circle cx="58" cy="34" r="6" fill="#febc2e"/>
    <circle cx="78" cy="34" r="6" fill="#28c840"/>
    <text x="108" y="39" fill="#9ea6b8" font-family="JetBrains Mono, monospace" font-size="14">DevTools Console — ProductList.tsx:18</text>
    <line x1="0" y1="58" x2="840" y2="58" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
    <rect x="28" y="84" width="784" height="92" rx="12" fill="rgba(255,95,87,0.12)" stroke="rgba(255,123,130,0.28)"/>
    <text x="50" y="122" fill="#ff949a" font-family="JetBrains Mono, monospace" font-size="22" font-weight="600">Uncaught TypeError:</text>
    <text x="50" y="154" fill="#ffd4d7" font-family="JetBrains Mono, monospace" font-size="19">Cannot read properties of undefined (reading 'map')</text>
    <text x="48" y="218" fill="#8b95ab" font-family="JetBrains Mono, monospace" font-size="16">  at ProductList (src/components/ProductList.tsx:18:19)</text>
    <text x="48" y="248" fill="#6f7a91" font-family="JetBrains Mono, monospace" font-size="15">  at renderWithHooks (react-dom.development.js:15486:18)</text>
    <text x="48" y="278" fill="#6f7a91" font-family="JetBrains Mono, monospace" font-size="15">  at mountIndeterminateComponent (react-dom.development.js:20103:13)</text>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

function buildBridgeScript(liveCache) {
  return `(() => {
    const handlers = {};
    const emit = (channel, payload) => {
      (handlers[channel] || []).forEach((fn) => {
        try { fn(payload); } catch (e) { console.error(e); }
      });
    };
    const sub = (channel, cb) => {
      if (typeof cb !== 'function') return () => {};
      handlers[channel] = handlers[channel] || [];
      handlers[channel].push(cb);
      return () => { handlers[channel] = (handlers[channel] || []).filter((f) => f !== cb); };
    };

    const settingsState = {
      provider: 'gemini',
      hasApiKey: true,
      apiKeyMasked: 'AIza•••••8xQ2',
      model: 'gemini-3.5-flash-lite',
      ollamaBaseUrl: 'http://localhost:11434/v1',
      ollamaModel: 'llama3.2',
      style: 'concise',
      theme: 'dark',
      shortcut: 'Alt+Shift+E',
      autoStart: true,
      hasCompletedOnboarding: true,
      isReady: true,
      platform: 'linux',
      availableModels: [
        { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen' },
        { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
        { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite' },
        { id: 'gemini-4-neon', label: 'Gemini 4 Neon' }
      ],
      availableStyles: [
        { id: 'concise', label: 'Concise' },
        { id: 'detailed', label: 'Detailed' },
        { id: 'eli5', label: 'Simple (ELI5)' },
        { id: 'code', label: 'Code & Technical' }
      ]
    };

    let activeStreamTimer = null;
    const stopStream = () => {
      if (activeStreamTimer) {
        clearTimeout(activeStreamTimer);
        activeStreamTimer = null;
      }
    };

    const playStream = (mode, chunks, opts = {}) => {
      stopStream();
      const tokenIntervalMs = opts.tokenIntervalMs || 28;
      let fullText = '';
      let idx = 0;
      emit('explainer:stream-start', { mode, prompt: opts.prompt || '', image: opts.image || null });
      window.parent.postMessage({ type: 'expobot-event', event: 'stream-start' }, '*');

      const step = () => {
        if (idx >= chunks.length) {
          emit('explainer:stream-done', { fullText });
          window.parent.postMessage({ type: 'expobot-event', event: 'stream-done' }, '*');
          activeStreamTimer = null;
          return;
        }
        const delta = chunks[idx++];
        fullText += delta;
        if (idx === 1) {
          window.parent.postMessage({ type: 'expobot-event', event: 'first-token' }, '*');
        }
        emit('explainer:stream-chunk', { delta, fullText });
        activeStreamTimer = setTimeout(step, tokenIntervalMs);
      };
      activeStreamTimer = setTimeout(step, opts.initialDelayMs || 90);
    };

    window.__LIVE_CACHE__ = ${JSON.stringify(liveCache)};

    window.__DEMO_CONTROL__ = {
      triggerSelection: ({ text, style, cacheKey, tokenIntervalMs, image }) => {
        if (style) settingsState.style = style;
        emit('explainer:new-selection', { text: text || '', image: image || null, truncated: false, needsApiKey: false });
        const item = window.__LIVE_CACHE__[cacheKey];
        const chunks = (item && item.chunks) ? item.chunks : ['Explained in place.'];
        playStream('explain', chunks, { tokenIntervalMs, image });
      },
      setTheme: (theme) => {
        settingsState.theme = theme;
        document.documentElement.setAttribute('data-theme', theme);
      },
      openSettings: () => {
        const btn = document.getElementById('settingsBtn');
        if (btn) btn.click();
      },
      clickProvider: (provider) => {
        const btn = document.querySelector(\`[data-provider="\${provider}"]\`);
        if (btn) btn.click();
      },
      clickCopy: () => {
        const btn = document.getElementById('copyBtn');
        if (btn) btn.click();
        return btn ? btn.getBoundingClientRect() : null;
      },
      closeSettings: () => {
        const btn = document.getElementById('cancelSettingsBtn');
        if (btn) btn.click();
      }
    };

    window.addEventListener('message', (ev) => {
      const msg = ev.data;
      if (!msg || msg.type !== 'demo-cmd') return;
      if (window.__DEMO_CONTROL__[msg.cmd]) {
        const result = window.__DEMO_CONTROL__[msg.cmd](msg.arg);
        if (msg.reqId) {
          window.parent.postMessage({ type: 'demo-ack', reqId: msg.reqId, result: result ? JSON.parse(JSON.stringify(result)) : null }, '*');
        }
      }
    });

    window.explainer = {
      getSettings: async () => ({ ...settingsState }),
      saveSettings: async (patch) => { Object.assign(settingsState, patch || {}); return { ok: true, settings: { ...settingsState } }; },
      explainText: async (text) => ({ ok: true, text }),
      explainImage: async () => ({ ok: true }),
      askFollowUp: async () => ({ ok: true }),
      pickScreenshot: async () => ({ canceled: true }),
      abortStream: async () => { stopStream(); return { ok: true }; },
      setPinned: async (pinned) => { emit('explainer:pin-changed', { pinned: Boolean(pinned) }); return { pinned: Boolean(pinned) }; },
      copyText: async () => ({ ok: true }),
      hideWindow: async () => ({ ok: true }),
      resizeWindow: async (h) => {
        window.parent.postMessage({ type: 'expobot-resize', height: h }, '*');
        return { ok: true };
      },
      openExternalUrl: async () => ({ ok: true }),
      detectClipboardApiKey: async () => ({ detected: false, masked: '' }),
      applyClipboardApiKey: async () => ({ ok: false }),
      testConnection: async () => ({ ok: true }),
      detectLocalOllama: async () => ({ available: true, models: ['llama3.2', 'gemma3'] }),
      onNewSelection: (cb) => sub('explainer:new-selection', cb),
      onStreamStart: (cb) => sub('explainer:stream-start', cb),
      onStreamChunk: (cb) => sub('explainer:stream-chunk', cb),
      onStreamDone: (cb) => sub('explainer:stream-done', cb),
      onStreamError: (cb) => sub('explainer:stream-error', cb),
      onPinChanged: (cb) => sub('explainer:pin-changed', cb),
      onWindowShown: (cb) => sub('explainer:window-shown', cb),
    };
  })();`;
}

function stageCommonCss() {
  return `
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0; padding: 0; width: 1920px; height: 1080px; overflow: hidden;
      background: #0b0e14;
      color: #e6ebf5;
      color-scheme: dark;
      font-family: "Adwaita Sans", "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .ambient-bg {
      position: fixed; inset: 0;
      background:
        radial-gradient(960px 620px at 18% 12%, rgba(56, 130, 246, 0.14), transparent 62%),
        radial-gradient(880px 560px at 84% 82%, rgba(90, 169, 255, 0.10), transparent 60%),
        linear-gradient(155deg, #0d1118 0%, #090b10 55%, #0c1017 100%);
      z-index: 0;
    }
    .app-window {
      position: absolute;
      inset: 58px 86px 66px 86px;
      border-radius: 24px;
      background: rgba(17, 21, 29, 0.94);
      border: 1px solid rgba(255, 255, 255, 0.11);
      box-shadow:
        0 34px 90px rgba(0, 0, 0, 0.62),
        inset 0 1px 0 rgba(255, 255, 255, 0.14);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      z-index: 1;
    }
    .titlebar {
      height: 52px;
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 0 22px;
      background: rgba(255, 255, 255, 0.03);
      border-bottom: 1px solid rgba(255, 255, 255, 0.075);
      flex-shrink: 0;
    }
    .dots { display: flex; gap: 9px; }
    .dot { width: 13px; height: 13px; border-radius: 50%; }
    .dot-r { background: #ff5f57; }
    .dot-y { background: #febc2e; }
    .dot-g { background: #28c840; }
    .address-bar {
      margin: 0 auto;
      display: flex;
      align-items: center;
      gap: 8px;
      height: 32px;
      padding: 0 20px;
      border-radius: 9999px;
      background: rgba(255, 255, 255, 0.055);
      border: 1px solid rgba(255, 255, 255, 0.08);
      color: rgba(226, 232, 244, 0.72);
      font-size: 13.5px;
      letter-spacing: -0.01em;
    }
    .expobot-float {
      position: absolute;
      width: 492px;
      height: 360px;
      border: 0;
      background: transparent;
      clip-path: inset(10px round 22px);
      filter: drop-shadow(0 28px 60px rgba(0, 0, 0, 0.56));
      z-index: 20;
      opacity: 0;
      transform: translateY(16px) scale(0.955);
      transform-origin: top center;
      transition: opacity 240ms cubic-bezier(0.22, 1, 0.36, 1), transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
      pointer-events: auto;
    }
    .expobot-float.is-open {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
    .sel-mark {
      border-radius: 6px;
      padding: 2px 4px;
      margin: -2px -4px;
      background: rgba(90, 169, 255, 0.0);
      box-shadow: 0 0 0 0 rgba(90, 169, 255, 0);
      transition: background 180ms ease, box-shadow 180ms ease, color 180ms ease;
    }
    .sel-mark.is-selected {
      background: rgba(90, 169, 255, 0.28);
      box-shadow: 0 0 0 1px rgba(116, 184, 255, 0.45);
      color: #ffffff;
    }
    .sel-wipe {
      display: inline;
      background-image: linear-gradient(90deg, rgba(90, 169, 255, 0.34), rgba(90, 169, 255, 0.34));
      background-repeat: no-repeat;
      background-size: var(--sel-pct, 0%) 100%;
      border-radius: 6px;
      padding: 2px 5px;
      box-decoration-break: clone;
      -webkit-box-decoration-break: clone;
    }
    #demo-cursor {
      position: fixed;
      top: 0; left: 0;
      width: 30px; height: 30px;
      z-index: 9999;
      pointer-events: none;
      transform: translate(-100px, -100px);
      filter: drop-shadow(0 6px 12px rgba(0, 0, 0, 0.48));
    }
    .demo-ripple {
      position: fixed;
      width: 44px; height: 44px;
      margin-left: -22px; margin-top: -22px;
      border-radius: 50%;
      border: 2px solid rgba(116, 184, 255, 0.9);
      background: rgba(90, 169, 255, 0.22);
      z-index: 9998;
      pointer-events: none;
      animation: rippleOut 460ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    @keyframes rippleOut {
      from { transform: scale(0.35); opacity: 0.95; }
      to { transform: scale(1.65); opacity: 0; }
    }
  `;
}

function cursorRuntimeScript() {
  return `
    window.__EVENTS__ = [];
    window.__REC_T0__ = performance.now();
    window.__mark__ = (name) => {
      window.__EVENTS__.push({ name, t: performance.now() - window.__REC_T0__ });
    };
    window.__LAST_FRAME_EVENT__ = {};
    window.addEventListener('message', (ev) => {
      const msg = ev.data;
      if (!msg) return;
      if (msg.type === 'expobot-resize') {
        const frame = document.getElementById('expobotFrame');
        if (frame && Number(msg.height) > 100) {
          const maxH = window.__MAX_EXPOBOT_H__ || 460;
          frame.style.height = Math.min(maxH, Math.max(220, Number(msg.height) + 2)) + 'px';
        }
      } else if (msg.type === 'expobot-event') {
        window.__mark__(msg.event);
        window.__LAST_FRAME_EVENT__[msg.event] = true;
      }
    });
    window.__sendCmd__ = (cmd, arg) => new Promise((resolve) => {
      const frame = document.getElementById('expobotFrame');
      const reqId = Math.random().toString(36).slice(2);
      const onAck = (ev) => {
        if (ev.data && ev.data.type === 'demo-ack' && ev.data.reqId === reqId) {
          window.removeEventListener('message', onAck);
          resolve(ev.data.result);
        }
      };
      window.addEventListener('message', onAck);
      frame.contentWindow.postMessage({ type: 'demo-cmd', cmd, arg, reqId }, '*');
      setTimeout(() => { window.removeEventListener('message', onAck); resolve(null); }, 400);
    });
    window.__ensureCursor__ = () => {
      let c = document.getElementById('demo-cursor');
      if (!c) {
        c = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        c.id = 'demo-cursor';
        c.setAttribute('viewBox', '0 0 28 28');
        c.innerHTML = '<path d="M4.2 3.4L22.5 12.1L14.2 14.6L11.2 22.8L4.2 3.4Z" fill="#ffffff" stroke="#0c1018" stroke-width="1.9" stroke-linejoin="round"/>';
        document.body.appendChild(c);
      }
      return c;
    };
    window.__cursorX__ = 360;
    window.__cursorY__ = 620;
    window.__moveCursor__ = async (toX, toY, durMs = 420) => {
      const c = window.__ensureCursor__();
      const x0 = window.__cursorX__, y0 = window.__cursorY__;
      const dx = toX - x0, dy = toY - y0;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist, ny = dx / dist;
      const bend = Math.min(44, dist * 0.12);
      const cx = (x0 + toX) / 2 + nx * bend;
      const cy = (y0 + toY) / 2 + ny * bend;
      await new Promise((resolve) => {
        const t0 = performance.now();
        const tick = (now) => {
          const p = Math.min(1, (now - t0) / durMs);
          const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
          const u = 1 - e;
          const x = u * u * x0 + 2 * u * e * cx + e * e * toX;
          const y = u * u * y0 + 2 * u * e * cy + e * e * toY;
          c.style.transform = \`translate(\${x.toFixed(1)}px, \${y.toFixed(1)}px)\`;
          if (p < 1) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      });
      window.__cursorX__ = toX;
      window.__cursorY__ = toY;
    };
    window.__spawnRipple__ = (x, y) => {
      const r = document.createElement('div');
      r.className = 'demo-ripple';
      r.style.left = x + 'px';
      r.style.top = y + 'px';
      document.body.appendChild(r);
      setTimeout(() => r.remove(), 500);
    };
  `;
}

function docsStageHtml() {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><title>Docs Stage</title><style>
    ${stageCommonCss()}
    .docs-body { display: grid; grid-template-columns: 290px 1fr; flex: 1; min-height: 0; }
    .docs-nav {
      padding: 36px 28px;
      border-right: 1px solid rgba(255,255,255,0.07);
      background: rgba(255,255,255,0.015);
      display: flex; flex-direction: column; gap: 10px;
    }
    .nav-brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 16px; margin-bottom: 18px; color: #fff; }
    .nav-brand-dot { width: 24px; height: 24px; border-radius: 7px; background: linear-gradient(135deg, #6db5ff, #2f7dff); }
    .nav-group { font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: rgba(196,205,222,0.44); margin: 14px 0 4px 10px; font-weight: 600; }
    .nav-item { padding: 9px 12px; border-radius: 10px; color: rgba(226,232,244,0.62); font-size: 14.5px; }
    .nav-item.active { background: rgba(90,169,255,0.14); color: #8cc7ff; font-weight: 500; }
    .docs-content { padding: 66px 64px; max-width: 780px; }
    .eyebrow {
      display: inline-flex; align-items: center; gap: 8px; padding: 5px 12px; border-radius: 9999px;
      background: rgba(90,169,255,0.12); border: 1px solid rgba(90,169,255,0.28);
      color: #8cc7ff; font-size: 12.5px; font-weight: 600; margin-bottom: 20px;
    }
    h1 { font-size: 46px; font-weight: 700; letter-spacing: -0.03em; margin: 0 0 18px; color: #f8fafd; line-height: 1.1; }
    .lead { font-size: 20px; line-height: 1.58; color: rgba(226,232,244,0.78); margin: 0 0 30px; max-width: 650px; }
    .doc-card {
      padding: 26px 28px; border-radius: 18px; background: rgba(255,255,255,0.035);
      border: 1px solid rgba(255,255,255,0.09); margin-bottom: 26px; max-width: 660px;
    }
    .doc-card p { margin: 0; font-size: 22px; line-height: 1.62; color: rgba(235,241,250,0.88); }
    .code-inline {
      font-family: "JetBrains Mono", monospace; font-size: 18px; padding: 2px 8px;
      border-radius: 7px; background: rgba(90,169,255,0.13); color: #9ed0ff;
    }
    .header-meta { font-family: "JetBrains Mono", monospace; font-size: 14.5px; color: rgba(196,205,222,0.58); margin-top: 18px; }
    #expobotFrame { left: 1126px; top: 368px; width: 516px; height: 300px; }
  </style></head><body>
    <div class="ambient-bg"></div>
    <div class="app-window">
      <div class="titlebar">
        <div class="dots"><span class="dot dot-r"></span><span class="dot dot-y"></span><span class="dot dot-g"></span></div>
        <div class="address-bar">docs.payments.dev/api/v2/idempotency</div>
        <div style="width:57px"></div>
      </div>
      <div class="docs-body">
        <aside class="docs-nav">
          <div class="nav-brand"><span class="nav-brand-dot"></span><span>API Reference</span></div>
          <div class="nav-group">Core Concepts</div>
          <div class="nav-item">Authentication</div>
          <div class="nav-item active">Idempotent Requests</div>
          <div class="nav-item">Rate Limits</div>
          <div class="nav-item">Webhooks</div>
          <div class="nav-group">Endpoints</div>
          <div class="nav-item">POST /v2/charges</div>
          <div class="nav-item">GET /v2/invoices</div>
          <div class="nav-item">POST /v2/refunds</div>
        </aside>
        <main class="docs-content">
          <div class="eyebrow">HTTP Header · Reliability</div>
          <h1>Idempotent Requests</h1>
          <p class="lead">Safely retry mutating POST requests without creating duplicate charges when a client times out or loses connectivity.</p>
          <div class="doc-card">
            <p>
              Include a unique UUID on every payment attempt.
              <span class="sel-wipe" id="targetSpan">${DOCS_SCENE.selectedText}</span>
              so retries always resolve to the original response payload.
            </p>
            <div class="header-meta">Idempotency-Key: 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d</div>
          </div>
          <p class="lead" style="font-size:17px; color:rgba(196,205,222,0.52);">Keys remain cached for 24 hours and are scoped per authenticated API workspace.</p>
        </main>
      </div>
    </div>
    <iframe id="expobotFrame" class="expobot-float" allowtransparency="true" src="/src/renderer/index.html"></iframe>
    <script>${cursorRuntimeScript()}</script>
  </body></html>`;
}

function codeBugStageHtml() {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><title>Code Bug Stage</title><style>
    ${stageCommonCss()}
    .ide-layout { display: grid; grid-template-columns: 270px 1fr; flex: 1; min-height: 0; }
    .ide-sidebar {
      border-right: 1px solid rgba(255,255,255,0.07);
      background: rgba(12, 15, 22, 0.72);
      padding: 22px 16px;
      font-family: "JetBrains Mono", monospace;
      font-size: 13.5px;
      color: rgba(196,205,222,0.62);
    }
    .side-title { font-family: "Adwaita Sans", system-ui, sans-serif; font-size: 11px; letter-spacing: 0.09em; text-transform: uppercase; color: rgba(196,205,222,0.42); margin: 0 0 14px 10px; font-weight: 600; }
    .tree-row { padding: 7px 12px; border-radius: 8px; display: flex; align-items: center; gap: 9px; margin-bottom: 3px; }
    .tree-row.active { background: rgba(90,169,255,0.13); color: #ffffff; }
    .ts-badge { font-size: 11px; font-weight: 700; color: #5aa9ff; width: 20px; }
    .ide-main { display: flex; flex-direction: column; min-width: 0; background: #0f131a; }
    .ide-tabs {
      height: 46px; display: flex; align-items: center; gap: 2px; padding: 0 16px;
      border-bottom: 1px solid rgba(255,255,255,0.07);
      background: rgba(255,255,255,0.02);
    }
    .ide-tab {
      padding: 0 18px; height: 100%; display: flex; align-items: center; gap: 8px;
      font-family: "JetBrains Mono", monospace; font-size: 13.5px; color: rgba(196,205,222,0.56);
      border-bottom: 2px solid transparent;
    }
    .ide-tab.active { color: #f8fafd; border-bottom-color: #5aa9ff; background: rgba(255,255,255,0.03); }
    .code-area {
      padding: 66px 46px;
      font-family: "JetBrains Mono", monospace;
      font-size: 22.5px;
      line-height: 1.82;
      color: #d9e2f2;
      position: relative;
      flex: 1;
    }
    .code-line { display: flex; align-items: baseline; padding: 0 12px; border-radius: 8px; }
    .code-text { white-space: pre; }
    .ln { width: 48px; color: rgba(196,205,222,0.28); user-select: none; flex-shrink: 0; text-align: right; padding-right: 22px; font-size: 19px; }
    .kw { color: #82b8ff; }
    .fn { color: #ffd484; }
    .ty { color: #7ee3b6; }
    .num { color: #ffab8c; }
    .cm { color: #67748b; font-style: italic; }
    .bug-squiggle {
      text-decoration: underline wavy #ff6b72;
      text-decoration-thickness: 2px;
      text-underline-offset: 6px;
    }
    .bug-line { position: relative; }
    .bug-pill {
      display: inline-flex;
      align-items: center;
      gap: 9px;
      margin: 34px 0 0 60px;
      padding: 10px 18px;
      border-radius: 12px;
      background: rgba(255, 107, 114, 0.12);
      border: 1px solid rgba(255, 123, 130, 0.30);
      color: #ffb8bc;
      font-family: "JetBrains Mono", monospace;
      font-size: 15.5px;
    }
    .status-bar {
      height: 36px; border-top: 1px solid rgba(255,255,255,0.07); background: rgba(255,255,255,0.02);
      display: flex; align-items: center; justify-content: space-between; padding: 0 22px;
      font-family: "JetBrains Mono", monospace; font-size: 12.5px; color: rgba(196,205,222,0.5);
    }
    #expobotFrame { left: 1126px; top: 274px; width: 526px; height: 390px; }
  </style></head><body>
    <div class="ambient-bg"></div>
    <div class="app-window">
      <div class="titlebar">
        <div class="dots"><span class="dot dot-r"></span><span class="dot dot-y"></span><span class="dot dot-g"></span></div>
        <div class="address-bar">checkout.ts — expobot-store</div>
        <div style="width:57px"></div>
      </div>
      <div class="ide-layout">
        <aside class="ide-sidebar">
          <div class="side-title">Explorer</div>
          <div class="tree-row"><span class="ts-badge">TS</span><span>cart.ts</span></div>
          <div class="tree-row active"><span class="ts-badge">TS</span><span>checkout.ts</span></div>
          <div class="tree-row"><span class="ts-badge">TS</span><span>pricing.ts</span></div>
          <div class="tree-row"><span class="ts-badge">TS</span><span>discounts.ts</span></div>
          <div class="tree-row" style="margin-top:16px; opacity:0.65;"><span>package.json</span></div>
          <div class="tree-row" style="opacity:0.65;"><span>tsconfig.json</span></div>
        </aside>
        <div class="ide-main">
          <div class="ide-tabs">
            <div class="ide-tab">cart.ts</div>
            <div class="ide-tab active"><span class="ts-badge">TS</span>checkout.ts</div>
            <div class="ide-tab">pricing.ts</div>
          </div>
          <div class="code-area">
            <div class="code-line"><span class="ln">1</span><span class="code-text"><span class="kw">export function</span> <span class="fn">getCheapestThree</span>(prices: <span class="ty">number</span>[]) {</span></div>
            <div class="code-line"><span class="ln">2</span><span class="code-text">  <span class="cm">// Bug: [100, 20, 10] -&gt; [10, 100, 20]</span></span></div>
            <div class="code-line bug-line"><span class="ln">3</span><span class="code-text">  <span class="sel-wipe" id="bugTarget"><span class="kw">return</span> prices.<span class="bug-squiggle"><span class="fn">sort</span>()</span>.<span class="fn">slice</span>(<span class="num">0</span>, <span class="num">3</span>);</span></span></div>
            <div class="code-line"><span class="ln">4</span><span class="code-text">}</span></div>
            <div class="code-line"><span class="ln">5</span><span class="code-text"> </span></div>
            <div class="code-line"><span class="ln">6</span><span class="code-text"><span class="kw">export function</span> <span class="fn">formatTotal</span>(items: <span class="ty">number</span>[]) {</span></div>
            <div class="code-line"><span class="ln">7</span><span class="code-text">  <span class="kw">const</span> sum = items.<span class="fn">reduce</span>((a, b) =&gt; a + b, <span class="num">0</span>);</span></div>
            <div class="code-line"><span class="ln">8</span><span class="code-text">  <span class="kw">return</span> <span class="num">\`$\${sum.toFixed(2)}\`</span>;</span></div>
            <div class="code-line"><span class="ln">9</span><span class="code-text">}</span></div>
            <div class="bug-pill">● Output mismatch: [100, 20, 10] → got [10, 100, 20]</div>
          </div>
          <div class="status-bar">
            <span>main  ·  TypeScript 5.7  ·  UTF-8</span>
            <span>Ln 3, Col 34  ·  Alt+Shift+E: Explain with Expobot</span>
          </div>
        </div>
      </div>
    </div>
    <iframe id="expobotFrame" class="expobot-float" allowtransparency="true" src="/src/renderer/index.html"></iframe>
    <script>${cursorRuntimeScript()}</script>
  </body></html>`;
}

function glassModesStageHtml() {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><title>Glass Modes Stage</title><style>
    ${stageCommonCss()}
    body {
      background:
        radial-gradient(840px 560px at 32% 24%, rgba(90, 169, 255, 0.24), transparent 62%),
        radial-gradient(720px 480px at 72% 76%, rgba(110, 162, 232, 0.16), transparent 62%),
        linear-gradient(155deg, #0e131d 0%, #090c12 100%);
    }
    .grid-backdrop {
      position: fixed; inset: 0;
      background-image:
        linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px),
        linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px);
      background-size: 64px 64px;
      mask-image: radial-gradient(circle at 50% 50%, black 35%, transparent 82%);
      pointer-events: none;
    }
    #expobotFrame {
      left: 50%;
      top: 50%;
      width: 560px;
      height: 556px;
      clip-path: inset(10px round 22px);
      transform: translate(-50%, -50%) scale(1.12);
      transform-origin: center center;
    }
    #expobotFrame.is-open {
      opacity: 1;
      transform: translate(-50%, -50%) scale(1.12);
    }
  </style></head><body>
    <div class="grid-backdrop"></div>
    <iframe id="expobotFrame" class="expobot-float is-open" allowtransparency="true" src="/src/renderer/index.html"></iframe>
    <script>window.__MAX_EXPOBOT_H__ = 556; ${cursorRuntimeScript()}</script>
  </body></html>`;
}

function startStaticServer(liveCache) {
  const bridgeScript = buildBridgeScript(liveCache);
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];

      if (urlPath === '/stage/docs') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(docsStageHtml());
        return;
      }
      if (urlPath === '/stage/code-bug') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(codeBugStageHtml());
        return;
      }
      if (urlPath === '/stage/glass-modes') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(glassModesStageHtml());
        return;
      }
      if (urlPath === '/src/renderer/bridge.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end(bridgeScript);
        return;
      }

      const rel = urlPath.replace(/^\/+/, '');
      const full = path.resolve(ROOT, rel);
      if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      if (urlPath === '/src/renderer/index.html') {
        const html = fs.readFileSync(full, 'utf8')
          .replace('<script src="app.js"></script>', '<script src="bridge.js"></script>\n  <script src="app.js"></script>');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }

      const ext = path.extname(full).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(full).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function probeDuration(file) {
  const out = execFileSync('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file,
  ], { encoding: 'utf8' }).trim();
  return Number(out) || 0;
}

function transcodeNvenc60(rawWebm, outMp4, leadInSec) {
  try {
    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-ss', Math.max(0, leadInSec).toFixed(3),
      '-i', rawWebm,
      '-vf', 'fps=60',
      '-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', '-cq', '16', '-b:v', '0',
      '-g', '15', '-pix_fmt', 'yuv420p', '-an',
      outMp4,
    ], { stdio: 'inherit' });
    return 'h264_nvenc';
  } catch (err) {
    console.warn(`[capture] NVENC failed (${err.message}), falling back to libx264`);
    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-ss', Math.max(0, leadInSec).toFixed(3),
      '-i', rawWebm,
      '-vf', 'fps=60',
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '16',
      '-g', '15', '-pix_fmt', 'yuv420p', '-an',
      outMp4,
    ], { stdio: 'inherit' });
    return 'libx264';
  }
}

function extractFrame(mp4, sec, outPng) {
  execFileSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-ss', Math.max(0, sec).toFixed(3),
    '-i', mp4, '-frames:v', '1', outPng,
  ], { stdio: 'inherit' });
}

async function waitForEvent(page, eventName, timeoutMs = 8000) {
  await page.waitForFunction(
    (name) => Boolean(window.__LAST_FRAME_EVENT__ && window.__LAST_FRAME_EVENT__[name]),
    eventName,
    { timeout: timeoutMs },
  ).catch(() => {});
}

async function recordStage(browser, baseUrl, route, name, choreograph) {
  const stageDir = path.join(RAW_DIR, name);
  fs.rmSync(stageDir, { recursive: true, force: true });
  fs.mkdirSync(stageDir, { recursive: true });

  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    recordVideo: { dir: stageDir, size: { width: 1920, height: 1080 } },
    colorScheme: 'dark',
  });
  const page = await context.newPage();
  await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
  // Wait for iframe renderer to boot completely
  await page.waitForTimeout(450);
  const recStartInfo = await page.evaluate(() => {
    window.__REC_T0__ = performance.now();
    window.__EVENTS__ = [];
    window.__LAST_FRAME_EVENT__ = {};
    window.__mark__('recStart');
    return Date.now();
  });

  await choreograph(page);
  const totalSec = await page.evaluate(() => (performance.now() - window.__REC_T0__) / 1000);
  const events = await page.evaluate(() => window.__EVENTS__);

  const videoObj = page.video();
  await context.close();
  const rawWebm = await videoObj.path();
  const rawDur = probeDuration(rawWebm);
  const leadInSec = Math.max(0, rawDur - totalSec);
  const outMp4 = path.join(CLIPS_DIR, `${name}.mp4`);
  const encoder = transcodeNvenc60(rawWebm, outMp4, leadInSec);
  const mp4Dur = probeDuration(outMp4);

  const eventMap = {};
  for (const e of events) {
    eventMap[e.name] = Number((e.t / 1000).toFixed(3));
  }
  console.log(`[capture] ${name}: raw=${rawDur.toFixed(2)}s leadIn=${leadInSec.toFixed(2)}s out=${mp4Dur.toFixed(2)}s enc=${encoder} events=${JSON.stringify(eventMap)}`);
  return { name, outMp4, totalSec: Number(mp4Dur.toFixed(3)), recStartMs: recStartInfo, events: eventMap, encoder };
}

async function main() {
  const cachePath = path.join(BUILD_DIR, 'live-cache.json');
  let liveCache;
  if (fs.existsSync(cachePath)) {
    liveCache = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    console.log(`[capture] Reusing cached live responses: docs=${liveCache.docs.source}, codeBug=${liveCache.codeBug.source}, shot=${liveCache.screenshot.source}`);
  } else {
    const cfg = loadExpobotConfigSafe();
    console.log(`[capture] Expobot config: provider=${cfg?.provider || 'none'}, hasApiKey=${Boolean(cfg?.apiKey)}`);
    console.log('[capture] Fetching real Expobot explanations via GeminiExplainer...');
    const [docsRes, codeRes, shotRes] = await Promise.all([
      generateLiveResponse(cfg, DOCS_SCENE.selectedText, DOCS_SCENE.style, DOCS_SCENE.fallbackExplanation),
      generateLiveResponse(cfg, CODE_BUG_SCENE.selectedText, CODE_BUG_SCENE.style, CODE_BUG_SCENE.fallbackExplanation),
      generateLiveResponse(cfg, SCREENSHOT_SCENE.prompt, SCREENSHOT_SCENE.style, SCREENSHOT_SCENE.fallbackExplanation),
    ]);
    console.log(`[capture] docs=${docsRes.source} (${docsRes.elapsedMs}ms), codeBug=${codeRes.source} (${codeRes.elapsedMs}ms), shot=${shotRes.source} (${shotRes.elapsedMs}ms)`);
    liveCache = { docs: docsRes, codeBug: codeRes, screenshot: shotRes };
    fs.writeFileSync(cachePath, JSON.stringify(liveCache, null, 2));
  }
  const docsRes = liveCache.docs;
  const codeRes = liveCache.codeBug;
  const shotRes = liveCache.screenshot;
  const screenshotDataUrl = makeErrorScreenshotDataUrl();
  const { server, baseUrl } = await startStaticServer(liveCache);

  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=egl',
      '--enable-webgl',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--no-sandbox',
    ],
    env: {
      ...process.env,
      __NV_PRIME_RENDER_OFFLOAD: '1',
      __GLX_VENDOR_LIBRARY_NAME: 'nvidia',
      __EGL_VENDOR_LIBRARY_FILENAMES: '/usr/share/glvnd/egl_vendor.d/10_nvidia.json',
    },
  });

  try {
    // Stage A: Docs Highlight -> Alt+Shift+E -> Real Expobot Glass Card
    const docsMeta = await recordStage(browser, baseUrl, '/stage/docs', 'docs-live', async (page) => {
      await page.evaluate(() => window.__moveCursor__(470, 560, 220));
      const box = await page.locator('#targetSpan').boundingBox();
      await page.waitForTimeout(180);
      await page.evaluate(({ x, y }) => window.__moveCursor__(x, y, 320), {
        x: box.x + 12,
        y: box.y + 18,
      });
      await page.evaluate(() => window.__mark__('highlightStart'));
      // Smooth selection drag wipe
      await page.evaluate(async ({ endX, endY }) => {
        const el = document.getElementById('targetSpan');
        const x0 = window.__cursorX__, y0 = window.__cursorY__;
        const dur = 520;
        await new Promise((resolve) => {
          const t0 = performance.now();
          const tick = (now) => {
            const p = Math.min(1, (now - t0) / dur);
            const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
            el.style.setProperty('--sel-pct', `${(e * 100).toFixed(1)}%`);
            const cx = x0 + (endX - x0) * e;
            const cy = y0 + (endY - y0) * e;
            window.__ensureCursor__().style.transform = `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px)`;
            if (p < 1) requestAnimationFrame(tick);
            else resolve();
          };
          requestAnimationFrame(tick);
        });
        window.__cursorX__ = endX;
        window.__cursorY__ = endY;
      }, { endX: box.x + Math.min(box.width, 520), endY: box.y + box.height - 10 });

      await page.waitForTimeout(160);
      await page.evaluate((text) => {
        window.__mark__('shortcutPress');
        const frame = document.getElementById('expobotFrame');
        frame.classList.add('is-open');
        window.__mark__('cardVisible');
        window.__sendCmd__('triggerSelection', { text, style: 'concise', cacheKey: 'docs', tokenIntervalMs: 36 });
      }, DOCS_SCENE.selectedText);

      await waitForEvent(page, 'stream-done', 6000);
      await page.waitForTimeout(950);
    });

    // Stage B: Code Bug Highlight -> Alt+Shift+E -> Real Expobot Fix -> Copy Checkmark
    const codeMeta = await recordStage(browser, baseUrl, '/stage/code-bug', 'code-bug-live', async (page) => {
      await page.evaluate(() => window.__moveCursor__(460, 480, 180));
      const box = await page.locator('#bugTarget').boundingBox();
      await page.waitForTimeout(160);
      await page.evaluate(({ x, y }) => window.__moveCursor__(x, y, 280), {
        x: box.x + 8,
        y: box.y + box.height / 2,
      });
      await page.evaluate(() => window.__mark__('highlightStart'));
      await page.evaluate(async ({ endX, endY }) => {
        const el = document.getElementById('bugTarget');
        const x0 = window.__cursorX__, y0 = window.__cursorY__;
        const dur = 540;
        await new Promise((resolve) => {
          const t0 = performance.now();
          const tick = (now) => {
            const p = Math.min(1, (now - t0) / dur);
            const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
            el.style.setProperty('--sel-pct', `${(e * 100).toFixed(1)}%`);
            const cx = x0 + (endX - x0) * e;
            const cy = y0 + (endY - y0) * e;
            window.__ensureCursor__().style.transform = `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px)`;
            if (p < 1) requestAnimationFrame(tick);
            else resolve();
          };
          requestAnimationFrame(tick);
        });
        window.__cursorX__ = endX;
        window.__cursorY__ = endY;
      }, { endX: box.x + box.width - 8, endY: box.y + box.height / 2 });

      await page.waitForTimeout(140);
      await page.evaluate((text) => {
        window.__mark__('shortcutPress');
        const frame = document.getElementById('expobotFrame');
        frame.classList.add('is-open');
        window.__mark__('cardVisible');
        window.__sendCmd__('triggerSelection', { text, style: 'code', cacheKey: 'codeBug', tokenIntervalMs: 32 });
      }, CODE_BUG_SCENE.selectedText);

      await waitForEvent(page, 'stream-done', 7000);
      await page.waitForTimeout(480);

      // Glide to real Expobot #copyBtn inside iframe and click it
      const frameBox = await page.locator('#expobotFrame').boundingBox();
      const copyBtnBox = await page.evaluate(() => {
        const frame = document.getElementById('expobotFrame');
        const btn = frame && frame.contentDocument ? frame.contentDocument.getElementById('copyBtn') : null;
        if (!btn) return null;
        const r = btn.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      });
      if (copyBtnBox && frameBox) {
        const tx = frameBox.x + copyBtnBox.x + copyBtnBox.width / 2;
        const ty = frameBox.y + copyBtnBox.y + copyBtnBox.height / 2;
        await page.evaluate(({ x, y }) => window.__moveCursor__(x, y, 280), { x: tx, y: ty });
        await page.evaluate(({ x, y }) => {
          window.__spawnRipple__(x, y);
          window.__mark__('copyClick');
          window.__sendCmd__('clickCopy');
        }, { x: tx, y: ty });
      }
      await page.waitForTimeout(750);
    });

    // Stage C: Screenshot explain (Dark) -> Light Frosted Pearl Glass -> Ollama Settings
    const glassMeta = await recordStage(browser, baseUrl, '/stage/glass-modes', 'glass-modes-live', async (page) => {
      await page.evaluate(({ dataUrl, prompt }) => {
        window.__sendCmd__('setTheme', 'dark');
        window.__mark__('screenshotStart');
        window.__sendCmd__('triggerSelection', {
          text: prompt,
          style: 'concise',
          cacheKey: 'screenshot',
          tokenIntervalMs: 16,
          image: { name: 'console-error.png', mimeType: 'image/svg+xml', dataUrl },
        });
      }, { dataUrl: screenshotDataUrl, prompt: SCREENSHOT_SCENE.prompt });

      await waitForEvent(page, 'stream-done', 6000);
      await page.waitForTimeout(820);
      await page.evaluate(() => {
        window.__mark__('lightTheme');
        window.__sendCmd__('setTheme', 'light');
      });
      await page.waitForTimeout(900);
      await page.evaluate(() => {
        window.__mark__('settingsDark');
        window.__sendCmd__('setTheme', 'dark');
        window.__sendCmd__('openSettings');
      });
      await page.waitForTimeout(550);
      await page.evaluate(() => {
        window.__mark__('ollamaTab');
        window.__sendCmd__('clickProvider', 'ollama');
      });
      await page.waitForTimeout(850);
    });

    const timeline = {
      generatedAt: new Date().toISOString(),
      sources: {
        docs: docsRes.source,
        codeBug: codeRes.source,
        screenshot: shotRes.source,
      },
      docs: docsMeta,
      codeBug: codeMeta,
      glassModes: glassMeta,
    };
    const timelinePath = path.join(BUILD_DIR, 'timeline.json');
    fs.writeFileSync(timelinePath, JSON.stringify(timeline, null, 2));
    console.log(`[capture] Wrote ${timelinePath}`);

    // Also shift doc card & bug editor left slightly so nothing touches the floating Expobot card
    extractFrame(docsMeta.outMp4, Math.min(docsMeta.totalSec - 0.15, (docsMeta.events['stream-done'] || 2.1)), path.join(GATE1_DIR, 'docs-done.png'));
    extractFrame(codeMeta.outMp4, Math.min(codeMeta.totalSec - 0.15, (codeMeta.events['stream-done'] || 2.4)), path.join(GATE1_DIR, 'code-bug-done.png'));
    extractFrame(codeMeta.outMp4, Math.min(codeMeta.totalSec - 0.1, (codeMeta.events.copyClick || codeMeta.totalSec - 0.3) + 0.18), path.join(GATE1_DIR, 'code-bug-copy.png'));
    extractFrame(glassMeta.outMp4, Math.max(0.25, (glassMeta.events['stream-done'] || 0.3) + 0.25), path.join(GATE1_DIR, 'glass-screenshot.png'));
    extractFrame(glassMeta.outMp4, Math.min(glassMeta.totalSec - 0.2, (glassMeta.events.lightTheme || 1.2) + 0.40), path.join(GATE1_DIR, 'glass-light.png'));
    extractFrame(glassMeta.outMp4, Math.min(glassMeta.totalSec - 0.15, (glassMeta.events.ollamaTab || 2.2) + 0.35), path.join(GATE1_DIR, 'glass-ollama.png'));
    console.log(`[capture] Gate 1 PNGs written to ${GATE1_DIR}`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
