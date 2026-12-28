import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { GitFileChange, GitStatus } from '@pcd/protocol';
import type { ServiceContext } from '../context';
import { RpcFailure } from '../rpc/server';
import { protectedFile, readWorkspaceFile, relative, tooLarge, workspacePath, workspaceRoot } from './fs';

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_CHANGES = 3000;
const diffOptions = ['diff', '--relative', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all', '--no-color', '--no-renames'];

function gitEnvironment(): NodeJS.ProcessEnv {
  // Preserve the spelling supplied by Windows without copying arbitrary Git overrides or credentials.
  const allowed = new Set([
    'PATH',
    'SYSTEMROOT',
    'WINDIR',
    'PATHEXT',
    'TEMP',
    'TMP',
    'TMPDIR',
    'PROGRAMDATA',
    'USERPROFILE',
    'HOMEDRIVE',
    'HOMEPATH',
    'HOME',
    'COMSPEC',
  ]);
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    const name = process.platform === 'win32' ? key.toUpperCase() : key;
    if (allowed.has(name) && value !== undefined) env[name] = value;
  }
  return {
    ...env,
    LC_ALL: 'C',
    GIT_TERMINAL_PROMPT: '0',
    GIT_CONFIG_NOSYSTEM: '1',
    // Git for Windows recognizes /dev/null internally, unlike Node's Win32 device namespace.
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_NO_LAZY_FETCH: '1',
    GIT_ALLOW_PROTOCOL: '',
    GIT_LITERAL_PATHSPECS: '1',
  };
}

function diagnostic(args: string[], stderr: string, code: unknown) {
  const split = args.indexOf('--');
  const argv = split < 0 ? args : [...args.slice(0, split + 1), '[paths: ' + (args.length - split - 1) + ']'];
  const detail = stderr
    .slice(0, 2048)
    .split(/\r?\n/)
    .filter((line) => /^(fatal|error|warning):/i.test(line))
    .slice(0, 4)
    .map((line) =>
      line
        .replace(/'[^']*'|"[^"]*"/g, '[redacted]')
        .replace(/(?:[a-z]:)?[\\/].*$/i, '[path]')
        .replace(/(?:authorization|credential|password|token|secret|api[_-]?key|bearer)\b.*$/i, '[redacted]')
        .replace(/\S{32,}/g, '[redacted]'),
    );
  return 'git failure: ' + JSON.stringify({ argv, code, stderr: detail });
}

