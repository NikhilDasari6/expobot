/* Renderer controller for the Expobot floating card. */
(function () {
  'use strict';

  const MIN_WINDOW_HEIGHT = 180;
  const MAX_WINDOW_HEIGHT = 560;
  const DEFAULT_OLLAMA_URL = 'http://localhost:11434/v1';
  const DEFAULT_OLLAMA_MODEL = 'llama3.2';
  const DEFAULT_MODELS = [
    { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen' },
    { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
    { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite' },
    { id: 'gemini-4-neon', label: 'Gemini 4 Neon' }
  ];
  const DEFAULT_STYLES = [
    { id: 'concise', label: 'Concise' },
    { id: 'detailed', label: 'Detailed' },
    { id: 'eli5', label: 'Simple (ELI5)' },
    { id: 'code', label: 'Code & Technical' }
  ];

  function computeIsReady(cfg) {
    if (!cfg) return false;
    if (typeof cfg.isReady === 'boolean') return cfg.isReady;
    if (cfg.provider === 'ollama') {
      return Boolean(String(cfg.ollamaBaseUrl || '').trim());
    }
    return Boolean(cfg.hasApiKey);
  }

  function formatDisplayShortcut(shortcut, platform) {
    const raw = String(shortcut || 'Alt+Shift+E');
    const mod = platform === 'darwin' ? '⌘' : 'Ctrl';
    let formatted = raw.replace(/CommandOrControl|CmdOrCtrl/gi, mod);
    if (platform === 'darwin') {
      formatted = formatted.replace(/\bAlt\b/gi, '⌥');
    }
    return formatted;
  }

  // Safe no-op fallback if the preload IPC bridge is unavailable.
  function ensureBridge() {
    if (typeof window.explainer !== 'undefined') {
      return window.explainer;
    }

    const noopUnsub = function () {};
    return {
      async getSettings() { return null; },
      async saveSettings() { return { ok: false }; },
      async explainText() { return { ok: false }; },
      async askFollowUp() { return { ok: false }; },
      async abortStream() { return { ok: true }; },
      async setPinned(pinned) { return { pinned: Boolean(pinned) }; },
      async copyText() { return { ok: false }; },
      async hideWindow() { return { ok: true }; },
      async resizeWindow() { return { ok: true }; },
      async openExternalUrl() { return { ok: false }; },
      async detectClipboardApiKey() { return { detected: false, masked: '' }; },
      async applyClipboardApiKey() { return { ok: false }; },
      async testConnection() { return { ok: false }; },
      async detectLocalOllama() { return { available: false, models: [] }; },
      onNewSelection: function () { return noopUnsub; },
      onStreamStart: function () { return noopUnsub; },
      onStreamChunk: function () { return noopUnsub; },
      onStreamDone: function () { return noopUnsub; },
      onStreamError: function () { return noopUnsub; },
      onPinChanged: function () { return noopUnsub; },
      onWindowShown: function () { return noopUnsub; }
    };
  }

  const bridge = ensureBridge();
  const md = window.MarkdownRenderer;

  // DOM references
  const els = {
    card: document.getElementById('card'),
    snippetText: document.getElementById('snippetText'),
    truncatedBadge: document.getElementById('truncatedBadge'),
    uploadImageBtn: document.getElementById('uploadImageBtn'),
    pinBtn: document.getElementById('pinBtn'),
    copyBtn: document.getElementById('copyBtn'),
    settingsBtn: document.getElementById('settingsBtn'),
    closeBtn: document.getElementById('closeBtn'),

    welcomeView: document.getElementById('welcomeView'),
    welcomeStepIntro: document.getElementById('welcomeStepIntro'),
    welcomeStepSetup: document.getElementById('welcomeStepSetup'),
    welcomeShortcutKbd: document.getElementById('welcomeShortcutKbd'),
    welcomeStartNote: document.getElementById('welcomeStartNote'),
    welcomeSkipBtn: document.getElementById('welcomeSkipBtn'),
    welcomeStartBtn: document.getElementById('welcomeStartBtn'),
    setupBackBtn: document.getElementById('setupBackBtn'),
    setupProviderSegmented: document.getElementById('setupProviderSegmented'),
    setupGeminiPanel: document.getElementById('setupGeminiPanel'),
    setupOllamaPanel: document.getElementById('setupOllamaPanel'),
    openAiStudioBtn: document.getElementById('openAiStudioBtn'),
    clipboardKeyBanner: document.getElementById('clipboardKeyBanner'),
    clipboardKeyMasked: document.getElementById('clipboardKeyMasked'),
    useClipboardKeyBtn: document.getElementById('useClipboardKeyBtn'),
    setupGeminiForm: document.getElementById('setupGeminiForm'),
    setupGeminiKeyInput: document.getElementById('setupGeminiKeyInput'),
    setupSkipBtn: document.getElementById('setupSkipBtn'),
    setupGeminiVerifyBtn: document.getElementById('setupGeminiVerifyBtn'),
    setupOllamaScanning: document.getElementById('setupOllamaScanning'),
    setupOllamaFound: document.getElementById('setupOllamaFound'),
    setupOllamaMissing: document.getElementById('setupOllamaMissing'),
    setupOllamaModelSelect: document.getElementById('setupOllamaModelSelect'),
    setupOllamaSkipBtn: document.getElementById('setupOllamaSkipBtn'),
    setupOllamaConnectBtn: document.getElementById('setupOllamaConnectBtn'),
    openOllamaSiteBtn: document.getElementById('openOllamaSiteBtn'),
    rescanOllamaBtn: document.getElementById('rescanOllamaBtn'),
    rescanOllamaFoundBtn: document.getElementById('rescanOllamaFoundBtn'),
    setupStatus: document.getElementById('setupStatus'),
    settingsGetKeyBtn: document.getElementById('settingsGetKeyBtn'),

    mainView: document.getElementById('mainView'),
    bodyScroll: document.getElementById('bodyScroll'),
    emptyState: document.getElementById('emptyState'),
    emptyForm: document.getElementById('emptyForm'),
    emptyInput: document.getElementById('emptyInput'),
    emptyUploadBtn: document.getElementById('emptyUploadBtn'),
    emptyApiLink: document.getElementById('emptyApiLink'),
    emptySubmitBtn: document.getElementById('emptySubmitBtn'),

    apiKeyNotice: document.getElementById('apiKeyNotice'),
    openSettingsFromNotice: document.getElementById('openSettingsFromNotice'),

    thread: document.getElementById('thread'),
    errorBanner: document.getElementById('errorBanner'),
    errorMessage: document.getElementById('errorMessage'),
    errorSettingsBtn: document.getElementById('errorSettingsBtn'),

    chipsBar: document.getElementById('chipsBar'),
    promptFooter: document.getElementById('promptFooter'),
    pendingAttachment: document.getElementById('pendingAttachment'),
    pendingAttachmentImg: document.getElementById('pendingAttachmentImg'),
    pendingAttachmentName: document.getElementById('pendingAttachmentName'),
    removeAttachmentBtn: document.getElementById('removeAttachmentBtn'),
    promptForm: document.getElementById('promptForm'),
    attachImageBtn: document.getElementById('attachImageBtn'),
    promptInput: document.getElementById('promptInput'),
    sendBtn: document.getElementById('sendBtn'),
    stopBtn: document.getElementById('stopBtn'),
    dropOverlay: document.getElementById('dropOverlay'),

    settingsView: document.getElementById('settingsView'),
    settingsForm: document.getElementById('settingsForm'),
    providerSegmented: document.getElementById('providerSegmented'),
    geminiFields: document.getElementById('geminiFields'),
    ollamaFields: document.getElementById('ollamaFields'),
    apiKeyInput: document.getElementById('apiKeyInput'),
    toggleKeyBtn: document.getElementById('toggleKeyBtn'),
    apiKeyHint: document.getElementById('apiKeyHint'),
    modelSelect: document.getElementById('modelSelect'),
    ollamaBaseUrlInput: document.getElementById('ollamaBaseUrlInput'),
    ollamaModelInput: document.getElementById('ollamaModelInput'),
    ollamaApiKeyInput: document.getElementById('ollamaApiKeyInput'),
    toggleOllamaKeyBtn: document.getElementById('toggleOllamaKeyBtn'),
    ollamaApiKeyHint: document.getElementById('ollamaApiKeyHint'),
    styleSelect: document.getElementById('styleSelect'),
    themeSegmented: document.getElementById('themeSegmented'),
    shortcutInput: document.getElementById('shortcutInput'),
    linuxShortcutHint: document.getElementById('linuxShortcutHint'),
    autoStartSwitch: document.getElementById('autoStartSwitch'),
    settingsStatus: document.getElementById('settingsStatus'),
    cancelSettingsBtn: document.getElementById('cancelSettingsBtn'),
    saveSettingsBtn: document.getElementById('saveSettingsBtn')
  };

  // UI state
  const state = {
    view: 'main', // 'welcome' | 'main' | 'settings'
    pinned: true,
    streaming: false,
    hasExplanation: false,
    selectedText: '',
    activeImage: null,
    pendingFollowUpImage: null,
    truncated: false,
    latestAssistantText: '',
    activeTurnEl: null,
    userScrolledUp: false,
    activeThemeChoice: 'dark',
    formProvider: 'gemini',
    formTheme: 'dark',
    formAutoStart: false,
    welcomeStep: 'intro', // 'intro' | 'setup'
    setupProvider: 'gemini',
    setupOllamaBaseUrl: DEFAULT_OLLAMA_URL,
    settings: {
      provider: 'gemini',
      apiKeyMasked: '',
      hasApiKey: false,
      isReady: false,
      model: 'gemini-4-hydrogen',
      models: DEFAULT_MODELS.slice(),
      ollamaBaseUrl: DEFAULT_OLLAMA_URL,
      ollamaModel: DEFAULT_OLLAMA_MODEL,
      style: 'concise',
      styles: DEFAULT_STYLES.slice(),
      theme: 'dark',
      shortcut: 'Alt+Shift+E',
      autoStart: false,
      hasCompletedOnboarding: false,
      isWayland: false,
      shortcutRegistered: true,
      platform: 'linux'
    },
    lastRequestedHeight: 0,
    resizeRaf: null,
    copyTimer: null
  };

  // --- Theme management (dark | light | system) ---

  const systemThemeQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: light)')
      : null;

  function normalizeTheme(theme) {
    if (theme === 'light' || theme === 'dark' || theme === 'system') {
      return theme;
    }
    return 'dark';
  }

  function applyTheme(themeChoice) {
    const choice = normalizeTheme(themeChoice);
    state.activeThemeChoice = choice;
    let resolved = choice;
    if (choice === 'system') {
      resolved = systemThemeQuery && systemThemeQuery.matches ? 'light' : 'dark';
    }
    document.documentElement.dataset.theme = resolved;
  }

  if (systemThemeQuery) {
    const onSystemThemeChange = function () {
      if (state.activeThemeChoice === 'system') {
        applyTheme('system');
      }
    };
    if (typeof systemThemeQuery.addEventListener === 'function') {
      systemThemeQuery.addEventListener('change', onSystemThemeChange);
    } else if (typeof systemThemeQuery.addListener === 'function') {
      systemThemeQuery.addListener(onSystemThemeChange);
    }
  }

  // --- Helpers ---

  function formatSnippet(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return 'Expobot';
    const quoted = clean.length > 72 ? clean.slice(0, 72).trimEnd() + '…' : clean;
    return '“' + quoted + '”';
  }

  function showSetupStatus(message, isError) {
    if (!els.setupStatus) return;
    if (!message) {
      els.setupStatus.hidden = true;
      els.setupStatus.textContent = '';
      els.setupStatus.classList.remove('is-error');
      return;
    }
    els.setupStatus.textContent = message;
    els.setupStatus.classList.toggle('is-error', Boolean(isError));
    els.setupStatus.hidden = false;
    scheduleResize();
  }

  async function checkClipboardForGeminiKey() {
    if (
      state.view !== 'welcome' ||
      state.welcomeStep !== 'setup' ||
      state.setupProvider !== 'gemini' ||
      typeof bridge.detectClipboardApiKey !== 'function'
    ) {
      return;
    }
    try {
      const res = await bridge.detectClipboardApiKey();
      if (res && res.detected && res.masked) {
        if (els.clipboardKeyMasked) els.clipboardKeyMasked.textContent = res.masked;
        if (els.clipboardKeyBanner) els.clipboardKeyBanner.hidden = false;
      } else if (els.clipboardKeyBanner) {
        els.clipboardKeyBanner.hidden = true;
      }
      scheduleResize();
    } catch (_) {
      // Ignore clipboard probe failures.
    }
  }

  async function scanLocalOllamaForSetup() {
    if (!els.setupOllamaScanning || !els.setupOllamaFound || !els.setupOllamaMissing) return;
    els.setupOllamaScanning.hidden = false;
    els.setupOllamaFound.hidden = true;
    els.setupOllamaMissing.hidden = true;
    showSetupStatus('', false);
    scheduleResize();

    try {
      const res = await bridge.detectLocalOllama(state.settings.ollamaBaseUrl || DEFAULT_OLLAMA_URL);
      els.setupOllamaScanning.hidden = true;
      if (res && res.available) {
        state.setupOllamaBaseUrl = res.baseUrl || DEFAULT_OLLAMA_URL;
        const models = Array.isArray(res.models) && res.models.length
          ? res.models
          : [state.settings.ollamaModel || DEFAULT_OLLAMA_MODEL];
        els.setupOllamaModelSelect.innerHTML = '';
        models.forEach(function (name) {
          const opt = document.createElement('option');
          opt.value = name;
          opt.textContent = name;
          els.setupOllamaModelSelect.appendChild(opt);
        });
        els.setupOllamaFound.hidden = false;
      } else {
        els.setupOllamaMissing.hidden = false;
      }
    } catch (_) {
      els.setupOllamaScanning.hidden = true;
      els.setupOllamaMissing.hidden = false;
    }
    scheduleResize();
  }

  function setSetupProvider(provider) {
    const next = provider === 'ollama' ? 'ollama' : 'gemini';
    state.setupProvider = next;
    showSetupStatus('', false);

    if (els.setupProviderSegmented) {
      els.setupProviderSegmented.querySelectorAll('.segmented-btn').forEach(function (btn) {
        btn.setAttribute('aria-checked', String(btn.getAttribute('data-setup-provider') === next));
      });
    }
    if (els.setupGeminiPanel) els.setupGeminiPanel.hidden = next !== 'gemini';
    if (els.setupOllamaPanel) els.setupOllamaPanel.hidden = next !== 'ollama';

    if (next === 'gemini') {
      checkClipboardForGeminiKey();
    } else {
      scanLocalOllamaForSetup();
    }
    scheduleResize();
  }

  function setWelcomeStep(step) {
    const next = step === 'setup' ? 'setup' : 'intro';
    state.welcomeStep = next;
    showSetupStatus('', false);
    if (els.welcomeStepIntro) els.welcomeStepIntro.hidden = next !== 'intro';
    if (els.welcomeStepSetup) els.welcomeStepSetup.hidden = next !== 'setup';
    if (next === 'setup') {
      setSetupProvider(state.settings.provider === 'ollama' ? 'ollama' : 'gemini');
    } else {
      updateWelcomeContent();
    }
    scheduleResize();
  }

  function updateWelcomeContent() {
    if (!els.welcomeView) return;
    if (els.welcomeShortcutKbd) {
      els.welcomeShortcutKbd.textContent = formatDisplayShortcut(
        state.settings.shortcut,
        state.settings.platform
      );
    }
    if (state.settings.isReady) {
      if (els.welcomeStartNote) {
        els.welcomeStartNote.textContent = 'You are all set — highlight any text or paste a snippet to try it out.';
      }
      if (els.welcomeStartBtn) {
        els.welcomeStartBtn.textContent = 'Start using Expobot';
      }
      if (els.welcomeSkipBtn) {
        els.welcomeSkipBtn.hidden = true;
      }
    } else {
      if (els.welcomeStartNote) {
        els.welcomeStartNote.textContent =
          'Takes 15 seconds to connect a free Gemini key or local Ollama.';
      }
      if (els.welcomeStartBtn) {
        els.welcomeStartBtn.textContent = 'Quick setup';
      }
      if (els.welcomeSkipBtn) {
        els.welcomeSkipBtn.hidden = false;
      }
    }
  }

  function updateHeader() {
    if (state.view === 'settings') {
      els.snippetText.textContent = 'Settings';
      els.snippetText.title = 'Settings';
      els.truncatedBadge.hidden = true;
    } else if (state.view === 'welcome') {
      els.snippetText.textContent = 'Expobot';
      els.snippetText.title = 'Welcome to Expobot';
      els.truncatedBadge.hidden = true;
    } else if (state.selectedText) {
      els.snippetText.textContent = formatSnippet(state.selectedText);
      els.snippetText.title = state.selectedText.slice(0, 300);
      els.truncatedBadge.hidden = !state.truncated;
    } else if (state.activeImage) {
      const label = state.activeImage.name || 'Screenshot';
      els.snippetText.textContent = label;
      els.snippetText.title = label;
      els.truncatedBadge.hidden = true;
    } else {
      els.snippetText.textContent = 'Expobot';
      els.snippetText.title = '';
      els.truncatedBadge.hidden = true;
    }
  }

  function updateControls() {
    els.pinBtn.setAttribute('aria-pressed', String(state.pinned));
    els.pinBtn.title = state.pinned ? 'Unpin window' : 'Pin window on top';
    els.settingsBtn.setAttribute('aria-pressed', String(state.view === 'settings'));

    const hasCopyable = Boolean(state.latestAssistantText && state.latestAssistantText.trim());
    els.copyBtn.disabled = !hasCopyable;

    // Prompt bar buttons
    els.stopBtn.hidden = !state.streaming;
    els.sendBtn.hidden = state.streaming;
    els.sendBtn.disabled = !(els.promptInput.value.trim() || state.pendingFollowUpImage);
    if (els.attachImageBtn) {
      els.attachImageBtn.disabled = state.streaming;
    }

    // Prompt footer visible once a selection, image, or explanation exists
    const showFooter = Boolean(
      state.selectedText || state.activeImage || state.hasExplanation || state.streaming
    );
    els.promptFooter.hidden = !showFooter;

    // Refinement chips shown only once an explanation is present
    const chipsVisible = state.hasExplanation && els.apiKeyNotice.hidden;
    if (chipsVisible && els.chipsBar.hidden) {
      els.chipsBar.hidden = false;
      els.chipsBar.classList.add('is-entering');
      requestAnimationFrame(function () {
        els.chipsBar.classList.remove('is-entering');
      });
    } else if (!chipsVisible) {
      els.chipsBar.hidden = true;
    }

    const chipButtons = els.chipsBar.querySelectorAll('.chip');
    chipButtons.forEach(function (btn) {
      btn.disabled = state.streaming;
    });

    // Empty state provider setup shortcut link (only shown when provider is not ready)
    els.emptyApiLink.hidden = Boolean(state.settings.isReady);
    els.emptyApiLink.textContent =
      state.settings.provider === 'ollama' ? 'Configure Ollama' : 'Add Gemini API key';

    els.card.dataset.view = state.view;
    els.card.dataset.state =
      state.selectedText || state.activeImage || state.hasExplanation ? 'active' : 'empty';
  }

  function clearError() {
    els.errorBanner.hidden = true;
    els.errorMessage.textContent = '';
    els.errorSettingsBtn.hidden = true;
  }

  function showError(message, showSettingsAction) {
    els.errorMessage.textContent = message || 'Something went wrong while generating the explanation.';
    els.errorSettingsBtn.hidden = !showSettingsAction;
    els.errorBanner.hidden = false;
    scheduleResize();
  }

  function scrollToBottomIfFollowing() {
    if (state.userScrolledUp) return;
    els.bodyScroll.scrollTop = els.bodyScroll.scrollHeight;
  }

  function scheduleResize() {
    if (state.resizeRaf !== null) return;
    state.resizeRaf = requestAnimationFrame(function () {
      state.resizeRaf = null;
      const framePadding = 16; // 8px top + 8px bottom
      const headerHeight = els.card.querySelector('.card-header').offsetHeight;
      let contentHeight = 0;

      if (state.view === 'settings') {
        contentHeight = headerHeight + els.settingsView.scrollHeight + 4;
      } else if (state.view === 'welcome' && els.welcomeView) {
        contentHeight = headerHeight + els.welcomeView.scrollHeight + 4;
      } else {
        const bodyContent = els.bodyScroll.scrollHeight;
        const chipsHeight = els.chipsBar.hidden ? 0 : els.chipsBar.offsetHeight;
        const footerHeight = els.promptFooter.hidden ? 0 : els.promptFooter.offsetHeight;
        contentHeight = headerHeight + bodyContent + chipsHeight + footerHeight + 2;
      }

      const desired = Math.max(
        MIN_WINDOW_HEIGHT,
        Math.min(MAX_WINDOW_HEIGHT, Math.ceil(contentHeight + framePadding))
      );

      if (Math.abs(desired - state.lastRequestedHeight) >= 2) {
        state.lastRequestedHeight = desired;
        if (typeof bridge.resizeWindow === 'function') {
          bridge.resizeWindow(desired);
        }
      }
    });
  }

  // --- View switching ---

  function setView(nextView) {
    if (state.view === nextView) return;
    const prevView = state.view;
    state.view = nextView;

    const views = {
      welcome: els.welcomeView,
      main: els.mainView,
      settings: els.settingsView
    };

    Object.keys(views).forEach(function (key) {
      if (views[key]) {
        views[key].hidden = key !== nextView;
      }
    });

    const incoming = views[nextView];
    if (incoming) {
      incoming.classList.add('is-entering');
      requestAnimationFrame(function () {
        incoming.classList.remove('is-entering');
      });
    }

    if (nextView === 'settings') {
      els.settingsStatus.hidden = true;
      loadSettingsIntoForm();
    } else if (nextView === 'welcome') {
      setWelcomeStep('intro');
    } else if (prevView === 'settings') {
      // Revert any unsaved theme preview when leaving settings
      applyTheme(state.settings.theme);
    }

    updateHeader();
    updateControls();
    scheduleResize();
  }

  async function completeOnboarding(targetView) {
    state.settings.hasCompletedOnboarding = true;
    try {
      await bridge.saveSettings({ hasCompletedOnboarding: true });
    } catch (_) {
      // Non-fatal: still transition cleanly to the requested view.
    }
    setView(targetView);
  }

  // --- Settings ---

  function setFormProvider(provider) {
    const next = provider === 'ollama' ? 'ollama' : 'gemini';
    state.formProvider = next;

    const buttons = els.providerSegmented.querySelectorAll('.segmented-btn');
    buttons.forEach(function (btn) {
      const isSelected = btn.getAttribute('data-provider') === next;
      btn.setAttribute('aria-checked', String(isSelected));
    });

    els.geminiFields.hidden = next !== 'gemini';
    els.ollamaFields.hidden = next !== 'ollama';
    scheduleResize();
  }

  function setFormTheme(theme, preview) {
    const next = normalizeTheme(theme);
    state.formTheme = next;

    const buttons = els.themeSegmented.querySelectorAll('.segmented-btn');
    buttons.forEach(function (btn) {
      const isSelected = btn.getAttribute('data-theme-choice') === next;
      btn.setAttribute('aria-checked', String(isSelected));
    });

    if (preview) {
      applyTheme(next);
    }
  }

  async function refreshSettings() {
    try {
      const data = await bridge.getSettings();
      if (data && typeof data === 'object') {
        const provider = data.provider === 'ollama' ? 'ollama' : 'gemini';
        const ollamaBaseUrl = data.ollamaBaseUrl || DEFAULT_OLLAMA_URL;
        const hasApiKey = Boolean(data.hasApiKey);
        const isReady = computeIsReady({
          provider: provider,
          ollamaBaseUrl: ollamaBaseUrl,
          hasApiKey: hasApiKey,
          isReady: data.isReady
        });

        state.settings = {
          provider: provider,
          apiKeyMasked: data.apiKeyMasked || '',
          hasApiKey: hasApiKey,
          isReady: isReady,
          model: data.model || 'gemini-4-hydrogen',
          models: Array.isArray(data.models) && data.models.length ? data.models : DEFAULT_MODELS.slice(),
          ollamaBaseUrl: ollamaBaseUrl,
          ollamaModel: data.ollamaModel || DEFAULT_OLLAMA_MODEL,
          style: data.style || 'concise',
          styles: Array.isArray(data.styles) && data.styles.length ? data.styles : DEFAULT_STYLES.slice(),
          theme: normalizeTheme(data.theme),
          shortcut: data.shortcut || 'Alt+Shift+E',
          autoStart: Boolean(data.autoStart),
          hasCompletedOnboarding: Boolean(data.hasCompletedOnboarding),
          isWayland: Boolean(data.isWayland),
          shortcutRegistered: data.shortcutRegistered !== false,
          platform: data.platform || 'linux'
        };
      }
    } catch (_) {
      // Keep current in-memory defaults if IPC is temporarily unavailable.
    }
    if (state.view !== 'settings') {
      applyTheme(state.settings.theme);
    }
    updateWelcomeContent();
    updateControls();
  }

  async function loadSettingsIntoForm() {
    await refreshSettings();

    // Provider segmented control
    setFormProvider(state.settings.provider);

    // Populate Gemini model selector
    els.modelSelect.innerHTML = '';
    state.settings.models.forEach(function (m) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.label || m.id;
      if (m.id === state.settings.model) {
        opt.selected = true;
      }
      els.modelSelect.appendChild(opt);
    });

    // Populate Explainer Style selector
    els.styleSelect.innerHTML = '';
    state.settings.styles.forEach(function (s) {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.label || s.id;
      if (s.id === state.settings.style) {
        opt.selected = true;
      }
      els.styleSelect.appendChild(opt);
    });

    // Appearance segmented control
    setFormTheme(state.settings.theme, true);

    // Gemini API key input: leave value blank if already saved, show masked placeholder
    els.apiKeyInput.value = '';
    els.apiKeyInput.type = 'password';
    els.toggleKeyBtn.textContent = 'Show';
    els.toggleKeyBtn.setAttribute('aria-pressed', 'false');

    if (state.settings.hasApiKey && state.settings.apiKeyMasked) {
      els.apiKeyInput.placeholder = state.settings.apiKeyMasked + ' (leave blank to keep)';
      els.apiKeyHint.textContent = 'API key is configured. Paste a new key to replace it.';
    } else if (state.settings.hasApiKey) {
      els.apiKeyInput.placeholder = 'Configured via environment (paste to override)';
      els.apiKeyHint.textContent = 'Using saved or environment API key.';
    } else {
      els.apiKeyInput.placeholder = 'Paste your Gemini API key';
      els.apiKeyHint.textContent = 'Stored locally on this machine.';
    }

    // Ollama / OpenAI-compatible inputs
    els.ollamaBaseUrlInput.value = state.settings.ollamaBaseUrl || DEFAULT_OLLAMA_URL;
    els.ollamaModelInput.value = state.settings.ollamaModel || DEFAULT_OLLAMA_MODEL;
    els.ollamaApiKeyInput.value = '';
    els.ollamaApiKeyInput.type = 'password';
    els.toggleOllamaKeyBtn.textContent = 'Show';
    els.toggleOllamaKeyBtn.setAttribute('aria-pressed', 'false');
    els.ollamaApiKeyInput.placeholder = state.settings.apiKeyMasked
      ? state.settings.apiKeyMasked + ' (optional)'
      : 'Optional for OpenRouter, Groq, or custom endpoints';
    els.ollamaApiKeyHint.textContent = 'No API key needed for local Ollama.';

    els.shortcutInput.value = state.settings.shortcut || 'Alt+Shift+E';
    if (els.linuxShortcutHint) {
      els.linuxShortcutHint.hidden = !(
        state.settings.platform === 'linux' && !state.settings.shortcutRegistered
      );
    }
    state.formAutoStart = Boolean(state.settings.autoStart);
    if (els.autoStartSwitch) {
      els.autoStartSwitch.setAttribute('aria-checked', String(state.formAutoStart));
    }
    scheduleResize();
  }

  function setPendingFollowUpImage(image) {
    state.pendingFollowUpImage = image || null;
    if (els.pendingAttachment && els.pendingAttachmentImg && els.pendingAttachmentName) {
      if (state.pendingFollowUpImage && state.pendingFollowUpImage.dataUrl) {
        els.pendingAttachmentImg.src = state.pendingFollowUpImage.dataUrl;
        els.pendingAttachmentName.textContent = state.pendingFollowUpImage.name || 'Screenshot';
        els.pendingAttachment.hidden = false;
      } else {
        els.pendingAttachment.hidden = true;
        els.pendingAttachmentImg.removeAttribute('src');
      }
    }
    updateControls();
    scheduleResize();
  }

  function appendImagePreviewCard(image) {
    if (!image || !image.dataUrl) return;
    const card = document.createElement('div');
    card.className = 'turn-image-card';

    const img = document.createElement('img');
    img.className = 'turn-image-preview';
    img.src = image.dataUrl;
    img.alt = image.name || 'Uploaded screenshot';

    const caption = document.createElement('span');
    caption.className = 'turn-image-caption';
    caption.textContent = image.name || 'Screenshot';

    card.appendChild(img);
    card.appendChild(caption);
    els.thread.appendChild(card);
  }

  function readImageFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        reject(new Error('Please drop or paste an image file (PNG, JPEG, WebP, GIF, or BMP).'));
        return;
      }
      const reader = new FileReader();
      reader.onload = function () {
        resolve({
          dataUrl: String(reader.result || ''),
          mimeType: file.type,
          name: file.name || 'Pasted screenshot'
        });
      };
      reader.onerror = function () {
        reject(new Error('Could not read the image file.'));
      };
      reader.readAsDataURL(file);
    });
  }

  async function explainUploadedImage(image, promptText) {
    if (!image || !image.dataUrl) return;
    if (state.view !== 'main') {
      setView('main');
    }
    try {
      const res = await bridge.explainImage({
        image: image,
        prompt: typeof promptText === 'string' ? promptText.trim() : ''
      });
      if (res && !res.ok && res.error) {
        showError(res.error, false);
      }
    } catch (_) {
      showError('Could not process that screenshot.', false);
    }
  }

  async function pickAndExplainScreenshot(promptText) {
    if (typeof bridge.pickScreenshot !== 'function') return;
    try {
      const res = await bridge.pickScreenshot();
      if (!res || res.canceled) return;
      if (!res.ok || !res.image) {
        showError((res && res.error) || 'Could not load screenshot.', false);
        return;
      }
      await explainUploadedImage(res.image, promptText || '');
    } catch (_) {
      showError('Could not open the file picker.', false);
    }
  }

  // --- Thread rendering ---

  function createAssistantTurn(streaming) {
    const turn = document.createElement('div');
    turn.className = 'turn-assistant';
    if (streaming) {
      turn.innerHTML =
        '<span class="stream-placeholder"><span class="stream-cursor" aria-hidden="true"></span>Thinking…</span>';
    }
    els.thread.appendChild(turn);
    return turn;
  }

  function renderAssistantTurn(turnEl, fullText, isStreaming) {
    if (!turnEl) return;
    if (!fullText) {
      turnEl.innerHTML = isStreaming
        ? '<span class="stream-placeholder"><span class="stream-cursor" aria-hidden="true"></span>Thinking…</span>'
        : '';
      return;
    }

    const html = md ? md.render(fullText) : fullText;
    turnEl.innerHTML = html;

    if (isStreaming) {
      const cursor = document.createElement('span');
      cursor.className = 'stream-cursor';
      cursor.setAttribute('aria-hidden', 'true');
      // Attach cursor inline inside the last paragraph or list item when possible
      const lastBlock = turnEl.lastElementChild;
      if (lastBlock && (lastBlock.tagName === 'P' || lastBlock.tagName === 'BLOCKQUOTE')) {
        lastBlock.appendChild(cursor);
      } else if (lastBlock && (lastBlock.tagName === 'UL' || lastBlock.tagName === 'OL') && lastBlock.lastElementChild) {
        lastBlock.lastElementChild.appendChild(cursor);
      } else {
        turnEl.appendChild(cursor);
      }
    }
  }

  function revealCard() {
    els.card.classList.remove('is-visible');
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        els.card.classList.add('is-visible');
      });
    });
  }

  // --- IPC Event Subscriptions ---

  bridge.onWindowShown(function (payload) {
    revealCard();
    if (payload && typeof payload.pinned === 'boolean') {
      state.pinned = payload.pinned;
      updateControls();
    }
    if (payload && payload.openWelcome) {
      refreshSettings().then(function () {
        setView('welcome');
      });
    } else if (payload && payload.openSettings) {
      setView('settings');
    } else if (state.view === 'main' && !state.selectedText && !state.hasExplanation) {
      setTimeout(function () {
        if (!els.emptyState.hidden) els.emptyInput.focus();
      }, 60);
    }
    scheduleResize();
  });

  bridge.onPinChanged(function (payload) {
    state.pinned = Boolean(payload && payload.pinned);
    updateControls();
  });

  bridge.onNewSelection(function (payload) {
    const data = payload || {};
    const text = String(data.text || '').trim();
    const image = data.image && data.image.dataUrl ? data.image : null;

    clearError();
    state.userScrolledUp = false;
    state.streaming = false;
    state.hasExplanation = false;
    state.latestAssistantText = '';
    state.activeTurnEl = null;
    state.selectedText = text;
    state.activeImage = image;
    state.truncated = Boolean(data.truncated);
    setPendingFollowUpImage(null);

    if (state.view === 'settings' && !data.needsApiKey) {
      setView('main');
    }

    els.thread.innerHTML = '';

    if (!text && !image) {
      els.emptyState.hidden = false;
      els.apiKeyNotice.hidden = true;
      els.thread.hidden = true;
    } else if (data.needsApiKey) {
      els.emptyState.hidden = true;
      els.apiKeyNotice.hidden = false;
      els.thread.hidden = true;
    } else {
      els.emptyState.hidden = true;
      els.apiKeyNotice.hidden = true;
      els.thread.hidden = false;
      if (image) {
        appendImagePreviewCard(image);
      }
    }

    updateHeader();
    updateControls();
    scheduleResize();
  });

  bridge.onStreamStart(function (payload) {
    const data = payload || {};
    clearError();
    if (state.view !== 'main') {
      setView('main');
    }

    state.streaming = true;
    state.userScrolledUp = false;
    els.emptyState.hidden = true;
    els.apiKeyNotice.hidden = true;
    els.thread.hidden = false;

    if (data.mode === 'followup') {
      if (data.image && data.image.dataUrl) {
        appendImagePreviewCard(data.image);
      }
      if (data.prompt) {
        const userTurn = document.createElement('div');
        userTurn.className = 'turn-user';
        userTurn.textContent = data.prompt;
        els.thread.appendChild(userTurn);
      }
    } else if (data.mode === 'explain') {
      els.thread.innerHTML = '';
      if (data.image && data.image.dataUrl) {
        state.activeImage = data.image;
        appendImagePreviewCard(data.image);
      }
      if (data.prompt) {
        const userTurn = document.createElement('div');
        userTurn.className = 'turn-user';
        userTurn.textContent = data.prompt;
        els.thread.appendChild(userTurn);
      }
    }

    state.activeTurnEl = createAssistantTurn(true);
    updateControls();
    scrollToBottomIfFollowing();
    scheduleResize();
  });

  bridge.onStreamChunk(function (payload) {
    const data = payload || {};
    const fullText = typeof data.fullText === 'string' ? data.fullText : '';

    if (!state.activeTurnEl) {
      els.emptyState.hidden = true;
      els.apiKeyNotice.hidden = true;
      els.thread.hidden = false;
      state.activeTurnEl = createAssistantTurn(true);
    }

    state.latestAssistantText = fullText;
    if (fullText.trim()) {
      state.hasExplanation = true;
    }

    renderAssistantTurn(state.activeTurnEl, fullText, true);
    updateControls();
    scrollToBottomIfFollowing();
    scheduleResize();
  });

  bridge.onStreamDone(function (payload) {
    const data = payload || {};
    const fullText = typeof data.fullText === 'string' ? data.fullText : state.latestAssistantText;

    state.streaming = false;
    state.latestAssistantText = fullText;
    if (fullText && fullText.trim()) {
      state.hasExplanation = true;
    }

    if (state.activeTurnEl) {
      renderAssistantTurn(state.activeTurnEl, fullText, false);
    }
    updateControls();
    scrollToBottomIfFollowing();
    scheduleResize();
  });

  bridge.onStreamError(function (payload) {
    const data = payload || {};
    state.streaming = false;

    // Remove empty placeholder turn if nothing was streamed
    if (state.activeTurnEl && !state.latestAssistantText) {
      state.activeTurnEl.remove();
      state.activeTurnEl = null;
    } else if (state.activeTurnEl) {
      renderAssistantTurn(state.activeTurnEl, state.latestAssistantText, false);
    }

    const msg = data.message || 'Could not reach AI provider.';
    const looksLikeAuth = /api.?key|auth|401|403|permission|unauthenticated|ollama|econnrefused|base url/i.test(msg);
    showError(msg, looksLikeAuth);
    updateControls();
    scrollToBottomIfFollowing();
    scheduleResize();
  });

  // --- DOM Event Handlers ---

  els.bodyScroll.addEventListener('scroll', function () {
    const distFromBottom =
      els.bodyScroll.scrollHeight - els.bodyScroll.scrollTop - els.bodyScroll.clientHeight;
    if (distFromBottom > 28) {
      state.userScrolledUp = true;
    } else if (distFromBottom <= 16) {
      state.userScrolledUp = false;
    }
  });

  els.pinBtn.addEventListener('click', async function () {
    const target = !state.pinned;
    state.pinned = target;
    updateControls();
    try {
      const res = await bridge.setPinned(target);
      if (res && typeof res.pinned === 'boolean') {
        state.pinned = res.pinned;
        updateControls();
      }
    } catch (_) {
      // Ignore transient IPC error.
    }
  });

  els.copyBtn.addEventListener('click', async function () {
    if (!state.latestAssistantText) return;
    try {
      await bridge.copyText(state.latestAssistantText);
      els.copyBtn.classList.add('is-copied');
      els.copyBtn.title = 'Copied';
      if (state.copyTimer) clearTimeout(state.copyTimer);
      state.copyTimer = setTimeout(function () {
        els.copyBtn.classList.remove('is-copied');
        els.copyBtn.title = 'Copy explanation';
      }, 1400);
    } catch (_) {
      // Ignore clipboard write error.
    }
  });

  if (els.welcomeStartBtn) {
    els.welcomeStartBtn.addEventListener('click', function () {
      if (state.settings.isReady) {
        completeOnboarding('main');
      } else {
        setWelcomeStep('setup');
      }
    });
  }

  if (els.welcomeSkipBtn) {
    els.welcomeSkipBtn.addEventListener('click', function () {
      completeOnboarding('main');
    });
  }

  if (els.setupBackBtn) {
    els.setupBackBtn.addEventListener('click', function () {
      setWelcomeStep('intro');
    });
  }

  if (els.setupProviderSegmented) {
    els.setupProviderSegmented.addEventListener('click', function (e) {
      const btn = e.target.closest('.segmented-btn');
      if (!btn) return;
      const provider = btn.getAttribute('data-setup-provider');
      if (provider) setSetupProvider(provider);
    });
  }

  if (els.openAiStudioBtn) {
    els.openAiStudioBtn.addEventListener('click', function () {
      bridge.openExternalUrl('https://aistudio.google.com/apikey');
    });
  }

  if (els.settingsGetKeyBtn) {
    els.settingsGetKeyBtn.addEventListener('click', function () {
      bridge.openExternalUrl('https://aistudio.google.com/apikey');
    });
  }

  if (els.openOllamaSiteBtn) {
    els.openOllamaSiteBtn.addEventListener('click', function () {
      bridge.openExternalUrl('https://ollama.com/download');
    });
  }

  if (els.useClipboardKeyBtn) {
    els.useClipboardKeyBtn.addEventListener('click', async function () {
      els.useClipboardKeyBtn.disabled = true;
      showSetupStatus('Checking your Gemini key…', false);
      try {
        const res = await bridge.applyClipboardApiKey();
        if (res && res.ok) {
          await refreshSettings();
          showSetupStatus('Connected to Gemini!', false);
          setTimeout(function () {
            if (state.view === 'welcome') setView('main');
          }, 480);
        } else {
          showSetupStatus((res && res.error) || 'Could not verify the copied key.', true);
        }
      } catch (_) {
        showSetupStatus('Could not verify the copied key.', true);
      } finally {
        els.useClipboardKeyBtn.disabled = false;
      }
    });
  }

  if (els.setupGeminiForm) {
    els.setupGeminiForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      const rawKey = (els.setupGeminiKeyInput ? els.setupGeminiKeyInput.value : '').trim();
      if (!rawKey) {
        showSetupStatus('Paste your Gemini API key above, or open Google AI Studio to create one.', true);
        return;
      }
      if (els.setupGeminiVerifyBtn) els.setupGeminiVerifyBtn.disabled = true;
      showSetupStatus('Checking your Gemini key…', false);
      try {
        const check = await bridge.testConnection({ provider: 'gemini', apiKey: rawKey });
        if (!check || !check.ok) {
          showSetupStatus((check && check.error) || 'That API key could not be verified.', true);
          return;
        }
        const saved = await bridge.saveSettings({
          provider: 'gemini',
          apiKey: rawKey,
          hasCompletedOnboarding: true
        });
        if (saved && saved.ok) {
          if (els.setupGeminiKeyInput) els.setupGeminiKeyInput.value = '';
          await refreshSettings();
          showSetupStatus('Connected to Gemini!', false);
          setTimeout(function () {
            if (state.view === 'welcome') setView('main');
          }, 480);
        } else {
          showSetupStatus((saved && saved.error) || 'Could not save your key.', true);
        }
      } catch (_) {
        showSetupStatus('Could not verify your Gemini key right now.', true);
      } finally {
        if (els.setupGeminiVerifyBtn) els.setupGeminiVerifyBtn.disabled = false;
      }
    });
  }

  if (els.setupSkipBtn) {
    els.setupSkipBtn.addEventListener('click', function () {
      completeOnboarding('main');
    });
  }

  if (els.setupOllamaSkipBtn) {
    els.setupOllamaSkipBtn.addEventListener('click', function () {
      completeOnboarding('main');
    });
  }

  if (els.rescanOllamaBtn) {
    els.rescanOllamaBtn.addEventListener('click', scanLocalOllamaForSetup);
  }

  if (els.rescanOllamaFoundBtn) {
    els.rescanOllamaFoundBtn.addEventListener('click', scanLocalOllamaForSetup);
  }

  if (els.setupOllamaConnectBtn) {
    els.setupOllamaConnectBtn.addEventListener('click', async function () {
      const selectedModel =
        (els.setupOllamaModelSelect && els.setupOllamaModelSelect.value) || DEFAULT_OLLAMA_MODEL;
      els.setupOllamaConnectBtn.disabled = true;
      showSetupStatus('Connecting to local Ollama…', false);
      try {
        const saved = await bridge.saveSettings({
          provider: 'ollama',
          ollamaBaseUrl: state.setupOllamaBaseUrl || DEFAULT_OLLAMA_URL,
          ollamaModel: selectedModel,
          hasCompletedOnboarding: true
        });
        if (saved && saved.ok) {
          await refreshSettings();
          showSetupStatus('Connected to Ollama!', false);
          setTimeout(function () {
            if (state.view === 'welcome') setView('main');
          }, 480);
        } else {
          showSetupStatus((saved && saved.error) || 'Could not save Ollama settings.', true);
        }
      } catch (_) {
        showSetupStatus('Could not save Ollama settings.', true);
      } finally {
        els.setupOllamaConnectBtn.disabled = false;
      }
    });
  }

  window.addEventListener('focus', function () {
    checkClipboardForGeminiKey();
  });

  els.settingsBtn.addEventListener('click', function () {
    setView(state.view === 'settings' ? 'main' : 'settings');
  });

  els.closeBtn.addEventListener('click', function () {
    bridge.hideWindow();
  });

  els.openSettingsFromNotice.addEventListener('click', function () {
    setView('settings');
  });

  els.emptyApiLink.addEventListener('click', function () {
    setView('settings');
  });

  els.errorSettingsBtn.addEventListener('click', function () {
    setView('settings');
  });

  // Empty state submit
  els.emptyForm.addEventListener('submit', function (e) {
    e.preventDefault();
    const text = els.emptyInput.value.trim();
    if (!text) return;
    els.emptyInput.value = '';
    bridge.explainText(text);
  });

  els.emptyInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      els.emptyForm.requestSubmit();
    }
  });

  // Refinement chips
  els.chipsBar.addEventListener('click', function (e) {
    const chip = e.target.closest('.chip');
    if (!chip || state.streaming) return;
    const prompt = chip.getAttribute('data-prompt');
    if (!prompt) return;
    bridge.askFollowUp(prompt);
  });

  if (els.uploadImageBtn) {
    els.uploadImageBtn.addEventListener('click', function () {
      const optionalPrompt =
        state.view === 'main' && !els.emptyState.hidden ? els.emptyInput.value.trim() : '';
      if (optionalPrompt) {
        els.emptyInput.value = '';
      }
      pickAndExplainScreenshot(optionalPrompt);
    });
  }

  if (els.emptyUploadBtn) {
    els.emptyUploadBtn.addEventListener('click', function () {
      const optionalPrompt = els.emptyInput.value.trim();
      if (optionalPrompt) {
        els.emptyInput.value = '';
      }
      pickAndExplainScreenshot(optionalPrompt);
    });
  }

  if (els.attachImageBtn) {
    els.attachImageBtn.addEventListener('click', async function () {
      if (state.streaming || typeof bridge.pickScreenshot !== 'function') return;
      try {
        const res = await bridge.pickScreenshot();
        if (!res || res.canceled) return;
        if (!res.ok || !res.image) {
          showError((res && res.error) || 'Could not load screenshot.', false);
          return;
        }
        setPendingFollowUpImage(res.image);
        els.promptInput.focus();
      } catch (_) {
        showError('Could not open the file picker.', false);
      }
    });
  }

  if (els.removeAttachmentBtn) {
    els.removeAttachmentBtn.addEventListener('click', function () {
      setPendingFollowUpImage(null);
    });
  }

  // Paste screenshot from clipboard (Ctrl+V / Cmd+V)
  window.addEventListener('paste', async function (e) {
    if (state.view !== 'main') return;
    const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
    const imageItem = items.find(function (item) {
      return item && item.kind === 'file' && typeof item.type === 'string' && item.type.startsWith('image/');
    });
    if (!imageItem) return;

    e.preventDefault();
    const file = imageItem.getAsFile();
    if (!file) return;

    try {
      const image = await readImageFileAsDataUrl(file);
      if (!els.emptyState.hidden) {
        const optionalPrompt = els.emptyInput.value.trim();
        els.emptyInput.value = '';
        await explainUploadedImage(image, optionalPrompt);
      } else {
        setPendingFollowUpImage(image);
        els.promptInput.focus();
      }
    } catch (err) {
      showError((err && err.message) || 'Could not read pasted screenshot.', false);
    }
  });

  // Drag & drop screenshot onto the floating card
  let dragDepth = 0;

  function hasImageDrag(e) {
    if (!e || !e.dataTransfer) return false;
    const types = Array.from(e.dataTransfer.types || []);
    return types.includes('Files');
  }

  els.card.addEventListener('dragenter', function (e) {
    if (state.view !== 'main' || !hasImageDrag(e)) return;
    e.preventDefault();
    dragDepth += 1;
    if (els.dropOverlay) els.dropOverlay.hidden = false;
  });

  els.card.addEventListener('dragover', function (e) {
    if (state.view !== 'main' || !hasImageDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });

  els.card.addEventListener('dragleave', function (e) {
    if (!hasImageDrag(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0 && els.dropOverlay) {
      els.dropOverlay.hidden = true;
    }
  });

  els.card.addEventListener('drop', async function (e) {
    dragDepth = 0;
    if (els.dropOverlay) els.dropOverlay.hidden = true;
    if (state.view !== 'main' || !hasImageDrag(e)) return;
    e.preventDefault();

    const files = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
    const imageFile = files.find(function (f) {
      return f && typeof f.type === 'string' && f.type.startsWith('image/');
    });
    if (!imageFile) {
      showError('Please drop a PNG, JPEG, WebP, GIF, or BMP screenshot.', false);
      return;
    }

    try {
      const image = await readImageFileAsDataUrl(imageFile);
      const optionalPrompt = !els.emptyState.hidden ? els.emptyInput.value.trim() : '';
      if (optionalPrompt) els.emptyInput.value = '';
      await explainUploadedImage(image, optionalPrompt);
    } catch (err) {
      showError((err && err.message) || 'Could not read dropped screenshot.', false);
    }
  });

  // Follow-up prompt
  els.promptInput.addEventListener('input', function () {
    els.sendBtn.disabled = !(els.promptInput.value.trim() || state.pendingFollowUpImage);
  });

  els.promptForm.addEventListener('submit', function (e) {
    e.preventDefault();
    if (state.streaming) return;
    const prompt = els.promptInput.value.trim();
    const attached = state.pendingFollowUpImage;
    if (!prompt && !attached) return;
    els.promptInput.value = '';
    setPendingFollowUpImage(null);
    els.sendBtn.disabled = true;
    if (attached) {
      bridge.askFollowUp(prompt, { image: attached });
    } else {
      bridge.askFollowUp(prompt);
    }
  });

  els.stopBtn.addEventListener('click', async function () {
    await bridge.abortStream();
    state.streaming = false;
    if (state.activeTurnEl) {
      renderAssistantTurn(state.activeTurnEl, state.latestAssistantText, false);
    }
    updateControls();
  });

  // Settings view handlers
  els.providerSegmented.addEventListener('click', function (e) {
    const btn = e.target.closest('.segmented-btn');
    if (!btn) return;
    const provider = btn.getAttribute('data-provider');
    if (provider) {
      setFormProvider(provider);
    }
  });

  els.themeSegmented.addEventListener('click', function (e) {
    const btn = e.target.closest('.segmented-btn');
    if (!btn) return;
    const choice = btn.getAttribute('data-theme-choice');
    if (choice) {
      setFormTheme(choice, true);
    }
  });

  function bindKeyToggle(inputEl, btnEl) {
    btnEl.addEventListener('click', function () {
      const showing = inputEl.type === 'text';
      inputEl.type = showing ? 'password' : 'text';
      btnEl.textContent = showing ? 'Show' : 'Hide';
      btnEl.setAttribute('aria-pressed', String(!showing));
    });
  }

  bindKeyToggle(els.apiKeyInput, els.toggleKeyBtn);
  bindKeyToggle(els.ollamaApiKeyInput, els.toggleOllamaKeyBtn);

  if (els.autoStartSwitch) {
    els.autoStartSwitch.addEventListener('click', function () {
      state.formAutoStart = !state.formAutoStart;
      els.autoStartSwitch.setAttribute('aria-checked', String(state.formAutoStart));
    });
  }

  els.cancelSettingsBtn.addEventListener('click', function () {
    setView('main');
  });

  els.settingsForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    els.saveSettingsBtn.disabled = true;
    els.settingsStatus.hidden = true;
    els.settingsStatus.classList.remove('is-error');

    const payload = {
      provider: state.formProvider,
      model: els.modelSelect.value,
      ollamaBaseUrl: els.ollamaBaseUrlInput.value.trim() || DEFAULT_OLLAMA_URL,
      ollamaModel: els.ollamaModelInput.value.trim() || DEFAULT_OLLAMA_MODEL,
      style: els.styleSelect.value || 'concise',
      theme: state.formTheme,
      shortcut: els.shortcutInput.value.trim() || 'Alt+Shift+E',
      autoStart: Boolean(state.formAutoStart),
      hasCompletedOnboarding: true
    };
    const rawKey = (
      state.formProvider === 'ollama'
        ? els.ollamaApiKeyInput.value
        : els.apiKeyInput.value
    ).trim();
    if (rawKey) {
      payload.apiKey = rawKey;
    }

    try {
      const res = await bridge.saveSettings(payload);
      if (res && res.ok) {
        await refreshSettings();
        applyTheme(state.settings.theme);
        els.settingsStatus.textContent = 'Settings saved.';
        els.settingsStatus.hidden = false;
        els.apiKeyInput.value = '';
        els.ollamaApiKeyInput.value = '';
        setTimeout(function () {
          if (state.view === 'settings') {
            setView('main');
            // If user had a pending selection or screenshot blocked by unconfigured provider, re-explain it now
            if (state.activeImage && !state.hasExplanation && state.settings.isReady) {
              bridge.explainImage({ image: state.activeImage, prompt: state.selectedText });
            } else if (state.selectedText && !state.hasExplanation && state.settings.isReady) {
              bridge.explainText(state.selectedText);
            }
          }
        }, 420);
      } else {
        els.settingsStatus.textContent = (res && res.error) || 'Could not save settings.';
        els.settingsStatus.classList.add('is-error');
        els.settingsStatus.hidden = false;
      }
    } catch (err) {
      els.settingsStatus.textContent = (err && err.message) || 'Could not save settings.';
      els.settingsStatus.classList.add('is-error');
      els.settingsStatus.hidden = false;
    } finally {
      els.saveSettingsBtn.disabled = false;
      scheduleResize();
    }
  });

  // Esc returns from Settings to Main; closing the overlay requires the Close button
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && state.view === 'settings') {
      e.preventDefault();
      setView('main');
    }
  });

  // Initial boot
  applyTheme(state.settings.theme);
  updateHeader();
  updateControls();
  refreshSettings();
  revealCard();
  scheduleResize();
})();
