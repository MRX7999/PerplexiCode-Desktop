# Introduction

**PerplexiCode Desktop** is a native desktop agent workbench for macOS, Windows, and Linux. It brings the three-workspace workflow of modern desktop AI assistants — **Chat**, **Cowork**, and **Code** — to your existing **Perplexity Pro / Max** subscription (or any OpenAI-compatible local or remote endpoint), without requiring separate API keys.

## Why a Desktop App?

Many tasks do not start inside an IDE: researching a topic with web citations, drafting documents or reports inside a working folder, triaging files, or running parallel coding sessions across multiple repositories. PerplexiCode Desktop gives you a dedicated, lightweight native app built with **Tauri 2** (Rust + system WebView) that stays out of your way until you summon it from the dock, tray, or the global Quick Entry shortcut.

## How It Relates to PerplexiCode Kilo and PerKilo

PerplexiCode Desktop stands on two open-source foundations:

1. **[MRX7999/PerplexiCode-Kilo](https://github.com/MRX7999/PerplexiCode-Kilo) (v4.6.0, MIT)** — the upstream VS Code extension and `pcode` CLI. Its headless TypeScript core (`src/core`, `src/agent`, `src/api`) is vendored **byte for byte** under `core/upstream/` and pinned by SHA-256 checksums in `core/UPSTREAM.json`. PerplexiCode Desktop never forks or patches the core locally: improvements go upstream and arrive via `scripts/sync-core.mjs`. Because it uses the same core and the same `~/.perplexicode` directory, your sessions, skills, subagents, MCP servers, and workspace trust settings are shared with the extension and `pcode` CLI.
2. **[diilka/PerKilo](https://github.com/diilka/PerKilo) (MIT)** — an experimental macOS Electron fork of PerplexiCode Kilo. PerplexiCode Desktop adopts its **Obsidian & Opal Liquid Glass** visual language (extended with a Porcelain & Opal light theme) and security-boundary ideas (strict webview isolation, isolated sign-in, keychain-backed secrets), while replacing Electron and the JavaScript core rewrite with Tauri 2 and the real upstream core.

## What Ships in v0.1.0

- **Chat**: Folderless conversations with web search, model/thinking/compute-mode controls, attachments, follow-up chips, citations, and an inline Artifacts panel.
- **Cowork**: Folder-scoped agentic tasks in Orchestrator mode with a live todo/progress list, parallel subtasks, produced files as artifacts, and explicit approvals.
- **Code**: Repository sessions with six modes (Code, Architect, Ask, Debug, Orchestrator, Review), Claude Code-compatible permission modes, Full Auto with hard refusal guardrails, inline diffs, checkpoints and rewind, isolated git worktrees with Apply/Discard, and a live file/git workbench.
- **Connectors & Library**: Built-in MCP server catalog (stdio, HTTP, SSE) with OAuth 2.0 + PKCE, plus specialist subagents, task presets, and static-scanned skills.
- **Desktop Integration**: Quick Entry window, system tray, native menus, focus-aware notifications, `perplexicode://` deep links, single-instance guard, and auto-updates from GitHub Releases.

## Next Steps

- [Install PerplexiCode Desktop](/guide/install) on macOS, Windows, or Linux.
- Follow the [Quick Start](/guide/quick-start) to sign in and run your first Chat, Cowork, and Code sessions.
- Read the [Architecture Overview](/architecture/overview) to see how the three processes interact.
