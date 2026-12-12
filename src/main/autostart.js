'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const DESKTOP_FILENAME = 'expobot.desktop';

function getElectronApp() {
  try {
    const electron = require('electron');
    if (electron && electron.app) {
      return electron.app;
    }
  } catch (_) {
    // Plain Node.js runtime (tests)
  }
  return null;
}

function getLinuxAutostartDir(options = {}) {
  if (typeof options.autostartDir === 'string' && options.autostartDir.trim()) {
    return options.autostartDir.trim();
  }
  const env = options.env || process.env;
  const xdgConfig = typeof env.XDG_CONFIG_HOME === 'string' && env.XDG_CONFIG_HOME.trim()
    ? env.XDG_CONFIG_HOME.trim()
    : path.join(options.homeDir || os.homedir(), '.config');
  return path.join(xdgConfig, 'autostart');
}

function quoteDesktopExecArg(value) {
  const str = String(value || '');
  if (!str) return '""';
  if (/[\s"'\\`$]/.test(str)) {
    return '"' + str.replace(/([\\"`$])/g, '\\$1') + '"';
  }
  return str;
}

function buildLinuxExecCommand(options = {}) {
  const env = options.env || process.env;
  const electronApp = options.electronApp !== undefined ? options.electronApp : getElectronApp();
  const execPath = options.execPath || process.execPath;
  const isPackaged =
    typeof options.isPackaged === 'boolean'
      ? options.isPackaged
      : Boolean(electronApp && electronApp.isPackaged);

  if (typeof env.APPIMAGE === 'string' && env.APPIMAGE.trim()) {
    return `${quoteDesktopExecArg(env.APPIMAGE.trim())} --hidden`;
  }

  if (isPackaged) {
    return `${quoteDesktopExecArg(execPath)} --hidden`;
  }

  const appPath =
    options.appPath ||
    (electronApp && typeof electronApp.getAppPath === 'function'
      ? electronApp.getAppPath()
      : path.resolve(__dirname, '../..'));

  return `${quoteDesktopExecArg(execPath)} ${quoteDesktopExecArg(appPath)} --hidden`;
}

function buildLinuxDesktopEntry(options = {}) {
  const execCmd = buildLinuxExecCommand(options);
  const iconPath = options.iconPath || path.resolve(__dirname, '../../assets/icon.png');
  const lines = [
    '[Desktop Entry]',
    'Type=Application',
    'Version=1.0',
    'Name=Expobot',
    'Comment=Floating AI text explainer',
    `Exec=${execCmd}`,
    `Icon=${iconPath}`,
    'Terminal=false',
    'Categories=Utility;',
    'StartupNotify=false',
    'X-GNOME-Autostart-enabled=true',
  ];
  return lines.join('\n') + '\n';
}

function isAutoStartEnabled(options = {}) {
  const platform = options.platform || process.platform;

  if (platform === 'linux') {
    const desktopPath = path.join(getLinuxAutostartDir(options), DESKTOP_FILENAME);
    try {
      if (!fs.existsSync(desktopPath)) {
        return false;
      }
      const content = fs.readFileSync(desktopPath, 'utf8');
      if (/^\s*Hidden\s*=\s*true\s*$/im.test(content)) {
        return false;
      }
      if (/^\s*X-GNOME-Autostart-enabled\s*=\s*false\s*$/im.test(content)) {
        return false;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  const electronApp = options.electronApp !== undefined ? options.electronApp : getElectronApp();
  if (electronApp && typeof electronApp.getLoginItemSettings === 'function') {
    try {
      const settings = electronApp.getLoginItemSettings({ args: ['--hidden'] });
      return Boolean(settings && settings.openAtLogin);
    } catch (_) {
      return false;
    }
  }

  return false;
}

function setAutoStart(enabled, options = {}) {
  const shouldEnable = Boolean(enabled);
  const platform = options.platform || process.platform;

  if (platform === 'linux') {
    const dir = getLinuxAutostartDir(options);
    const desktopPath = path.join(dir, DESKTOP_FILENAME);

    try {
      if (shouldEnable) {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(desktopPath, buildLinuxDesktopEntry(options), {
          encoding: 'utf8',
          mode: 0o644,
        });
      } else if (fs.existsSync(desktopPath)) {
        fs.unlinkSync(desktopPath);
      }
      return { ok: true, enabled: shouldEnable, path: desktopPath };
    } catch (err) {
      return {
        ok: false,
        enabled: isAutoStartEnabled(options),
        error: err && err.message ? err.message : 'Failed to update Linux autostart entry.',
      };
    }
  }

  const electronApp = options.electronApp !== undefined ? options.electronApp : getElectronApp();
  if (electronApp && typeof electronApp.setLoginItemSettings === 'function') {
    try {
      const loginOpts = {
        openAtLogin: shouldEnable,
        args: ['--hidden'],
      };
      if (platform === 'darwin') {
        loginOpts.openAsHidden = true;
      }
      electronApp.setLoginItemSettings(loginOpts);
      return { ok: true, enabled: shouldEnable };
    } catch (err) {
      return {
        ok: false,
        enabled: isAutoStartEnabled(options),
        error: err && err.message ? err.message : 'Failed to update login item settings.',
      };
    }
  }

  return { ok: false, enabled: false, error: 'Auto-start is not supported in this runtime.' };
}

module.exports = {
  DESKTOP_FILENAME,
  getLinuxAutostartDir,
  buildLinuxExecCommand,
  buildLinuxDesktopEntry,
  isAutoStartEnabled,
  setAutoStart,
};
