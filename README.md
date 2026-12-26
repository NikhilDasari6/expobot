<p align="center">
  <img src="assets/icon.png" alt="Expobot logo" width="84" height="84" />
</p>

<h1 align="center">Expobot</h1>

<p align="center">
  <strong>Highlight. Shortcut. Understood.</strong>
</p>

<p align="center">
  A lightweight, floating curved liquid-glass desktop overlay that explains highlighted text, small code bugs, and screenshots anywhere on your screen — without opening a new AI tab. Powered by <strong>Google Gemini</strong> (free tier) or <strong>Local Ollama</strong> (100% offline).
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/github/license/NikhilDasari6/expobot" alt="License: MIT" /></a>
  <a href="https://github.com/NikhilDasari6/expobot/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/NikhilDasari6/expobot/ci.yml?branch=main&label=CI" alt="CI" /></a>
  <a href="https://github.com/NikhilDasari6/expobot/releases"><img src="https://img.shields.io/github/v/release/NikhilDasari6/expobot?display_name=tag" alt="Release" /></a>
</p>

<p align="center">
  <strong>Linux</strong> (AppImage · .deb · .rpm) &nbsp;·&nbsp; <strong>Windows</strong> (.exe) &nbsp;·&nbsp; <strong>macOS</strong> (.dmg)
</p>

<p align="center">
  <img src="assets/demo.gif" alt="Expobot demo showing instant highlight explanations, in-place code bug fixes, screenshot analysis, and offline Ollama" width="840" />
</p>

<p align="center">
  <a href="https://github.com/NikhilDasari6/expobot/releases/download/v1.3.0/expobot-demo-1080p60.mp4"><strong>▶ Watch full 1080p60 demo with audio</strong></a>
</p>

---

## Why Expobot?

Stop copying text into a browser, alt-tabbing, and starting a new chat just to understand a technical term, error message, or 3-line bug. Highlight anything on your screen, press **`Alt+Shift+E`**, and read a crisp streamed explanation right beside what you're working on.

## Features

- **Instant Selection Explanations**: Highlight text in any app and press a shortcut to stream a clear explanation right beside what you're reading.
- **In-Place Code Bug Explanations**: Highlight a buggy snippet in your editor to pinpoint the root cause and copy the fix in one click without leaving your code.
- **Screenshot & Image Explanations**: Upload a screenshot from the header, empty state, follow-up bar, or System Tray — or simply **paste (`Ctrl+V` / `Cmd+V`)** or **drag & drop** any image onto the card to explain equations, charts, diagrams, code screenshots, or error dialogs (works with Gemini and vision-capable Ollama models like `llama3.2-vision`, `gemma3`, or `llava`).
- **2-Click First-Time Setup**:
  - **Google Gemini (Free API)**: Open Google AI Studio straight from the Welcome screen, copy your key, and click **Use & Connect** when Expobot detects it on your clipboard — with live connection verification and automatic `503` high-demand fallback.
  - **Ollama / Local Offline AI**: Automatically detects local Ollama (`http://localhost:11434/api/tags`), lists your installed models, and connects in one click with zero API keys (also supports OpenRouter, Groq, LM Studio, or any OpenAI-compatible server).
- **Explainer Styles**: Switch between **Concise**, **Detailed**, **Simple (ELI5)**, and **Code & Technical** right from inline Settings.
- **Curved Liquid-Glass UI**: Concentric frosted glass card with **Dark**, **Light**, and **System** appearance modes, GPU-only `transform`/`opacity` motion, and full `prefers-reduced-motion` support.
- **Multi-Turn Follow-Ups & Refinement Chips**: Ask follow-up questions in the same context or tap **Simpler**, **Example**, or **Key point** for one-click refinements.
- **Start on Login**: Toggle **Start on login** in Settings or the System Tray to launch Expobot silently in the background (`--hidden`) when your PC starts.
- **Cross-Platform**: Native platform adapters and automated releases for **Linux**, **Windows**, and **macOS**.
- **Privacy & Security First**: Keys stay local (`0600` permissions in `userData/config.json` or via `GEMINI_API_KEY`), strict CSP, allowlisted external links, and XSS-safe markdown rendering.

