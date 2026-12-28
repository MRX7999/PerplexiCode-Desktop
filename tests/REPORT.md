# Desktop QA log

Local macOS arm64 run, Node 26.12.1. All test sessions use disposable homes and local mock data. This log distinguishes live checks from static configuration checks.

## Current baseline

- `npm run build:sidecar`: passed. Initial bundle registered only app.hello, so `node tests/smoke/sidecar-smoke.mjs` correctly failed on missing app.bootstrap. Recheck once integrated.
- `node --test --test-name-pattern="OpenAI fixture|handshake" tests/integration/*.test.mjs`: two mock checks (44 HTTP responses) plus handshake/version/unsupported passed.
- `node --test --test-name-pattern="dev server" tests/integration/transport.test.mjs`: 2 passed. Token and Origin refusal, malformed messages, 32 MiB WebSocket limit and recovery. This does not establish a stdio size limit.
- `npm run core:verify`: all 79 files matched. `npm run test --workspace=@pcd/app`: 43 tests passed. `npm run typecheck`: protocol passed; in-progress sidecar context and app components failed.
- `npx tsc -p app/e2e` and `npx eslint tests app/e2e app/playwright.config.ts`: passed. First full integration run: 9 passed, 19 failed while handlers other than app.hello were still missing.
- `node --test tests/integration/shell.test.mjs`: 2 passed (production CSP and local window-scoped Tauri capabilities). The Rust bridge source routes host frames separately, validates the exact public request shape, rejects shell and secrets methods, and directs broadcasts only to main and quick-entry. Native runtime isolation is not tested by this check.
- `node --test tests/integration/contrast.test.mjs`: 2 passed after UI owner adjusted muted and code-comment colors. Initially these measured 2.88–3.98:1. Token checks cover opaque surfaces only.
- `npx playwright test webview` in app: 2 passed (Chromium and WebKit). Browser RPC handshake over real loopback, not full UI. Both browsers installed into the project-local cache.

## Pending

Agent journeys, workspace, protocol completeness, UI, accessibility and visual matrix await integration. No Windows, Linux, packaged GUI, real account, cloud or external provider checks have run.
