# Developer Guide

## Prerequisites

- **Node.js:** `^22.22.2 || ^24.15.0 || >=26.0.0` (Node **24.24.0** is targeted in CI and bundled with the packaged app)
- **Rust:** Stable toolchain via `rustup` (`rustc` + `cargo`)
- **Platform WebView / build tools:**
  - **macOS:** Xcode Command Line Tools (macOS 13.5+ target)
  - **Windows:** Visual Studio Build Tools (C++ workload) + WebView2 Runtime
  - **Linux (Debian/Ubuntu):** `build-essential`, `libwebkit2gtk-4.1-dev`, `libxdo-dev`, `libssl-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `libdbus-1-dev`, `libsecret-1-dev`, plus `file`, `wget`, `pkg-config`, `patchelf`, `xdg-open` (verified by `scripts/dev-setup.sh`)

Check your environment automatically:

```bash
# macOS / Linux
bash scripts/dev-setup.sh

# Windows (PowerShell)
.\scripts\dev-setup.ps1
```

## Repository Structure

```text
core/upstream/        Vendored PerplexiCode Kilo v4.6.0 sources (READ-ONLY, pinned by core/UPSTREAM.json)
packages/protocol/    @pcd/protocol — shared plain-JSON wire types & RPC contract
packages/sidecar/     @pcd/sidecar  — Node.js RPC server wrapping the vendored core
app/                  @pcd/app      — React 19 + Vite + Tailwind 4 UI
src-tauri/            Rust Tauri 2 shell (windows, tray, shortcuts, keychain, updater, sidecar)
docs/                 @pcd/docs     — VitePress documentation site (EN + RU)
scripts/              Installers, core sync, Node fetch, locked npm install, dev setup
tests/                Cross-package integration & mock OpenAI server
.github/              CI, Release, Docs, CodeQL, and weekly upstream check workflows
```

## Install Dependencies

Use the locked installer script (or `npm ci` in CI) so workspace installs stay serialised and deterministic:

```bash
bash scripts/npm-install-locked.sh
```

## Running in Development

### Full Native Desktop App (Tauri)

```bash
npm run dev
```

### Browser-Only UI + Dev Sidecar (Fast Iteration)

Start the sidecar on loopback WebSocket (`ws://127.0.0.1:47821`) with a freshly generated random local token and an isolated `PERPLEXICODE_HOME` (note: browser dev mode without Tauri defaults to the local file secret backend):

```bash
PCD_DEV_TOKEN="$(openssl rand -hex 24)"
PCD_DEV_HOME="$(mktemp -d)"
PERPLEXICODE_HOME="$PCD_DEV_HOME" PCD_DEV_TOKEN="$PCD_DEV_TOKEN" npm run dev:sidecar &
SIDECAR_PID=$!
trap 'kill "$SIDECAR_PID" 2>/dev/null || true' EXIT
VITE_PCD_WS_URL="ws://127.0.0.1:47821/?token=$PCD_DEV_TOKEN" npm run dev:app
```

For UI work without a live sidecar, open the Vite dev server with `?mock=1` to use the built-in mock transport and fixtures.

### Documentation Site (VitePress)

```bash
npm run docs:dev     # serves on http://localhost:5173/PerplexiCode-Desktop/
npm run docs:build   # regenerates protocol/settings docs + builds static site
```

## Verification & Tests

```bash
npm run core:verify                               # verify core/upstream SHA-256 checksums
npm run typecheck                                 # TypeScript strict check across workspaces
npm test                                          # workspace unit tests
node --test "tests/integration/*.test.mjs"        # cross-package integration tests (offline mock OpenAI)
npm run build:all                                 # full production build for current platform
```

Always isolate test state with `PERPLEXICODE_HOME=$(mktemp -d)` so your personal `~/.perplexicode` directory is untouched, and never send live requests to `perplexity.ai` in automated tests.

## Conventions

- **Never edit `core/upstream/`** — upstream fixes belong in `MRX7999/PerplexiCode-Kilo` and arrive via `scripts/sync-core.mjs`.
- **Protocol first** — add new RPC methods/events in `packages/protocol/src/{rpc,services,wire}.ts`, then re-run `node docs/scripts/gen-protocol.mjs`.
- **Design tokens** — use CSS variables from `app/src/styles/tokens.css` (canvas / glass / matte; opal accent only for the primary action). Both dark and light themes must meet WCAG AA contrast.
- **i18n** — all user-facing strings ship in English and Russian.
- **CI matrix** — pushes to private branches run Windows/Linux CI; pull requests, tags, public pushes, and manual `workflow_dispatch` runs execute the full macOS + Windows + Linux matrix.
