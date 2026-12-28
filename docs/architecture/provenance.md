# Vendored Core & Provenance

PerplexiCode Desktop does **not** reimplement the agent loop, Perplexity client, permission engine, or MCP registry. Instead, it vendors the headless TypeScript sources of **[MRX7999/PerplexiCode-Kilo](https://github.com/MRX7999/PerplexiCode-Kilo)** byte for byte under `core/upstream/`.

## Pinning & Integrity (`core/UPSTREAM.json`)

Every vendored file is recorded in `core/UPSTREAM.json` with:

- Upstream repository (`MRX7999/PerplexiCode-Kilo`)
- Exact git commit SHA (`daadd62cf8475f8bae443240066dc33e63528e38`)
- Upstream release version (`4.6.0`)
- Sync date and license (`MIT`)
- Per-file **SHA-256** digest for all 80 vendored files (`src/**` and `LICENSE`)

Verify integrity at any time with:

```bash
npm run core:verify
```

`npm run core:verify` (`node scripts/sync-core.mjs --verify`) hashes every file in `core/upstream/` and exits non-zero if any file is missing, modified, or unexpected. This check runs automatically in CI and during `npm run build:all`.

## Syncing a New Upstream Version

1. Make any core fix or feature change in `MRX7999/PerplexiCode-Kilo` first and commit cleanly.
2. From the `PerplexiCode-Desktop` repository root, run:
   ```bash
   node scripts/sync-core.mjs --from ../PerplexiCode-Kilo
   ```
   The script refuses to sync from a dirty checkout. It copies `src/` and `LICENSE` byte for byte, recomputes all SHA-256 hashes, and updates `core/UPSTREAM.json`.
3. Run `npm run core:verify`, `npm run typecheck`, and `npm test` to confirm compile-time wire parity (`packages/sidecar/src/typecheck/wireParity.ts`) and full test pass.

## Weekly Upstream Drift Check

A scheduled GitHub Actions workflow runs every Monday to check for new public releases of `MRX7999/PerplexiCode-Kilo` and opens or updates a tracking issue. It never mutates `core/upstream/` automatically.

## Attribution

- **Upstream core:** [MRX7999/PerplexiCode-Kilo](https://github.com/MRX7999/PerplexiCode-Kilo) (MIT — Copyright © 2026 yuki-20, Copyright © 2026 MRX7999).
- **Design language & security-boundary inspiration:** [diilka/PerKilo](https://github.com/diilka/PerKilo) (MIT — Obsidian & Opal Liquid Glass design system and isolated workbench ideas).

See `NOTICE.md` at the repository root for complete third-party attribution.
