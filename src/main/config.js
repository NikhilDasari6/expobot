'use strict';

const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULT_CONFIG = Object.freeze({
  apiKey: '',
  model: 'gemini-4-hydrogen',
  shortcut: 'CommandOrControl+Shift+E',
});

function getConfigPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function loadConfig() {
  const configPath = getConfigPath();
  let stored = {};

  try {
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        stored = parsed;
      }
    }
  } catch (err) {
    console.warn('[config] Failed to read config.json, using defaults:', err.message);
  }

  return {
    apiKey: typeof stored.apiKey === 'string' ? stored.apiKey : DEFAULT_CONFIG.apiKey,
    model: typeof stored.model === 'string' && stored.model.trim()
      ? stored.model.trim()
      : DEFAULT_CONFIG.model,
    shortcut: typeof stored.shortcut === 'string' && stored.shortcut.trim()
      ? stored.shortcut.trim()
      : DEFAULT_CONFIG.shortcut,
  };
}

function saveConfig(partial) {
  const current = loadConfig();
  const next = { ...current };

  if (partial && typeof partial === 'object') {
    if (partial.apiKey === null) {
      next.apiKey = '';
    } else if (typeof partial.apiKey === 'string' && partial.apiKey.trim().length > 0) {
      next.apiKey = partial.apiKey.trim();
    }

    if (typeof partial.model === 'string' && partial.model.trim().length > 0) {
      next.model = partial.model.trim();
    }

    if (typeof partial.shortcut === 'string' && partial.shortcut.trim().length > 0) {
      next.shortcut = partial.shortcut.trim();
    }
  }

  const configPath = getConfigPath();
  const dir = path.dirname(configPath);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(next, null, 2) + '\n', {
    encoding: 'utf8',
    mode: 0o600,
  });

  try {
    fs.chmodSync(configPath, 0o600);
  } catch (_) {
    // Ignore chmod errors on filesystems that do not support POSIX permissions.
  }

  return next;
}

function getEffectiveApiKey(config) {
  const cfg = config || loadConfig();
  if (cfg.apiKey && cfg.apiKey.trim()) {
    return cfg.apiKey.trim();
  }
  if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()) {
    return process.env.GEMINI_API_KEY.trim();
  }
  return '';
}

function maskApiKey(apiKey) {
  if (!apiKey || typeof apiKey !== 'string') {
    return '';
  }
  const trimmed = apiKey.trim();
  if (!trimmed) {
    return '';
  }
  if (trimmed.length <= 8) {
    return '••••••••';
  }
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

module.exports = {
  DEFAULT_CONFIG,
  getConfigPath,
  loadConfig,
  saveConfig,
  getEffectiveApiKey,
  maskApiKey,
};
