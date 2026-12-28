# Changelog

All notable changes to **PerplexiCode Desktop** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-28

Initial release of **PerplexiCode Desktop** — a Claude Desktop-style native workbench built on the vendored PerplexiCode Kilo v4.6.0 core, targeting macOS (13.5+, arm64 & x64), Windows 10/11 (x64), and Linux (x64 `.deb` & `.AppImage`).

### Verification Status

- **Verified locally (macOS arm64):** desktop bundle build, native launch with bundled Node.js 24.24.0 + core handshake, and UI flows in Chromium and WebKit against the real sidecar and a mock OpenAI-compatible endpoint.
- **Verified in GitHub Actions (macOS, Windows, Linux):** core SHA-256 checksums, typecheck, lint, unit tests (22 sidecar + 135 app), 32 integration tests, RPC contract (74/74), debug desktop build, bundled Node + sidecar smoke test on each OS, and real WebView startup under Xvfb on Linux.
- **Not verified:** live `perplexity.ai` sign-in, code signing / macOS notarization / signed auto-updates (v0.1.0 builds are unsigned — expect Gatekeeper/SmartScreen warnings and the auto-updater is off), manual hands-on runs of the Windows and Linux installers, and macOS x64 runtime.

### Fixed

- Run shell commands in a real shell when `$SHELL` is unset or missing (such as Linux desktop launchers).
- Support the read-only Git panel on Windows.

### Added

- **Three-process Tauri 2 architecture:** Rust native shell (`src-tauri/`), sandboxed React 19 UI (`app/`), and bundled Node.js 24.24.0 sidecar (`packages/sidecar/`) communicating over one typed JSON-RPC contract (`@pcd/protocol`, `PROTOCOL_VERSION = 1`).
- **Vendored PerplexiCode Kilo v4.6.0 core:** Byte-identical core under `core/upstream/` pinned by per-file SHA-256 checksums in `core/UPSTREAM.json` (`npm run core:verify`).
- **Three workspaces:**
  - **Chat:** Folderless conversations with web search, citations, model/Thinking/compute-mode controls, attachments, follow-up chips, prompt enhancer, and sandboxed Artifacts panel.
  - **Cowork:** Folder-scoped Orchestrator tasks with live todo progress, subtasks, produced files as artifacts, and interactive approvals.
  - **Code:** Repository sessions with six modes (Code, Architect, Ask, Debug, Orchestrator, Review), Claude Code-compatible permission modes, Full Auto with hard refusal guardrails, inline unified diffs, checkpoints & rewind, isolated git worktrees with Apply/Discard cards, and CodeMirror 6 workbench.
- **Multi-account & provider support:** Isolated Perplexity sign-in window, CLI account import, manual cookie entry, multi-account rotation & failover, plus OpenAI-compatible / local model endpoints (Ollama, LM Studio, vLLM, OpenAI).
- **Connectors, Library & Automation:** MCP server catalog & custom stdio/HTTP/SSE servers with OAuth 2.0 + PKCE; subagents, task presets, and static-scanned skills; Projects with custom instructions; layered permission rules, Workspace Trust, hooks, Context Inspector, Remote Core (`pcode serve`), and experimental Project (Space) mode.
- **Desktop integration:** Floating Quick Entry (`Alt+Space`), system tray, native menus, focus-aware OS notifications, `perplexicode://` deep links, single-instance guard, window state persistence, launch at login, and GitHub Releases auto-updater.
- **Fail-closed OS Keychain broker:** Secrets stored in macOS Keychain, Windows Credential Manager, or Linux Secret Service (`keychain_unavailable` on missing keychain; explicit `PCD_SECRET_BACKEND=file` opt-in).
- **Obsidian & Opal Liquid Glass UI:** Dark and light themes with reduced-transparency support and full English + Russian localisation.
- **Documentation site & installers:** Bilingual (EN + RU) VitePress documentation site with auto-generated RPC protocol and settings references, plus SHA-256-verified one-command installers (`scripts/install.sh`, `scripts/install.ps1`).
