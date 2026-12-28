import { test, expect } from '@playwright/test';
import { startDevServer } from '../../tests/support/dev-server.mjs';

test('@smoke browser client negotiates protocol over the real dev socket', async ({ page }) => {
  const server = await startDevServer();
  try {
    await page.goto('/?ws=' + encodeURIComponent(String(server.url)));
    await expect(page).toHaveTitle(/PerplexiCode/);
    const info = await page.evaluate(async () => {
      const modulePath = '/src/lib/rpc.ts';
      const { rpc } = await import(modulePath);
      const response = await rpc.call('app.hello', { clientVersion: 'playwright', protocolVersion: 1 });
      return { transport: rpc.transportKind, version: response.protocolVersion };
    });
    expect(info).toEqual({ transport: 'ws', version: 1 });
  } finally {
    await server.close();
  }
});
