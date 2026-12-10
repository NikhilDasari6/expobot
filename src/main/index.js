'use strict';

const fs = require('fs');
const net = require('net');
const path = require('path');
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  clipboard,
  globalShortcut,
  ipcMain,
  nativeImage,
  screen,
} = require('electron');

const {
  loadConfig,
  saveConfig,
  getEffectiveApiKey,
  maskApiKey,
} = require('./config');
const { createPlatformAdapter } = require('./platform');
const { GeminiExplainer, AVAILABLE_MODELS } = require('./gemini');

// Avoid Nouveau VA-API errors and GPU compositing stalls on Linux transparent overlays
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('disable-features', 'VaapiVideoDecoder,VaapiVideoEncoder,VaapiVideoDecodeLinuxGL');
  if (!process.argv.includes('--enable-gpu')) {
    app.disableHardwareAcceleration();
  }
}

const SOCKET_PATH = '/tmp/ai-explainer.sock';
const WINDOW_WIDTH = 380;
const INITIAL_WINDOW_HEIGHT = 260;
const MIN_WINDOW_HEIGHT = 180;
const MAX_WINDOW_HEIGHT = 560;
const MAX_SELECTION_CHARS = 4000;
const BLUR_GRACE_MS = 450;

let mainWindow = null;
let windowReadyPromise = null;
let tray = null;
let socketServer = null;
let platform = null;
let gemini = null;
let currentConfig = null;
let registeredShortcut = null;
let isPinned = false;
let isQuitting = false;
let lastShownAt = 0;
let activeStreamId = 0;

function createTrayIcon() {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist <= 7.2) {
        // Simple 4-point sparkle in the center
        const isSparkle =
          (Math.abs(dx) <= 0.8 && Math.abs(dy) <= 4.0) ||
          (Math.abs(dy) <= 0.8 && Math.abs(dx) <= 4.0) ||
          (Math.abs(dx) <= 1.6 && Math.abs(dy) <= 1.6);

        if (isSparkle) {
          // White (BGRA)
          buf[idx] = 255;
          buf[idx + 1] = 255;
          buf[idx + 2] = 255;
          buf[idx + 3] = 255;
        } else {
          // Indigo/violet badge (#6C5CE7 in BGRA)
          buf[idx] = 231;
          buf[idx + 1] = 92;
          buf[idx + 2] = 108;
          buf[idx + 3] = 255;
        }
      } else {
        buf[idx] = 0;
        buf[idx + 1] = 0;
        buf[idx + 2] = 0;
        buf[idx + 3] = 0;
      }
    }
  }

  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

function sendToRenderer(channel, payload) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  mainWindow.webContents.send(channel, payload);
}

function createOverlayWindow() {
  const win = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: INITIAL_WINDOW_HEIGHT,
    minWidth: WINDOW_WIDTH,
    maxWidth: WINDOW_WIDTH,
    minHeight: MIN_WINDOW_HEIGHT,
    maxHeight: MAX_WINDOW_HEIGHT,
    frame: false,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: true,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  platform.configureOverlayWindow(win);

  windowReadyPromise = new Promise((resolve) => {
    win.webContents.once('did-finish-load', () => resolve());
  });

  win.loadFile(path.join(__dirname, '../renderer/index.html'));

  win.on('blur', () => {
    if (isPinned) {
      return;
    }
    if (Date.now() - lastShownAt < BLUR_GRACE_MS) {
      return;
    }
    hideOverlay();
  });

  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      hideOverlay();
    }
  });

  mainWindow = win;
  return win;
}

async function ensureWindowReady() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createOverlayWindow();
  }
  if (windowReadyPromise && mainWindow.webContents.isLoading()) {
    await windowReadyPromise;
  }
}

function positionWindowNearCursor() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  const cursor = platform.getCursorPosition();
  const display = screen.getDisplayNearestPoint({ x: cursor.x, y: cursor.y });
  const { x: waX, y: waY, width: waW, height: waH } = display.workArea;
  const [winW, winH] = mainWindow.getSize();
  const margin = 12;

  let targetX;
  let targetY;

  if (cursor.synthetic) {
    targetX = Math.round(waX + (waW - winW) / 2);
    targetY = Math.round(waY + Math.min(waH * 0.22, Math.max(margin, waH - winH - margin)));
  } else {
    targetX = cursor.x + 12;
    targetY = cursor.y + 18;
  }

  const maxX = Math.max(waX + margin, waX + waW - winW - margin);
  const maxY = Math.max(waY + margin, waY + waH - winH - margin);

  targetX = Math.min(Math.max(targetX, waX + margin), maxX);
  targetY = Math.min(Math.max(targetY, waY + margin), maxY);

  mainWindow.setPosition(Math.round(targetX), Math.round(targetY), false);
}

