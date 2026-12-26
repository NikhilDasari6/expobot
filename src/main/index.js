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
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  screen,
  shell,
} = require('electron');

const {
  loadConfig,
  saveConfig,
  getEffectiveApiKey,
  isProviderReady,
  maskApiKey,
} = require('./config');
const { createPlatformAdapter, parseCliTriggerCommand } = require('./platform');
const { isAutoStartEnabled, setAutoStart } = require('./autostart');
const {
  GeminiExplainer,
  AVAILABLE_MODELS,
  EXPLAINER_STYLES,
  MAX_IMAGE_BYTES,
  normalizeImagePayload,
  isLikelyGeminiApiKey,
  testGeminiConnection,
  detectOllamaModels,
} = require('./gemini');

// Configure generic Linux display backend, global shortcut portal, and overlay stability
if (process.platform === 'linux') {
  if (!process.argv.some((arg) => arg.startsWith('--ozone-platform'))) {
    app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
  }
  const existingFeatures = app.commandLine.getSwitchValue('enable-features');
  const featureList = existingFeatures
    ? existingFeatures.split(',').map((f) => f.trim()).filter(Boolean)
    : [];
  if (!featureList.includes('GlobalShortcutsPortal')) {
    featureList.push('GlobalShortcutsPortal');
  }
  app.commandLine.appendSwitch('enable-features', featureList.join(','));
  app.commandLine.appendSwitch(
    'disable-features',
    'VaapiVideoDecoder,VaapiVideoEncoder,VaapiVideoDecodeLinuxGL'
  );
  if (!process.argv.includes('--enable-gpu')) {
    app.disableHardwareAcceleration();
  }
}

const IS_DEBUG = process.env.EXPOBOT_DEBUG === '1';

function debugLog(...args) {
  if (IS_DEBUG) console.log(...args);
}

function debugWarn(...args) {
  if (IS_DEBUG) console.warn(...args);
}

function debugError(...args) {
  if (IS_DEBUG) console.error(...args);
}

const APP_ICON_PATH = path.join(__dirname, '../../assets/icon.png');
const SOCKET_PATH = '/tmp/ai-explainer.sock';
const WINDOW_WIDTH = 380;
const INITIAL_WINDOW_HEIGHT = 260;
const MIN_WINDOW_HEIGHT = 180;
const MAX_WINDOW_HEIGHT = 560;
const MAX_SELECTION_CHARS = 4000;
const MAX_IMAGE_DIMENSION = 2048;
const IMAGE_MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
};

const DEFAULT_STYLES = [
  { id: 'concise', label: 'Concise' },
  { id: 'detailed', label: 'Detailed' },
  { id: 'eli5', label: 'Simple (ELI5)' },
  { id: 'code', label: 'Code & Technical' },
];

let mainWindow = null;
let windowReadyPromise = null;
let tray = null;
let socketServer = null;
let platform = null;
let gemini = null;
let currentConfig = null;
let registeredShortcut = null;
let isPinned = true;
let isQuitting = false;
let activeStreamId = 0;

function applyPinnedState(win) {
  if (!win || win.isDestroyed()) {
    return;
  }
  try {
    if (isPinned) {
      win.setAlwaysOnTop(true, process.platform === 'win32' ? 'pop-up-menu' : 'floating');
    } else {
      win.setAlwaysOnTop(false);
    }
  } catch (_) {
    try {
      win.setAlwaysOnTop(Boolean(isPinned));
    } catch (__) {
      // Ignore unsupported always-on-top level.
    }
  }
}

function getExplainerConfig(cfg) {
  return {
    provider: cfg.provider,
    apiKey: getEffectiveApiKey(cfg),
    model: cfg.model,
    ollamaBaseUrl: cfg.ollamaBaseUrl,
    ollamaModel: cfg.ollamaModel,
    style: cfg.style,
  };
}

