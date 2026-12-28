# Desktop QA log

Local macOS arm64 run, Node 26.12.1. All test sessions use disposable homes and local mock data. This log distinguishes live checks from static configuration checks.

## Current baseline

- `npm run build:sidecar` and `node tests/smoke/sidecar-smoke.mjs`: passed. An early stale debug resource lacked bootstrap; the refreshed packaged debug pair passed via `cd src-tauri/target/debug && node ../../../tests/smoke/sidecar-smoke.mjs ./pcd-node ./sidecar/sidecar.cjs` with Node 24.24.0.
- `node --test --test-name-pattern="OpenAI fixture|handshake" tests/integration/*.test.mjs`: two mock checks (44 HTTP responses) plus handshake/version/unsupported passed.
- `node --test --test-name-pattern="dev server" tests/integration/transport.test.mjs`: 2 passed. Token and Origin refusal, malformed messages, 32 MiB WebSocket limit and recovery. This does not establish a stdio size limit.
- `npm run core:verify`: all 79 files matched. `npm test`: 22 sidecar and 135 app tests passed. `npm run typecheck`: passed for protocol, sidecar and app after fixture corrections.
- `npx tsc -p app/e2e` and `npx eslint tests app/e2e app/playwright.config.ts`: passed.
- `node --test "tests/integration/*.test.mjs"`: 32/32 on Node 26.12.1 including auto-title and the missing-`$SHELL` case; repeated 32/32 with `src-tauri/target/debug/pcd-node` on Node 24.24.0. Includes 74/74 RPC registrations, agent journeys, synthetic keychain handling, project, filesystem, Git, model discovery and persistence.
- Static platform pass: file handling uses native path APIs and POSIX-relative wire paths; server data defaults use os.homedir(), shutdown supports stdio EOF, Git uses shell-free execFile, build script selects Windows shell for npm and Node unpacking only calls tar for Unix targets. No Windows execution inferred.
- `node --test tests/integration/shell.test.mjs`: 2 passed (production CSP and local window-scoped Tauri capabilities). The Rust bridge source routes host frames separately, validates the exact public request shape, rejects shell and secrets methods, and directs broadcasts only to main and quick-entry. Native runtime isolation is not tested by this check.
- `node --test tests/integration/contrast.test.mjs`: 2 passed after UI owner adjusted muted and code-comment colors. Initially these measured 2.88–3.98:1. Token checks cover opaque surfaces only.
- `npx playwright test --output=test-results/final-flows` in app: 12/12 passed (9 Chromium and 3 WebKit), including onboarding, keyboard chat and handshake on both engines. Chromium also covered streaming, approval and resulting file contents, HTML/SVG previews, settings persistence and MCP listing.
- `PCD_VISUAL=1 npx playwright test --project=chromium --output=test-results/review`: 88 screenshots inspected. All width checks passed. Four large viewport cases failed axe on dark Cowork progress accessible name or light palette key contrast. Reported these and narrow Russian clipping, notification overlap and untranslated status metadata to owners.

- `PCD_VISUAL=1 npx playwright test --project=chromium --output=test-results/recheck --max-failures=2`: 8/8 passed after fixes and adding Quick Entry. 96 captures, 48 axe scans, no serious or critical findings. Inspected all eight new Quick Entry views and spot-checked changed screens. The narrow workbench tabs now fit. Top notifications can still temporarily obscure close controls. Narrow Russian Code starter controls, feedback row, untranslated approval metadata and misleading provider route text still need visual follow-up.

- `PCD_VISUAL=1 npx playwright test --project=chromium --output=test-results/final-matrix`: 8/8 passed after the layout and localization changes. Reviewed all 96 captures as thumbnails or contact sheets. The compact hero controls, approval row, localized status, OpenAI routing and modal notifications now look correct. The first Russian Cowork suggestion still uses an ellipsis at 1024×700.
- Repeated with `--output=test-results/geometry --max-failures=1` and new assertions: 8/8 passed, no serious/critical findings in 48 axe scans. Checked 99% viewport intersection and center-point hit testing of the three start-screen send buttons, feedback button, palette input and onboarding close button in all eight configurations.

## Scope limits

This QA run did not test Windows, Linux, the packaged GUI, real accounts, cloud or external providers. The browser checks are not a native WebView accessibility audit.
