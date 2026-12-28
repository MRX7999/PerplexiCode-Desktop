# Process Model & Session Lifecycle

PerplexiCode Desktop is structured as **three isolated processes** communicating over **one typed JSON-RPC contract** (`packages/protocol`, `PROTOCOL_VERSION = 1`).

<div class="pc-diagram">
  <img src="/diagrams/architecture.svg" alt="PerplexiCode Desktop three-process architecture" />
</div>

## The Three Processes

### 1. Tauri 2 Shell (`src-tauri/`, Rust)

- Spawns and supervises the bundled Node.js 24.24.0 sidecar (`sidecar.cjs`), automatically recovering on unexpected exits.
- Relays UI RPC frames (`invoke('rpc_call')` → sidecar `stdin`; sidecar `stdout` → `pcd://frame` Tauri events).
- Handles `HostRequest` frames (`secrets.get`, `secrets.set`, `secrets.delete`, `notify`) directly against the OS keychain and native notification center — these frames never reach the UI.
- Owns native windows (Main, Quick Entry, Isolated Perplexity Sign-In), system tray, native menus, global shortcut (`Alt+Space`), single-instance deep-link forwarding (`perplexicode://`), window state, autostart, and GitHub Releases auto-updater.

### 2. UI WebView (`app/`, React 19 + Vite + Tailwind 4)

- Runs inside the OS system WebView (WKWebView on macOS, WebView2 on Windows, WebKitGTK on Linux) under a strict Content Security Policy with no Node.js integration.
- Imports **only** `@pcd/protocol` — never any file from `core/upstream/`.
- Talks to the sidecar through the `rpc` singleton in `app/src/lib/rpc.ts`, which supports both the Tauri IPC transport (packaged app / `tauri dev`) and a token-guarded loopback WebSocket (`ws://127.0.0.1:47821/?token=...`) for fast browser development.

### 3. Sidecar (`packages/sidecar/`, Node.js)

- Bundles `packages/sidecar/src/**` and the vendored PerplexiCode Kilo v4.6.0 core (`core/upstream/`) into `dist/sidecar.cjs` using esbuild.
- Exposes typed RPC services (`sessions`, `accounts`, `models`, `projects`, `fs`, `git`, `mcp`, `library`, `skills`, `permissions`, `trust`, `hooks`, `context`, `remote`, `space`).
- Proves compile-time parity between upstream core types and `@pcd/protocol` wire types.

## Session Lifecycle

Every session progresses through `TaskState` transitions pushed via `session.status` events:

<div class="pc-diagram">
  <img src="/diagrams/session-lifecycle.svg" alt="Session lifecycle state machine" />
</div>

- **`idle`** — Session created or loaded from disk (`sessions.create`, `sessions.open`).
- **`running`** — Model request streaming or tool executing; `UiMessage` updates upsert by `message.id` with `partial: true` until complete.
- **`waiting`** — Paused for user input (`askKind`: `tool`, `command`, `followup`, `mode_switch`, `new_task`, etc.). If the window is unfocused, the shell fires a native notification.
- **`completed`** — Task finished via `attempt_completion` and optional verification. If running in an isolated git worktree, a `WorktreeResultCard` offers **Apply** or **Discard**.
- **`aborted` / `error`** — Stopped via `sessions.abort` or an unrecoverable error. Interrupted commands without a recorded exit code are marked `outcome not confirmed` so resuming never blindly replays side effects.
