'use strict';

const { execFile } = require('child_process');

let electronModule = null;
try {
  electronModule = require('electron');
} catch (_) {
  electronModule = {};
}

const EXEC_TIMEOUT_MS = 1200;
const EXEC_MAX_BUFFER = 2 * 1024 * 1024;
const CLIPBOARD_SETTLE_MS = 70;

function getClipboard() {
  return electronModule && electronModule.clipboard ? electronModule.clipboard : null;
}

function getScreen() {
  return electronModule && electronModule.screen ? electronModule.screen : null;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isWaylandSession() {
  if (process.platform !== 'linux') {
    return false;
  }
  return (
    process.env.XDG_SESSION_TYPE === 'wayland' ||
    Boolean(process.env.WAYLAND_DISPLAY)
  );
}

function runCommandText(bin, args, timeoutMs = EXEC_TIMEOUT_MS) {
  return new Promise((resolve) => {
    execFile(
      bin,
      args,
      { timeout: timeoutMs, maxBuffer: EXEC_MAX_BUFFER },
      (err, stdout) => {
        if (err || typeof stdout !== 'string') {
          resolve('');
          return;
        }
        resolve(stdout);
      }
    );
  });
}

function normalizeSelection(raw) {
  if (typeof raw !== 'string') {
    return '';
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : '';
}

function readClipboardTextSafe(type) {
  const cb = getClipboard();
  if (!cb || typeof cb.readText !== 'function') {
    return '';
  }
  try {
    return type ? cb.readText(type) : cb.readText();
  } catch (_) {
    return '';
  }
}

function writeClipboardTextSafe(text) {
  const cb = getClipboard();
  if (!cb || typeof cb.writeText !== 'function') {
    return;
  }
  try {
    cb.writeText(typeof text === 'string' ? text : '');
  } catch (_) {
    // Ignore clipboard write errors.
  }
}

function getSafeCursorPosition() {
  const scr = getScreen();
  if (scr && typeof scr.getCursorScreenPoint === 'function') {
    try {
      const point = scr.getCursorScreenPoint();
      if (point && Number.isFinite(point.x) && Number.isFinite(point.y)) {
        return { x: Math.round(point.x), y: Math.round(point.y) };
      }
    } catch (_) {
      // Fallback below.
    }
  }

  if (scr && typeof scr.getPrimaryDisplay === 'function') {
    const display = scr.getPrimaryDisplay();
    const { x, y, width, height } = display.workArea;
    return {
      x: Math.round(x + width / 2),
      y: Math.round(y + height / 3),
    };
  }

  return { x: 400, y: 300 };
}

function configureStandardOverlay(win) {
  if (!win || (typeof win.isDestroyed === 'function' && win.isDestroyed())) {
    return;
  }
  try {
    win.setAlwaysOnTop(true, 'floating');
  } catch (_) {
    try {
      win.setAlwaysOnTop(true);
    } catch (__) {
      // Ignore unsupported window manager flags.
    }
  }
  try {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } catch (_) {
    // Not supported on all window managers.
  }
}

class LinuxWaylandAdapter {
  constructor() {
    this.isWayland = true;
  }

  async getSelectedText() {
    // 1. Primary selection (highlighted text) via wl-paste
    const primary = normalizeSelection(
      await runCommandText('wl-paste', ['--primary', '--no-newline'])
    );
    if (primary) {
      return primary;
    }

    // 2. Standard Wayland clipboard via wl-paste
    const wlClip = normalizeSelection(
      await runCommandText('wl-paste', ['--no-newline'])
    );
    if (wlClip) {
      return wlClip;
    }

    // 3. Fallback to Electron clipboard API
    const electronSelection = normalizeSelection(readClipboardTextSafe('selection'));
    if (electronSelection) {
      return electronSelection;
    }

    return normalizeSelection(readClipboardTextSafe());
  }

  getCursorPosition() {
    const pos = getSafeCursorPosition();
    // On Wayland, getCursorScreenPoint() often reports (0, 0) when no app surface has pointer focus.
    if (pos.x === 0 && pos.y === 0) {
      const scr = getScreen();
      if (scr && typeof scr.getPrimaryDisplay === 'function') {
        const display = scr.getPrimaryDisplay();
        const { x, y, width, height } = display.workArea;
        return {
          x: Math.round(x + width / 2),
          y: Math.round(y + height / 3),
          synthetic: true,
        };
      }
      return { x: 400, y: 300, synthetic: true };
    }
    return { ...pos, synthetic: false };
  }

  configureOverlayWindow(win) {
    configureStandardOverlay(win);
  }
}

class LinuxX11Adapter {
  constructor() {
    this.isWayland = false;
  }

  async getSelectedText() {
    const electronSelection = normalizeSelection(readClipboardTextSafe('selection'));
    if (electronSelection) {
      return electronSelection;
    }

    const xclipPrimary = normalizeSelection(
      await runCommandText('xclip', ['-o', '-selection', 'primary'])
    );
    if (xclipPrimary) {
      return xclipPrimary;
    }

    return normalizeSelection(readClipboardTextSafe());
  }

  getCursorPosition() {
    return { ...getSafeCursorPosition(), synthetic: false };
  }

  configureOverlayWindow(win) {
    configureStandardOverlay(win);
  }
}

class WindowsAdapter {
  constructor() {
    this.isWayland = false;
  }

  async getSelectedText() {
    const previous = readClipboardTextSafe();

    await runCommandText(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-WindowStyle',
        'Hidden',
        '-Command',
        "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^c')",
      ],
      EXEC_TIMEOUT_MS
    );

    await delay(CLIPBOARD_SETTLE_MS);

    const current = readClipboardTextSafe();
    if (current !== previous) {
      writeClipboardTextSafe(previous);
    }

    return normalizeSelection(current);
  }

  getCursorPosition() {
    return { ...getSafeCursorPosition(), synthetic: false };
  }

  configureOverlayWindow(win) {
    if (!win || (typeof win.isDestroyed === 'function' && win.isDestroyed())) {
      return;
    }
    try {
      win.setAlwaysOnTop(true, 'pop-up-menu');
    } catch (_) {
      try {
        win.setAlwaysOnTop(true);
      } catch (__) {
        // Ignore unsupported flags.
      }
    }
    try {
      win.setSkipTaskbar(true);
    } catch (_) {
      // Ignore unsupported flags.
    }
  }
}

class MacOSAdapter {
  constructor() {
    this.isWayland = false;
  }

  async getSelectedText() {
    const previous = readClipboardTextSafe();

    await runCommandText(
      'osascript',
      ['-e', 'tell application "System Events" to keystroke "c" using command down'],
      EXEC_TIMEOUT_MS
    );

    await delay(CLIPBOARD_SETTLE_MS);

    const current = readClipboardTextSafe();
    if (current !== previous) {
      writeClipboardTextSafe(previous);
    }

    return normalizeSelection(current);
  }

  getCursorPosition() {
    return { ...getSafeCursorPosition(), synthetic: false };
  }

  configureOverlayWindow(win) {
    configureStandardOverlay(win);
  }
}

class DefaultAdapter {
  constructor() {
    this.isWayland = false;
  }

  async getSelectedText() {
    return normalizeSelection(readClipboardTextSafe());
  }

  getCursorPosition() {
    return { ...getSafeCursorPosition(), synthetic: false };
  }

  configureOverlayWindow(win) {
    configureStandardOverlay(win);
  }
}

function createPlatformAdapter() {
  if (process.platform === 'linux') {
    return isWaylandSession() ? new LinuxWaylandAdapter() : new LinuxX11Adapter();
  }
  if (process.platform === 'win32') {
    return new WindowsAdapter();
  }
  if (process.platform === 'darwin') {
    return new MacOSAdapter();
  }
  return new DefaultAdapter();
}

module.exports = {
  createPlatformAdapter,
  isWaylandSession,
  normalizeSelection,
  LinuxWaylandAdapter,
  LinuxX11Adapter,
  WindowsAdapter,
  MacOSAdapter,
  DefaultAdapter,
};
