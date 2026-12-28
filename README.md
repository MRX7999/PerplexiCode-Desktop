<div align="center">

<img src="docs/public/logo.svg" alt="PerplexiCode Desktop logo" width="96" height="96" />

# PerplexiCode Desktop

**A native desktop agent workbench (Chat, Cowork, Code) for macOS, Windows, and Linux — powered by your Perplexity Pro / Max subscription and the vendored PerplexiCode Kilo core.**

[![CI](https://img.shields.io/github/actions/workflow/status/MRX7999/PerplexiCode-Desktop/ci.yml?branch=main&label=CI)](https://github.com/MRX7999/PerplexiCode-Desktop/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-4f46e5)](NOTICE.md)
[![Platforms](https://img.shields.io/badge/platforms-macOS%2013.5%2B%20%7C%20Windows%20%7C%20Linux-0d1017)](https://mrx7999.github.io/PerplexiCode-Desktop/guide/install)
[![Core](https://img.shields.io/badge/core-PerplexiCode%20Kilo%20v4.6.0-9ca9ff)](core/UPSTREAM.json)

[Documentation](https://mrx7999.github.io/PerplexiCode-Desktop/) · [Install](https://mrx7999.github.io/PerplexiCode-Desktop/guide/install) · [Architecture](https://mrx7999.github.io/PerplexiCode-Desktop/architecture/overview) · [Security](SECURITY.md) · [Русский (README.ru.md)](README.ru.md)

</div>

---

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/public/screenshots/code-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="docs/public/screenshots/code-light.png" />
    <img src="docs/public/screenshots/code-dark.png" alt="PerplexiCode Desktop Code workspace with inline diff approval and repository file tree" width="100%" />
  </picture>
</p>

PerplexiCode Desktop brings a three-workspace desktop experience — **Chat** (folderless conversations with live web search and sandboxed artifacts), **Cowork** (folder-scoped tasks with live todo progress and subtasks), and **Code** (repository sessions with inline diffs, checkpoints, and isolated git worktrees) — to your Perplexity subscription or any OpenAI-compatible local model (Ollama, LM Studio, vLLM). Built with **Tauri 2** (Rust + system WebView), **React 19**, and a bundled **Node.js 24.24.0** sidecar running the byte-identical PerplexiCode Kilo v4.6.0 core.

## Feature Highlights

- **Three Workspaces:** Chat, Cowork, and Code in one native Obsidian & Opal Liquid Glass interface (Dark + Light themes, English + Russian).
- **Six Agent Modes & Permission Controls:** Code, Architect, Ask, Debug, Orchestrator, and Review; Claude Code-compatible permission modes (`default`, `acceptEdits`, `plan`, `bypassPermissions`), inline diff approvals, and opt-in **Full Auto** with hard refusal guardrails.
- **Checkpoints & Isolated Git Worktrees:** Rewind both files and conversation to any checkpoint, or run tasks inside an isolated git worktree with an explicit **Apply / Discard** result card.
- **Multi-Account & Local Models:** Rotate across multiple Perplexity Pro / Max accounts with quota tracking and failover, or switch to any OpenAI-compatible endpoint (`http://127.0.0.1:11434/v1`, LM Studio, OpenAI).
- **MCP Connectors & Library:** Built-in catalog and custom stdio/HTTP/SSE MCP servers with OAuth 2.0 + PKCE, specialist subagents, task presets, and static-scanned skills.
- **Native Desktop Integration:** Floating **Quick Entry** window (`Alt+Space`), system tray, native menus, focus-aware OS notifications, `perplexicode://` deep links, single-instance guard, and periodic GitHub Releases auto-updater (signed release builds only).
- **Keychain-Isolated Security:** Saved session cookies, OAuth tokens, and API keys stay in the OS keychain behind the Rust shell (`keyring`), fail closed (`keychain_unavailable`), and are never returned to the React WebView (manually pasted credentials pass through the UI only during the write-only save call).

## Install

End users do **not** need Node.js installed — the app bundles its own Node.js 24.24.0 runtime. One-command installers, GitHub Releases downloads, and the [documentation site](https://mrx7999.github.io/PerplexiCode-Desktop/) are live as of **v0.1.0**. Because v0.1.0 builds are unsigned, macOS Gatekeeper and Windows SmartScreen may show a warning on first launch (see the [Install Guide](https://mrx7999.github.io/PerplexiCode-Desktop/guide/install#unsigned-build-notes) for how to open them).

**macOS (13.5+, Apple Silicon & Intel) and Linux (x64):**

```bash
curl -fsSL https://raw.githubusercontent.com/MRX7999/PerplexiCode-Desktop/main/scripts/install.sh | bash
```

**Windows 10/11 (x64, PowerShell):**

```powershell
irm https://raw.githubusercontent.com/MRX7999/PerplexiCode-Desktop/main/scripts/install.ps1 | iex
```

Both installers verify `SHA256SUMS.txt` from GitHub Releases before installing and support `--version` / `-Version`, `--dry-run` / `-DryRun`, and `--uninstall` / `-Uninstall`. See the [Install Guide](https://mrx7999.github.io/PerplexiCode-Desktop/guide/install) for manual downloads (`PerplexiCode-Desktop-macos-arm64.dmg`, `macos-x64.dmg`, `windows-x64-setup.exe`, `linux-x64.deb`, `linux-x64.AppImage`), Linux Secret Service requirements, and building from source.

## Quick Start

1. Launch **PerplexiCode Desktop** and sign in via the isolated Perplexity sign-in window, import existing accounts from `pcode` / VS Code, paste a cookie, or configure an OpenAI-compatible local model in **Settings → Accounts & Providers**.
2. Start a **Chat** for web-cited research, open **Cowork** on a folder for multi-step file tasks, or open **Code** on a git repository for diff-reviewed engineering.
3. Press `Alt+Space` anywhere to open **Quick Entry**.

## Architecture

<img src="docs/public/diagrams/architecture.svg" alt="PerplexiCode Desktop three-process architecture" width="100%" />

### Core Reuse & Integrity

The headless agent core (`core/upstream/`) is vendored **byte for byte** from [MRX7999/PerplexiCode-Kilo](https://github.com/MRX7999/PerplexiCode-Kilo) (v4.6.0, commit `daadd62`) and pinned by per-file SHA-256 checksums in [`core/UPSTREAM.json`](core/UPSTREAM.json). Run `npm run core:verify` at any time to verify integrity. Skills, subagents, presets, MCP configs, and workspace trust in `~/.perplexicode` are shared with `pcode` and the VS Code extension; desktop sessions and journals are stored separately under `~/.perplexicode/desktop/sessions/` and `~/.perplexicode/desktop/journal/`.

## Build from Source

Requires **Node.js `^22.22.2 || ^24.15.0 || >=26.0.0`** (`24.24.0` targeted in CI) and **Rust stable** via `rustup`.

```bash
git clone https://github.com/MRX7999/PerplexiCode-Desktop.git
cd PerplexiCode-Desktop
bash scripts/dev-setup.sh
bash scripts/npm-install-locked.sh
npm run build:all
```

For fast browser UI iteration against the local sidecar (uses the local file secret backend by default when running outside Tauri):

```bash
PCD_DEV_TOKEN="$(openssl rand -hex 24)"
PCD_DEV_HOME="$(mktemp -d)"
PERPLEXICODE_HOME="$PCD_DEV_HOME" PCD_DEV_TOKEN="$PCD_DEV_TOKEN" npm run dev:sidecar &
SIDECAR_PID=$!
trap 'kill "$SIDECAR_PID" 2>/dev/null || true' EXIT
VITE_PCD_WS_URL="ws://127.0.0.1:47821/?token=$PCD_DEV_TOKEN" npm run dev:app
```

Note on CI workflows: because this repository is public, every push runs the full macOS + Windows + Linux matrix (the Windows/Linux-only shortcut applies only to private forks).

## Status & Limitations

- **Verification status (v0.1.0):** A Claude Desktop-style native workbench on the PerplexiCode Kilo core (not full feature parity). Target platforms are macOS (13.5+, arm64/x64), Windows x64, and Linux x64. Verified locally on **macOS arm64** (bundle build, native launch with bundled Node 24.24.0 + core handshake, UI flows in Chromium + WebKit against the real sidecar and mock OpenAI-compatible endpoint) and in **GitHub Actions on macOS, Windows, and Linux** (core checksum, typecheck, lint, 157 unit tests, 32 integration tests, 74/74 RPC contract, debug desktop build, bundled Node + sidecar smoke on each OS, and Linux WebView startup under Xvfb). **Not verified:** live `perplexity.ai` sign-in, code signing / macOS notarization / signed auto-updates (v0.1.0 builds are unsigned — Gatekeeper/SmartScreen warnings apply and the updater is off), manual hands-on runs of the Windows and Linux installers, and macOS x64 runtime.
- **Image attachments:** Images attached in the composer are previewed locally, but the current vendored core does not yet forward image payloads to the model.
- **Linux keychain:** Requires an unlocked Secret Service provider (GNOME Keyring or KWallet). The packaged app fails closed (`keychain_unavailable`) unless `PCD_SECRET_BACKEND=file` is explicitly set.
- **macOS minimum:** macOS 13.5+ (required by the bundled Node 24.24.0 binary).
- **Project (Space) mode:** Experimental and opt-in.

## Documentation & Credits

- **Documentation site:** [https://mrx7999.github.io/PerplexiCode-Desktop/](https://mrx7999.github.io/PerplexiCode-Desktop/)
- **Upstream core:** [MRX7999/PerplexiCode-Kilo](https://github.com/MRX7999/PerplexiCode-Kilo) (MIT — Copyright © 2026 yuki-20, Copyright © 2026 MRX7999)
- **Visual language & security inspiration:** [diilka/PerKilo](https://github.com/diilka/PerKilo) (MIT)
- **Full attribution:** [`NOTICE.md`](NOTICE.md) · **Contributing:** [`CONTRIBUTING.md`](CONTRIBUTING.md) · **Changelog:** [`CHANGELOG.md`](CHANGELOG.md)
