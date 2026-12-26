# Changelog

All notable versions and changes made while building **Expobot** (formerly *AI Text Explainer*).

## v1.3.0 — Universal Linux Support & New Minimalist Logo
- **Unified `LinuxAdapter` (`src/main/platform.js`)**: Merged Wayland-only and X11-only adapters into a single Linux adapter that automatically cascades across `wl-paste`, Electron selection, `xclip`, `xsel`, and standard clipboard backends — working seamlessly across mixed Wayland, XWayland, and X11 apps on any distro or desktop environment (GNOME, KDE Plasma, Hyprland, Sway, XFCE, Cinnamon, i3, etc.).
- **Auto Linux Display Backend & Global Shortcuts Portal (`src/main/index.js`)**: Automatically sets `ozone-platform-hint=auto` (one `npm start` works everywhere) and enables `GlobalShortcutsPortal` for native shortcuts on supported Linux desktops.
- **Built-in CLI Trigger Flags**: Added `expobot --trigger`, `--toggle`, `--show`, and `--quit` handling via single-instance locking and Unix socket so users on any Linux desktop can bind system shortcuts directly to the installed binary.
- **All-Distro Linux Packaging**: Added `executableName: "expobot"` and `.rpm` targets alongside `.AppImage` and `.deb` in `package.json` and `.github/workflows/release.yml`.
- **New Minimalist Brand Logo**: Replaced the old sparkle mark with the new minimalist layered floating-card logo across `assets/icon.png` (512×512 transparent RGBA), `assets/icon.svg`, the Welcome screen, the procedural tray fallback, and `README.md`.
- **Tests**: Expanded unit test suite to 38/38 passing tests covering `LinuxAdapter`'s multi-backend cascade, `(0, 0)` cursor centering, and CLI trigger command parsing.

## v1.2.3 — Sticky Overlay (Close Button Only), Electron 45 & Zero-Warning Install
- **Close-button-only dismissal**: Removed `blur` auto-hide and overlay `Esc` dismissal so Expobot never disappears unexpectedly when clicked or unfocused — it stays open until you click the **Close (`✕`)** button. Repurposed the **Pin** button (enabled by default) to toggle `alwaysOnTop`.
- **Electron 45 & zero-warning `npm install`**: Upgraded to Electron `45.7.0` with full async W3C `clipboard` API support (`src/main/platform.js`, `src/main/index.js`), moved `electron-builder` to on-demand `npx`, and added `allowScripts` + `.npmrc` for a 51-package, 0-warning, 0-vulnerability install.

## v1.2.2 — Automatic Legacy Shortcut Migration
- **Automatic config migration**: Added `configVersion: 2` in `src/main/config.js` so existing v1.0–v1.2.0 installations automatically migrate the legacy `CommandOrControl+Shift+E` default shortcut to `Alt+Shift+E` on first launch while preserving custom user shortcuts.
- **Tests**: Added unit test coverage in `tests/config.test.js` for legacy shortcut migration and preserving explicit user shortcuts (35/35 tests passing).

## v1.2.1 — Reliable Windows Selection Capture & Browser-Safe Default Shortcut
- **Reliable Windows selection capture**: Replaced per-trigger `PowerShell SendKeys` with a pre-warmed `user32.dll` helper that waits for and releases shortcut modifier keys (`Shift`/`Alt`/`Win`) before sending a clean `Ctrl+C`, verifies clipboard updates via `GetClipboardSequenceNumber()`, and restores the previous clipboard without falling back to stale clipboard text.
- **Browser-safe default shortcut**: Switched the default shortcut from `Ctrl+Shift+E` to `Alt+Shift+E` across config, Welcome guide, Settings UI, and README to avoid collisions with Chrome, Edge, Firefox, and VS Code shortcuts.
- **Tests**: Added `WindowsAdapter.getSelectedText` unit test coverage for clipboard restoration and unchanged-clipboard handling (34/34 tests passing).

