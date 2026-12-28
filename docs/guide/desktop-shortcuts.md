# Quick Entry, Tray & Keyboard Shortcuts

PerplexiCode Desktop integrates natively with macOS, Windows, and Linux through the Tauri 2 Rust shell (`src-tauri/src/desktop.rs`).

<div class="pc-shot-frame">
  <img class="pc-img-dark" src="/screenshots/settings-dark.png" alt="PerplexiCode Desktop General settings showing Quick Entry shortcut, system tray, and notifications in dark mode" />
  <img class="pc-img-light" src="/screenshots/settings-light.png" alt="PerplexiCode Desktop General settings showing Quick Entry shortcut, system tray, and notifications in light mode" />
</div>

## Quick Entry Window

Press **`Alt+Space`** (default; customizable in **Settings → General**, `ui.quickEntryShortcut`) from any application to summon the floating **Quick Entry** window:

<div class="pc-shot-frame">
  <img class="pc-img-dark" src="/screenshots/quick-entry-dark.png" alt="PerplexiCode Desktop floating Quick Entry window in dark mode" />
  <img class="pc-img-light" src="/screenshots/quick-entry-light.png" alt="PerplexiCode Desktop floating Quick Entry window in light mode" />
</div>

- Type a prompt and submit immediately to open a new Chat, Cowork, or Code session in the main window.
- Clicking outside the Quick Entry window or pressing `Escape` hides it without losing focus in your previous app.
- Set `ui.quickEntryShortcut` to an empty string (`""`) to disable the global hotkey.

## System Tray & Native Menus

- **System Tray:** Keeps PerplexiCode Desktop one click away (Show main window, open Quick Entry, start a New Chat, or Quit).
- **Close to Tray (`ui.closeToTray`):** Closing the main window hides it to the tray instead of terminating active sessions.
- **Launch at Login (`ui.launchAtLogin`):** Uses `tauri-plugin-autostart` to start the app automatically when you sign in to your OS.
- **Focus-Aware Notifications (`ui.notifications`):** When the window is not focused and an agent needs approval or finishes a long task, the shell emits a native OS notification (`HostRequest: notify`).

## Deep Links (`perplexicode://`)

PerplexiCode Desktop registers the `perplexicode://` URL scheme (with single-instance forwarding so opening a link focuses your running app):

- `perplexicode://new?prompt=<encoded-text>` — start a new session prefilled with a prompt.
- `perplexicode://session/<session-id>` — open an existing session by ID.

## Keyboard Shortcuts

Verified against `src-tauri/src/desktop.rs` (native menu & global shortcut) and `app/src/lib/hooks.ts` (in-app shortcuts):

| Action                                                           | macOS                                          | Windows / Linux                                   |
| ---------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------- |
| Toggle Quick Entry (global)                                      | `⌥ Space` (`Alt+Space`)                        | `Alt+Space`                                       |
| New Session (current workspace tab; native menu starts New Chat) | `⌘ N`                                          | `Ctrl+N`                                          |
| Switch to Chat / Cowork / Code                                   | `⌘ 1` / `⌘ 2` / `⌘ 3`                          | `Ctrl+1` / `Ctrl+2` / `Ctrl+3`                    |
| Command Palette / Quick Switcher                                 | `⌘ K` or `⌘ ⇧ P`                               | `Ctrl+K` or `Ctrl+Shift+P`                        |
| Focus Composer                                                   | `⌘ L`                                          | `Ctrl+L`                                          |
| Toggle Sidebar                                                   | `⌘ B`                                          | `Ctrl+B`                                          |
| Toggle Right Panel                                               | `⌘ \`                                          | `Ctrl+\`                                          |
| Open Settings                                                    | `⌘ ,`                                          | `Ctrl+,`                                          |
| Send Message                                                     | `Enter` (or `⌘ Enter` if `sendOnEnter` is off) | `Enter` (or `Ctrl+Enter` if `sendOnEnter` is off) |