type RunGit = (args: string[], probe?: boolean) => Promise<string>;
/** Read-only plumbing: no pager, credentials, external diff hooks, index refresh writes or lazy fetches. */
function runner(ctx: ServiceContext, root: string): RunGit {
  const env = gitEnvironment();
  return (args, probe = false) =>
    new Promise((resolve, reject) => {
      const flags = ['--no-pager', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.quotePath=false'];
      execFile(
        'git',
        [...flags, ...args],
        { cwd: root, env, encoding: 'utf8', shell: false, windowsHide: true, timeout: 12000, maxBuffer: MAX_BYTES },
        (err, stdout, stderr) => {
          if (!err) return resolve(stdout);
          if (probe && err.code === 128 && /not a git repository|must be run in a work tree/i.test(stderr)) return resolve('');
          if (err.code === 'ENOENT') return reject(new RpcFailure('unsupported', 'Git is not installed or available on PATH.'));
          if (err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return reject(new RpcFailure('too_large', 'Git output exceeds 2 MiB.'));
          // Debug is stderr-only, and passes through the sidecar's registered-secret guard.
          ctx.log('debug', diagnostic([...flags, ...args], stderr, err.code ?? err.signal));
          reject(new RpcFailure('internal', err.killed ? 'Git timed out.' : 'Git could not inspect this workspace.'));
        },
      );
    });
}

/** Porcelain reports repo-relative paths even when the registered workspace is a subdirectory. */
async function prefixFor(root: string, git: RunGit): Promise<string | undefined> {
  if (fs.lstatSync(path.join(root, '.git'), { throwIfNoEntry: false })?.isSymbolicLink()) throw new RpcFailure('denied', 'Invalid repository metadata path.');
  const probe = (await git(['rev-parse', '--is-inside-work-tree', '--show-prefix'], true)).replace(/\r\n/g, '\n');
  if (!probe.startsWith('true\n')) return undefined;
  return probe.slice(5).replace(/\n$/, '');
}

function scoped(root: string, prefix: string, raw: string) {
  if (!raw.startsWith(prefix)) return undefined;
  const name = raw.slice(prefix.length);
  if (!name || protectedFile(name)) return undefined;
  try {
    return relative(root, workspacePath(root, name));
  } catch {
    return undefined;
  }
}

function parseStatus(root: string, prefix: string, output: string): GitStatus {
  const status: GitStatus = { isRepo: true, changes: [] };
  const records = output.split('\0');
  const kinds: Record<string, GitFileChange['status']> = { A: 'added', D: 'deleted', M: 'modified', T: 'modified', R: 'renamed', C: 'added', U: 'conflicted' };
  for (let i = 0; i < records.length; i++) {
    const raw = records[i];
    if (raw.startsWith('# branch.head ')) status.branch = raw.slice(14);
    else if (raw.startsWith('# branch.ab ')) {
      const counts = /^# branch\.ab \+(\d+) -(\d+)$/.exec(raw);
      if (counts) {
        status.ahead = Number(counts[1]);
        status.behind = Number(counts[2]);
      }
    } else if (raw.startsWith('? ')) {
      const name = scoped(root, prefix, raw.slice(2));
      if (name) status.changes.push({ path: name, status: 'untracked', staged: false });
    } else if (['1', '2', 'u'].includes(raw[0])) {
      // Fixed-width metadata fields followed by an unquoted path, including spaces and newlines.
      const fields = raw.split(' ');
      const xy = fields[1];
      const name = scoped(root, prefix, fields.slice(raw[0] === 'u' ? 10 : raw[0] === '2' ? 9 : 8).join(' '));
      if (raw[0] === '2' && !scoped(root, prefix, records[++i] || '')) continue;
      if (!name) continue;
      if (raw[0] === 'u') status.changes.push({ path: name, status: 'conflicted', staged: false });
      else {
        if (kinds[xy[0]]) status.changes.push({ path: name, status: kinds[xy[0]], staged: true });
        if (kinds[xy[1]]) status.changes.push({ path: name, status: kinds[xy[1]], staged: false });
      }
    }
    if (status.changes.length > MAX_CHANGES) tooLarge('Git changes', MAX_CHANGES);
  }
  return status;
}

async function changes(root: string, prefix: string, git: RunGit): Promise<GitStatus> {
  const output = await git(['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all', '--ignore-submodules=all', '--', '.']);
  return parseStatus(root, prefix, output);
}

async function counts(git: RunGit, items: GitFileChange[], staged: boolean) {
  const byName = new Map(items.filter((c) => c.staged === staged && c.status !== 'untracked').map((c) => [c.path, c]));
  if (!byName.size) return;
  const raw = await git([...diffOptions, ...(staged ? ['--cached'] : []), '--numstat', '-z', '--', '.']);
  for (const line of raw.split('\0')) {
    const match = /^(\d+)\t(\d+)\t([\s\S]+)$/.exec(line);
    if (!match) continue;
    const item = byName.get(match[3]);
    if (item) {
      item.additions = Number(match[1]);
      item.deletions = Number(match[2]);
    }
  }
}

function newFileDiff(root: string, name: string) {
  const { content, binary } = readWorkspaceFile(workspacePath(root, name));
  const header = 'diff --git a/' + name + ' b/' + name + '\nnew file mode 100644\n';
  if (binary) return header + 'Binary files /dev/null and b/' + name + ' differ\n';
  if (!content) return header;
  const lines = content.replace(/\n$/, '').split('\n');
  const patch =
    header +
    '--- /dev/null\n+++ b/' +
    name +
    '\n@@ -0,0 +1,' +
    lines.length +
    ' @@\n+' +
    lines.join('\n+') +
    '\n' +
    (content.endsWith('\n') ? '' : '\\ No newline at end of file\n');
  if (Buffer.byteLength(patch) > MAX_BYTES) tooLarge('Diff bytes', MAX_BYTES);
  return patch;
}

export function registerGit(ctx: ServiceContext): void {
  ctx.rpc.register('git.status', async (p) => {
    const root = workspaceRoot(ctx, p.root);
    const git = runner(ctx, root);
    const prefix = await prefixFor(root, git);
    if (prefix === undefined) return { isRepo: false, changes: [] };
    const status = await changes(root, prefix, git);
    await Promise.all([counts(git, status.changes, false), counts(git, status.changes, true)]);
    return status;
  });
  ctx.rpc.register('git.diff', async (p) => {
    const root = workspaceRoot(ctx, p.root);
    const requested = p.path === undefined ? undefined : relative(root, workspacePath(root, p.path));
    const git = runner(ctx, root);
    const prefix = await prefixFor(root, git);
    if (prefix === undefined) throw new RpcFailure('bad_request', 'Not a Git workspace.');
    const status = await changes(root, prefix, git);
    const selection = status.changes.filter((c) => c.staged === !!p.staged && (requested === undefined || c.path === requested));
    if (requested && selection[0]?.status === 'untracked') return { unifiedDiff: newFileDiff(root, requested) };
    const files = selection.filter((c) => c.status !== 'untracked').map((c) => c.path);
    if (!files.length) return { unifiedDiff: '' };
    // Literal pathspecs also keep a file named ":(glob)..." from selecting unrelated files.
    if (files.join(' ').length > 24000) tooLarge('Diff selection characters', 24000);
    const unifiedDiff = await git([...diffOptions, ...(p.staged ? ['--cached'] : []), '--', ...files]);
    return { unifiedDiff };
  });
}