## v1.2.0 — First-Time Welcome Screen, 2-Click Setup Wizard & Production Cleanup
- **First-time Welcome experience**: Added a curved liquid-glass Welcome view shown on first launch explaining what Expobot does, its main features, and where to start (also accessible anytime from the System Tray → *Welcome Guide*).
- **Guided 2-Click Gemini Setup**: Opens Google AI Studio (`aistudio.google.com/apikey`) in the user's browser, auto-detects copied `AIza...` keys on return with a one-click **Use & Connect** pill, and verifies keys live before saving.
- **1-Click Local Ollama Auto-Detect**: Automatically scans `http://localhost:11434/api/tags` during setup to list installed local models and connect with zero API keys.
- **Production cleanup**: Removed dev-only browser preview mock bridge, fake API keys, and test snippets from `src/renderer/app.js` and `styles.css`; gated technical console logs behind `EXPOBOT_DEBUG=1`; and sanitized unexpected technical errors into plain user-friendly messages.
- **Tests**: Expanded unit test suite to 33/33 passing tests covering onboarding persistence, Gemini key detection & live verification, and Ollama model discovery.

## v1.1.1 — Cross-Platform Release & Windows E2E Verification
- **Windows Electron E2E smoke test**: Added `EXPOBOT_SMOKE_TEST=1` verification mode in `src/main/index.js` and wired real Windows Electron runtime + `.exe` installer verification into `.github/workflows/ci.yml`.
- **Cross-platform packaging fixes**: Added `--publish never` to `electron-builder` scripts, upgraded `assets/icon.png` to `512x512` for macOS `.dmg`, added author email in `package.json` for Linux `.deb`, and fixed Windows path separators in `tests/autostart.test.js`.

## v1.1.0 — Auto-Start on Login
- **Cross-platform auto-start (`src/main/autostart.js`)**: Launches Expobot silently (`--hidden`) on login via XDG `~/.config/autostart/expobot.desktop` on Linux (AppImage, packaged, and dev modes) and `app.setLoginItemSettings` on Windows and macOS.
- **Settings & Tray toggle**: Added a curved pill **Start on login** switch in Settings (Dark & Light glass themes) and a synced checkbox in the System Tray menu.
- **Unit tests**: Added `tests/autostart.test.js` covering Linux XDG `.desktop` generation/removal and Windows/macOS login item delegation (30/30 tests passing).

## v1.0.0 — Full Open-Source Cross-Platform Release
- **Cross-platform OS adapters**: Completed `WindowsAdapter` (PowerShell `SendKeys` selection capture with automatic clipboard restore, `pop-up-menu` overlay level) and added `MacOSAdapter` (`osascript` System Events selection capture with clipboard restore, `floating` + all-workspaces overlay behavior) alongside `LinuxWaylandAdapter` and `LinuxX11Adapter`.
- **Local Ollama & OpenAI-compatible provider**: Added full streaming support in `src/main/gemini.js` for local Ollama (`http://localhost:11434/v1/chat/completions`) and any OpenAI-compatible endpoint with optional Bearer API key, multi-turn conversation history, cancellation, and actionable connection errors.
- **Light, Dark & System curved liquid-glass themes**: Added a frosted pearl Light Glass theme (`:root[data-theme="light"]`) alongside Dark Glass and live `prefers-color-scheme` System syncing, plus a provider switcher and Expobot branding in inline Settings.
- **Explainer Styles**: Added configurable explanation styles (`Concise`, `Detailed`, `Simple (ELI5)`, `Code & Technical`) wired end-to-end across config, IPC, Settings UI, and system instructions.
- **Unit test suite & syntax checks**: Added zero-dependency unit tests (`tests/markdown.test.js`, `tests/config.test.js`, `tests/gemini.test.js`, `tests/platform.test.js`) powered by `node:test` and `npm run lint:syntax`.
- **Packaging & branding**: Renamed package to `expobot` v1.0.0, added `electron-builder` targets for Linux (`AppImage`, `.deb`), Windows (`nsis`, `portable`), and macOS (`.dmg`), and created curved liquid-glass app icons (`assets/icon.svg`, `assets/icon.png`).
- **Open-source docs & GitHub Actions CI/CD**: Added MIT `LICENSE`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, issue/PR templates, cross-platform CI workflow (`.github/workflows/ci.yml`), and automated multi-OS release pipeline (`.github/workflows/release.yml`).

