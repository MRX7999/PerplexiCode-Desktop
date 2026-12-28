# Quick Entry, Tray & Keyboard Shortcuts

PerplexiCode Desktop integrates natively with macOS, Windows, and Linux through the Tauri 2 Rust shell (`src-tauri/src/desktop.rs`).

<div class="pc-shot-frame">
  <img class="pc-img-dark" src="/screenshots/settings-dark.png" alt="PerplexiCode Desktop General settings showing Quick Entry shortcut, system tray, and notifications in dark mode" />
  <img class="pc-img-light" src="/screenshots/settings-light.png" alt="PerplexiCode Desktop General settings showing Quick Entry shortcut, system tray, and notifications in light mode" />
</div>

## Quick Entry Window

Press **`Alt+Space`** (default; customizable in **Settings → General**, `ui.quickEntryShortcut`) from any application to summon the floating **Quick Entry** window:

- Type a prompt and submit immediately to open a new Chat session or jump straight into the main window.
- Clicking outside the Quick Entry window or pressing `Escape` hides it without losing focus in your previous app.
- Set `ui.quickEntryShortcut` to an empty string (`""`) to disable the global hotkey.

## System Tray & Native Menus

- **System Tray:** Keeps PerplexiCode Desktop one click away (show/hide main window, open Quick Entry, start a new Chat, or quit).
- **Close to Tray (`ui.closeToTray`):** Closing the main window hides it to the tray instead of terminating active sessions.
- **Launch at Login (`ui.launchAtLogin`):** Uses `tauri-plugin-autostart` to start the app automatically when you sign in to your OS.
- **Focus-Aware Notifications (`ui.notifications`):** When the window is not focused and an agent needs approval or finishes a long task, the shell emits a native OS notification (`HostRequest: notify`).

## Deep Links (`perplexicode://`)

PerplexiCode Desktop registers the `perplexicode://` URL scheme (with single-instance forwarding so opening a link focuses your running app):

- `perplexicode://new?prompt=<encoded-text>` — start a new session prefilled with a prompt.
- `perplexicode://session/<session-id>` — open an existing session by ID.

## Keyboard Shortcuts

Verified against the native menu and global shortcut definitions in `src-tauri/src/desktop.rs`:

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Toggle Quick Entry (global) | `⌥ Space` (`Alt+Space`) | `Alt+Space` |
| New Chat | `⌘ N` | `Ctrl+N` |
| Command Palette / Quick Switcher | `⌘ K` or `⌘ ⇧ P` | `Ctrl+K` or `Ctrl+Shift+P` |
| Toggle Sidebar | `⌘ B` | `Ctrl+B` |
| Open Settings | `⌘ ,` | `Ctrl+,` |
| Send Message | `Enter` (or `⌘ Enter` if `sendOnEnter` is off) | `Enter` (or `Ctrl+Enter` if `sendOnEnter` is off) |
