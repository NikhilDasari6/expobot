'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  DEFAULT_CONFIG,
  loadConfig,
  saveConfig,
  getEffectiveApiKey,
  isProviderReady,
  maskApiKey,
} = require('../src/main/config');

function withTempConfigPath(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expobot-config-test-'));
  const configPath = path.join(dir, 'config.json');
  try {
    return fn(configPath, dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('loadConfig returns defaults when config file does not exist', () => {
  withTempConfigPath((configPath) => {
    const cfg = loadConfig(configPath);
    assert.deepEqual(cfg, { ...DEFAULT_CONFIG });
  });
});

test('saveConfig and loadConfig round-trip all extended settings fields', () => {
  withTempConfigPath((configPath) => {
    const saved = saveConfig(
      {
        provider: 'ollama',
        apiKey: '  sk-test-1234567890  ',
        model: 'gemini-3.5-flash-lite',
        ollamaBaseUrl: 'http://127.0.0.1:11434/v1',
        ollamaModel: 'qwen2.5:3b',
        style: 'code',
        theme: 'light',
        shortcut: 'CommandOrControl+Shift+X',
        autoStart: true,
        hasCompletedOnboarding: true,
      },
      configPath
    );

    assert.equal(saved.provider, 'ollama');
    assert.equal(saved.apiKey, 'sk-test-1234567890');
    assert.equal(saved.model, 'gemini-3.5-flash-lite');
    assert.equal(saved.ollamaBaseUrl, 'http://127.0.0.1:11434/v1');
    assert.equal(saved.ollamaModel, 'qwen2.5:3b');
    assert.equal(saved.style, 'code');
    assert.equal(saved.theme, 'light');
    assert.equal(saved.shortcut, 'CommandOrControl+Shift+X');
    assert.equal(saved.autoStart, true);
    assert.equal(saved.hasCompletedOnboarding, true);

    const reloaded = loadConfig(configPath);
    assert.deepEqual(reloaded, saved);

    // Clearing apiKey with null works cleanly while preserving other fields.
    const cleared = saveConfig({ apiKey: null, theme: 'system' }, configPath);
    assert.equal(cleared.apiKey, '');
    assert.equal(cleared.theme, 'system');
    assert.equal(cleared.ollamaModel, 'qwen2.5:3b');
  });
});

test('loadConfig and saveConfig safely ignore invalid values and corrupt JSON', () => {
  withTempConfigPath((configPath) => {
    fs.writeFileSync(configPath, '{not valid json', 'utf8');
    const fromCorrupt = loadConfig(configPath);
    assert.deepEqual(fromCorrupt, { ...DEFAULT_CONFIG });

    const saved = saveConfig(
      {
        provider: 'invalid-provider',
        style: 'invalid-style',
        theme: 'neon-rainbow',
      },
      configPath
    );
    assert.equal(saved.provider, DEFAULT_CONFIG.provider);
    assert.equal(saved.style, DEFAULT_CONFIG.style);
    assert.equal(saved.theme, DEFAULT_CONFIG.theme);
  });
});

test('maskApiKey masks short, normal, and empty keys safely', () => {
  assert.equal(maskApiKey(''), '');
  assert.equal(maskApiKey('   '), '');
  assert.equal(maskApiKey(null), '');
  assert.equal(maskApiKey('12345678'), '••••••••');
  assert.equal(maskApiKey('AIzaSyTestKey9876WXYZ'), 'AIza••••WXYZ');
});

test('getEffectiveApiKey prefers config key and falls back to GEMINI_API_KEY env', () => {
  const prevEnv = process.env.GEMINI_API_KEY;
  try {
    delete process.env.GEMINI_API_KEY;
    assert.equal(getEffectiveApiKey({ apiKey: '' }), '');
    assert.equal(getEffectiveApiKey({ apiKey: '  cfg-key  ' }), 'cfg-key');

    process.env.GEMINI_API_KEY = '  env-key-123  ';
    assert.equal(getEffectiveApiKey({ apiKey: '' }), 'env-key-123');
    assert.equal(getEffectiveApiKey({ apiKey: 'cfg-key' }), 'cfg-key');
  } finally {
    if (prevEnv === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = prevEnv;
    }
  }
});

test('isProviderReady handles Gemini key requirements and keyless Ollama', () => {
  const prevEnv = process.env.GEMINI_API_KEY;
  try {
    delete process.env.GEMINI_API_KEY;
    assert.equal(isProviderReady({ provider: 'gemini', apiKey: '' }), false);
    assert.equal(isProviderReady({ provider: 'gemini', apiKey: 'my-key' }), true);
    assert.equal(
      isProviderReady({ provider: 'ollama', apiKey: '', ollamaBaseUrl: 'http://localhost:11434/v1' }),
      true
    );
    assert.equal(
      isProviderReady({ provider: 'ollama', apiKey: '', ollamaBaseUrl: '   ' }),
      false
    );

    process.env.GEMINI_API_KEY = 'env-key';
    assert.equal(isProviderReady({ provider: 'gemini', apiKey: '' }), true);
  } finally {
    if (prevEnv === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = prevEnv;
    }
  }
});

test('loadConfig migrates legacy CommandOrControl+Shift+E shortcut to Alt+Shift+E once', () => {
  withTempConfigPath((configPath) => {
    // Legacy v1.2.0 config (no configVersion) using old default shortcut.
    fs.writeFileSync(
      configPath,
      JSON.stringify({
        provider: 'gemini',
        shortcut: 'CommandOrControl+Shift+E',
        hasCompletedOnboarding: true,
      }),
      'utf8'
    );

    const migrated = loadConfig(configPath);
    assert.equal(migrated.shortcut, 'Alt+Shift+E');
    assert.equal(migrated.configVersion, 2);

    // Persisted on disk so future loads know migration already ran.
    const onDisk = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert.equal(onDisk.shortcut, 'Alt+Shift+E');
    assert.equal(onDisk.configVersion, 2);

    // If a user explicitly chooses CommandOrControl+Shift+E later, keep their choice.
    const custom = saveConfig({ shortcut: 'CommandOrControl+Shift+E' }, configPath);
    assert.equal(custom.shortcut, 'CommandOrControl+Shift+E');
    assert.equal(loadConfig(configPath).shortcut, 'CommandOrControl+Shift+E');
  });

  withTempConfigPath((configPath) => {
    // Legacy config with a custom user shortcut should not be overwritten.
    fs.writeFileSync(
      configPath,
      JSON.stringify({ shortcut: 'Ctrl+Alt+X' }),
      'utf8'
    );
    assert.equal(loadConfig(configPath).shortcut, 'Ctrl+Alt+X');
  });
});
