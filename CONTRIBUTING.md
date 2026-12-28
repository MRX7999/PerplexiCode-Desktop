# Contributing to PerplexiCode Desktop

Thank you for contributing to PerplexiCode Desktop. Please read this guide before opening a pull request.

## Prerequisites & Setup

- **Node.js:** `^22.22.2 || ^24.15.0 || >=26.0.0` (`24.24.0` matches CI and the bundled sidecar runtime)
- **Rust:** Stable toolchain via `rustup`
- **System dependencies:** Run `bash scripts/dev-setup.sh` (macOS/Linux) or `.\scripts\dev-setup.ps1` (Windows PowerShell) to check all prerequisites.

Install workspace dependencies with the locked installer:

```bash
bash scripts/npm-install-locked.sh
```

## Package & Ownership Map

| Path                 | Responsibility                                                                                                                                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/upstream/`     | Byte-identical vendored PerplexiCode Kilo v4.6.0 core. **Never edit directly.**                                                                                                                                           |
| `packages/protocol/` | `@pcd/protocol` — plain-JSON wire types, RPC methods, events, host methods, shell notifications. No core imports.                                                                                                         |
| `packages/sidecar/`  | `@pcd/sidecar` — Node.js RPC server wiring the vendored core (`src/services/*.ts`).                                                                                                                                       |
| `app/`               | `@pcd/app` — React 19 + Vite + Tailwind 4 UI (features: `shell`, `sidebar`, `onboarding`, `palette`, `quick-entry`, `conversation`, `composer`, `workbench`, `artifacts`, `cowork`, `settings`, `connectors`, `library`). |
| `src-tauri/`         | Rust Tauri 2 shell: windows, tray, global shortcuts, OS keychain, isolated sign-in, sidecar lifecycle, updater.                                                                                                           |
| `docs/`              | `@pcd/docs` — VitePress documentation site (EN + RU) and protocol/settings doc generator.                                                                                                                                 |
| `scripts/`           | Installers (`install.sh`, `install.ps1`), `dev-setup.*`, `sync-core.mjs`, `fetch-node*`, `npm-install-locked.sh`.                                                                                                         |
| `tests/`             | Cross-package integration tests and local mock OpenAI server (`tests/support/mock-openai.mjs`).                                                                                                                           |

## Coding Rules

1. **Strict TypeScript:** Avoid `any` unless justified. Run `npm run typecheck` before submitting.
2. **Protocol first:** UI components communicate with the sidecar exclusively through `rpc` (`app/src/lib/rpc.ts`) using types from `@pcd/protocol`. Never expose secrets in wire types.
3. **Design tokens & i18n:** Use CSS variables from `app/src/styles/tokens.css` (canvas / glass / matte; opal accent only for primary actions). Support both dark and light themes at WCAG AA contrast, and add user-facing strings to both English and Russian i18n namespaces.
4. **Cross-platform:** Use `path` helpers (no POSIX-only path assumptions), show `⌘` on macOS and `Ctrl` on Windows/Linux, and avoid WebKit-only layout hacks without fallbacks.
5. **Safe testing:** Always use `PERPLEXICODE_HOME=$(mktemp -d)` in tests and never send live requests to `perplexity.ai` or paid APIs. Use `tests/support/mock-openai.mjs` for offline agent-loop tests.

## How to Sync the Vendored Core

Core fixes belong in [MRX7999/PerplexiCode-Kilo](https://github.com/MRX7999/PerplexiCode-Kilo) first. Once committed cleanly upstream:

```bash
node scripts/sync-core.mjs --from ../PerplexiCode-Kilo
npm run core:verify
npm run typecheck
npm test
```

## How to Add an RPC Method

1. Add any new plain-JSON wire types to `packages/protocol/src/wire.ts` (or `services.ts` for service-layer features). Never include secrets.
2. Declare the method and its `params`/`result` in `CoreMethods` (`packages/protocol/src/rpc.ts`) or `ServiceMethods` (`packages/protocol/src/services.ts`). Never change the meaning of an existing method without bumping `PROTOCOL_VERSION`.
3. Implement and register the handler in `packages/sidecar/src/services/<area>.ts`.
4. Add unit/integration test coverage.
5. Regenerate the protocol docs and verify the docs build:
   ```bash
   node docs/scripts/gen-protocol.mjs
   npx vitepress build docs
   ```

## Commit Style

Use concise, imperative commit messages (Conventional Commits style such as `feat(sidecar): ...`, `fix(shell): ...`, `docs: ...`). Verify locally before opening a PR:

```bash
npm run core:verify
npm run typecheck
npm test
npx vitepress build docs
```
