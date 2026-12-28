#!/usr/bin/env node
/**
 * Bundles the sidecar and the vendored core into one CommonJS file: dist/sidecar.cjs.
 * The packaged app runs it with the Node binary shipped next to the Tauri executable.
 */
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const upstream = JSON.parse(fs.readFileSync(path.join(root, 'core', 'UPSTREAM.json'), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

await build({
  entryPoints: [path.join(here, 'src', 'main.ts')],
  outfile: path.join(here, 'dist', 'sidecar.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  sourcemap: true,
  minify: false,
  legalComments: 'none',
  alias: {
    '@core': path.join(root, 'core', 'upstream', 'src'),
    vscode: path.join(here, 'src', 'shims', 'vscode.ts'),
  },
  // Optional native-ish helpers of the core (browser cookie import, puppeteer login). The desktop app
  // signs in through its own isolated window, so these stay optional and are loaded lazily by the core.
  external: ['puppeteer-core', 'sql.js', 'bufferutil', 'utf-8-validate'],
  define: {
    __PCD_APP_VERSION__: JSON.stringify(pkg.version),
    __PCD_CORE_VERSION__: JSON.stringify(upstream.version),
    __PCD_CORE_COMMIT__: JSON.stringify(upstream.commit),
  },
  logLevel: 'info',
});
