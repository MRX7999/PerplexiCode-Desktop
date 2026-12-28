# Architecture Notes

PerplexiCode Desktop is three processes and one typed contract.

<div class="pc-diagram">
  <img src="/diagrams/architecture.svg" alt="PerplexiCode Desktop three-process architecture" />
</div>

## Summary

- **Contract** — `packages/protocol` (`@pcd/protocol`, `PROTOCOL_VERSION = 1`): plain-JSON wire types, typed RPC methods, server-pushed events, host methods, and shell notifications. The UI never imports core sources; the sidecar verifies at compile time that core types match the wire types.
- **Shell** — `src-tauri` (Rust, Tauri 2): spawns and supervises the bundled Node 24.24.0 sidecar, relays NDJSON frames between WebView and sidecar, owns OS windows (Main, Quick Entry, Isolated Sign-In), tray, global shortcuts, deep links, auto-updater, and the fail-closed OS keychain broker (`HostRequest: secrets.*`).
- **Sidecar** — `packages/sidecar` (`@pcd/sidecar`, Node.js): wires the vendored core (`core/upstream/`, PerplexiCode Kilo v4.6.0) and serves all RPC methods over `stdin`/`stdout` (packaged app) or a token-guarded loopback WebSocket (`--dev-ws 47821`, browser dev).
- **UI** — `app` (`@pcd/app`, React 19 + Vite + Tailwind 4): runs inside the system WebView under a strict CSP with no Node.js and no API for reading saved secrets. Implements Chat, Cowork, and Code workspaces in Obsidian & Opal Liquid Glass (dark + light, EN + RU).
- **Core** — `core/upstream`: byte-identical sources of [PerplexiCode Kilo](https://github.com/MRX7999/PerplexiCode-Kilo) pinned by `core/UPSTREAM.json` (commit + SHA-256 per file). `npm run core:verify` fails if any vendored file is edited.

## Deep Dives

- [Process Model & Session Lifecycle](/architecture/overview)
- [RPC Protocol Reference](/architecture/protocol)
- [Security Model & Threat Model](/architecture/security)
- [Vendored Core & Provenance](/architecture/provenance)
- [Developer Guide](/dev/development)
- [Releasing](/dev/RELEASING)