---

## Quick Start

### Option 1: Download Ready-to-Run Installers (Recommended)

Grab the latest build for your OS from [**GitHub Releases**](https://github.com/NikhilDasari6/expobot/releases):

- **Windows**: `Expobot.Setup.<version>.exe` (installer) or `Expobot.<version>.exe` (portable)
- **Linux**: `Expobot-<version>.AppImage` (universal), `expobot_<version>_amd64.deb` (Debian/Ubuntu/Mint), or `expobot-<version>.x86_64.rpm` (Fedora/openSUSE)
- **macOS**: `Expobot-<version>-arm64.dmg`

On first launch, Expobot opens a short **Welcome & Quick Setup** screen to connect a free Gemini API key (in 2 clicks) or auto-detect local Ollama (in 1 click).

### Option 2: Run from Source

**Prerequisites:**
- **Node.js** v20+ (v22 recommended) and **npm**
- **Linux (optional):** `wl-clipboard` (`wl-paste`), `xclip`, or `xsel` for enhanced primary-selection capture across all apps

```bash
git clone https://github.com/NikhilDasari6/expobot.git
cd expobot
npm install

# Launch on Linux, Windows, or macOS (auto-detects Linux display backend)
npm start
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

### Linux
Expobot automatically detects your Linux session, display backend (`ozone-platform-hint=auto`), and available clipboard/selection tools (`wl-paste`, Electron selection, `xclip`, `xsel`) across desktop environments and window managers (GNOME, KDE Plasma, Hyprland, Sway, XFCE, Cinnamon, i3, etc.):

- **Automatic Global Shortcuts**: Uses native global shortcuts (including the XDG GlobalShortcuts Portal on supported desktops) with `Alt+Shift+E` by default.
- **System Shortcut Fallback**: If your desktop environment restricts global shortcuts from background apps, bind a system keyboard shortcut directly to:
  - `expobot --trigger` — capture highlighted text and explain (or `bin/trigger.sh` when running from source)
  - `expobot --toggle` — hide if visible, otherwise capture and explain
  - `expobot --show` — show the overlay without re-capturing
- **Auto-Start**: Managed via standard XDG autostart (`~/.config/autostart/expobot.desktop`) when **Start on login** is enabled.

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
| **Upload screenshot** icon | Upload a screenshot from disk (or paste `Ctrl+V` / drag & drop onto the card) to explain images |
| **Close (`✕`)** button | Closes/hides the overlay (stays open until you click Close) |
| **Pin** button | Toggles keeping the overlay always on top of other windows |
| **Copy** button | Copies the latest explanation to the clipboard |
| **Refinement chips** | One-tap *Simpler*, *Example*, or *Key point* follow-ups |
| **Follow-up bar** | Ask custom follow-up questions in the same conversation |
| **Settings** button | Switch AI provider, model, style, Dark/Light/System theme, shortcut, and Start on login |
| **System Tray** | Explain Selection, Explain Screenshot…, Show Overlay, Welcome Guide, Settings, Start on login, Quit |

---

## Architecture Overview

```text
expobot/
├── src/
│   ├── main/
│   │   ├── index.js        # Electron lifecycle, overlay window, tray, IPC & Unix trigger socket
│   │   ├── platform.js     # OS adapters (unified Linux, Windows user32 helper, macOS)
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
│   ├── demo.gif            # Optimized looping launch demo preview
│   ├── icon.svg            # Minimalist layered-card Expobot vector logo
│   └── icon.png            # 512×512 transparent app & installer icon
├── bin/
│   └── trigger.sh          # Optional Unix socket trigger helper for Linux shortcuts
├── scripts/demo-video/     # Isolated live capture, SFX, and GPU Remotion render pipeline
├── demo-video/remotion/    # Standalone Remotion v4 studio (isolated from root package.json)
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
npm run build:linux   # AppImage + .deb + .rpm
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
