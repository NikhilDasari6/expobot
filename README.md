# Expobot

[![License: MIT](https://img.shields.io/github/license/NikhilDasari6/expobot)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/NikhilDasari6/expobot/ci.yml?branch=main&label=CI)](https://github.com/NikhilDasari6/expobot/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/NikhilDasari6/expobot?display_name=tag)](https://github.com/NikhilDasari6/expobot/releases)

A lightweight, floating curved liquid-glass desktop overlay that instantly explains highlighted text anywhere on your screen — powered by **Google Gemini** or **Local Ollama / OpenAI-compatible models**, with streaming responses and multi-turn follow-up questions.

---

## Features

- **Instant Selection Explanations**: Highlight text in any app and press a shortcut to stream a clear explanation right beside what you're reading.
- **2-Click First-Time Setup**:
  - **Google Gemini (Free API)**: Open Google AI Studio straight from the Welcome screen, copy your key, and click **Use & Connect** when Expobot detects it on your clipboard — with live connection verification and automatic `503` high-demand fallback.
  - **Ollama / Local Offline AI**: Automatically detects local Ollama (`http://localhost:11434/api/tags`), lists your installed models, and connects in one click with zero API keys (also supports OpenRouter, Groq, LM Studio, or any OpenAI-compatible server).
- **Explainer Styles**: Switch between **Concise**, **Detailed**, **Simple (ELI5)**, and **Code & Technical** right from inline Settings.
- **Curved Liquid-Glass UI**: Concentric frosted glass card with **Dark**, **Light**, and **System** appearance modes, GPU-only `transform`/`opacity` motion, and full `prefers-reduced-motion` support.
- **Multi-Turn Follow-Ups & Refinement Chips**: Ask follow-up questions in the same context or tap **Simpler**, **Example**, or **Key point** for one-click refinements.
- **Start on Login**: Toggle **Start on login** in Settings or the System Tray to launch Expobot silently in the background (`--hidden`) when your PC starts.
- **Cross-Platform**: Native platform adapters and automated releases for **Linux (GNOME Wayland & X11)**, **Windows**, and **macOS**.
- **Privacy & Security First**: Keys stay local (`0600` permissions in `userData/config.json` or via `GEMINI_API_KEY`), strict CSP, allowlisted external links, and XSS-safe markdown rendering.

---

## Quick Start

### Option 1: Download Ready-to-Run Installers (Recommended)

Grab the latest build for your OS from [**GitHub Releases**](https://github.com/NikhilDasari6/expobot/releases):

- **Windows**: `Expobot.Setup.<version>.exe` (installer) or `Expobot.<version>.exe` (portable)
- **Linux**: `Expobot-<version>.AppImage` or `expobot_<version>_amd64.deb`
- **macOS**: `Expobot-<version>-arm64.dmg`

On first launch, Expobot opens a short **Welcome & Quick Setup** screen to connect a free Gemini API key (in 2 clicks) or auto-detect local Ollama (in 1 click).

### Option 2: Run from Source

**Prerequisites:**
- **Node.js** v20+ (v22 recommended) and **npm**
- **Linux (Wayland)**: `wl-clipboard` (`wl-paste`) for reading the primary selection and clipboard

```bash
git clone https://github.com/NikhilDasari6/expobot.git
cd expobot
npm install

# If your version of npm blocks postinstall scripts (npm 11+), approve Electron:
npm install-scripts approve electron

# Launch (Windows, macOS, and Linux X11 / XWayland)
npm start

# Launch on Linux native Wayland (Ozone)
npm run start:wayland
```

> Pass `--hidden` (e.g., `npx electron . --hidden`) to start silently in the system tray, or enable **Start on login** in Settings.

---

## AI Provider Setup

### Google Gemini API (Free Tier Available)
1. Click **Quick setup** on the Welcome screen (or **Get free key ↗** in Settings) to open [Google AI Studio](https://aistudio.google.com/apikey).
2. Create and copy your API key, then switch back to Expobot and click **Use & Connect** (or paste it manually).
3. Available models: `gemini-4-hydrogen` (default), `gemini-3.5-flash-lite` (fast + automatic fallback), `gemini-3.1-flash-lite`, and `gemini-4-neon`.
4. Alternatively, export `GEMINI_API_KEY="your-key"` before starting Expobot to avoid saving the key to disk.

### Local Ollama (100% Offline & Free)
1. Install [Ollama](https://ollama.com/), pull a model, and start the server:
   ```bash
   ollama pull llama3.2
   ollama serve
   ```
2. In Expobot's **Quick setup** (or **Settings**), select **Ollama (Offline)** — Expobot automatically discovers your installed local models and connects with zero API keys.

---

## Platform Usage & Shortcuts

### Linux (GNOME Wayland)
Wayland prevents unfocused apps from capturing global shortcuts directly. Bind a native GNOME custom shortcut to `bin/trigger.sh`:

1. Install `wl-clipboard` (`sudo apt install wl-clipboard` / `sudo dnf install wl-clipboard` / `sudo pacman -S wl-clipboard`).
2. Open **Settings → Keyboard → View and Customize Shortcuts → Custom Shortcuts → +**:
   - **Name**: `Expobot`
   - **Command**: `/path/to/expobot/bin/trigger.sh`
   - **Shortcut**: e.g. `Alt+Shift+E` (or `Super+E`)
3. Highlight text anywhere and press your shortcut.

Supported `bin/trigger.sh` commands:
- `bin/trigger.sh` (or `trigger`) — capture selection and explain
- `bin/trigger.sh show` — show the overlay without re-capturing
- `bin/trigger.sh toggle` — hide if visible, otherwise capture and explain

### Linux (X11)
Registers the global shortcut (`Alt+Shift+E` by default) directly and reads the X11 primary selection/clipboard automatically.

### Windows
- **Default Shortcut**: `Alt+Shift+E` (browser- and editor-safe; existing v1.0–v1.2.0 installs automatically migrate from `Ctrl+Shift+E` while keeping custom shortcuts).
- **Selection Capture**: Saves your clipboard, waits for/releases trigger modifiers and sends a clean `Ctrl+C` via a pre-warmed PowerShell `user32.dll` helper, verifies clipboard updates via `GetClipboardSequenceNumber`, reads the highlighted text, and restores your previous clipboard automatically.
- **Auto-Start**: Managed via native Windows Login Items when **Start on login** is enabled.

### macOS
- **Default Shortcut**: `Option+Shift+E` (`Alt+Shift+E`, configurable in Settings).
- **Accessibility Permission**: On first use, allow Expobot in **System Settings → Privacy & Security → Accessibility** so `MacOSAdapter` can copy highlighted text via `osascript` and restore your previous clipboard.

---

## Controls

| Control | Action |
| ------- | ------ |
| **Esc** or click outside | Hides the overlay (unless **Pinned**) |
| **Pin** button | Keeps the overlay floating on top while you work in other apps |
| **Copy** button | Copies the latest explanation to the clipboard |
| **Refinement chips** | One-tap *Simpler*, *Example*, or *Key point* follow-ups |
| **Follow-up bar** | Ask custom follow-up questions in the same conversation |
| **Settings** button | Switch AI provider, model, style, Dark/Light/System theme, shortcut, and Start on login |
| **System Tray** | Explain Selection, Show Overlay, Welcome Guide, Settings, Start on login, Quit |

---

## Architecture Overview

```text
expobot/
├── src/
│   ├── main/
│   │   ├── index.js        # Electron lifecycle, overlay window, tray, IPC & Unix trigger socket
│   │   ├── platform.js     # OS adapters (LinuxWayland, LinuxX11, Windows user32 helper, macOS)
│   │   ├── autostart.js    # Cross-platform Start on login (XDG .desktop & Electron Login Items)
│   │   ├── gemini.js       # Streaming Gemini Interactions API, Ollama client & connection checks
│   │   ├── config.js       # Versioned local config (0600 perms, shortcut migration & key masking)
│   │   └── preload.js      # Sandboxed contextBridge IPC API
│   └── renderer/
│       ├── index.html      # Strict-CSP floating card (Welcome, Setup Wizard, Main & Settings)
│       ├── styles.css      # Curved liquid-glass design system (Dark / Light / System themes)
│       ├── app.js          # Overlay UI state, onboarding wizard, streaming & theme sync
│       └── markdown.js     # Zero-dependency XSS-safe markdown renderer
├── assets/
│   ├── icon.svg            # Vector curved glass Expobot icon
│   └── icon.png            # 512×512 app & installer icon
├── bin/
│   └── trigger.sh          # Unix socket trigger helper for Linux / GNOME Wayland shortcuts
└── tests/                  # Zero-dependency Node unit test suite (node:test)
```

---

## Development, Testing & Packaging

```bash
# Check JS syntax across all main & renderer files
npm run lint:syntax

# Run the unit test suite (Node built-in test runner)
npm test

# Run with diagnostic logs enabled
EXPOBOT_DEBUG=1 npm start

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