## v0.4.0 — Apple Liquid Glass & Google Curved UI
- **Curved concentric geometry**: Upgraded the floating card to a `22px` outer radius, `14px` frosted inner wells, full-pill (`9999px`) follow-up prompt bar, refinement chips, action buttons, and circular `28px` header controls.
- **Frosted liquid-glass styling**: Added diagonal glass sheen, specular top-edge rim highlight, deep ambient elevation shadow, and cool azure accent (`#5AA9FF` → `#3D91FF`).
- **Readability tuning**: Adjusted smoked-glass base opacity from `0.78` to `0.94` so text remains crisp over bright desktop windows without OS-level blur.
- **Typography**: Switched to `Plus Jakarta Sans` + `JetBrains Mono` (with `SF Pro`, `Google Sans`, and GNOME `Adwaita Sans` fallbacks) and updated CSP in `src/renderer/index.html`.

## v0.3.0 — Electron Networking & Model Resilience
- **Fixed `TypeError: unusable` in Electron**: Added a `safeFetch` wrapper (`httpOptions.fetch`) in `src/main/gemini.js` that unpacks `Request` objects into plain string bodies and routes calls through Electron's native `net.fetch`.
- **Automatic high-demand fallback**: Automatically falls back to `gemini-3.5-flash-lite` if the selected model returns a temporary `503` / high-demand error before streaming begins.
- **Expanded model options**: Added `gemini-3.1-flash-lite` and `gemini-4-neon` alongside `gemini-4-hydrogen` and `gemini-3.5-flash-lite` in Settings.

## v0.2.0 — Linux / GNOME Wayland Startup & Stability
- **Open on launch**: Updated `src/main/index.js` so launching the app opens the floating card immediately (straight to Settings if no API key is set), with `--hidden` supported for silent background startup.
- **Nouveau GPU / VA-API stall fix**: Disabled Linux VA-API & hardware acceleration for the lightweight 380px overlay card to prevent Nouveau driver stalls on startup.
- **Startup hardening**: Guarded system tray initialization, prevented `ensureWindowReady()` from hanging on already-loaded webContents, increased blur grace window to `450ms`, and added explicit startup error logging.

## v0.1.0 — Initial Build & Verification
- **Electron main process (`src/main/index.js`, `preload.js`, `config.js`)**: Single-instance frameless always-on-top 380px overlay, blur-to-hide (unless pinned), contextual `Esc`, system tray menu, persistent `0600` config store, and `/tmp/ai-explainer.sock` Unix socket server with `bin/trigger.sh` for GNOME Wayland custom shortcuts.
- **OS Platform Adapter (`src/main/platform.js`)**: `LinuxWaylandAdapter` using `wl-paste --primary` with clipboard fallback, `LinuxX11Adapter`, and a `WindowsAdapter` stub for future cross-platform packaging.
- **Gemini Streaming Client (`src/main/gemini.js`)**: `@google/genai` Interactions API streaming with `previous_interaction_id` follow-up chaining, 4,000-character truncation guard, and `AbortController` cancellation.
- **Floating Card UI (`src/renderer/*`)**: Draggable header with truncated selection quote, Pin/Copy/Settings/Close controls, XSS-safe markdown renderer, one-click refinement chips (*Simpler*, *Example*, *Key point*), inline follow-up prompt bar, inline Settings view, and GPU-only `transform`/`opacity` animations (`prefers-reduced-motion` compliant).
- **Verification fixes**: Emitted `explainer:new-selection` on manual text submit, wired Tray Settings to `openSettings: true`, removed main-process `Esc` hijack, enabled programmatic `setContentSize` on Linux, and dark-themed native `<select>` dropdowns.
