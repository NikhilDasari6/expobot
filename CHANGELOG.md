# Changelog

All notable versions and changes made while building **AI Text Explainer**.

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