function createTrayIcon() {
  if (fs.existsSync(APP_ICON_PATH)) {
    try {
      const img = nativeImage.createFromPath(APP_ICON_PATH);
      if (img && !img.isEmpty()) {
        return img.resize({ width: 16, height: 16 });
      }
    } catch (_) {
      // Fall back to procedural bitmap icon below.
    }
  }

  const size = 16;
  const buf = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const inSquircle =
        x >= 1 &&
        x <= 14 &&
        y >= 1 &&
        y <= 14 &&
        !(
          (x === 1 || x === 14) &&
          (y === 1 || y === 14)
        );

      if (!inSquircle) {
        buf[idx] = 0;
        buf[idx + 1] = 0;
        buf[idx + 2] = 0;
        buf[idx + 3] = 0;
        continue;
      }

      const inAccent = x >= 6 && x <= 8 && y === 5;
      const inFrontCard = x >= 5 && x <= 12 && y >= 4 && y <= 10;
      const inBackCard = x >= 3 && x <= 10 && y >= 6 && y <= 12;

      if (inAccent) {
        // Sky blue (#499DFF in BGRA)
        buf[idx] = 255;
        buf[idx + 1] = 157;
        buf[idx + 2] = 73;
        buf[idx + 3] = 255;
      } else if (inFrontCard) {
        // Crisp white (#FFFFFF in BGRA)
        buf[idx] = 255;
        buf[idx + 1] = 255;
        buf[idx + 2] = 255;
        buf[idx + 3] = 255;
      } else if (inBackCard) {
        // Muted slate (#7A828E in BGRA)
        buf[idx] = 142;
        buf[idx + 1] = 130;
        buf[idx + 2] = 122;
        buf[idx + 3] = 255;
      } else {
        // Matte charcoal (#1A1F27 in BGRA)
        buf[idx] = 39;
        buf[idx + 1] = 31;
        buf[idx + 2] = 26;
        buf[idx + 3] = 255;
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
  const windowOptions = {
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
  };

  if (fs.existsSync(APP_ICON_PATH)) {
    windowOptions.icon = APP_ICON_PATH;
  }

  const win = new BrowserWindow(windowOptions);

  platform.configureOverlayWindow(win);

  windowReadyPromise = new Promise((resolve) => {
    win.webContents.once('did-finish-load', () => resolve());
  });

  win.loadFile(path.join(__dirname, '../renderer/index.html'));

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
  applyPinnedState(mainWindow);
  mainWindow.show();
  mainWindow.focus();
  sendToRenderer('explainer:window-shown', {
    openSettings: Boolean(opts && opts.openSettings),
    openWelcome: Boolean(opts && opts.openWelcome),
    pinned: isPinned,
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
            : 'An unexpected error occurred while contacting the AI provider.';
      const payload = { message };
      if (err && typeof err === 'object' && err.code) {
        payload.code = String(err.code);
      }
      sendToRenderer('explainer:stream-error', payload);
    },
  };
}

function emitMissingConfigError() {
  if (currentConfig && currentConfig.provider === 'ollama') {
    sendToRenderer('explainer:stream-error', {
      message: 'Ollama base URL is not configured. Open Settings to configure it.',
      code: 'MISSING_CONFIG',
    });
    return;
  }
  sendToRenderer('explainer:stream-error', {
    message: 'Gemini API key is not set. Open Settings to configure it.',
    code: 'MISSING_API_KEY',
  });
}

function optimizeNormalizedImage(img) {
  try {
    const rawBuf = Buffer.from(img.base64, 'base64');
    const native = nativeImage.createFromBuffer(rawBuf);
    if (!native || native.isEmpty()) {
      return img;
    }
    const { width, height } = native.getSize();
    if (width <= MAX_IMAGE_DIMENSION && height <= MAX_IMAGE_DIMENSION) {
      return img;
    }

    const resizeOpts =
      width >= height
        ? { width: MAX_IMAGE_DIMENSION, quality: 'good' }
        : { height: MAX_IMAGE_DIMENSION, quality: 'good' };
    const resized = native.resize(resizeOpts);
    const outBuf = img.mimeType === 'image/jpeg' ? resized.toJPEG(88) : resized.toPNG();
    const outMime = img.mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png';
    const base64 = outBuf.toString('base64');
    return {
      ...img,
      base64,
      mimeType: outMime,
      dataUrl: `data:${outMime};base64,${base64}`,
      byteLength: outBuf.length,
    };
  } catch (_) {
    return img;
  }
}

function prepareImagePayload(rawImage) {
  const parsed = normalizeImagePayload(rawImage);
  if (!parsed.ok) {
    return parsed;
  }
  return { ok: true, image: optimizeNormalizedImage(parsed.image) };
}

async function openScreenshotDialog() {
  const parentWin = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const result = await dialog.showOpenDialog(parentWin, {
    title: 'Upload Screenshot',
    buttonLabel: 'Explain Screenshot',
    properties: ['openFile'],
    filters: [
      {
        name: 'Images',
        extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'],
      },
    ],
  });

  if (result.canceled || !Array.isArray(result.filePaths) || result.filePaths.length === 0) {
    return { ok: false, canceled: true };
  }

  const filePath = result.filePaths[0];
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      return { ok: false, error: 'Please select a valid image file.' };
    }
    if (stat.size === 0) {
      return { ok: false, error: 'The selected image file is empty.' };
    }
    if (stat.size > MAX_IMAGE_BYTES) {
      return { ok: false, error: 'Screenshot is too large (max 10 MB). Please upload a smaller image.' };
    }

    const ext = path.extname(filePath).toLowerCase();
    const mimeType = IMAGE_MIME_BY_EXT[ext] || 'image/png';
    const buf = fs.readFileSync(filePath);
    const prepared = prepareImagePayload({
      base64: buf.toString('base64'),
      mimeType,
      name: path.basename(filePath) || 'Screenshot',
    });
    if (!prepared.ok) {
      return prepared;
    }

    return {
      ok: true,
      image: {
        dataUrl: prepared.image.dataUrl,
        mimeType: prepared.image.mimeType,
        name: prepared.image.name,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err && err.message ? `Could not read image: ${err.message}` : 'Could not read image file.',
    };
  }
}

