# AI Text Explainer

A lightweight floating desktop overlay that explains highlighted text using Google Gemini, with streaming responses and multi-turn follow-up questions.

## Prerequisites

- **Node.js** (v18+ recommended) and **npm**
- **Linux Wayland**: `wl-clipboard` (`wl-paste`) for reading the primary selection and clipboard
- A **Gemini API key** (configured in-app or via `GEMINI_API_KEY`)

## Setup & Run

```bash
npm install
```

Start the app (runs in the system tray):

```bash
# Standard launch (X11 / XWayland)
npm start

# Native Wayland (Ozone)
npm run start:wayland
```

You can provide your API key in either of two ways:
1. Export `GEMINI_API_KEY="your-key"` before launching, or
2. Open the overlay from the system tray (**Settings**) and save your key there (stored with `0600` permissions in Electron's `userData/config.json`).

## GNOME Wayland Global Shortcut

Wayland restricts apps from capturing global keyboard shortcuts when unfocused. To trigger the explainer from any application on GNOME Wayland, bind a native GNOME custom shortcut to `bin/trigger.sh`:

1. Open **Settings → Keyboard → Keyboard Shortcuts → View and Customize Shortcuts → Custom Shortcuts**.
2. Click **+** to add a shortcut:
   - **Name**: `AI Text Explainer`
   - **Command**: `/home/nikhil/Desktop/random/bin/trigger.sh`
   - **Shortcut**: e.g. `Ctrl+Shift+E` (or `Super+E`)
3. Highlight any text in any app and press your shortcut.

`bin/trigger.sh` sends a lightweight trigger over `/tmp/ai-explainer.sock` to the running Electron instance, which reads the primary selection via `wl-paste --primary --no-newline` (falling back to the clipboard) and opens the overlay.

Supported trigger arguments:
- `bin/trigger.sh` (or `bin/trigger.sh trigger`) — capture selection and explain
- `bin/trigger.sh show` — show the overlay without re-capturing
- `bin/trigger.sh toggle` — hide if visible, otherwise capture and explain

## Controls

- **Esc** or clicking outside hides the overlay (unless **Pinned**)
- **Pin** keeps the overlay open while you click into other windows
- **Follow-up input** lets you ask follow-up questions in the same context

## Platform Architecture

OS-specific selection capture, cursor positioning, and overlay window flags are isolated behind the Platform Adapter in `src/main/platform.js` (`LinuxWaylandAdapter`, `LinuxX11Adapter`, and a `WindowsAdapter` stub ready for future Windows support).
