'use strict';

const { execFile } = require('child_process');
const { clipboard, screen } = require('electron');

const EXEC_TIMEOUT_MS = 1200;
const EXEC_MAX_BUFFER = 2 * 1024 * 1024;

function isWaylandSession() {
  if (process.platform !== 'linux') {
    return false;
  }
  return (
    process.env.XDG_SESSION_TYPE === 'wayland' ||
    Boolean(process.env.WAYLAND_DISPLAY)
  );
}

function runCommandText(bin, args) {
  return new Promise((resolve) => {
    execFile(
      bin,
      args,
      { timeout: EXEC_TIMEOUT_MS, maxBuffer: EXEC_MAX_BUFFER },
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

function getSafeCursorPosition() {
  try {
    const point = screen.getCursorScreenPoint();
    if (point && Number.isFinite(point.x) && Number.isFinite(point.y)) {
      return { x: Math.round(point.x), y: Math.round(point.y) };
    }
  } catch (_) {
    // Fallback below.
  }

  const display = screen.getPrimaryDisplay();
  const { x, y, width, height } = display.workArea;
  return {
    x: Math.round(x + width / 2),
    y: Math.round(y + height / 3),
  };
}

function configureStandardOverlay(win) {
  if (!win || win.isDestroyed()) {
    return;
  }
  try {
    win.setAlwaysOnTop(true, 'floating');
  } catch (_) {
    win.setAlwaysOnTop(true);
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
    const electronSelection = normalizeSelection(clipboard.readText('selection'));
    if (electronSelection) {
      return electronSelection;
    }

    return normalizeSelection(clipboard.readText());
  }

  getCursorPosition() {
    const pos = getSafeCursorPosition();
    // On Wayland, getCursorScreenPoint() often reports (0, 0) when no app surface has pointer focus.
    if (pos.x === 0 && pos.y === 0) {
      const display = screen.getPrimaryDisplay();
      const { x, y, width, height } = display.workArea;
      return {
        x: Math.round(x + width / 2),
        y: Math.round(y + height / 3),
        synthetic: true,
      };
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
    const electronSelection = normalizeSelection(clipboard.readText('selection'));
    if (electronSelection) {
      return electronSelection;
    }

    const xclipPrimary = normalizeSelection(
      await runCommandText('xclip', ['-o', '-selection', 'primary'])
    );
    if (xclipPrimary) {
      return xclipPrimary;
    }

    return normalizeSelection(clipboard.readText());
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
    // Stub for future Windows support (e.g. simulate Ctrl+C or UI Automation, then read clipboard).
    return normalizeSelection(clipboard.readText());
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
    return normalizeSelection(clipboard.readText());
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
  return new DefaultAdapter();
}

module.exports = {
  createPlatformAdapter,
  isWaylandSession,
  LinuxWaylandAdapter,
  LinuxX11Adapter,
  WindowsAdapter,
  DefaultAdapter,
};