async function showOverlay(opts = {}) {
  await ensureWindowReady();
  positionWindowNearCursor();
  platform.configureOverlayWindow(mainWindow);
  lastShownAt = Date.now();
  mainWindow.show();
  mainWindow.focus();
  sendToRenderer('explainer:window-shown', {
    openSettings: Boolean(opts && opts.openSettings),
  });
}

function hideOverlay() {
  if (gemini) {
    try {
      gemini.abort();
    } catch (_) {
      // Ignore abort errors.
    }
  }
  activeStreamId += 1;
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
    mainWindow.hide();
  }
}

function makeStreamCallbacks(streamId) {
  let accumulated = '';

  return {
    onChunk(arg1, arg2) {
      if (streamId !== activeStreamId) {
        return;
      }
      let delta = '';
      let fullText = '';
      if (arg1 && typeof arg1 === 'object') {
        delta = typeof arg1.delta === 'string' ? arg1.delta : '';
        fullText = typeof arg1.fullText === 'string' ? arg1.fullText : accumulated + delta;
      } else {
        delta = typeof arg1 === 'string' ? arg1 : '';
        fullText = typeof arg2 === 'string' ? arg2 : accumulated + delta;
      }
      accumulated = fullText;
      sendToRenderer('explainer:stream-chunk', { delta, fullText });
    },
    onDone(arg) {
      if (streamId !== activeStreamId) {
        return;
      }
      const fullText =
        arg && typeof arg === 'object' && typeof arg.fullText === 'string'
          ? arg.fullText
          : typeof arg === 'string'
            ? arg
            : accumulated;
      sendToRenderer('explainer:stream-done', { fullText });
    },
    onError(err) {
      if (streamId !== activeStreamId) {
        return;
      }
      const message =
        typeof err === 'string'
          ? err
          : err && typeof err.message === 'string'
            ? err.message
            : 'An unexpected error occurred while contacting Gemini.';
      const payload = { message };
      if (err && typeof err === 'object' && err.code) {
        payload.code = String(err.code);
      }
      sendToRenderer('explainer:stream-error', payload);
    },
  };
}

function startExplanationFlow(text) {
  const apiKey = getEffectiveApiKey(currentConfig);
  if (!apiKey) {
    sendToRenderer('explainer:stream-error', {
      message: 'Gemini API key is not set. Open Settings to configure it.',
      code: 'MISSING_API_KEY',
    });
    return false;
  }

  try {
    gemini.abort();
  } catch (_) {
    // Ignore abort errors.
  }

  activeStreamId += 1;
  const streamId = activeStreamId;

  sendToRenderer('explainer:stream-start', { mode: 'explain' });

  Promise.resolve(
    gemini.startExplanation(text, makeStreamCallbacks(streamId))
  ).catch((err) => {
    if (streamId === activeStreamId) {
      sendToRenderer('explainer:stream-error', {
        message: err && err.message ? err.message : 'Failed to start explanation.',
        code: err && err.code ? String(err.code) : undefined,
      });
    }
  });

  return true;
}

function startFollowUpFlow(prompt) {
  const apiKey = getEffectiveApiKey(currentConfig);
  if (!apiKey) {
    sendToRenderer('explainer:stream-error', {
      message: 'Gemini API key is not set. Open Settings to configure it.',
      code: 'MISSING_API_KEY',
    });
    return false;
  }

  try {
    gemini.abort();
  } catch (_) {
    // Ignore abort errors.
  }

  activeStreamId += 1;
  const streamId = activeStreamId;

  sendToRenderer('explainer:stream-start', { mode: 'followup', prompt });

  Promise.resolve(
    gemini.askFollowUp(prompt, makeStreamCallbacks(streamId))
  ).catch((err) => {
    if (streamId === activeStreamId) {
      sendToRenderer('explainer:stream-error', {
        message: err && err.message ? err.message : 'Failed to ask follow-up.',
        code: err && err.code ? String(err.code) : undefined,
      });
    }
  });

  return true;
}

async function triggerExplainSelection() {
  const rawText = await platform.getSelectedText();
  const charCount = rawText.length;
  const truncated = charCount > MAX_SELECTION_CHARS;
  const text = truncated ? rawText.slice(0, MAX_SELECTION_CHARS) : rawText;
  const hasApiKey = Boolean(getEffectiveApiKey(currentConfig));

  await showOverlay();

  sendToRenderer('explainer:new-selection', {
    text,
    truncated,
    charCount,
    needsApiKey: !hasApiKey,
  });

  if (text && hasApiKey) {
    startExplanationFlow(text);
  }
}

