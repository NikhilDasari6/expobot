'use strict';

const { execFile, spawn } = require('child_process');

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

async function readClipboardTextSafe(type) {
  const cb = getClipboard();
  if (!cb) {
    return '';
  }
  try {
    let result;
    if (type === 'selection' && cb.selection && typeof cb.selection.readText === 'function') {
      result = cb.selection.readText();
    } else if (typeof cb.readText === 'function') {
      result = type ? cb.readText(type) : cb.readText();
    } else {
      return '';
    }
    const text = await Promise.resolve(result);
    return typeof text === 'string' ? text : '';
  } catch (_) {
    return '';
  }
}

async function writeClipboardTextSafe(text) {
  const cb = getClipboard();
  if (!cb || typeof cb.writeText !== 'function') {
    return;
  }
  try {
    await Promise.resolve(cb.writeText(typeof text === 'string' ? text : ''));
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

class LinuxAdapter {
  constructor(options = {}) {
    this.isWayland =
      typeof options.isWayland === 'boolean' ? options.isWayland : isWaylandSession();
    this._runCommand =
      typeof options.runCommand === 'function' ? options.runCommand : runCommandText;
    this._readClipboard =
      typeof options.readClipboard === 'function' ? options.readClipboard : readClipboardTextSafe;
  }

  async getSelectedText() {
    const waylandPrimary = () => this._runCommand('wl-paste', ['--primary', '--no-newline']);
    const waylandClipboard = () => this._runCommand('wl-paste', ['--no-newline']);
    const electronSelection = () => this._readClipboard('selection');
    const electronClipboard = () => this._readClipboard();
    const xclipPrimary = () => this._runCommand('xclip', ['-o', '-selection', 'primary']);
    const xselPrimary = () => this._runCommand('xsel', ['-op']);
    const xclipClipboard = () => this._runCommand('xclip', ['-o', '-selection', 'clipboard']);
    const xselClipboard = () => this._runCommand('xsel', ['-ob']);

    // Cascade across all Linux selection and clipboard backends so mixed Wayland,
    // XWayland, and X11 apps work seamlessly on any distro or desktop environment.
    const candidates = this.isWayland
      ? [
          waylandPrimary,
          electronSelection,
          xclipPrimary,
          xselPrimary,
          waylandClipboard,
          electronClipboard,
          xclipClipboard,
          xselClipboard,
        ]
      : [
          electronSelection,
          xclipPrimary,
          xselPrimary,
          waylandPrimary,
          electronClipboard,
          xclipClipboard,
          xselClipboard,
          waylandClipboard,
        ];

    for (const readCandidate of candidates) {
      const text = normalizeSelection(await readCandidate());
      if (text) {
        return text;
      }
    }

    return '';
  }

  getCursorPosition() {
    const pos = getSafeCursorPosition();
    // On some Linux compositors (e.g. Wayland without pointer focus), cursor reports (0, 0).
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

class LinuxWaylandAdapter extends LinuxAdapter {
  constructor(options = {}) {
    super({ ...options, isWayland: true });
  }
}

class LinuxX11Adapter extends LinuxAdapter {
  constructor(options = {}) {
    super({ ...options, isWayland: false });
  }
}

const WIN_HELPER_STARTUP_TIMEOUT_MS = 8000;
const WIN_HELPER_COPY_TIMEOUT_MS = 2000;

const WIN_COPY_HELPER_SCRIPT = `
$ErrorActionPreference = 'Stop'
$code = @'
using System;
using System.Runtime.InteropServices;
using System.Threading;

public static class ExpobotWinInput {
  [DllImport("user32.dll")]
  public static extern short GetAsyncKeyState(int vKey);

  [DllImport("user32.dll")]
  public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

  [DllImport("user32.dll")]
  public static extern uint GetClipboardSequenceNumber();

  private const uint KEYEVENTF_KEYUP = 0x0002;

  private static bool IsDown(int vk) {
    return (GetAsyncKeyState(vk) & 0x8000) != 0;
  }

  public static string CopySelection() {
    uint before = GetClipboardSequenceNumber();

    // Wait briefly for trigger shortcut modifiers (Shift/Alt/Win) to be released.
    int[] nonCtrlMods = new int[] { 0x10, 0xA0, 0xA1, 0x12, 0xA4, 0xA5, 0x5B, 0x5C };
    int waited = 0;
    while (waited < 250) {
      bool anyDown = false;
      for (int i = 0; i < nonCtrlMods.Length; i++) {
        if (IsDown(nonCtrlMods[i])) {
          anyDown = true;
          break;
        }
      }
      if (!anyDown) break;
      Thread.Sleep(15);
      waited += 15;
    }

    // Explicitly release Shift/Alt/Win so Ctrl+C is never sent as Ctrl+Shift+C.
    for (int i = 0; i < nonCtrlMods.Length; i++) {
      keybd_event((byte)nonCtrlMods[i], 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
    }
    Thread.Sleep(15);

    // Send clean Ctrl+C.
    keybd_event(0x11, 0, 0, UIntPtr.Zero);
    keybd_event(0x43, 0, 0, UIntPtr.Zero);
    Thread.Sleep(25);
    keybd_event(0x43, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
    keybd_event(0x11, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);

    // Poll until the focused app updates the clipboard.
    int poll = 0;
    while (poll < 350) {
      if (GetClipboardSequenceNumber() != before) {
        return "CHANGED";
      }
      Thread.Sleep(15);
      poll += 15;
    }

    return "UNCHANGED";
  }
}
'@
Add-Type -TypeDefinition $code -Language CSharp
[Console]::Out.WriteLine('READY')
[Console]::Out.Flush()
while ($null -ne ($line = [Console]::In.ReadLine())) {
  if ($line -eq 'COPY') {
    $res = [ExpobotWinInput]::CopySelection()
    [Console]::Out.WriteLine($res)
    [Console]::Out.Flush()
  } elseif ($line -eq 'EXIT') {
    break
  }
}
`;

class WindowsAdapter {
  constructor() {
    this.isWayland = false;
    this._helper = null;
    this._helperReady = false;
    this._helperReadyPromise = null;
    this._stdoutBuffer = '';
    this._pendingCopy = null;
  }

  warmUp() {
    this._ensureHelperReady().catch(() => {
      // Ignore background warmup failures; getSelectedText will retry on demand.
    });
  }

  _resetHelper() {
    const proc = this._helper;
    this._helper = null;
    this._helperReady = false;
    this._helperReadyPromise = null;
    this._stdoutBuffer = '';

    if (this._pendingCopy) {
      const pending = this._pendingCopy;
      this._pendingCopy = null;
      clearTimeout(pending.timer);
      pending.resolve('ERROR');
    }

    if (proc && !proc.killed) {
      try {
        proc.kill();
      } catch (_) {
        // Ignore kill errors.
      }
    }
  }

  _ensureHelperReady() {
    if (this._helper && !this._helper.killed && this._helperReady) {
      return Promise.resolve(true);
    }
    if (this._helperReadyPromise) {
      return this._helperReadyPromise;
    }

    const encoded = Buffer.from(WIN_COPY_HELPER_SCRIPT, 'utf16le').toString('base64');
    this._helperReadyPromise = new Promise((resolve) => {
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(startupTimer);
        if (!ok) {
          this._resetHelper();
        }
        resolve(ok);
      };

      const startupTimer = setTimeout(() => finish(false), WIN_HELPER_STARTUP_TIMEOUT_MS);

      let proc;
      try {
        proc = spawn(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-WindowStyle',
            'Hidden',
            '-EncodedCommand',
            encoded,
          ],
          {
            windowsHide: true,
            stdio: ['pipe', 'pipe', 'ignore'],
          }
        );
      } catch (_) {
        finish(false);
        return;
      }

      this._helper = proc;
      this._stdoutBuffer = '';

      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data', (chunk) => {
        this._stdoutBuffer += chunk;
        let idx;
        while ((idx = this._stdoutBuffer.indexOf('\n')) !== -1) {
          const line = this._stdoutBuffer.slice(0, idx).trim();
          this._stdoutBuffer = this._stdoutBuffer.slice(idx + 1);
          if (!line) continue;

          if (!this._helperReady && line === 'READY') {
            this._helperReady = true;
            finish(true);
          } else if (this._pendingCopy) {
            const pending = this._pendingCopy;
            this._pendingCopy = null;
            clearTimeout(pending.timer);
            pending.resolve(line);
          }
        }
      });

      proc.on('error', () => {
        finish(false);
        this._resetHelper();
      });

      proc.on('exit', () => {
        finish(false);
        this._resetHelper();
      });
    });

    return this._helperReadyPromise;
  }

  async _requestCopy() {
    const ready = await this._ensureHelperReady();
    if (!ready || !this._helper || this._helper.killed || !this._helper.stdin.writable) {
      return 'ERROR';
    }

    if (this._pendingCopy) {
      const prev = this._pendingCopy;
      this._pendingCopy = null;
      clearTimeout(prev.timer);
      prev.resolve('CANCELLED');
    }

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this._pendingCopy && this._pendingCopy.resolve === resolve) {
          this._pendingCopy = null;
        }
        resolve('TIMEOUT');
      }, WIN_HELPER_COPY_TIMEOUT_MS);

      this._pendingCopy = { resolve, timer };

      try {
        this._helper.stdin.write('COPY\n');
      } catch (_) {
        clearTimeout(timer);
        this._pendingCopy = null;
        this._resetHelper();
        resolve('ERROR');
      }
    });
  }

  dispose() {
    if (this._helper && !this._helper.killed && this._helper.stdin && this._helper.stdin.writable) {
      try {
        this._helper.stdin.write('EXIT\n');
      } catch (_) {
        // Ignore write errors on shutdown.
      }
    }
    this._resetHelper();
  }

  async getSelectedText() {
    const previous = await readClipboardTextSafe();
    const status = await this._requestCopy();

    if (status !== 'CHANGED') {
      return '';
    }

    await delay(15);

    const current = await readClipboardTextSafe();
    if (current !== previous) {
      await writeClipboardTextSafe(previous);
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
    const previous = await readClipboardTextSafe();

    await runCommandText(
      'osascript',
      ['-e', 'tell application "System Events" to keystroke "c" using command down'],
      EXEC_TIMEOUT_MS
    );

    await delay(CLIPBOARD_SETTLE_MS);

    const current = await readClipboardTextSafe();
    if (current !== previous) {
      await writeClipboardTextSafe(previous);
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
    return normalizeSelection(await readClipboardTextSafe());
  }

  getCursorPosition() {
    return { ...getSafeCursorPosition(), synthetic: false };
  }

  configureOverlayWindow(win) {
    configureStandardOverlay(win);
  }
}

function parseCliTriggerCommand(argv = []) {
  if (!Array.isArray(argv)) {
    return 'trigger';
  }
  const normalized = argv
    .filter((arg) => typeof arg === 'string')
    .map((arg) => arg.trim().toLowerCase());

  if (normalized.includes('--quit')) {
    return 'quit';
  }
  if (normalized.includes('--toggle')) {
    return 'toggle';
  }
  if (normalized.includes('--show')) {
    return 'show';
  }
  if (normalized.includes('--trigger')) {
    return 'trigger';
  }
  return 'trigger';
}

function createPlatformAdapter() {
  if (process.platform === 'linux') {
    return new LinuxAdapter();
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
  parseCliTriggerCommand,
  LinuxAdapter,
  LinuxWaylandAdapter,
  LinuxX11Adapter,
  WindowsAdapter,
  MacOSAdapter,
  DefaultAdapter,
};
