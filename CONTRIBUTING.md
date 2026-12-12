# Contributing to Expobot

Thank you for considering contributing to **Expobot**! Whether you are fixing a bug, adding a platform improvement, refining the UI, or improving documentation, your help is welcome.

Please note that this project follows our [Code of Conduct](CODE_OF_CONDUCT.md). By participating, you agree to uphold it.

## Prerequisites

- **Node.js** v20+ (v22 recommended) and **npm**
- **Linux (Wayland)**: `wl-clipboard` (`wl-paste`) for reading the primary selection and clipboard
- **Linux (X11)**: `xclip` or `xsel` (optional, falls back to Electron clipboard)
- **macOS**: Accessibility permission granted to your terminal or Expobot so selection capture via `osascript` can copy highlighted text
- Either a **Gemini API key** or a local **Ollama** instance (`ollama serve`) for manual testing

## Development Setup

1. Fork the repository and clone your fork:

   ```bash
   git clone https://github.com/<your-username>/expobot.git
   cd expobot
   npm install
   # If npm 11+ blocks postinstall scripts, approve Electron:
   npm install-scripts approve electron
   ```

2. Run the app locally:

   ```bash
   # Standard launch (Windows, macOS, Linux X11 / XWayland)
   npm start

   # Native Linux Wayland (Ozone)
   npm run start:wayland
   ```

3. Run syntax checks and unit tests before opening a pull request:

   ```bash
   npm run lint:syntax
   npm test
   ```

## Project Structure

- `src/main/index.js` — Electron lifecycle, window management, tray menu, IPC handlers, and Unix socket trigger server
- `src/main/platform.js` — OS platform adapters (`LinuxWaylandAdapter`, `LinuxX11Adapter`, `WindowsAdapter` with pre-warmed `user32.dll` selection helper, `MacOSAdapter`)
- `src/main/autostart.js` — Cross-platform Start on login (`~/.config/autostart/expobot.desktop` on Linux, Electron Login Items on Windows/macOS)
- `src/main/gemini.js` — Streaming AI client supporting Google Gemini Interactions API, Ollama / OpenAI-compatible endpoints, and setup connection checks
- `src/main/config.js` — Versioned persistent local configuration (`0600` file permissions, automatic legacy shortcut migration to `Alt+Shift+E`)
- `src/main/preload.js` — Sandboxed contextBridge API exposed to the renderer
- `src/renderer/` — Curved liquid-glass floating UI (`index.html`, `styles.css`, `app.js`, `markdown.js`)
- `tests/` — Zero-dependency unit test suite using `node:test` and `node:assert/strict`
- `bin/trigger.sh` — Lightweight Unix socket trigger helper for Linux / GNOME Wayland shortcuts

Tip: Set `EXPOBOT_DEBUG=1` when launching locally to enable diagnostic main-process logs.

## Guidelines

- **Keep dependencies lean**: Expobot aims to stay fast and lightweight. Avoid adding new runtime dependencies unless strictly necessary.
- **Preserve security boundaries**: Keep `contextIsolation: true`, `nodeIntegration: false`, strict CSP in `src/renderer/index.html`, and XSS-safe rendering in `src/renderer/markdown.js`.
- **Cross-platform awareness**: Isolate OS-specific behavior inside `src/main/platform.js` and verify your change does not break Linux, Windows, or macOS.
- **UI & motion**: Match the existing curved liquid-glass design system in both Dark and Light themes, use GPU-composited `transform`/`opacity` animations, and respect `prefers-reduced-motion`.
- **Tests**: Add or update unit tests in `tests/` for logic changes in main-process modules, markdown parsing, or provider streaming.

## Submitting a Pull Request

1. Create a descriptive branch from `main` (e.g., `fix/wayland-clipboard-fallback` or `feat/custom-shortcut`).
2. Make focused commits with clear messages.
3. Verify `npm run lint:syntax` and `npm test` pass with zero errors.
4. Open a pull request against `main` using the PR template, including screenshots for any UI changes.

## Reporting Issues

- Use the [Bug Report](.github/ISSUE_TEMPLATE/bug_report.md) template for defects and include your OS, display server (Wayland/X11 if Linux), Node/Electron version, and AI provider.
- Use the [Feature Request](.github/ISSUE_TEMPLATE/feature_request.md) template for new ideas.
- For security vulnerabilities, please follow [SECURITY.md](SECURITY.md) instead of opening a public issue.
