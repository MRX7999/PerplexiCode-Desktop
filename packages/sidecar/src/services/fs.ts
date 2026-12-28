import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { isUtf8 } from 'node:buffer';
import ignore, { type Ignore } from 'ignore';
import { IGNORED_DIRS, isBinaryPath, isBroadScanRoot } from '@core/agent/tools';
import { isSecretUploadPath } from '@core/agent/projectSync';
import type { FsEntry } from '@pcd/protocol';
import type { ServiceContext } from '../context';
import { RpcFailure } from '../rpc/server';
import { guardPath } from './lib-files';

const FILE_LIMIT = 2 * 1024 * 1024;
const TREE_LIMIT = 3000;
const SEARCH_LIMIT = 50000;
const ignoredDirs = new Set([...IGNORED_DIRS].map((d) => (process.platform === 'win32' ? d.toLowerCase() : d)));
const ignoredDir = (dir: string) => ignoredDirs.has(process.platform === 'win32' ? dir.toLowerCase() : dir);
export const relative = (root: string, file: string) => path.relative(root, file).split(path.sep).join('/');

export function tooLarge(label: string, limit: number): never {
  throw new RpcFailure('too_large', label + ' exceeds the limit (' + limit + ').', { reason: 'too_large', limit });
}

function deny(): never {
  throw new RpcFailure('denied', 'Path outside the registered workspace or protected by policy.');
}
function canonical(root: string): string | undefined {
  try {
    if (!path.isAbsolute(root) || fs.lstatSync(root).isSymbolicLink() || !fs.statSync(root).isDirectory()) return undefined;
    return fs.realpathSync.native(root);
  } catch {
    return undefined;
  }
}

/** Never accept an arbitrary root argument as authority. Resolve both sides, including macOS /var aliases. */
export function workspaceRoot(ctx: ServiceContext, root: string) {
  if (typeof root !== 'string' || root.split(/[\\/]/).includes('..')) deny();
  const real = canonical(root);
  if (!real || isBroadScanRoot(real, ctx.userHome)) deny();
  if (
    !ctx.sessions.knownRoots().some((entry) => {
      const candidate = canonical(entry);
      return candidate !== undefined && path.relative(candidate, real) === '';
    })
  )
    deny();
  return real;
}

export function protectedFile(rel: string) {
  return (
    isSecretUploadPath(rel) ||
    /(^|\/)(\.git|\.ssh|\.gnupg|\.aws|\.kube)(\/|$)|(^|\/)(\.claude\.json|\.mcp(?:\.local)?\.json|mcp\.json|\.lsp\.json|serve\.token)$/i.test(rel) ||
    /(^|\/)(\.perplexicode|\.claude)\/(?:settings(?:\.local)?\.json|desktop|accounts\.json|project-sync\.json)(\/|$)/i.test(rel)
  );
}

/** Validate every component, even when creating a new file inside not-yet-existing directories. */
export function workspacePath(root: string, supplied: string) {
  if (typeof supplied !== 'string' || !supplied || supplied.includes('\0') || supplied.split(/[\\/]/).includes('..')) deny();
  if (path.isAbsolute(supplied) || path.win32.isAbsolute(supplied) || /^[A-Za-z]:/.test(supplied)) deny();
  if (process.platform === 'win32' && (supplied.includes(':') || supplied.split(/[\\/]/).some((p) => p !== '.' && /[. ]$/.test(p)))) deny();
  const file = path.resolve(root, supplied);
  guardPath(root, file);
  if (protectedFile(relative(root, file))) deny();
  let parent = file;
  while (!fs.existsSync(parent)) {
    if (parent === root || path.dirname(parent) === parent) deny();
    parent = path.dirname(parent);
  }
  const rel = path.relative(root, fs.realpathSync.native(parent));
  if (path.isAbsolute(rel) || rel.split(path.sep).includes('..')) deny();
  return file;
}

function limitOf(requested: number | undefined, fallback: number, max: number) {
  if (requested === undefined) return fallback;
  if (!Number.isSafeInteger(requested) || requested < 1) throw new RpcFailure('bad_request', 'Expected a positive integer limit.');
  return Math.min(max, requested);
}

