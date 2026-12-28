---
layout: home
title: PerplexiCode Desktop
titleTemplate: Native Desktop Agent Workbench
hero:
  name: PerplexiCode Desktop
  text: Chat, Cowork & Code — powered by your Perplexity subscription.
  tagline: A native desktop agent workbench for macOS, Windows, and Linux built with Tauri 2 and the vendored PerplexiCode Kilo v4.6.0 core. No API keys required.
  image:
    src: /logo.svg
    alt: PerplexiCode Desktop
  actions:
    - theme: brand
      text: Install Now
      link: /guide/install
    - theme: alt
      text: Quick Start
      link: /guide/quick-start
    - theme: alt
      text: Architecture
      link: /architecture/overview

features:
  - title: Three Workspaces — Chat, Cowork & Code
    details: Switch seamlessly between folderless Chat with web search, outcome-driven Cowork with live todos and artifacts, and repository-bound Code sessions with diffs and git worktrees.
  - title: Vendored PerplexiCode Kilo Core (v4.6.0)
    details: Reuses the proven headless agent core byte for byte, pinned by SHA-256 in core/UPSTREAM.json. Six modes, checkpoints, compaction, and context layers out of the box.
  - title: Keychain-Isolated Security Model
    details: Three-process Tauri 2 architecture. Saved session cookies, OAuth tokens, and API keys stay in the OS keychain behind the Rust shell and are never returned to the React WebView.
  - title: Multi-Account & Local Models
    details: Rotate across multiple Perplexity Pro / Max accounts with quota tracking and failover, or switch to any OpenAI-compatible endpoint such as Ollama or LM Studio.
  - title: MCP Connectors, Skills & Subagents
    details: Install stdio, HTTP, and SSE MCP servers from the built-in catalog with OAuth 2.0 + PKCE, plus specialist subagents, task presets, and static-scanned skills.
  - title: Native Desktop Integration
    details: Quick Entry window on a global shortcut, system tray menu, native notifications when approval is needed, deep links (perplexicode://), and signed GitHub Release updates.
---

<div class="pc-landing-section">

<div class="pc-shot-frame">
  <img class="pc-img-dark" src="/screenshots/code-dark.png" alt="PerplexiCode Desktop Code workspace showing an inline diff approval card and file tree in dark mode" />
  <img class="pc-img-light" src="/screenshots/code-light.png" alt="PerplexiCode Desktop Code workspace showing an inline diff approval card and file tree in light mode" />
  <div class="pc-shot-caption">Code workspace — inline diff approval card, session progress, and live repository workbench (Obsidian &amp; Opal dark / Porcelain &amp; Opal light).</div>
</div>

## Install in One Command

<p class="pc-landing-lead">Prebuilt installers for macOS (Apple Silicon and Intel), Windows, and Linux verify SHA-256 checksums against GitHub Releases before installing.</p>

<InstallTabs lang="en" />

## Three Processes, One Typed Contract

<p class="pc-landing-lead">PerplexiCode Desktop separates native OS privileges, the React interface, and the Node.js agent runtime behind a single JSON-RPC contract (<code>@pcd/protocol</code>).</p>

<div class="pc-arch-strip">
  <div class="pc-arch-card">
    <span class="pc-arch-badge">src-tauri/ · Rust</span>
    <h3>Tauri 2 Shell</h3>
    <p>Owns windows, Quick Entry, tray, global shortcuts, isolated Perplexity sign-in, auto-updates, and the OS keychain secret broker.</p>
  </div>
  <div class="pc-arch-card">
    <span class="pc-arch-badge">app/ · React 19</span>
    <h3>Sandboxed WebView</h3>
    <p>Obsidian &amp; Opal Liquid Glass interface in dark and light modes, CodeMirror 6 diffs, sandboxed artifact previews, and EN + RU localisation.</p>
  </div>
  <div class="pc-arch-card">
    <span class="pc-arch-badge">packages/sidecar/ · Node</span>
    <h3>Sidecar + Vendored Core</h3>
    <p>Runs the SHA-256-verified PerplexiCode Kilo v4.6.0 core: agent loop, policy gate, SSRF guard, MCP registry, git worktrees, and session journals.</p>
  </div>
</div>

<div class="pc-diagram">
  <img src="/diagrams/architecture.svg" alt="PerplexiCode Desktop three-process architecture diagram" />
</div>

## How It Compares

<p class="pc-landing-lead">A factual comparison with Claude Desktop, the PerplexiCode Kilo VS Code extension, and the PerKilo fork.</p>

| Capability                           | PerplexiCode Desktop                                                     | Claude Desktop                | PerplexiCode Kilo (VS Code / `pcode`)                          | PerKilo Fork (`diilka/PerKilo`)     |
| ------------------------------------ | ------------------------------------------------------------------------ | ----------------------------- | -------------------------------------------------------------- | ----------------------------------- |
| **Runtime & Shell**                  | Native Tauri 2 (Rust + system WebView) + Node sidecar                    | Electron                      | VS Code extension host / Node CLI                              | Electron 34 (WIP JS rewrite)        |
| **Platforms**                        | macOS (arm64/x64), Windows x64, Linux x64                                | macOS, Windows                | Cross-platform (inside IDE / terminal)                         | macOS only                          |
| **Primary Model Backend**            | Perplexity Pro / Max subscription + OpenAI-compatible / Ollama           | Anthropic Claude subscription | Perplexity Pro / Max subscription + OpenAI-compatible / Ollama | Perplexity subscription             |
| **Workspaces**                       | Chat, Cowork (folder tasks), Code (repo + worktrees)                     | Chat, Cowork, Claude Code     | IDE Code agent + `pcode` CLI                                   | Coding workbench                    |
| **Agent Core**                       | Byte-identical vendored PerplexiCode Kilo v4.6.0 (`core/UPSTREAM.json`)  | Proprietary Anthropic runtime | Source of truth (v4.6.0)                                       | Partial JS port from earlier commit |
| **Secret Storage**                   | OS Keychain via Rust shell (never exposed to WebView)                    | OS Keychain                   | VS Code SecretStorage / `0600` CLI file                        | macOS Keychain                      |
| **Shared State (`~/.perplexicode`)** | Shares sessions, skills, agents, MCP, trust with `pcode` &amp; extension | Separate                      | Shares `~/.perplexicode`                                       | Separate                            |
| **License**                          | MIT                                                                      | Proprietary                   | MIT                                                            | MIT                                 |

</div>