function startExplanationFlow(text) {
  if (!isProviderReady(currentConfig)) {
    emitMissingConfigError();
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

function startImageExplanationFlow(image, prompt = '') {
  if (!isProviderReady(currentConfig)) {
    emitMissingConfigError();
    return false;
  }

  try {
    gemini.abort();
  } catch (_) {
    // Ignore abort errors.
  }

  activeStreamId += 1;
  const streamId = activeStreamId;

  sendToRenderer('explainer:stream-start', {
    mode: 'explain',
    prompt: prompt || undefined,
    image: { dataUrl: image.dataUrl, name: image.name },
  });

  Promise.resolve(
    gemini.startImageExplanation(image, prompt, makeStreamCallbacks(streamId))
  ).catch((err) => {
    if (streamId === activeStreamId) {
      sendToRenderer('explainer:stream-error', {
        message: err && err.message ? err.message : 'Failed to explain screenshot.',
        code: err && err.code ? String(err.code) : undefined,
      });
    }
  });

  return true;
}

function startFollowUpFlow(prompt, image = null) {
  if (!isProviderReady(currentConfig)) {
    emitMissingConfigError();
    return false;
  }

  try {
    gemini.abort();
  } catch (_) {
    // Ignore abort errors.
  }

  activeStreamId += 1;
  const streamId = activeStreamId;

  sendToRenderer('explainer:stream-start', {
    mode: 'followup',
    prompt,
    image: image ? { dataUrl: image.dataUrl, name: image.name } : undefined,
  });

  Promise.resolve(
    gemini.askFollowUp(prompt, makeStreamCallbacks(streamId), image ? { image } : {})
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
  const ready = isProviderReady(currentConfig);

  await showOverlay();

  sendToRenderer('explainer:new-selection', {
    text,
    truncated,
    charCount,
    needsApiKey: !ready,
  });

  if (text && ready) {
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
        debugError('[shortcut] Trigger failed:', err);
      });
    });

    if (ok) {
      registeredShortcut = accelerator;
      return { ok: true };
    }

    debugWarn(
      `[shortcut] Could not register global shortcut "${accelerator}". ` +
        'On Linux desktops that restrict global shortcuts, bind "expobot --trigger" (or bin/trigger.sh) in system keyboard settings.'
    );
    return { ok: false };
  } catch (err) {
    debugWarn(`[shortcut] Invalid shortcut "${accelerator}":`, err.message);
    return { ok: false, error: err.message };
  }
}

