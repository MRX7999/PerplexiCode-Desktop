# Architecture

PerplexiCode Desktop is three processes and one contract.

```
┌──────────────────────────── Tauri shell (Rust) ────────────────────────────┐
│ windows · tray · global shortcut · menus · notifications · deep links       │
│ OS keychain · isolated sign-in window · updater · sidecar lifecycle         │
└───────▲──────────────────────────────────────────────────────▲─────────────┘
        │ invoke('rpc_call') / pcd://frame events              │ stdin / stdout, NDJSON frames
┌───────┴───────────────────┐                      ┌───────────┴──────────────────────────┐
│ UI (React, system WebView) │                      │ Sidecar (Node)                       │
│ Chat · Cowork · Code       │                      │ RPC services → vendored core 4.6.0   │
│ no Node, no secrets, CSP   │                      │ CoreSession · transport · MCP · ...  │
└────────────────────────────┘                      └──────────────────────────────────────┘
```

- **Contract** — `packages/protocol`: plain-JSON wire types, typed RPC methods and events. The UI never
  imports core sources; the sidecar proves at compile time that core types match the wire types.
- **Core** — `core/upstream`: the sources of [PerplexiCode Kilo](https://github.com/MRX7999/PerplexiCode-Kilo)
  copied byte for byte and pinned by `core/UPSTREAM.json` (commit + SHA-256 per file).
  `npm run core:verify` fails when a vendored file was edited.
- **Secrets** — stay in the OS keychain behind the shell. The sidecar asks for them with host requests;
  the webview has no API that returns one.
