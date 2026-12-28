# Security Model & Threat Model

PerplexiCode Desktop holds authenticated sessions for paid Perplexity accounts and can edit local files, run shell commands, fetch web pages, and call MCP tools. Security boundaries therefore take precedence over convenience.

<div class="pc-diagram">
  <img src="/diagrams/security-boundaries.svg" alt="PerplexiCode Desktop security and trust boundaries" />
</div>

## 1. WebView Isolation & Strict CSP

- The React UI runs in the OS system WebView with **no Node.js integration** and a strict Content Security Policy (no `unsafe-eval`, no arbitrary remote scripts).
- Rendered Markdown is sanitized with **DOMPurify**.
- **Artifact sandbox:** Generated HTML and SVG previews run inside a sandboxed iframe with restricted capabilities so model-generated markup cannot access Tauri IPC commands or local files.
- **Scoped workspace filesystem RPC:** `fs.list`, `fs.read`, `fs.write`, and `fs.search` only operate inside the working directory (`cwd`) of an existing session or a configured project path.

## 2. OS Keychain & Fail-Closed Secret Broker

- Perplexity session cookies, OAuth tokens, OpenAI-compatible API keys, and Remote Core bearer tokens live in the **OS Keychain** (`keyring` crate: macOS Keychain, Windows Credential Manager, Linux Secret Service).
- Only the Rust Tauri shell accesses the keychain, answering `HostRequest` frames (`secrets.get`, `secrets.set`, `secrets.delete`) from the sidecar. No UI-facing RPC method ever returns a secret.
- **Fail-closed:** If the system keychain is locked or unavailable (for example, Linux without GNOME Keyring / KWallet Secret Service), secret operations return `keychain_unavailable` and **never** silently downgrade to plaintext files. Plaintext file storage (`~/.perplexicode/desktop/secrets.json`, `0600` on POSIX) requires explicit opt-in via `PCD_SECRET_BACKEND=file`.

## 3. Isolated Sign-In Window

- Signing in to Perplexity opens a dedicated Tauri WebView (`login`) isolated from the main application UI.
- Captured session cookies travel directly from the Rust shell to the sidecar over `shell.loginCookies` and into the keychain — never through the main React WebView.

## 4. Sidecar & Core Security Controls (PerplexiCode Kilo v4.6.0)

All core security controls from `core/upstream/` apply unchanged:

- **Prompt injection vs. config tampering:** Edits or shell commands targeting `.perplexicode/settings*.json`, `.perplexicode/hooks/**`, `hooks/**`, `.mcp*.json`, `.claude/**`, or `~/.claude.json` always require explicit human approval (even under `acceptEdits` or `bypassPermissions`) and are refused in Full Auto.
- **Workspace Trust:** Project hooks and project-scoped stdio MCP servers never execute until you explicitly trust the folder (`trust.set`).
- **Segment-level shell parser (`shellParser.ts`):** Unwraps `env`/`timeout`/`bash -c`/`cmd /c`/`powershell -Command` and checks every segment independently against `deny` and `allow` rules.
- **SSRF guard (`ssrf.ts`):** `web_fetch` resolves DNS before connecting, blocks loopback/RFC1918/link-local/cloud metadata/ULA IPv4 & IPv6 addresses, disables blind redirect following, and pins the resolved IP on the outbound socket.
- **Full Auto guardrails:** `permissions.ask`, hooks returning `ask`, `deniedCommands`, `sudo`, secret commands, protected config edits, and out-of-workspace edits are **refused**, never skipped.
- **Secret scrubbing:** `scrubSecrets()` strips cookies, CSRF tokens, and bearer headers before writing session journals.

## 5. Vendored Core Integrity & macOS Hardened Runtime

- `core/upstream/` is verified against `core/UPSTREAM.json` (commit + per-file SHA-256) by `npm run core:verify` in CI and before releases.
- Release installers (`scripts/install.sh`, `scripts/install.ps1`) verify downloaded binaries against `SHA256SUMS.txt` before installing.
- **macOS Hardened Runtime entitlements (`src-tauri/entitlements.plist`):** Signed macOS builds request only `com.apple.security.cs.allow-jit` and `com.apple.security.cs.allow-unsigned-executable-memory` so the bundled Node.js V8 runtime can execute JIT code under Hardened Runtime. `com.apple.security.cs.disable-library-validation` is **not** requested. The release workflow verifies the final `.app` bundle's `Contents/MacOS/pcd-node` against `Contents/Resources/sidecar/sidecar.cjs` via `tests/smoke/sidecar-smoke.mjs` on both `arm64` and `x64`.