function updateTrayMenu() {
  if (!tray || tray.isDestroyed()) {
    return;
  }

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Explain Selection',
      click: () => {
        triggerExplainSelection().catch((err) => {
          debugError('[tray] Trigger failed:', err);
        });
      },
    },
    {
      label: 'Explain Screenshot…',
      click: async () => {
        try {
          await showOverlay();
          const picked = await openScreenshotDialog();
          if (!picked.ok || !picked.image) {
            return;
          }
          const prepared = prepareImagePayload(picked.image);
          if (!prepared.ok) {
            sendToRenderer('explainer:stream-error', { message: prepared.error });
            return;
          }
          const ready = isProviderReady(currentConfig);
          sendToRenderer('explainer:new-selection', {
            text: '',
            truncated: false,
            charCount: 0,
            image: { dataUrl: prepared.image.dataUrl, name: prepared.image.name },
            needsApiKey: !ready,
          });
          if (ready) {
            startImageExplanationFlow(prepared.image, '');
          }
        } catch (err) {
          debugError('[tray] Screenshot trigger failed:', err);
        }
      },
    },
    {
      label: 'Show Overlay',
      click: () => {
        showOverlay().catch((err) => {
          debugError('[tray] Show failed:', err);
        });
      },
    },
    {
      label: 'Welcome Guide',
      click: () => {
        showOverlay({ openWelcome: true }).catch((err) => {
          debugError('[tray] Welcome failed:', err);
        });
      },
    },
    {
      label: 'Settings',
      click: () => {
        showOverlay({ openSettings: true }).catch((err) => {
          debugError('[tray] Settings failed:', err);
        });
      },
    },
    { type: 'separator' },
    {
      label: 'Start on login',
      type: 'checkbox',
      checked: isAutoStartEnabled(),
      click: (menuItem) => {
        const res = setAutoStart(Boolean(menuItem.checked));
        if (res.ok) {
          currentConfig = saveConfig({ autoStart: res.enabled });
        } else {
          debugWarn('[autostart] Toggle failed:', res.error);
        }
        updateTrayMenu();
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
}

function setupTray() {
  try {
    tray = new Tray(createTrayIcon());
    tray.setToolTip('Expobot');
  } catch (err) {
    debugWarn('[expobot] Tray unavailable:', err.message);
    return;
  }

  updateTrayMenu();
  tray.on('click', () => {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
      hideOverlay();
    } else {
      triggerExplainSelection().catch((err) => {
        debugError('[tray] Click trigger failed:', err);
      });
    }
  });
}

function cleanupSocketFile() {
  if (process.platform === 'win32') {
    return;
  }
  try {
    if (fs.existsSync(SOCKET_PATH)) {
      fs.unlinkSync(SOCKET_PATH);
    }
  } catch (_) {
    // Ignore cleanup errors.
  }
}

function handleExternalCommand(rawCmd, source = 'external') {
  const cmd = String(rawCmd || 'trigger').trim().toLowerCase() || 'trigger';

  if (cmd === 'show') {
    showOverlay().catch((err) => debugError(`[${source}] show error:`, err));
  } else if (cmd === 'toggle') {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
      hideOverlay();
    } else {
      triggerExplainSelection().catch((err) => debugError(`[${source}] toggle error:`, err));
    }
  } else if (cmd === 'quit') {
    isQuitting = true;
    app.quit();
  } else {
    triggerExplainSelection().catch((err) => debugError(`[${source}] trigger error:`, err));
  }
}