function registerTriggerShortcut(accelerator) {
  if (registeredShortcut) {
    try {
      globalShortcut.unregister(registeredShortcut);
    } catch (_) {
      // Ignore unregister errors.
    }
    registeredShortcut = null;
  }

  if (!accelerator || typeof accelerator !== 'string') {
    return { ok: false, error: 'Shortcut cannot be empty.' };
  }

  try {
    const ok = globalShortcut.register(accelerator, () => {
      triggerExplainSelection().catch((err) => {
        console.error('[shortcut] Trigger failed:', err);
      });
    });

    if (ok) {
      registeredShortcut = accelerator;
      return { ok: true };
    }

    console.warn(
      `[shortcut] Could not register global shortcut "${accelerator}". ` +
        'On Wayland, configure a native GNOME custom shortcut pointing to bin/trigger.sh.'
    );
    return { ok: false };
  } catch (err) {
    console.warn(`[shortcut] Invalid shortcut "${accelerator}":`, err.message);
    return { ok: false, error: err.message };
  }
}

function setupTray() {
  try {
    tray = new Tray(createTrayIcon());
    tray.setToolTip('AI Text Explainer');
  } catch (err) {
    console.warn('[ai-explainer] Tray unavailable:', err.message);
    return;
  }

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Explain Selection',
      click: () => {
        triggerExplainSelection().catch((err) => {
          console.error('[tray] Trigger failed:', err);
        });
      },
    },
    {
      label: 'Show Overlay',
      click: () => {
        showOverlay().catch((err) => {
          console.error('[tray] Show failed:', err);
        });
      },
    },
    {
      label: 'Settings',
      click: () => {
        showOverlay({ openSettings: true }).catch((err) => {
          console.error('[tray] Settings failed:', err);
        });
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('click', () => {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
      hideOverlay();
    } else {
      triggerExplainSelection().catch((err) => {
        console.error('[tray] Click trigger failed:', err);
      });
    }
  });
}

function cleanupSocketFile() {
  try {
    if (fs.existsSync(SOCKET_PATH)) {
      fs.unlinkSync(SOCKET_PATH);
    }
  } catch (_) {
    // Ignore cleanup errors.
  }
}

function startSocketServer() {
  cleanupSocketFile();

  socketServer = net.createServer((socket) => {
    let data = '';
    let handled = false;

    const handleCommand = () => {
      if (handled) {
        return;
      }
      handled = true;
      const cmd = data.trim().toLowerCase() || 'trigger';

      if (cmd === 'show') {
        showOverlay().catch((err) => console.error('[socket] show error:', err));
      } else if (cmd === 'toggle') {
        if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
          hideOverlay();
        } else {
          triggerExplainSelection().catch((err) => console.error('[socket] toggle error:', err));
        }
      } else if (cmd === 'quit') {
        isQuitting = true;
        app.quit();
      } else {
        triggerExplainSelection().catch((err) => console.error('[socket] trigger error:', err));
      }

      try {
        socket.end('OK\n');
      } catch (_) {
        // Ignore write-after-end errors.
      }
    };

    socket.setEncoding('utf8');
    socket.setTimeout(150, handleCommand);
    socket.on('data', (chunk) => {
      data += chunk;
      if (data.includes('\n') || data.length >= 64) {
        handleCommand();
      }
    });
    socket.on('end', handleCommand);
    socket.on('error', () => {});
  });

  socketServer.on('error', (err) => {
    console.error('[socket] Server error:', err.message);
  });

  socketServer.listen(SOCKET_PATH, () => {
    try {
      fs.chmodSync(SOCKET_PATH, 0o600);
    } catch (_) {
      // Ignore chmod errors.
    }
  });
}