export function readWorkspaceFile(file: string, maxBytes = FILE_LIMIT) {
  const meta = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!meta) throw new RpcFailure('not_found', 'File not found.');
  if (!meta.isFile() || meta.nlink > 1) deny();
  if (meta.size > maxBytes) tooLarge('File bytes', maxBytes);
  if (isBinaryPath(file)) return { binary: true, size: meta.size, content: '', truncated: false };
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.dev !== meta.dev || stat.ino !== meta.ino || stat.nlink > 1) deny();
    if (stat.size > maxBytes) tooLarge('File bytes', maxBytes);
    const data = Buffer.alloc(stat.size + 1);
    let used = 0;
    while (used < data.length) {
      const n = fs.readSync(fd, data, used, data.length - used, null);
      if (!n) break;
      used += n;
    }
    if (used !== stat.size) throw new RpcFailure('busy', 'File changed during read. Retry.');
    const bytes = data.subarray(0, used);
    const binary = bytes.includes(0) || !isUtf8(bytes);
    return { binary, content: binary ? '' : bytes.toString('utf8'), truncated: false, size: used };
  } finally {
    fs.closeSync(fd);
  }
}

function write(root: string, supplied: string, content: string) {
  const file = workspacePath(root, supplied);
  if (typeof content !== 'string' || content.includes('\0') || isBinaryPath(file)) throw new RpcFailure('bad_request', 'Only text files can be saved.');
  if (Buffer.byteLength(content) > FILE_LIMIT) tooLarge('File bytes', FILE_LIMIT);
  const before = fs.lstatSync(file, { throwIfNoEntry: false });
  if (before && readWorkspaceFile(file).binary) throw new RpcFailure('denied', 'Refusing to overwrite binary data.');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  workspacePath(root, supplied);
  const tmp = path.join(path.dirname(file), '.pcd-' + randomUUID() + '.tmp');
  const fd = fs.openSync(tmp, 'wx', before ? before.mode & 0o777 : 0o600);
  try {
    try {
      fs.writeFileSync(fd, content);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    workspacePath(root, supplied);
    const now = fs.lstatSync(file, { throwIfNoEntry: false });
    if (before?.ino !== now?.ino || before?.mtimeMs !== now?.mtimeMs) throw new RpcFailure('busy', 'File changed while saving. Retry.');
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

type Rules = Array<{ dir: string; matcher: Ignore }>;
function withRules(dir: string, inherited: Rules): Rules {
  const file = path.join(dir, '.gitignore');
  if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) return inherited;
  const raw = readWorkspaceFile(file, 256 * 1024);
  if (raw.binary) return inherited;
  return [...inherited, { dir, matcher: ignore({ ignorecase: process.platform === 'win32' }).add(raw.content) }];
}
function excluded(file: string, directory: boolean, rules: Rules) {
  let ignored = false;
  for (const { dir, matcher } of rules) {
    const check = matcher.test(relative(dir, file) + (directory ? '/' : ''));
    if (check.ignored) ignored = true;
    if (check.unignored) ignored = false;
  }
  return ignored;
}

async function walk(root: string, start: string, depth: number, filesOnly: boolean): Promise<FsEntry[]> {
  const entries: FsEntry[] = [];
  const limit = filesOnly ? SEARCH_LIMIT : TREE_LIMIT;
  let count = 0;
  let base = root;
  let initial: Rules = [];
  for (const name of relative(root, start).split('/').filter(Boolean)) {
    initial = withRules(base, initial);
    base = path.join(base, name);
    if (ignoredDir(name) || excluded(base, true, initial)) return [];
  }
  async function visit(dir: string, remaining: number, inherited: Rules) {
    guardPath(root, dir);
    const rules = withRules(dir, inherited);
    const handle = await fs.promises.opendir(dir);
    for await (const entry of handle) {
      if (++count > SEARCH_LIMIT * 3) tooLarge('Directory scan', SEARCH_LIMIT * 3);
      const directory = entry.isDirectory();
      if ((!directory && !entry.isFile()) || (directory && ignoredDir(entry.name))) continue;
      const full = path.join(dir, entry.name);
      const rel = relative(root, full);
      if (protectedFile(rel) || excluded(full, directory, rules)) continue;
      if (!directory || !filesOnly) {
        if (entries.length >= limit) tooLarge('Workspace entries', limit);
        const meta = directory || filesOnly ? undefined : fs.lstatSync(full, { throwIfNoEntry: false });
        if (meta && (!meta.isFile() || meta.nlink > 1)) continue;
        entries.push({ name: entry.name, path: rel, kind: directory ? 'dir' : 'file', size: meta?.size });
      }
      if (directory && remaining > 1) await visit(full, remaining - 1, rules);
    }
  }
  await visit(start, depth, initial);
  return entries.sort((a, b) => a.kind.localeCompare(b.kind) || a.path.localeCompare(b.path));
}

function rgFiles(root: string): Promise<string[] | undefined> {
  // Only launch an installed binary, not a managed package shim that may download tools
  // into the user's home. Do not pass credentials or allow cwd-relative PATH entries.
  const dirs = (process.env.PATH || '')
    .split(path.delimiter)
    .filter((dir) => path.isAbsolute(dir) && !dir.includes('/.perplexity/binaries/dynamic/') && !dir.includes('/Perplexity Helper.app/'));
  if (!dirs.length) return Promise.resolve(undefined);
  const env = { PATH: dirs.join(path.delimiter), SystemRoot: process.env.SystemRoot, PATHEXT: process.env.PATHEXT };
  const args = [
    '--files',
    '-0',
    '--hidden',
    '--no-config',
    '--no-follow',
    '--no-ignore-parent',
    '--no-ignore-global',
    '--no-require-git',
    ...[...IGNORED_DIRS].flatMap((d) => ['--glob', '!**/' + d + '/**']),
    '--',
    '.',
  ];
  return new Promise((resolve, reject) => {
    execFile('rg', args, { cwd: root, env, encoding: 'utf8', windowsHide: true, timeout: 10000, maxBuffer: 8 * 1024 * 1024 }, (error, stdout) => {
      if (error && error.code !== 1) {
        if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return reject(new RpcFailure('too_large', 'File index exceeds 8 MiB.'));
        return resolve(undefined);
      }
      const paths = stdout
        .split('\0')
        .filter(Boolean)
        .map((file) => file.split(path.sep).join('/').replace(/^\.\//, ''));
      resolve(paths.filter((file) => !protectedFile(file) && !file.split('/').slice(0, -1).some(ignoredDir)));
    });
  });
}

function score(file: string, query: string) {
  const value = file.toLowerCase();
  const base = path.posix.basename(value);
  if (base === query) return 0;
  if (base.startsWith(query)) return 1;
  if (base.includes(query)) return 2;
  if (value.includes(query)) return 3;
  let index = 0;
  for (const ch of query) {
    const next = value.indexOf(ch, index);
    if (next < 0) return Infinity;
    index = next + 1;
  }
  return 4 + index;
}

export function registerFs(ctx: ServiceContext): void {
  ctx.rpc.register('fs.read', (p) => readWorkspaceFile(workspacePath(workspaceRoot(ctx, p.root), p.path), limitOf(p.maxBytes, FILE_LIMIT, FILE_LIMIT)));
  ctx.rpc.register('fs.write', (p) => {
    write(workspaceRoot(ctx, p.root), p.path, p.content);
    return { ok: true as const };
  });
  ctx.rpc.register('fs.list', async (p) => {
    const root = workspaceRoot(ctx, p.root);
    const dir = workspacePath(root, p.path || '.');
    if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new RpcFailure('not_found', 'Directory not found.');
    return { entries: await walk(root, dir, limitOf(p.depth, 1, 16), false) };
  });
  ctx.rpc.register('fs.search', async (p) => {
    const root = workspaceRoot(ctx, p.root);
    const query = p.query.trim().toLowerCase();
    if (query.length > 256) throw new RpcFailure('bad_request', 'Search query too long.');
    const limit = limitOf(p.limit, 50, 500);
    const files = (await rgFiles(root)) ?? (await walk(root, root, 128, true)).map((entry) => entry.path);
    if (files.length > SEARCH_LIMIT) tooLarge('Workspace entries', SEARCH_LIMIT);
    const sorted = files
      .map((file) => ({ file, rank: score(file, query) }))
      .filter((r) => Number.isFinite(r.rank))
      .sort((a, b) => a.rank - b.rank || a.file.length - b.file.length || a.file.localeCompare(b.file));
    const paths: string[] = [];
    for (const { file } of sorted) {
      if (paths.length === limit) break;
      const meta = fs.lstatSync(workspacePath(root, file), { throwIfNoEntry: false });
      if (meta?.isFile() && meta.nlink === 1) paths.push(file);
    }
    return { paths };
  });
}