function startSocketServer() {
  if (process.platform === 'win32') {
    return;
  }

  cleanupSocketFile();

  socketServer = net.createServer((socket) => {
    let data = '';
    let handled = false;

    const handleCommand = () => {
      if (handled) {
        return;
      }
      handled = true;
      handleExternalCommand(data, 'socket');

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
    debugError('[socket] Server error:', err.message);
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
    const ready = isProviderReady(currentConfig);
    return {
      provider: currentConfig.provider,
      apiKeyMasked: maskApiKey(effectiveKey),
      hasApiKey: Boolean(effectiveKey),
      isReady: ready,
      model: currentConfig.model,
      models: Array.isArray(AVAILABLE_MODELS) ? AVAILABLE_MODELS : [currentConfig.model],
      ollamaBaseUrl: currentConfig.ollamaBaseUrl,
      ollamaModel: currentConfig.ollamaModel,
      style: currentConfig.style,
      styles:
        Array.isArray(EXPLAINER_STYLES) && EXPLAINER_STYLES.length > 0
          ? EXPLAINER_STYLES
          : DEFAULT_STYLES,
      theme: currentConfig.theme,
      shortcut: currentConfig.shortcut,
      autoStart: isAutoStartEnabled(),
      hasCompletedOnboarding: Boolean(currentConfig.hasCompletedOnboarding),
      isWayland: Boolean(platform && platform.isWayland),
      shortcutRegistered: Boolean(registeredShortcut),
      platform: process.platform,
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

      if (payload && typeof payload.autoStart === 'boolean') {
        const autoRes = setAutoStart(payload.autoStart);
        if (!autoRes.ok) {
          return { ok: false, error: autoRes.error || 'Could not update auto-start setting.' };
        }
        updateTrayMenu();
      }

      if (gemini) {
        gemini.updateConfig(getExplainerConfig(currentConfig));
      }

      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Failed to save settings.' };
    }
  });

  ipcMain.handle('explainer:ask-followup', (_event, prompt, options) => {
    const cleaned = typeof prompt === 'string' ? prompt.trim() : '';
    let preparedImage = null;
    if (options && options.image) {
      const parsed = prepareImagePayload(options.image);
      if (!parsed.ok) {
        return { ok: false, error: parsed.error };
      }
      preparedImage = parsed.image;
    }
    if (!cleaned && !preparedImage) {
      return { ok: false };
    }
    const ok = startFollowUpFlow(cleaned, preparedImage);
    return { ok };
  });

  ipcMain.handle('explainer:pick-screenshot', async () => {
    return openScreenshotDialog();
  });

  ipcMain.handle('explainer:explain-image', (_event, payload) => {
    const raw = payload && typeof payload === 'object' ? payload : {};
    const prepared = prepareImagePayload(raw.image || raw);
    if (!prepared.ok) {
      return { ok: false, error: prepared.error };
    }

    const promptText = typeof raw.prompt === 'string' ? raw.prompt.trim().slice(0, MAX_SELECTION_CHARS) : '';
    const ready = isProviderReady(currentConfig);

    sendToRenderer('explainer:new-selection', {
      text: promptText,
      truncated: false,
      charCount: promptText.length,
      image: { dataUrl: prepared.image.dataUrl, name: prepared.image.name },
      needsApiKey: !ready,
    });

    if (!ready) {
      return { ok: false };
    }

    const ok = startImageExplanationFlow(prepared.image, promptText);
    return { ok };
  });

  ipcMain.handle('explainer:explain-text', (_event, text) => {
    const raw = typeof text === 'string' ? text.trim() : '';
    if (!raw) {
      return { ok: false };
    }
    const truncated = raw.length > MAX_SELECTION_CHARS;
    const clipped = truncated ? raw.slice(0, MAX_SELECTION_CHARS) : raw;
    const ready = isProviderReady(currentConfig);

    sendToRenderer('explainer:new-selection', {
      text: clipped,
      truncated,
      charCount: raw.length,
      needsApiKey: !ready,
    });

    if (!ready) {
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
    applyPinnedState(mainWindow);
    sendToRenderer('explainer:pin-changed', { pinned: isPinned });
    return { pinned: isPinned };
  });

  ipcMain.handle('explainer:copy-text', async (_event, text) => {
    await Promise.resolve(
      clipboard.writeText(typeof text === 'string' ? text : String(text || ''))
    );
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

  ipcMain.handle('explainer:open-external-url', async (_event, url) => {
    try {
      const parsed = new URL(String(url || ''));
      const allowedHosts = new Set(['aistudio.google.com', 'ollama.com']);
      if (parsed.protocol !== 'https:' || !allowedHosts.has(parsed.hostname.toLowerCase())) {
        return { ok: false, error: 'Unsupported link.' };
      }
      await shell.openExternal(parsed.toString());
      return { ok: true };
    } catch (_) {
      return { ok: false, error: 'Could not open browser link.' };
    }
  });

  ipcMain.handle('explainer:detect-clipboard-key', async () => {
    try {
      const raw = String((await Promise.resolve(clipboard.readText())) || '').trim();
      if (isLikelyGeminiApiKey(raw)) {
        return { detected: true, masked: maskApiKey(raw) };
      }
    } catch (_) {
      // Ignore clipboard read errors.
    }
    return { detected: false, masked: '' };
  });

  ipcMain.handle('explainer:apply-clipboard-key', async () => {
    try {
      const raw = String((await Promise.resolve(clipboard.readText())) || '').trim();
      if (!isLikelyGeminiApiKey(raw)) {
        return { ok: false, error: 'No Gemini API key found on your clipboard.' };
      }
      const check = await testGeminiConnection(raw);
      if (!check.ok) {
        return { ok: false, error: check.error };
      }
      const next = saveConfig({
        provider: 'gemini',
        apiKey: raw,
        hasCompletedOnboarding: true,
      });
      currentConfig = next;
      if (gemini) {
        gemini.updateConfig(getExplainerConfig(currentConfig));
      }
      return { ok: true, masked: maskApiKey(raw), warning: check.warning };
    } catch (_) {
      return { ok: false, error: 'Could not save the key from clipboard.' };
    }
  });

  ipcMain.handle('explainer:test-connection', async (_event, opts) => {
    const payload = opts && typeof opts === 'object' ? opts : {};
    const provider = payload.provider === 'ollama' ? 'ollama' : 'gemini';

    if (provider === 'ollama') {
      const baseUrl =
        typeof payload.ollamaBaseUrl === 'string' && payload.ollamaBaseUrl.trim()
          ? payload.ollamaBaseUrl.trim()
          : currentConfig.ollamaBaseUrl;
      const detected = await detectOllamaModels(baseUrl, {
        apiKey: payload.apiKey || '',
        timeoutMs: 3000,
      });
      if (!detected.available) {
        return {
          ok: false,
          error: `Could not reach Ollama at ${detected.baseUrl}. Make sure Ollama is running.`,
        };
      }
      return { ok: true, models: detected.models, baseUrl: detected.baseUrl };
    }

    const key =
      typeof payload.apiKey === 'string' && payload.apiKey.trim()
        ? payload.apiKey.trim()
        : getEffectiveApiKey(currentConfig);
    return testGeminiConnection(key);
  });

  ipcMain.handle('explainer:detect-local-ollama', async (_event, baseUrl) => {
    return detectOllamaModels(baseUrl || (currentConfig && currentConfig.ollamaBaseUrl));
  });
}

async function runSmokeTest() {
  try {
    await ensureWindowReady();
    await showOverlay({ openSettings: false });

    const cursor = platform.getCursorPosition();
    if (!cursor || !Number.isFinite(cursor.x) || !Number.isFinite(cursor.y)) {
      throw new Error(`Invalid cursor position: ${JSON.stringify(cursor)}`);
    }

    const selected = await platform.getSelectedText();
    if (typeof selected !== 'string') {
      throw new Error(`getSelectedText did not return a string: ${typeof selected}`);
    }

    const rendererReport = await mainWindow.webContents.executeJavaScript(`
      (async () => {
        if (!window.explainer) throw new Error('window.explainer bridge missing');
        const settings = await window.explainer.getSettings();
        if (!settings || !Array.isArray(settings.models) || settings.models.length === 0) {
          throw new Error('getSettings returned invalid models');
        }
        if (!Array.isArray(settings.styles) || settings.styles.length === 0) {
          throw new Error('getSettings returned invalid styles');
        }
        const pinOn = await window.explainer.setPinned(true);
        const pinOff = await window.explainer.setPinned(false);
        if (!pinOn.pinned || pinOff.pinned) throw new Error('setPinned failed');
        const resizeRes = await window.explainer.resizeWindow(340);
        if (!resizeRes || !resizeRes.ok) throw new Error('resizeWindow failed');
        const copyRes = await window.explainer.copyText('expobot-smoke-ok');
        if (!copyRes || !copyRes.ok) throw new Error('copyText failed');
        const saveRes = await window.explainer.saveSettings({ theme: 'light', autoStart: false });
        if (!saveRes || !saveRes.ok) throw new Error('saveSettings failed: ' + (saveRes && saveRes.error));
        return {
          platform: settings.platform,
          provider: settings.provider,
          models: settings.models.length,
          styles: settings.styles.length,
          title: document.title,
          cardVisible: Boolean(document.getElementById('card'))
        };
      })()
    `);

    const clipCheck = await Promise.resolve(clipboard.readText());
    if (clipCheck !== 'expobot-smoke-ok') {
      throw new Error(`Clipboard copy verification failed: got "${clipCheck}"`);
    }

    console.log('[smoke] PASS:', JSON.stringify({ ...rendererReport, cursor }));
    isQuitting = true;
    if (platform && typeof platform.dispose === 'function') {
      platform.dispose();
    }
    app.exit(0);
  } catch (err) {
    console.error('[smoke] FAIL:', err);
    isQuitting = true;
    if (platform && typeof platform.dispose === 'function') {
      platform.dispose();
    }
    app.exit(1);
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    handleExternalCommand(parseCliTriggerCommand(commandLine), 'single-instance');
  });

  app.whenReady()
    .then(async () => {
      debugLog('[expobot] Starting...');
      platform = createPlatformAdapter();
      if (process.env.EXPOBOT_SMOKE_TEST !== '1' && typeof platform.warmUp === 'function') {
        platform.warmUp();
      }
      currentConfig = loadConfig();
      gemini = new GeminiExplainer(getExplainerConfig(currentConfig));

      createOverlayWindow();
      setupTray();
      registerIpcHandlers();
      registerTriggerShortcut(currentConfig.shortcut);
      startSocketServer();

      const startHidden = process.argv.includes('--hidden');
      debugLog('[expobot] Ready!');
      if (process.platform !== 'win32') {
        debugLog(`[expobot] Socket: ${SOCKET_PATH}`);
        debugLog('[expobot] Trigger anytime with: expobot --trigger (or ./bin/trigger.sh)');
      }

      if (process.env.EXPOBOT_SMOKE_TEST === '1') {
        await runSmokeTest();
        return;
      }

      if (!startHidden) {
        if (!currentConfig.hasCompletedOnboarding) {
          await showOverlay({ openWelcome: true });
        } else {
          await showOverlay({ openSettings: !isProviderReady(currentConfig) });
        }
      }
    })
    .catch((err) => {
      debugError('[expobot] Startup failed:', err);
      if (process.env.EXPOBOT_SMOKE_TEST === '1') {
        console.error('[smoke] Startup failed:', err);
        app.exit(1);
      }
    });

  app.on('window-all-closed', (event) => {
    event.preventDefault();
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    if (platform && typeof platform.dispose === 'function') {
      platform.dispose();
    }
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
