#!/usr/bin/env node
/**
 * Vendors the headless core of MRX7999/PerplexiCode-Kilo into core/upstream, byte for byte.
 *
 *   node scripts/sync-core.mjs --from ../PerplexiCode-Kilo        copy from a local checkout (HEAD must be clean)
 *   node scripts/sync-core.mjs --verify                           re-hash core/upstream against core/UPSTREAM.json
 *
 * The desktop app never edits these files: fixes go to the extension repository first and arrive here
 * through a new sync. core/UPSTREAM.json pins the commit and a SHA-256 for every file.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dest = path.join(root, 'core', 'upstream');
const manifestPath = path.join(root, 'core', 'UPSTREAM.json');
const args = process.argv.slice(2);
const INCLUDE = ['src', 'LICENSE'];

function sha256(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function walk(dir, base = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(abs, base, out);
    else if (entry.isFile()) out.push(path.relative(base, abs).split(path.sep).join('/'));
  }
  return out;
}

function verify() {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const actual = walk(dest);
  const expected = Object.keys(manifest.files).sort();
  const problems = [];
  for (const file of expected) {
    if (!actual.includes(file)) problems.push(`missing: ${file}`);
    else if (sha256(path.join(dest, file)) !== manifest.files[file]) problems.push(`modified: ${file}`);
  }
  for (const file of actual) if (!manifest.files[file]) problems.push(`unexpected: ${file}`);
  if (problems.length) {
    console.error(`core/upstream differs from ${manifest.repository}@${manifest.commit.slice(0, 7)}:\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`core/upstream OK: ${expected.length} files match ${manifest.repository}@${manifest.commit.slice(0, 7)} (v${manifest.version})`);
}

if (args.includes('--verify')) {
  verify();
} else {
  const fromIndex = args.indexOf('--from');
  if (fromIndex < 0 || !args[fromIndex + 1]) {
    console.error('usage: sync-core.mjs --from <path to PerplexiCode-Kilo checkout> | --verify');
    process.exit(64);
  }
  const src = path.resolve(args[fromIndex + 1]);
  const git = (...a) => execFileSync('git', ['-C', src, ...a], { encoding: 'utf8' }).trim();
  const dirty = git('status', '--porcelain', '--', ...INCLUDE);
  if (dirty) {
    console.error(`refusing to vendor a dirty checkout:\n${dirty}`);
    process.exit(1);
  }
  const commit = git('rev-parse', 'HEAD');
  const version = JSON.parse(fs.readFileSync(path.join(src, 'package.json'), 'utf8')).version;
  const tracked = git('ls-files', '--', ...INCLUDE)
    .split('\n')
    .filter(Boolean);
  fs.rmSync(dest, { recursive: true, force: true });
  const files = {};
  for (const file of tracked) {
    const target = path.join(dest, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(src, file), target);
    files[file] = sha256(target);
  }
  const manifest = {
    repository: 'MRX7999/PerplexiCode-Kilo',
    url: 'https://github.com/MRX7999/PerplexiCode-Kilo',
    commit,
    version,
    syncedAt: new Date().toISOString().slice(0, 10),
    license: 'MIT',
    files,
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`vendored ${tracked.length} files from ${commit.slice(0, 7)} (v${version}) into core/upstream`);
}
