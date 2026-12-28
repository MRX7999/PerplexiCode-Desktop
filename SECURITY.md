# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `0.1.x` | Yes |

## Reporting a Vulnerability

Please report security vulnerabilities **privately** via [GitHub Security Advisories](https://github.com/MRX7999/PerplexiCode-Desktop/security/advisories/new). Do not open a public GitHub issue with exploit details, credentials, or reproduction scripts targeting live accounts.

Include:
- Affected version (app version and vendored core version from **Settings → About**)
- Operating system and architecture
- Clear reproduction steps and impact assessment
- Redacted `app.doctor` diagnostic output if relevant (never include cookies, tokens, API keys, or private repository contents)

If the vulnerability originates in the vendored agent core (`core/upstream/`), we will coordinate fixes with [MRX7999/PerplexiCode-Kilo](https://github.com/MRX7999/PerplexiCode-Kilo) and sync via `scripts/sync-core.mjs`.

## Scope

In scope:
- Secret leakage across the Tauri shell ↔ sidecar ↔ WebView boundary
- WebView CSP bypass, Markdown XSS, or Artifact iframe sandbox escape
- OS Keychain broker bypass or silent downgrade from fail-closed behaviour
- Isolated sign-in window cookie exfiltration
- Workspace filesystem RPC (`fs.*`) path traversal outside active session/project roots
- Core policy gate, shell parser, SSRF guard, MCP trust boundary, or Full Auto refusal bypasses
- Release installer SHA-256 verification or auto-updater signature verification flaws

## What the App Stores

- **Secrets (OS Keychain):** Perplexity session cookies, MCP OAuth tokens, OpenAI-compatible API keys, and Remote Core bearer tokens are stored in your OS keychain (`keyring`: macOS Keychain, Windows Credential Manager, Linux Secret Service) behind the Rust shell and are never exposed to the UI WebView. If the OS keychain is locked or unavailable, the app fails closed (`keychain_unavailable`); plaintext file storage (`~/.perplexicode/desktop/secrets.json`, `0600` on POSIX) requires explicit `PCD_SECRET_BACKEND=file` opt-in.
- **Local state:** Shared core data lives in `~/.perplexicode` (sessions, skills, subagents, presets, permission rules, workspace trust); desktop settings and project metadata live in `~/.perplexicode/desktop/`. Session journals are scrubbed with `scrubSecrets()` before writing.

See the full [Security Model & Threat Model](docs/architecture/security.md) for architectural details.
