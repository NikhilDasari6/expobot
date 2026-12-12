'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  DESKTOP_FILENAME,
  getLinuxAutostartDir,
  buildLinuxExecCommand,
  buildLinuxDesktopEntry,
  isAutoStartEnabled,
  setAutoStart,
} = require('../src/main/autostart');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'expobot-autostart-test-'));
}

test('getLinuxAutostartDir respects XDG_CONFIG_HOME and falls back to ~/.config', () => {
  assert.equal(
    getLinuxAutostartDir({ env: { XDG_CONFIG_HOME: '/tmp/custom-xdg' }, homeDir: '/home/u' }),
    path.join('/tmp/custom-xdg', 'autostart')
  );
  assert.equal(
    getLinuxAutostartDir({ env: {}, homeDir: '/home/u' }),
    path.join('/home/u', '.config', 'autostart')
  );
});

test('buildLinuxExecCommand handles AppImage, packaged binary, and dev mode', () => {
  assert.equal(
    buildLinuxExecCommand({ env: { APPIMAGE: '/opt/My Apps/Expobot.AppImage' }, isPackaged: true }),
    '"/opt/My Apps/Expobot.AppImage" --hidden'
  );
  assert.equal(
    buildLinuxExecCommand({ env: {}, execPath: '/usr/bin/expobot', isPackaged: true }),
    '/usr/bin/expobot --hidden'
  );
  assert.equal(
    buildLinuxExecCommand({
      env: {},
      execPath: '/usr/bin/electron',
      appPath: '/home/user/expobot',
      isPackaged: false,
    }),
    '/usr/bin/electron /home/user/expobot --hidden'
  );
});

test('Linux setAutoStart creates and removes XDG .desktop entry cleanly', () => {
  const tmpDir = makeTempDir();
  const autostartDir = path.join(tmpDir, 'autostart');
  const opts = {
    platform: 'linux',
    autostartDir,
    env: {},
    execPath: '/usr/bin/electron',
    appPath: '/home/user/expobot',
    isPackaged: false,
    iconPath: '/home/user/expobot/assets/icon.png',
  };

  try {
    assert.equal(isAutoStartEnabled(opts), false);

    const enabledRes = setAutoStart(true, opts);
    assert.equal(enabledRes.ok, true);
    assert.equal(enabledRes.enabled, true);
    assert.equal(isAutoStartEnabled(opts), true);

    const desktopPath = path.join(autostartDir, DESKTOP_FILENAME);
    const content = fs.readFileSync(desktopPath, 'utf8');
    assert.match(content, /^\[Desktop Entry\]/m);
    assert.match(content, /^Name=Expobot$/m);
    assert.match(content, /^Exec=\/usr\/bin\/electron \/home\/user\/expobot --hidden$/m);
    assert.match(content, /^X-GNOME-Autostart-enabled=true$/m);

    // Turning off removes the desktop file
    const disabledRes = setAutoStart(false, opts);
    assert.equal(disabledRes.ok, true);
    assert.equal(disabledRes.enabled, false);
    assert.equal(fs.existsSync(desktopPath), false);
    assert.equal(isAutoStartEnabled(opts), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Windows and macOS delegate auto-start to Electron setLoginItemSettings', () => {
  let stored = false;
  let lastArgs = null;
  const fakeApp = {
    getLoginItemSettings() {
      return { openAtLogin: stored };
    },
    setLoginItemSettings(settings) {
      stored = Boolean(settings.openAtLogin);
      lastArgs = settings;
    },
  };

  const winRes = setAutoStart(true, { platform: 'win32', electronApp: fakeApp });
  assert.equal(winRes.ok, true);
  assert.equal(isAutoStartEnabled({ platform: 'win32', electronApp: fakeApp }), true);
  assert.deepEqual(lastArgs, { openAtLogin: true, args: ['--hidden'] });

  const macRes = setAutoStart(true, { platform: 'darwin', electronApp: fakeApp });
  assert.equal(macRes.ok, true);
  assert.deepEqual(lastArgs, { openAtLogin: true, openAsHidden: true, args: ['--hidden'] });

  const offRes = setAutoStart(false, { platform: 'win32', electronApp: fakeApp });
  assert.equal(offRes.ok, true);
  assert.equal(isAutoStartEnabled({ platform: 'win32', electronApp: fakeApp }), false);
});
