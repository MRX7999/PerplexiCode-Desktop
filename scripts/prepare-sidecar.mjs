import { copyFileSync, mkdirSync } from 'node:fs';
import './fetch-node.mjs';

const resources = new URL('../src-tauri/resources/sidecar/', import.meta.url);
mkdirSync(resources, { recursive: true });
copyFileSync(new URL('../packages/sidecar/dist/sidecar.cjs', import.meta.url), new URL('sidecar.cjs', resources));
