import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const NOT_INTERACTIVE = new Set(['nologin', 'false', 'true', 'sync', 'halt', 'shutdown']);

function runnable(file: string | undefined): file is string {
  if (!file || !path.isAbsolute(file) || NOT_INTERACTIVE.has(path.basename(file))) return false;
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

function loginShell(): string | undefined {
  try {
    return os.userInfo().shell || undefined;
  } catch {
    return undefined;
  }
}

/**
 * The core runs `execute_command` in `$SHELL` and falls back to /bin/zsh, which only macOS guarantees.
 * Desktop launchers (and minimal Linux sessions) may start the app without `$SHELL`, or with one that
 * no longer exists, so every command would fail to spawn. Pick a shell that is really there, once,
 * before the core is used. Windows has its own shell detection in the core.
 */
export function ensureUsableShell(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string | undefined {
  if (platform === 'win32') return undefined;
  if (runnable(env.SHELL)) return env.SHELL;
  const found = [loginShell(), '/bin/bash', '/usr/bin/bash', '/bin/zsh', '/usr/bin/zsh', '/bin/sh'].find(runnable);
  if (found) env.SHELL = found;
  return found;
}
