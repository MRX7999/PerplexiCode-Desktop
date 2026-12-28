# Privacy & Data Locations

PerplexiCode Desktop is local-first: your session history, settings, projects, and journals stay on your machine, and secrets live in your operating system's native keychain.

## Where Data Is Stored

| Data | Location | Notes |
| --- | --- | --- |
| **Shared core directory** | `~/.perplexicode` (override with `PERPLEXICODE_HOME`) | Shared with the PerplexiCode Kilo VS Code extension and `pcode` CLI: sessions, skills, subagents, presets, permission rules, workspace trust. |
| **Desktop-specific state** | `~/.perplexicode/desktop/` | Desktop settings (`DesktopSettings`), projects metadata, and desktop session index. |
| **Perplexity cookies, OAuth tokens, OpenAI API keys, Remote Core tokens** | **OS Keychain** (macOS Keychain, Windows Credential Manager, Linux Secret Service via `keyring`) | Accessed exclusively by the Rust Tauri shell via `HostRequest` (`secrets.get` / `secrets.set` / `secrets.delete`). Never exposed to the WebView or written to logs. Fails closed (`keychain_unavailable`) if locked or missing. |
| **Session journals** | `~/.perplexicode/sessions/` | Append-only structured event logs scrubbed with `scrubSecrets()` before writing. |
| **MCP configurations** | `~/.claude.json`, `<workspace>/.mcp.json`, `~/.perplexicode/` | Secrets from catalog installers are not written as plaintext. |
| **Window position & size** | OS app data directory (`tauri-plugin-window-state`) | Restores window bounds across launches. |

### Keychain Requirements & Explicit File Fallback

- **Linux:** Requires an unlocked Secret Service provider (such as **GNOME Keyring** or **KWallet** configured for Secret Service).
- **Fail-closed default:** If the OS keychain is unavailable, secret operations fail with `keychain_unavailable` rather than writing plaintext silently.
- **Explicit opt-in file backend:** Setting `PCD_SECRET_BACKEND=file` in the environment explicitly opts into storing secrets in `~/.perplexicode/desktop/secrets.json` (mode `0600` on POSIX; relies on user profile ACLs on Windows). There is no automatic migration between keychain and file backends.

## What Leaves Your Machine

- **When using the Perplexity provider (`provider: "perplexity"`):** Prompts, `@` mentions, workspace rules, and tool outputs you approve are sent to `perplexity.ai` using your authenticated Perplexity web session. If you enable **Project (Space) mode**, eligible workspace files are uploaded to your Perplexity Space.
- **When using an OpenAI-compatible provider (`provider: "openai"`):** Prompts and tool outputs go only to the `baseUrl` you configured. With a local server such as Ollama (`http://127.0.0.1:11434/v1`), nothing leaves your machine.
- **When `web_fetch` runs:** Outbound HTTP requests go to the URL requested by the agent after passing SSRF validation (loopback, RFC1918 private networks, link-local, and cloud metadata IPs are blocked).
- **When remote MCP servers or skill registries are used:** Requests go to the MCP server URL or skill registry (`clawhub` / `skills-sh`) you explicitly invoked.
- **Auto-updater:** Periodically checks GitHub Releases for newer versions of `MRX7999/PerplexiCode-Desktop`.
- **No telemetry:** PerplexiCode Desktop collects no analytics, crash telemetry, or usage tracking.

## Diagnostics & Redaction

Running **Settings → About / Diagnostics** (`app.doctor`) checks local health (sidecar, keychain, data directory, git, core integrity). Diagnostics never include cookies, API keys, prompts, file contents, or terminal output.
