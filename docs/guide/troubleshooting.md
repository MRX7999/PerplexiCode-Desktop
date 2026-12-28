# Troubleshooting & FAQ

## Diagnostics (`app.doctor`)

Open **Settings → About** and run **Diagnostics** (`app.doctor`). It checks:

- Sidecar process connectivity and protocol version
- OS Keychain availability
- Data directory (`~/.perplexicode`) read/write permissions
- Git availability (for Code worktrees and diffs)
- Vendored core version and status

## Common Issues

### `keychain_unavailable`: System Keychain Unavailable

PerplexiCode Desktop fails closed when the OS keychain is locked or missing — it will **never** silently downgrade to plaintext storage.

- **macOS:** Unlock your login keychain in **Keychain Access** and allow PerplexiCode Desktop when prompted.
- **Linux:** Ensure a Secret Service provider is installed and unlocked (**GNOME Keyring** or **KWallet** configured for Secret Service).
- **Explicit file fallback:** If you are running in a headless/minimal environment without a keychain daemon, launch the app with `PCD_SECRET_BACKEND=file` to opt into storing secrets in `~/.perplexicode/desktop/secrets.json` (`0600` on POSIX; user profile ACLs on Windows).

### Perplexity Session Expired or Rate-Limited

1. Open **Settings → Accounts** and click **Refresh** (`accounts.refresh`) to check plan status and quotas.
2. If an account is in cooldown (`cooldownUntil`), add a second account to enable automatic failover or wait for the cooldown window to expire.
3. If your session cookie expired, sign in again via the isolated sign-in window or paste a fresh cookie.

### Project Hooks or Stdio MCP Servers Show `untrusted`

Project-scoped hooks and stdio MCP servers in `.mcp.json` do not run until you explicitly mark the folder as trusted in **Settings → Permissions** or the Project settings (`trust.set`).

### Sidecar Crashed or Disconnected

The Tauri shell supervises the bundled Node 24.24.0 sidecar and automatically recovers if it exits unexpectedly. If a session was running when the sidecar exited, any command interrupted before recording an exit code is marked `outcome not confirmed` so it is never blindly re-executed on resume.

### Quick Entry Shortcut (`Alt+Space`) Does Not Trigger

Another application or desktop environment may already claim `Alt+Space` (for example, window menus on some Linux/Windows setups). Change `ui.quickEntryShortcut` in **Settings → General** to another accelerator (e.g., `CmdOrCtrl+Shift+Space`).

## FAQ

**Do I need Node.js installed to run PerplexiCode Desktop?**  
No. The packaged app bundles its own Node.js 24.24.0 runtime. Node is only required if you build from source.

**Does PerplexiCode Desktop require a paid Perplexity API key?**  
No. It uses your Perplexity Pro / Max web subscription, or any OpenAI-compatible local/remote server (Ollama, LM Studio, vLLM, OpenAI).

**Will installing PerplexiCode Desktop overwrite my `pcode` CLI or VS Code extension data?**  
No. It shares `~/.perplexicode` cleanly and keeps desktop-only state under `~/.perplexicode/desktop/`.
