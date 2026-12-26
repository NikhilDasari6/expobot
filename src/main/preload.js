'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  if (typeof callback !== 'function') {
    return () => {};
  }
  const listener = (_event, payload) => {
    callback(payload);
  };
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

contextBridge.exposeInMainWorld('explainer', {
  // Invoke methods
  getSettings: () => ipcRenderer.invoke('explainer:get-settings'),
  saveSettings: (settings) => ipcRenderer.invoke('explainer:save-settings', settings),
  askFollowUp: (prompt, options) => ipcRenderer.invoke('explainer:ask-followup', prompt, options),
  explainText: (text) => ipcRenderer.invoke('explainer:explain-text', text),
  pickScreenshot: () => ipcRenderer.invoke('explainer:pick-screenshot'),
  explainImage: (payload) => ipcRenderer.invoke('explainer:explain-image', payload),
  abortStream: () => ipcRenderer.invoke('explainer:abort-stream'),
  setPinned: (pinned) => ipcRenderer.invoke('explainer:set-pinned', pinned),
  copyText: (text) => ipcRenderer.invoke('explainer:copy-text', text),
  hideWindow: () => ipcRenderer.invoke('explainer:hide-window'),
  resizeWindow: (height) => ipcRenderer.invoke('explainer:resize-window', height),
  openExternalUrl: (url) => ipcRenderer.invoke('explainer:open-external-url', url),
  detectClipboardApiKey: () => ipcRenderer.invoke('explainer:detect-clipboard-key'),
  applyClipboardApiKey: () => ipcRenderer.invoke('explainer:apply-clipboard-key'),
  testConnection: (opts) => ipcRenderer.invoke('explainer:test-connection', opts),
  detectLocalOllama: (baseUrl) => ipcRenderer.invoke('explainer:detect-local-ollama', baseUrl),

  // Event listeners (each returns an unsubscribe function)
  onNewSelection: (cb) => subscribe('explainer:new-selection', cb),
  onStreamStart: (cb) => subscribe('explainer:stream-start', cb),
  onStreamChunk: (cb) => subscribe('explainer:stream-chunk', cb),
  onStreamDone: (cb) => subscribe('explainer:stream-done', cb),
  onStreamError: (cb) => subscribe('explainer:stream-error', cb),
  onPinChanged: (cb) => subscribe('explainer:pin-changed', cb),
  onWindowShown: (cb) => subscribe('explainer:window-shown', cb),
});
