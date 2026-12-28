import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { bundle, testEnv } from './sidecar-client.mjs';

/** UI harness only. Keep the dev token local to an isolated, disposable sidecar. */
export async function startDevServer({ port = 47840, token = 'pcd-local-test-only', home } = {}) {
  const dir = home ?? (await mkdtemp(join(tmpdir(), 'pcd-ws-')));
  const child = spawn(process.execPath, [bundle, '--dev-ws', String(port)], {
    cwd: dir,
    env: { ...testEnv(dir), PCD_DEV_TOKEN: token },
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const exited = once(child, 'close').catch(() => undefined);
  const lines = createInterface({ input: child.stderr });
  async function close() {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    const timer = setTimeout(() => child.kill('SIGKILL'), 6000);
    await exited;
    clearTimeout(timer);
    if (!home) await rm(dir, { recursive: true, force: true, maxRetries: 4 });
  }
  try {
    const url = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Sidecar startup timeout')), 15000);
      lines.once('close', () => {
        clearTimeout(timer);
        reject(new Error('Sidecar stopped before announcing its dev socket'));
      });
      lines.on('line', (line) => {
        const match = line.match(/ws:\/\/127\.0\.0\.1:(\d+)/);
        if (match) {
          clearTimeout(timer);
          resolve(`${match[0]}/?token=${encodeURIComponent(token)}`);
        }
      });
    });
    return { url, close, home: dir };
  } catch (error) {
    await close();
    throw error;
  }
}
