# Desktop QA log

Local macOS arm64 run, Node 26.12.1. All test sessions use disposable homes and local mock data. This log distinguishes live checks from static configuration checks.

## Current baseline

- `npm run build:sidecar` and `node tests/smoke/sidecar-smoke.mjs`: passed. An early stale debug resource lacked bootstrap; the refreshed packaged debug pair passed via `cd src-tauri/target/debug && node ../../../tests/smoke/sidecar-smoke.mjs ./pcd-node ./sidecar/sidecar.cjs` with Node 24.24.0.
- `node --test --test-name-pattern="OpenAI fixture|handshake" tests/integration/*.test.mjs`: two mock checks (44 HTTP responses) plus handshake/version/unsupported passed.
- `node --test --test-name-pattern="dev server" tests/integration/transport.test.mjs`: 2 passed. Token and Origin refusal, malformed messages, 32 MiB WebSocket limit and recovery. This does not establish a stdio size limit.
- `npm run core:verify`: all 79 files matched. `npm test`: 14 sidecar and 48 app tests passed. `npm run typecheck`: protocol and sidecar passed; settings, connectors and TitleBar errors reported to app owners.
- `npx tsc -p app/e2e` and `npx eslint tests app/e2e app/playwright.config.ts`: passed.
- `node --test "tests/integration/*.test.mjs"`: 30/30 on Node 26.12.1; repeated with `src-tauri/target/debug/pcd-node` 30/30 on Node 24.24.0. Includes 74/74 RPC registrations, 13 agent journeys, synthetic keychain handling, project, filesystem, Git, model discovery and persistence.
- Static platform pass: file handling uses native path APIs and POSIX-relative wire paths; server data defaults use os.homedir(), shutdown supports stdio EOF, Git uses shell-free execFile, build script selects Windows shell for npm and Node unpacking only calls tar for Unix targets. No Windows execution inferred.
- `node --test tests/integration/shell.test.mjs`: 2 passed (production CSP and local window-scoped Tauri capabilities). The Rust bridge source routes host frames separately, validates the exact public request shape, rejects shell and secrets methods, and directs broadcasts only to main and quick-entry. Native runtime isolation is not tested by this check.
- `node --test tests/integration/contrast.test.mjs`: 2 passed after UI owner adjusted muted and code-comment colors. Initially these measured 2.88–3.98:1. Token checks cover opaque surfaces only.
- `npx playwright test webview` in app: 2 passed (Chromium and WebKit). Browser RPC handshake over real loopback, not full UI. Both browsers installed into the project-local cache.

## Pending

UI flows, accessibility and visual matrix await shell integration. No Windows, Linux, packaged GUI, real account, cloud or external provider checks have run.
