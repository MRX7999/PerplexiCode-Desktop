import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { stripBom } from '@core/core/winCore';
import { RpcFailure } from '../rpc/server';

/** Avoid forwarding parser diagnostics that can contain credentials. */
export function parseUrl(raw: string): URL | undefined {
  try {
    return new URL(raw);
  } catch {
    return undefined;
  }
}

export function folder(cwd?: string): string {
  if (!cwd || !path.isAbsolute(cwd) || !fs.statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) {
    throw new RpcFailure('bad_request', 'Select an existing workspace folder.');
  }
  return path.resolve(cwd);
}

/** Never follow a project-provided link while modifying configuration. */
export function guardPath(root: string, file: string): void {
  const relative = path.relative(root, file);
  if (path.isAbsolute(relative) || relative.split(path.sep).includes('..')) {
    throw new RpcFailure('denied', 'Path outside the selected folder.');
  }
  let dir = root;
  for (const part of relative.split(path.sep)) {
    dir = path.join(dir, part);
    if (fs.lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new RpcFailure('denied', 'Refusing to follow a configuration symlink.');
    }
  }
}

export function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function readJson(file: string): Record<string, unknown> {
  if (!fs.existsSync(file)) return {};
  try {
    const data: unknown = JSON.parse(stripBom(fs.readFileSync(file, 'utf8')));
    if (object(data)) return data;
  } catch {
    /* Never forward parser errors: they can include file contents. */
  }
  throw new RpcFailure('bad_request', 'Invalid JSON configuration. Repair the file before editing.');
}

export function writeJson(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