function registerIpcHandlers() {
  ipcMain.handle('explainer:get-settings', () => {
    const effectiveKey = getEffectiveApiKey(currentConfig);
    return {
      apiKeyMasked: maskApiKey(effectiveKey),
      hasApiKey: Boolean(effectiveKey),
      model: currentConfig.model,
      models: Array.isArray(AVAILABLE_MODELS) ? AVAILABLE_MODELS : [currentConfig.model],
      shortcut: currentConfig.shortcut,
      isWayland: Boolean(platform && platform.isWayland),
    };
  });

  ipcMain.handle('explainer:save-settings', (_event, payload) => {
    try {
      const next = saveConfig(payload || {});
      currentConfig = next;

      if (payload && typeof payload.shortcut === 'string' && payload.shortcut.trim()) {
        const res = registerTriggerShortcut(next.shortcut);
        if (res.error) {
          return { ok: false, error: `Invalid shortcut: ${res.error}` };
        }
      }

      if (gemini) {
        gemini.updateConfig({
          apiKey: getEffectiveApiKey(currentConfig),
          model: currentConfig.model,
        });
      }

      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Failed to save settings.' };
    }
  });

  ipcMain.handle('explainer:ask-followup', (_event, prompt) => {
    const cleaned = typeof prompt === 'string' ? prompt.trim() : '';
    if (!cleaned) {
      return { ok: false };
    }
    const ok = startFollowUpFlow(cleaned);
    return { ok };
  });

  ipcMain.handle('explainer:explain-text', (_event, text) => {
    const raw = typeof text === 'string' ? text.trim() : '';
    if (!raw) {
      return { ok: false };
    }
    const truncated = raw.length > MAX_SELECTION_CHARS;
    const clipped = truncated ? raw.slice(0, MAX_SELECTION_CHARS) : raw;
    const hasApiKey = Boolean(getEffectiveApiKey(currentConfig));

    sendToRenderer('explainer:new-selection', {
      text: clipped,
      truncated,
      charCount: raw.length,
      needsApiKey: !hasApiKey,
    });

    if (!hasApiKey) {
      return { ok: false };
    }

    const ok = startExplanationFlow(clipped);
    return { ok };
  });

  ipcMain.handle('explainer:abort-stream', () => {
    activeStreamId += 1;
    if (gemini) {
      try {
        gemini.abort();
      } catch (_) {
        // Ignore abort errors.
      }
    }
    return { ok: true };
  });

  ipcMain.handle('explainer:set-pinned', (_event, pinned) => {
    isPinned = Boolean(pinned);
    sendToRenderer('explainer:pin-changed', { pinned: isPinned });
    return { pinned: isPinned };
  });

  ipcMain.handle('explainer:copy-text', (_event, text) => {
    clipboard.writeText(typeof text === 'string' ? text : String(text || ''));
    return { ok: true };
  });

  ipcMain.handle('explainer:hide-window', () => {
    hideOverlay();
    return { ok: true };
  });

  ipcMain.handle('explainer:resize-window', (_event, height) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { ok: false };
    }
    const numeric = Number(height);
    if (!Number.isFinite(numeric)) {
      return { ok: false };
    }
    const clamped = Math.min(MAX_WINDOW_HEIGHT, Math.max(MIN_WINDOW_HEIGHT, Math.round(numeric)));
    mainWindow.setResizable(true);
    mainWindow.setContentSize(WINDOW_WIDTH, clamped, false);
    mainWindow.setResizable(false);

    // Keep window inside display work area after expanding
    const bounds = mainWindow.getBounds();
    const display = screen.getDisplayMatching(bounds);
    const { y: waY, height: waH } = display.workArea;
    const margin = 12;
    const maxY = waY + waH - clamped - margin;
    if (bounds.y > maxY) {
      mainWindow.setPosition(bounds.x, Math.max(waY + margin, Math.round(maxY)), false);
    }

    return { ok: true };
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    triggerExplainSelection().catch((err) => {
      console.error('[single-instance] Trigger failed:', err);
    });
  });

  app.whenReady()
    .then(async () => {
      console.log('[ai-explainer] Starting...');
      platform = createPlatformAdapter();
      currentConfig = loadConfig();
      gemini = new GeminiExplainer({
        apiKey: getEffectiveApiKey(currentConfig),
        model: currentConfig.model,
      });

      createOverlayWindow();
      setupTray();
      registerIpcHandlers();
      registerTriggerShortcut(currentConfig.shortcut);
      startSocketServer();

      const startHidden = process.argv.includes('--hidden');
      console.log('[ai-explainer] Ready!');
      console.log(`[ai-explainer] Socket: ${SOCKET_PATH}`);
      console.log('[ai-explainer] Trigger anytime with: ./bin/trigger.sh (or bind it to a GNOME shortcut)');

      if (!startHidden) {
        await showOverlay({ openSettings: !getEffectiveApiKey(currentConfig) });
      }
    })
    .catch((err) => {
      console.error('[ai-explainer] Startup failed:', err);
    });

  app.on('window-all-closed', (event) => {
    event.preventDefault();
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    if (socketServer) {
      try {
        socketServer.close();
      } catch (_) {
        // Ignore close errors.
      }
      socketServer = null;
    }
    cleanupSocketFile();
  });

  process.on('SIGINT', () => {
    isQuitting = true;
    app.quit();
  });

  process.on('SIGTERM', () => {
    isQuitting = true;
    app.quit();
  });
}
