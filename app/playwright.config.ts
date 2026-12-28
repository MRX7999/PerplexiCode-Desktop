import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const localBrowsers = fileURLToPath(new URL('../node_modules/.cache/pcd-browsers', import.meta.url));
if (existsSync(localBrowsers)) process.env.PLAYWRIGHT_BROWSERS_PATH ??= localBrowsers;

export default defineConfig({
  testDir: './e2e',
  testMatch: process.env.PCD_VISUAL === '1' ? '**/*.visual.ts' : '**/*.spec.ts',
  workers: 1, // Deliberately share the assigned loopback ports, never a sidecar home.
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  webServer: {
    command: 'npm run dev -- --port 1440 --strictPort --host 127.0.0.1 --bypass-lock',
    url: 'http://127.0.0.1:1440',
    reuseExistingServer: false,
    timeout: 60_000,
  },
  use: {
    baseURL: 'http://127.0.0.1:1440',
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
    colorScheme: 'dark',
    reducedMotion: 'reduce',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' }, grep: /@smoke/ },
  ],
});
