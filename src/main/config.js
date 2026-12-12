'use strict';

const fs = require('fs');
const path = require('path');

const VALID_PROVIDERS = new Set(['gemini', 'ollama']);
const VALID_STYLES = new Set(['concise', 'detailed', 'eli5', 'code']);
const VALID_THEMES = new Set(['dark', 'light', 'system']);

const CONFIG_VERSION = 2;
const LEGACY_DEFAULT_SHORTCUT = 'CommandOrControl+Shift+E';

const DEFAULT_CONFIG = Object.freeze({
  configVersion: CONFIG_VERSION,
  provider: 'gemini',
  apiKey: '',
  model: 'gemini-4-hydrogen',
  ollamaBaseUrl: 'http://localhost:11434/v1',
  ollamaModel: 'llama3.2',
  style: 'concise',
  theme: 'dark',
  shortcut: 'Alt+Shift+E',
  autoStart: false,
  hasCompletedOnboarding: false,
});

function getConfigPath(customPath) {
  if (typeof customPath === 'string' && customPath.trim().length > 0) {
    return customPath.trim();
  }
  const { app } = require('electron');
  return path.join(app.getPath('userData'), 'config.json');
}

function loadConfig(customPath) {
  const configPath = getConfigPath(customPath);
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
    if (process.env.EXPOBOT_DEBUG === '1') {
      console.warn('[config] Failed to read config.json, using defaults:', err.message);
    }
  }

  const provider =
    typeof stored.provider === 'string' && VALID_PROVIDERS.has(stored.provider.trim())
      ? stored.provider.trim()
      : DEFAULT_CONFIG.provider;

  const style =
    typeof stored.style === 'string' && VALID_STYLES.has(stored.style.trim())
      ? stored.style.trim()
      : DEFAULT_CONFIG.style;

  const theme =
    typeof stored.theme === 'string' && VALID_THEMES.has(stored.theme.trim())
      ? stored.theme.trim()
      : DEFAULT_CONFIG.theme;

  const storedVersion =
    typeof stored.configVersion === 'number' && Number.isFinite(stored.configVersion)
      ? stored.configVersion
      : 1;

  const rawShortcut =
    typeof stored.shortcut === 'string' && stored.shortcut.trim()
      ? stored.shortcut.trim()
      : DEFAULT_CONFIG.shortcut;

  const shouldMigrateLegacyShortcut =
    storedVersion < CONFIG_VERSION && rawShortcut === LEGACY_DEFAULT_SHORTCUT;

  const shortcut = shouldMigrateLegacyShortcut ? DEFAULT_CONFIG.shortcut : rawShortcut;

  const resolved = {
    configVersion: CONFIG_VERSION,
    provider,
    apiKey: typeof stored.apiKey === 'string' ? stored.apiKey : DEFAULT_CONFIG.apiKey,
    model:
      typeof stored.model === 'string' && stored.model.trim()
        ? stored.model.trim()
        : DEFAULT_CONFIG.model,
    ollamaBaseUrl:
      typeof stored.ollamaBaseUrl === 'string' && stored.ollamaBaseUrl.trim()
        ? stored.ollamaBaseUrl.trim()
        : DEFAULT_CONFIG.ollamaBaseUrl,
    ollamaModel:
      typeof stored.ollamaModel === 'string' && stored.ollamaModel.trim()
        ? stored.ollamaModel.trim()
        : DEFAULT_CONFIG.ollamaModel,
    style,
    theme,
    shortcut,
    autoStart: typeof stored.autoStart === 'boolean' ? stored.autoStart : DEFAULT_CONFIG.autoStart,
    hasCompletedOnboarding:
      typeof stored.hasCompletedOnboarding === 'boolean'
        ? stored.hasCompletedOnboarding
        : DEFAULT_CONFIG.hasCompletedOnboarding,
  };

  if (shouldMigrateLegacyShortcut && fs.existsSync(configPath)) {
    try {
      fs.writeFileSync(configPath, JSON.stringify(resolved, null, 2) + '\n', {
        encoding: 'utf8',
        mode: 0o600,
      });
    } catch (_) {
      // Ignore write errors during opportunistic migration.
    }
  }

  return resolved;
}

function saveConfig(partial, customPath) {
  const current = loadConfig(customPath);
  const next = { ...current };

  if (partial && typeof partial === 'object') {
    if (typeof partial.provider === 'string' && VALID_PROVIDERS.has(partial.provider.trim())) {
      next.provider = partial.provider.trim();
    }

    if (partial.apiKey === null) {
      next.apiKey = '';
    } else if (typeof partial.apiKey === 'string' && partial.apiKey.trim().length > 0) {
      next.apiKey = partial.apiKey.trim();
    }

    if (typeof partial.model === 'string' && partial.model.trim().length > 0) {
      next.model = partial.model.trim();
    }

    if (typeof partial.ollamaBaseUrl === 'string' && partial.ollamaBaseUrl.trim().length > 0) {
      next.ollamaBaseUrl = partial.ollamaBaseUrl.trim();
    }

    if (typeof partial.ollamaModel === 'string' && partial.ollamaModel.trim().length > 0) {
      next.ollamaModel = partial.ollamaModel.trim();
    }

    if (typeof partial.style === 'string' && VALID_STYLES.has(partial.style.trim())) {
      next.style = partial.style.trim();
    }

    if (typeof partial.theme === 'string' && VALID_THEMES.has(partial.theme.trim())) {
      next.theme = partial.theme.trim();
    }

    if (typeof partial.shortcut === 'string' && partial.shortcut.trim().length > 0) {
      next.shortcut = partial.shortcut.trim();
    }

    if (typeof partial.autoStart === 'boolean') {
      next.autoStart = partial.autoStart;
    }

    if (typeof partial.hasCompletedOnboarding === 'boolean') {
      next.hasCompletedOnboarding = partial.hasCompletedOnboarding;
    }
  }

  const configPath = getConfigPath(customPath);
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

function isProviderReady(config) {
  const cfg = config || loadConfig();
  if (cfg.provider === 'ollama') {
    return Boolean(typeof cfg.ollamaBaseUrl === 'string' && cfg.ollamaBaseUrl.trim().length > 0);
  }
  return Boolean(getEffectiveApiKey(cfg));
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
  VALID_PROVIDERS,
  VALID_STYLES,
  VALID_THEMES,
  getConfigPath,
  loadConfig,
  saveConfig,
  getEffectiveApiKey,
  isProviderReady,
  maskApiKey,
};
