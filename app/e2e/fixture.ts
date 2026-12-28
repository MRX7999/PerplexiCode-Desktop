import { test as base, expect } from '@playwright/test';
import type { RpcClient, RpcResponse } from '@pcd/protocol';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import WebSocket from 'ws';
import { startDevServer } from '../../tests/support/dev-server.mjs';
import { scenarios, startMockOpenAI } from '../../tests/support/mock-openai.mjs';

type Desktop = {
  call: RpcClient['call'];
  workspace: string;
  providerUrl: string;
  firstRun: () => Promise<void>;
  open: () => Promise<void>;
};

function transport(url: string): RpcClient['call'] {
  let seq = 0;
  return (method, params) =>
    new Promise((resolve, reject) => {
      const id = 'playwright-' + ++seq;
      const ws = new WebSocket(url, { origin: 'http://127.0.0.1:1440', handshakeTimeout: 5000 });
      const timer = setTimeout(() => {
        reject(new Error(`No reply: ${method}`));
        ws.terminate();
      }, 10000);
      ws.once('open', () => ws.send(JSON.stringify({ id, method, params })));
      ws.once('error', reject);
      ws.once('close', () => {
        clearTimeout(timer);
        reject(new Error(`Transport closed: ${method}`));
      });
      ws.on('message', (frame) => {
        const reply = JSON.parse(String(frame)) as RpcResponse;
        if (reply.id !== id) return;
        if ('error' in reply) reject(new Error(`${method}: ${reply.error.message}`));
        else resolve(reply.result as never);
        ws.close();
      });
    });
}

type Options = { scenario: string };

export const test = base.extend<Options & { desktop: Desktop }>({
  scenario: ['plain', { option: true }],
  desktop: async ({ page, scenario }, provide) => {
    const server = await startDevServer();
    try {
      const call = transport(String(server.url));
      const script = scenario === 'gallery' ? [scenarios.html[0], ...scenarios.update_todo_list, ...scenarios.write_to_file] : scenario;
      const mock = await startMockOpenAI({ scenario: script });
      try {
        const workspace = join(server.home, 'Example');
        await mkdir(workspace);
        await page.context().route('**/*', (route) => {
          const url = new URL(route.request().url());
          return url.hostname === '127.0.0.1' ? route.continue() : route.abort();
        });
        await provide({
          call,
          workspace,
          providerUrl: mock.url,
          async firstRun() {
            await call('settings.update', { patch: { ui: { autoTitle: false } } });
            await page.goto('/?ws=' + encodeURIComponent(String(server.url)));
          },
          async open() {
            const settings = await call('settings.update', {
              patch: {
                provider: 'openai',
                ui: { autoTitle: false },
                openai: { baseUrl: mock.url, model: 'fixture' },
                agent: { fullAuto: false, autoApprove: { write: false, execute: false } },
              },
            });
            expect(settings.openai.baseUrl).toBe(mock.url);
            expect(settings.provider).toBe('openai');
            await page.goto('/?ws=' + encodeURIComponent(String(server.url)));
          },
        });
      } finally {
        await mock.close();
      }
    } finally {
      await server.close();
    }
  },
});

export { expect };
