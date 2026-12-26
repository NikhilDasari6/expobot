'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

// Stub electron cleanly before loading src/main/platform.js so tests run under plain node --test.
const fakeElectron = {
  clipboard: {
    _text: '',
    readText() {
      return this._text;
    },
    writeText(val) {
      this._text = val;
    },
  },
  screen: {
    getCursorScreenPoint() {
      return { x: 120, y: 240 };
    },
    getPrimaryDisplay() {
      return { workArea: { x: 0, y: 0, width: 1920, height: 1080 } };
    },
  },
};

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') {
    return fakeElectron;
  }
  return origLoad.apply(this, arguments);
};

let platform;
try {
  delete require.cache[require.resolve('../src/main/platform')];
  platform = require('../src/main/platform');
} finally {
  Module._load = origLoad;
}

const {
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
} = platform;

function withPlatformAndEnv(platformName, envOverrides, fn) {
  const origPlatformDescriptor = Object.getOwnPropertyDescriptor(process, 'platform');
  const savedEnv = {};
  for (const key of Object.keys(envOverrides)) {
    savedEnv[key] = process.env[key];
    if (envOverrides[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = envOverrides[key];
    }
  }
  Object.defineProperty(process, 'platform', {
    value: platformName,
    configurable: true,
  });

  try {
    return fn();
  } finally {
    if (origPlatformDescriptor) {
      Object.defineProperty(process, 'platform', origPlatformDescriptor);
    }
    for (const key of Object.keys(savedEnv)) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
  }
}

test('normalizeSelection trims valid text and rejects empty or non-string values', () => {
  assert.equal(normalizeSelection('  hello world \n\t '), 'hello world');
  assert.equal(normalizeSelection('   \n\t  '), '');
  assert.equal(normalizeSelection(''), '');
  assert.equal(normalizeSelection(null), '');
  assert.equal(normalizeSelection(undefined), '');
  assert.equal(normalizeSelection(42), '');
});

test('isWaylandSession detects Linux Wayland vs X11 and non-Linux platforms', () => {
  withPlatformAndEnv('linux', { XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: undefined }, () => {
    assert.equal(isWaylandSession(), true);
  });

  withPlatformAndEnv('linux', { XDG_SESSION_TYPE: undefined, WAYLAND_DISPLAY: 'wayland-0' }, () => {
    assert.equal(isWaylandSession(), true);
  });

  withPlatformAndEnv('linux', { XDG_SESSION_TYPE: 'x11', WAYLAND_DISPLAY: undefined }, () => {
    assert.equal(isWaylandSession(), false);
  });

  withPlatformAndEnv('win32', { XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0' }, () => {
    assert.equal(isWaylandSession(), false);
  });

  withPlatformAndEnv('darwin', { XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0' }, () => {
    assert.equal(isWaylandSession(), false);
  });
});

test('createPlatformAdapter selects the right adapter for each OS and session type', () => {
  withPlatformAndEnv('linux', { XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0' }, () => {
    const adapter = createPlatformAdapter();
    assert.ok(adapter instanceof LinuxAdapter);
    assert.equal(adapter.isWayland, true);
  });

  withPlatformAndEnv('linux', { XDG_SESSION_TYPE: 'x11', WAYLAND_DISPLAY: undefined }, () => {
    const adapter = createPlatformAdapter();
    assert.ok(adapter instanceof LinuxAdapter);
    assert.equal(adapter.isWayland, false);
  });

  withPlatformAndEnv('linux', { XDG_SESSION_TYPE: undefined, WAYLAND_DISPLAY: undefined }, () => {
    const adapter = createPlatformAdapter();
    assert.ok(adapter instanceof LinuxAdapter);
    assert.equal(adapter.isWayland, false);
  });

  assert.ok(new LinuxWaylandAdapter() instanceof LinuxAdapter);
  assert.ok(new LinuxX11Adapter() instanceof LinuxAdapter);

  withPlatformAndEnv('win32', {}, () => {
    const adapter = createPlatformAdapter();
    assert.ok(adapter instanceof WindowsAdapter);
    assert.equal(adapter.isWayland, false);
  });

  withPlatformAndEnv('darwin', {}, () => {
    const adapter = createPlatformAdapter();
    assert.ok(adapter instanceof MacOSAdapter);
    assert.equal(adapter.isWayland, false);
  });

  withPlatformAndEnv('freebsd', {}, () => {
    const adapter = createPlatformAdapter();
    assert.ok(adapter instanceof DefaultAdapter);
    assert.equal(adapter.isWayland, false);
  });
});

test('LinuxAdapter cascades across Wayland, X11, xsel, and Electron clipboard backends', async () => {
  // Mixed Wayland + XWayland: wl-paste empty, Electron selection empty, falls back to xsel primary
  const calls = [];
  const waylandMixed = new LinuxAdapter({
    isWayland: true,
    readClipboard: async (type) => {
      calls.push(['electron', type || 'clipboard']);
      return '';
    },
    runCommand: async (bin, args) => {
      calls.push([bin, ...args]);
      if (bin === 'xsel' && args[0] === '-op') {
        return '  from xsel primary  ';
      }
      return '';
    },
  });

  const text = await waylandMixed.getSelectedText();
  assert.equal(text, 'from xsel primary');
  assert.deepEqual(calls, [
    ['wl-paste', '--primary', '--no-newline'],
    ['electron', 'selection'],
    ['xclip', '-o', '-selection', 'primary'],
    ['xsel', '-op'],
  ]);

  // Generic non-Wayland session: prefers Electron selection first
  const x11Calls = [];
  const genericLinux = new LinuxAdapter({
    isWayland: false,
    readClipboard: async (type) => {
      x11Calls.push(['electron', type || 'clipboard']);
      return type === 'selection' ? 'selected via electron' : '';
    },
    runCommand: async (bin, args) => {
      x11Calls.push([bin, ...args]);
      return '';
    },
  });
  assert.equal(await genericLinux.getSelectedText(), 'selected via electron');
  assert.deepEqual(x11Calls, [['electron', 'selection']]);
});

test('LinuxAdapter.getCursorPosition uses synthetic center when compositor reports (0, 0)', () => {
  const origGetCursor = fakeElectron.screen.getCursorScreenPoint;
  try {
    fakeElectron.screen.getCursorScreenPoint = () => ({ x: 0, y: 0 });
    const adapter = new LinuxAdapter({ isWayland: false });
    assert.deepEqual(adapter.getCursorPosition(), { x: 960, y: 360, synthetic: true });

    fakeElectron.screen.getCursorScreenPoint = () => ({ x: 320, y: 480 });
    assert.deepEqual(adapter.getCursorPosition(), { x: 320, y: 480, synthetic: false });
  } finally {
    fakeElectron.screen.getCursorScreenPoint = origGetCursor;
  }
});

test('parseCliTriggerCommand parses trigger, toggle, show, quit, and defaults cleanly', () => {
  assert.equal(parseCliTriggerCommand(['expobot', '--trigger']), 'trigger');
  assert.equal(parseCliTriggerCommand(['expobot', '--toggle']), 'toggle');
  assert.equal(parseCliTriggerCommand(['expobot', '--show']), 'show');
  assert.equal(parseCliTriggerCommand(['expobot', '--quit']), 'quit');
  assert.equal(parseCliTriggerCommand(['expobot']), 'trigger');
  assert.equal(parseCliTriggerCommand(null), 'trigger');
});

test('WindowsAdapter and MacOSAdapter configure overlay windows and read cursor position', () => {
  const winCalls = [];
  const fakeWin = {
    isDestroyed: () => false,
    setAlwaysOnTop: (...args) => winCalls.push(['setAlwaysOnTop', ...args]),
    setSkipTaskbar: (...args) => winCalls.push(['setSkipTaskbar', ...args]),
    setVisibleOnAllWorkspaces: (...args) => winCalls.push(['setVisibleOnAllWorkspaces', ...args]),
  };

  const winAdapter = new WindowsAdapter();
  winAdapter.configureOverlayWindow(fakeWin);
  assert.deepEqual(winCalls, [
    ['setAlwaysOnTop', true, 'pop-up-menu'],
    ['setSkipTaskbar', true],
  ]);
  assert.deepEqual(winAdapter.getCursorPosition(), { x: 120, y: 240, synthetic: false });

  const macCalls = [];
  const fakeMacWin = {
    isDestroyed: () => false,
    setAlwaysOnTop: (...args) => macCalls.push(['setAlwaysOnTop', ...args]),
    setVisibleOnAllWorkspaces: (...args) => macCalls.push(['setVisibleOnAllWorkspaces', ...args]),
  };

  const macAdapter = new MacOSAdapter();
  macAdapter.configureOverlayWindow(fakeMacWin);
  assert.deepEqual(macCalls, [
    ['setAlwaysOnTop', true, 'floating'],
    ['setVisibleOnAllWorkspaces', true, { visibleOnFullScreen: true }],
  ]);
});

test('WindowsAdapter.getSelectedText restores clipboard on copy and ignores stale clipboard when unchanged', async () => {
  const adapter = new WindowsAdapter();

  // When helper reports CHANGED, returns newly copied text and restores previous clipboard.
  fakeElectron.clipboard.writeText('old clipboard');
  adapter._requestCopy = async () => {
    fakeElectron.clipboard.writeText('  newly highlighted  ');
    return 'CHANGED';
  };
  const copied = await adapter.getSelectedText();
  assert.equal(copied, 'newly highlighted');
  assert.equal(fakeElectron.clipboard.readText(), 'old clipboard');

  // When helper reports UNCHANGED, returns empty string instead of stale clipboard text.
  adapter._requestCopy = async () => 'UNCHANGED';
  const unchanged = await adapter.getSelectedText();
  assert.equal(unchanged, '');
  assert.equal(fakeElectron.clipboard.readText(), 'old clipboard');
});
