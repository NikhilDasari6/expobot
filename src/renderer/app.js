/* Renderer controller for the Floating AI Explainer card.
 * Binds to window.explainer IPC bridge, or attaches a standalone preview mock
 * when opened directly in a browser for visual inspection.
 */
(function () {
  'use strict';

  const MIN_WINDOW_HEIGHT = 180;
  const MAX_WINDOW_HEIGHT = 560;
  const DEFAULT_MODELS = [
    { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen' },
    { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' }
  ];

  // Standalone browser preview fallback when Electron preload bridge is absent.
  function ensureBridge() {
    if (typeof window.explainer !== 'undefined') {
      return window.explainer;
    }

    document.body.classList.add('preview-mode');

    const listeners = {
      newSelection: new Set(),
      streamStart: new Set(),
      streamChunk: new Set(),
      streamDone: new Set(),
      streamError: new Set(),
      pinChanged: new Set(),
      windowShown: new Set()
    };

    let mockSettings = {
      apiKeyMasked: 'AIza•••••••9f2Q',
      hasApiKey: true,
      model: 'gemini-4-hydrogen',
      models: DEFAULT_MODELS.slice(),
      shortcut: 'CommandOrControl+Shift+E',
      isWayland: true
    };
    let mockPinned = false;
    let streamTimer = null;

    function emit(channel, payload) {
      listeners[channel].forEach(function (cb) {
        try {
          cb(payload);
        } catch (err) {
          console.error('[preview-mock]', err);
        }
      });
    }

    function subscribe(channel, cb) {
      listeners[channel].add(cb);
      return function unsubscribe() {
        listeners[channel].delete(cb);
      };
    }

    function stopMockStream() {
      if (streamTimer) {
        clearInterval(streamTimer);
        streamTimer = null;
      }
    }

    function simulateStream(mode, promptText, answer) {
      stopMockStream();
      emit('streamStart', { mode: mode, prompt: promptText || undefined });
      const tokens = answer.match(/\S+\s*/g) || [answer];
      let idx = 0;
      let acc = '';
      streamTimer = setInterval(function () {
        if (idx >= tokens.length) {
          stopMockStream();
          emit('streamDone', { fullText: acc });
          return;
        }
        const delta = tokens[idx++];
        acc += delta;
        emit('streamChunk', { delta: delta, fullText: acc });
      }, 28);
    }

    const mockApi = {
      async getSettings() {
        return Object.assign({}, mockSettings, { models: mockSettings.models.slice() });
      },
      async saveSettings(next) {
        if (next && typeof next.apiKey === 'string' && next.apiKey.trim()) {
          const raw = next.apiKey.trim();
          mockSettings.hasApiKey = true;
          mockSettings.apiKeyMasked = raw.slice(0, 4) + '•••••••' + raw.slice(-4);
        }
        if (next && next.model) mockSettings.model = next.model;
        if (next && next.shortcut) mockSettings.shortcut = next.shortcut;
        return { ok: true };
      },
      async explainText(text) {
        const clean = String(text || '').trim();
        emit('newSelection', {
          text: clean,
          truncated: false,
          charCount: clean.length,
          needsApiKey: !mockSettings.hasApiKey
        });
        if (!mockSettings.hasApiKey) return { ok: true };
        simulateStream(
          'explain',
          null,
          '**`AbortController`** provides a standard signal for cancelling in-flight async work like `fetch()` or streamed model responses.\n\n- Call `controller.abort()` to invalidate the previous request.\n- Pass `controller.signal` into the async API so stale chunks never overwrite newer output.\n\n```js\nconst ac = new AbortController();\nfetch(url, { signal: ac.signal });\n```'
        );
        return { ok: true };
      },
      async askFollowUp(prompt) {
        const p = String(prompt || '').trim();
        let reply =
          'In short, pass `signal` into your request and call `abort()` before starting a new one so only the latest stream updates the UI.';
        if (/example/i.test(p)) {
          reply =
            'Here is a minimal pattern:\n\n```js\nlet ac;\nfunction query(q) {\n  ac?.abort();\n  ac = new AbortController();\n  return runStream(q, ac.signal);\n}\n```';
        } else if (/key point|takeaway/i.test(p)) {
          reply =
            '**Key takeaway:** Always cancel the previous `AbortController` before launching a new stream so old responses cannot race with new ones.';
        }
        simulateStream('followup', p, reply);
        return { ok: true };
      },
      async abortStream() {
        stopMockStream();
        return { ok: true };
      },
      async setPinned(pinned) {
        mockPinned = Boolean(pinned);
        emit('pinChanged', { pinned: mockPinned });
        return { pinned: mockPinned };
      },
      async copyText(text) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          try {
            await navigator.clipboard.writeText(String(text || ''));
          } catch (_) {
            // ignore clipboard permissions in preview
          }
        }
        return { ok: true };
      },
      async hideWindow() {
        stopMockStream();
        return { ok: true };
      },
      async resizeWindow() {
        return { ok: true };
      },
      onNewSelection: function (cb) { return subscribe('newSelection', cb); },
      onStreamStart: function (cb) { return subscribe('streamStart', cb); },
      onStreamChunk: function (cb) { return subscribe('streamChunk', cb); },
      onStreamDone: function (cb) { return subscribe('streamDone', cb); },
      onStreamError: function (cb) { return subscribe('streamError', cb); },
      onPinChanged: function (cb) { return subscribe('pinChanged', cb); },
      onWindowShown: function (cb) { return subscribe('windowShown', cb); }
    };

    window.explainer = mockApi;

    // Trigger a realistic initial preview shortly after mount.
    setTimeout(function () {
      emit('windowShown', {});
      mockApi.explainText('const controller = new AbortController(); // cancel stale streams');
    }, 180);

    return mockApi;
  }

  const bridge = ensureBridge();
  const md = window.MarkdownRenderer;

  // DOM references
  const els = {
    card: document.getElementById('card'),
    snippetText: document.getElementById('snippetText'),
    truncatedBadge: document.getElementById('truncatedBadge'),
    pinBtn: document.getElementById('pinBtn'),
    copyBtn: document.getElementById('copyBtn'),
    settingsBtn: document.getElementById('settingsBtn'),
    closeBtn: document.getElementById('closeBtn'),

    mainView: document.getElementById('mainView'),
    bodyScroll: document.getElementById('bodyScroll'),
    emptyState: document.getElementById('emptyState'),
    emptyForm: document.getElementById('emptyForm'),
    emptyInput: document.getElementById('emptyInput'),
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
    promptForm: document.getElementById('promptForm'),
    promptInput: document.getElementById('promptInput'),
    sendBtn: document.getElementById('sendBtn'),
    stopBtn: document.getElementById('stopBtn'),

    settingsView: document.getElementById('settingsView'),
    settingsForm: document.getElementById('settingsForm'),
    apiKeyInput: document.getElementById('apiKeyInput'),
    toggleKeyBtn: document.getElementById('toggleKeyBtn'),
    apiKeyHint: document.getElementById('apiKeyHint'),
    modelSelect: document.getElementById('modelSelect'),
    shortcutInput: document.getElementById('shortcutInput'),
    waylandHint: document.getElementById('waylandHint'),
    settingsStatus: document.getElementById('settingsStatus'),
    cancelSettingsBtn: document.getElementById('cancelSettingsBtn'),
    saveSettingsBtn: document.getElementById('saveSettingsBtn')
  };

  // UI state
  const state = {
    view: 'main', // 'main' | 'settings'
    pinned: false,
    streaming: false,
    hasExplanation: false,
    selectedText: '',
    truncated: false,
    latestAssistantText: '',
    activeTurnEl: null,
    userScrolledUp: false,
    settings: {
      apiKeyMasked: '',
      hasApiKey: true,
      model: 'gemini-4-hydrogen',
      models: DEFAULT_MODELS.slice(),
      shortcut: 'CommandOrControl+Shift+E',
      isWayland: true
    },
    lastRequestedHeight: 0,
    resizeRaf: null,
    copyTimer: null
  };

  // --- Helpers ---

  function formatSnippet(text) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return 'Explainer';
    const quoted = clean.length > 72 ? clean.slice(0, 72).trimEnd() + '…' : clean;
    return '“' + quoted + '”';
  }

  function updateHeader() {
    if (state.view === 'settings') {
      els.snippetText.textContent = 'Settings';
      els.snippetText.title = 'Settings';
      els.truncatedBadge.hidden = true;
    } else if (state.selectedText) {
      els.snippetText.textContent = formatSnippet(state.selectedText);
      els.snippetText.title = state.selectedText.slice(0, 300);
      els.truncatedBadge.hidden = !state.truncated;
    } else {
      els.snippetText.textContent = 'Explainer';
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
    els.sendBtn.disabled = !els.promptInput.value.trim();

    // Prompt footer visible once a selection or explanation exists
    const showFooter = Boolean(state.selectedText || state.hasExplanation || state.streaming);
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

    // Empty state API key shortcut link
    els.emptyApiLink.hidden = state.settings.hasApiKey;

    els.card.dataset.view = state.view;
    els.card.dataset.state = state.selectedText || state.hasExplanation ? 'active' : 'empty';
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
    state.view = nextView;

    const incoming = nextView === 'settings' ? els.settingsView : els.mainView;
    const outgoing = nextView === 'settings' ? els.mainView : els.settingsView;

    outgoing.hidden = true;
    incoming.hidden = false;
    incoming.classList.add('is-entering');
    requestAnimationFrame(function () {
      incoming.classList.remove('is-entering');
    });

    if (nextView === 'settings') {
      els.settingsStatus.hidden = true;
      loadSettingsIntoForm();
    }

    updateHeader();
    updateControls();
    scheduleResize();
  }

  // --- Settings ---

  async function refreshSettings() {
    try {
      const data = await bridge.getSettings();
      if (data && typeof data === 'object') {
        state.settings = {
          apiKeyMasked: data.apiKeyMasked || '',
          hasApiKey: Boolean(data.hasApiKey),
          model: data.model || 'gemini-4-hydrogen',
          models: Array.isArray(data.models) && data.models.length ? data.models : DEFAULT_MODELS.slice(),
          shortcut: data.shortcut || 'CommandOrControl+Shift+E',
          isWayland: data.isWayland !== false
        };
      }
    } catch (err) {
      console.error('Failed to load settings:', err);
    }
    updateControls();
  }

  async function loadSettingsIntoForm() {
    await refreshSettings();

    // Populate model selector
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

    // API key input: leave value blank if already saved, show masked placeholder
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

    els.shortcutInput.value = state.settings.shortcut || 'CommandOrControl+Shift+E';
    els.waylandHint.hidden = !state.settings.isWayland;
    scheduleResize();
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
    if (payload && payload.openSettings) {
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

    clearError();
    state.userScrolledUp = false;
    state.streaming = false;
    state.hasExplanation = false;
    state.latestAssistantText = '';
    state.activeTurnEl = null;
    state.selectedText = text;
    state.truncated = Boolean(data.truncated);

    if (state.view === 'settings' && !data.needsApiKey) {
      setView('main');
    }

    els.thread.innerHTML = '';

    if (!text) {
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

    if (data.mode === 'followup' && data.prompt) {
      const userTurn = document.createElement('div');
      userTurn.className = 'turn-user';
      userTurn.textContent = data.prompt;
      els.thread.appendChild(userTurn);
    } else if (data.mode === 'explain') {
      els.thread.innerHTML = '';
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

    const msg = data.message || 'Could not reach Gemini.';
    const looksLikeAuth = /api.?key|auth|401|403|permission|unauthenticated/i.test(msg);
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
    } catch (err) {
      console.error('setPinned failed:', err);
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
    } catch (err) {
      console.error('copyText failed:', err);
    }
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

  // Follow-up prompt
  els.promptInput.addEventListener('input', function () {
    els.sendBtn.disabled = !els.promptInput.value.trim();
  });

  els.promptForm.addEventListener('submit', function (e) {
    e.preventDefault();
    if (state.streaming) return;
    const prompt = els.promptInput.value.trim();
    if (!prompt) return;
    els.promptInput.value = '';
    els.sendBtn.disabled = true;
    bridge.askFollowUp(prompt);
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
  els.toggleKeyBtn.addEventListener('click', function () {
    const showing = els.apiKeyInput.type === 'text';
    els.apiKeyInput.type = showing ? 'password' : 'text';
    els.toggleKeyBtn.textContent = showing ? 'Show' : 'Hide';
    els.toggleKeyBtn.setAttribute('aria-pressed', String(!showing));
  });

  els.cancelSettingsBtn.addEventListener('click', function () {
    setView('main');
  });

  els.settingsForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    els.saveSettingsBtn.disabled = true;
    els.settingsStatus.hidden = true;
    els.settingsStatus.classList.remove('is-error');

    const payload = {
      model: els.modelSelect.value,
      shortcut: els.shortcutInput.value.trim() || 'CommandOrControl+Shift+E'
    };
    const rawKey = els.apiKeyInput.value.trim();
    if (rawKey) {
      payload.apiKey = rawKey;
    }

    try {
      const res = await bridge.saveSettings(payload);
      if (res && res.ok) {
        await refreshSettings();
        els.settingsStatus.textContent = 'Settings saved.';
        els.settingsStatus.hidden = false;
        els.apiKeyInput.value = '';
        setTimeout(function () {
          if (state.view === 'settings') {
            setView('main');
            // If user had a pending selection blocked by missing API key, re-explain it now
            if (state.selectedText && !state.hasExplanation && state.settings.hasApiKey) {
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

  // Global keyboard shortcuts (Esc to close settings or dismiss card)
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (state.view === 'settings') {
        setView('main');
      } else {
        bridge.hideWindow();
      }
    }
  });

  // Initial boot
  updateHeader();
  updateControls();
  refreshSettings();
  revealCard();
  scheduleResize();
})();
