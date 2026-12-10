# Expobot

[![License: MIT](https://img.shields.io/github/license/NikhilDasari6/expobot)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/NikhilDasari6/expobot/ci.yml?branch=main&label=CI)](https://github.com/NikhilDasari6/expobot/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/NikhilDasari6/expobot?display_name=tag)](https://github.com/NikhilDasari6/expobot/releases)

A lightweight, floating curved liquid-glass desktop overlay that instantly explains highlighted text anywhere on your screen — powered by **Google Gemini** or **Local Ollama / OpenAI-compatible models**, with streaming responses and multi-turn follow-up questions.

---

## Features

- **Instant Selection Explanations**: Highlight text in any app and trigger Expobot with a single shortcut to get a streaming explanation right next to your cursor.
- **Dual AI Providers**:
  - **Google Gemini API**: Streaming Interactions API with multi-turn context chaining and automatic `503` high-demand fallback.
  - **Ollama / OpenAI-Compatible Local Models**: Run 100% locally via `http://localhost:11434/v1` with zero API key required, or point at any OpenAI-compatible endpoint (OpenRouter, Groq, LM Studio, etc.).
- **Explainer Styles**: Switch between **Concise**, **Detailed**, **Simple (ELI5)**, and **Code & Technical** right from inline Settings.
- **Curved Liquid-Glass UI**: Frosted concentric glass card with **Dark**, **Light**, and **System** appearance modes, GPU-only `transform`/`opacity` motion, and full `prefers-reduced-motion` support.
- **Multi-Turn Follow-Ups & Refinement Chips**: Ask follow-up questions in the same context or click **Simpler**, **Example**, or **Key point** for one-tap refinements.
- **Cross-Platform**: Native platform adapters for **Linux (GNOME Wayland & X11)**, **Windows**, and **macOS**.
- **Privacy & Security First**: API keys stay local (`0600` permissions in Electron's `userData/config.json` or via `GEMINI_API_KEY`), with strict CSP and XSS-safe markdown rendering.

---

## Quick Start

### Prerequisites

- **Node.js** v20+ (v22 recommended) and **npm**
- **Linux (Wayland)**: `wl-clipboard` (`wl-paste`) for reading the primary selection and clipboard

### Install & Launch

```bash
git clone https://github.com/NikhilDasari6/expobot.git
cd expobot
npm install
```

Launch Expobot:

```bash
# Windows, macOS, and Linux (X11 / XWayland)
npm start

# Linux native Wayland (Ozone)
npm run start:wayland
```

> Pass `--hidden` (e.g., `npx electron . --hidden`) to start silently in the system tray.

### Option A: Google Gemini API

1. Get an API key from [Google AI Studio](https://aistudio.google.com/).
2. Configure it either by:
   - Exporting `GEMINI_API_KEY="your-key"` before starting Expobot, **or**
   - Opening inline **Settings** inside the overlay, selecting **Gemini API**, pasting your key, choosing a model (e.g. `gemini-4-hydrogen`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-4-neon`), and clicking **Save**.

### Option B: Local Ollama (Private & Free)

1. Install [Ollama](https://ollama.com/) and pull a model:

   ```bash
   ollama pull llama3.2
   ollama serve
   ```

2. Open inline **Settings** inside Expobot and switch the provider segmented pill to **Ollama / Local**.
3. Confirm the Base URL (`http://localhost:11434/v1`) and model name (e.g., `llama3.2`, `qwen2.5:3b`, `gemma3:4b`), leave the optional API key blank, and click **Save**.

---

## Platform Usage & Shortcuts

### Linux (GNOME Wayland)

Wayland intentionally prevents unfocused apps from capturing global keyboard shortcuts. Bind a native GNOME custom shortcut to `bin/trigger.sh`:

1. Ensure `wl-clipboard` is installed (`sudo apt install wl-clipboard` / `sudo dnf install wl-clipboard`).
2. Open **Settings → Keyboard → Keyboard Shortcuts → View and Customize Shortcuts → Custom Shortcuts**.
3. Click **+** to add a shortcut:
   - **Name**: `Expobot`
   - **Command**: `/path/to/expobot/bin/trigger.sh`
   - **Shortcut**: e.g. `Ctrl+Shift+E` (or `Super+E`)
4. Highlight text in any window and press your shortcut.

`bin/trigger.sh` sends a lightweight trigger over `/tmp/ai-explainer.sock` to the running Expobot instance, which reads the Wayland primary selection via `wl-paste --primary --no-newline` (falling back to the clipboard).

Supported `bin/trigger.sh` commands:
- `bin/trigger.sh` (or `bin/trigger.sh trigger`) — capture selection and explain
- `bin/trigger.sh show` — show the overlay without re-capturing
- `bin/trigger.sh toggle` — hide if visible, otherwise capture and explain

### Linux (X11)

Expobot registers the global shortcut (`Ctrl+Shift+E` by default, configurable in Settings) directly and reads the X11 selection/clipboard automatically.

### Windows

- **Default Shortcut**: `Ctrl+Shift+E` (configurable in Settings).
- **How it works**: `WindowsAdapter` saves your current clipboard, sends `Ctrl+C` via PowerShell (`System.Windows.Forms.SendKeys`), reads the highlighted text, and restores your previous clipboard contents automatically.

### macOS

- **Default Shortcut**: `Cmd+Shift+E` (configurable in Settings).
- **Accessibility Permission**: On first use, grant Accessibility permission to Expobot (or your terminal when running from source) in **System Settings → Privacy & Security → Accessibility** so `MacOSAdapter` can trigger `Cmd+C` via `osascript` / System Events. Your previous clipboard contents are automatically restored.

---

## Controls

| Control | Action |
| ------- | ------ |
| **Esc** or click outside | Hides the overlay (unless **Pinned**) |
| **Pin** button | Keeps the overlay open while you interact with other windows |
| **Copy** button | Copies the current explanation to the clipboard |
| **Refinement chips** | One-click *Simpler*, *Example*, or *Key point* follow-ups |
| **Follow-up bar** | Ask custom follow-up questions in the active conversation |
| **Settings** button | Switch AI provider, model, explainer style, appearance theme, and shortcut |

---

## Architecture Overview

```text
expobot/
├── src/
│   ├── main/
│   │   ├── index.js        # Electron lifecycle, BrowserWindow, tray, IPC & Unix trigger socket
│   │   ├── platform.js     # OS adapters (LinuxWayland, LinuxX11, Windows, macOS)
│   │   ├── gemini.js       # Streaming Gemini Interactions API & Ollama/OpenAI-compatible client
│   │   ├── config.js       # Persistent local config (0600 permissions) & key masking
│   │   └── preload.js      # Sandboxed contextBridge IPC API
│   └── renderer/
│       ├── index.html      # Strict-CSP floating card shell
│       ├── styles.css      # Curved liquid-glass design system (Dark / Light / System themes)
│       ├── app.js          # Overlay UI state, streaming renderer, inline Settings & theme sync
│       └── markdown.js     # Zero-dependency XSS-safe markdown parser
├── assets/
│   ├── icon.svg            # Vector curved glass Expobot icon
│   └── icon.png            # 256×256 app & window icon
├── bin/
│   └── trigger.sh          # Unix socket trigger helper for Linux / GNOME Wayland shortcuts
└── tests/                  # Zero-dependency Node unit test suite (node:test)
```

---

## Development, Testing & Packaging

```bash
# Run syntax validation across all main, renderer, and test JS files
npm run lint:syntax

# Run the unit test suite (Node built-in test runner)
npm test

# Build distributable packages with electron-builder (outputs to dist/)
npm run build:linux   # AppImage + .deb
npm run build:win     # NSIS installer + portable .exe
npm run build:mac     # .dmg
```

---

## Contributing & Community

- Read [CONTRIBUTING.md](CONTRIBUTING.md) for development setup and PR guidelines.
- Follow our [Code of Conduct](CODE_OF_CONDUCT.md).
- Report security issues privately via [SECURITY.md](SECURITY.md).
- See [CHANGELOG.md](CHANGELOG.md) for release history.

## License

Expobot is open-source software licensed under the [MIT License](LICENSE).
