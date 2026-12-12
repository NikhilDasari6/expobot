# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| 1.x     | Yes       |
| < 1.0.0 | No        |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues.

Instead, report them privately using GitHub Security Advisories:

- [Report a vulnerability on GitHub](https://github.com/NikhilDasari6/expobot/security/advisories/new)

Please include as much detail as possible:

- A clear description of the vulnerability and its potential impact
- Steps to reproduce or a minimal proof of concept
- Affected OS, display server (if Linux), and Expobot version
- Any suggested mitigation or fix, if you have one

You can expect an acknowledgment within **72 hours** and regular updates until the issue is resolved and responsibly disclosed.

## API Key & Local Storage Security

Expobot is designed to keep your credentials and selected text under your control:

- **Local configuration permissions**: Settings saved through the in-app Settings panel (including your Gemini API key or optional OpenAI-compatible API key) are stored locally in Electron's `userData/config.json` with restrictive `0600` file permissions (owner read/write only on POSIX systems).
- **Environment variable option**: You can avoid writing your Gemini API key to disk entirely by exporting `GEMINI_API_KEY` in your environment before launching Expobot.
- **No telemetry or third-party proxy**: Selected text is sent only to the AI provider you explicitly configure:
  - **Gemini API**: Direct HTTPS requests to Google's Gemini API.
  - **Ollama / Local**: Requests stay on `http://localhost:11434/v1` (or the custom OpenAI-compatible base URL you configure), with no API key required for local Ollama.
- **Renderer isolation**: The floating overlay runs with `contextIsolation: true`, `nodeIntegration: false`, a strict Content Security Policy, an XSS-safe markdown renderer that strips unsafe HTML and `javascript:` URLs, and an external-link allowlist (`aistudio.google.com`, `ollama.com`).
- **Clipboard, input helper & Unix socket**: During onboarding, clipboard key detection only surfaces masked keys matching the Gemini key format (`AIza...`) and never exposes unrelated clipboard contents. On Windows, selection capture uses a local pre-warmed PowerShell `user32.dll` helper to send a clean `Ctrl+C`, confirms a fresh clipboard update via `GetClipboardSequenceNumber()`, and restores your previous clipboard contents without reusing stale clipboard data. On macOS, `osascript` copies the selection and restores the clipboard. On Linux/macOS, the trigger socket (`/tmp/ai-explainer.sock`) only accepts local trigger commands (`trigger`, `show`, `toggle`, `quit`) and does not execute arbitrary code.
