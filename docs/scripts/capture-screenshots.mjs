#!/usr/bin/env node
/**
 * Captures 2x dark & light screenshots of PerplexiCode Desktop running with the
 * mock transport (`?mock=1`) into docs/public/screenshots/.
 *
 * Usage:
 *   node docs/scripts/capture-screenshots.mjs                  # starts @pcd/app Vite dev server on 1420
 *   node docs/scripts/capture-screenshots.mjs --url http://127.0.0.1:1420
 *   node docs/scripts/capture-screenshots.mjs --site-qa        # QA captures of built VitePress site on 5173
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '../..');
const outDir = resolve(repoRoot, 'docs/public/screenshots');

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name, fallback) => {
  const idx = args.indexOf(name);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};

async function launchBrowser() {
  try {
    return await chromium.launch();
  } catch {
    return await chromium.launch({ channel: 'chrome' });
  }
}

function waitForServer(child, match, timeoutMs = 20000) {
  return new Promise((resolveReady, rejectReady) => {
    const timer = setTimeout(() => rejectReady(new Error(`Timed out waiting for server (${match})`)), timeoutMs);
    const onData = (chunk) => {
      const text = String(chunk);
      if (text.includes(match)) {
        clearTimeout(timer);
        resolveReady();
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (code) => {
      clearTimeout(timer);
      rejectReady(new Error(`Server exited prematurely with code ${code}`));
    });
  });
}

async function runSiteQa() {
  const qaDir = resolve(opt('--out', '/tmp/pcd-docs-qa'));
  mkdirSync(qaDir, { recursive: true });
  const srv = spawn('npx', ['vitepress', 'preview', 'docs', '--port', '5173', '--host', '127.0.0.1'], {
    cwd: repoRoot,
    stdio: 'pipe',
  });
  await waitForServer(srv, '5173');
  const browser = await launchBrowser();
  try {
    const checks = [
      { name: 'en-landing-dark', url: 'http://127.0.0.1:5173/PerplexiCode-Desktop/', dark: true, vp: { width: 1280, height: 840 } },
      { name: 'en-landing-light', url: 'http://127.0.0.1:5173/PerplexiCode-Desktop/', dark: false, vp: { width: 1280, height: 840 } },
      { name: 'en-guide-code-dark', url: 'http://127.0.0.1:5173/PerplexiCode-Desktop/guide/code', dark: true, vp: { width: 1280, height: 840 } },
      { name: 'en-protocol-dark', url: 'http://127.0.0.1:5173/PerplexiCode-Desktop/architecture/protocol', dark: true, vp: { width: 1280, height: 840 } },
      { name: 'ru-landing-dark', url: 'http://127.0.0.1:5173/PerplexiCode-Desktop/ru/', dark: true, vp: { width: 1280, height: 840 } },
      { name: 'mobile-landing-light', url: 'http://127.0.0.1:5173/PerplexiCode-Desktop/', dark: false, vp: { width: 390, height: 844 } },
    ];
    let failures = 0;
    for (const c of checks) {
      const ctx = await browser.newContext({ viewport: c.vp, deviceScaleFactor: 2 });
      const page = await ctx.newPage();
      await page.addInitScript((dark) => {
        localStorage.setItem('vitepress-theme-appearance', dark ? 'dark' : 'light');
      }, c.dark);
      await page.goto(c.url, { waitUntil: 'networkidle' });
      await page.waitForTimeout(200);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      const brokenImgs = await page.evaluate(() => [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src));
      const outPath = resolve(qaDir, `${c.name}.png`);
      await page.screenshot({ path: outPath, fullPage: false });
      console.log(`[site-qa] ${c.name}: overflow=${overflow} brokenImgs=${brokenImgs.length} -> ${outPath}`);
      if (overflow || brokenImgs.length > 0) failures++;
      await ctx.close();
    }
    if (failures > 0) process.exitCode = 1;
  } finally {
    await browser.close();
    srv.kill('SIGTERM');
  }
}

async function runAppCapture() {
  mkdirSync(outDir, { recursive: true });
  const customUrl = opt('--url', '');
  const port = opt('--port', '1420');
  const baseUrl = customUrl || `http://127.0.0.1:${port}`;
  let srv = null;

  if (!customUrl) {
    srv = spawn('npm', ['run', 'dev', '--workspace=@pcd/app', '--', '--host', '127.0.0.1', '--port', port, '--strictPort'], {
      cwd: repoRoot,
      stdio: 'pipe',
    });
    await waitForServer(srv, port);
  }

  /**
   * Key screens to capture in dark and light at 2x.
   * Uses the real mock fixture routes exposed by @pcd/app.
   */
  const screens = [
    { name: 'chat', mock: '1', hash: '#/chat/s-chat-rust', vp: { width: 1280, height: 820 }, closeRightPanel: true },
    { name: 'cowork', mock: '1', hash: '#/cowork/s-cowork-report', vp: { width: 1280, height: 820 } },
    { name: 'code', mock: '1', hash: '#/code/s-code-approval', vp: { width: 1280, height: 820 } },
    { name: 'connectors', mock: '1', hash: '#/connectors', vp: { width: 1280, height: 820 } },
    { name: 'settings', mock: '1', hash: '#/settings', vp: { width: 1280, height: 820 } },
    { name: 'library', mock: '1', hash: '#/library', vp: { width: 1280, height: 820 } },
    { name: 'quick-entry', mock: '1', hash: '#/quick', vp: { width: 720, height: 420 }, minText: 40 },
    { name: 'onboarding', mock: 'onboarding', hash: '#/onboarding', vp: { width: 1280, height: 820 }, minText: 80 },
  ];

  const browser = await launchBrowser();
  try {
    for (const theme of ['dark', 'light']) {
      for (const s of screens) {
        const ctx = await browser.newContext({
          viewport: s.vp,
          deviceScaleFactor: 2,
          colorScheme: theme,
        });
        const page = await ctx.newPage();
        const url = `${baseUrl}/?mock=${s.mock}&lang=en&theme=${theme}&platform=darwin${s.hash}`;
        await page.goto(url, { waitUntil: 'networkidle' });
        const minText = s.minText ?? 400;
        await page.waitForFunction(
          (min) => {
            const t = (document.body.innerText || '').trim();
            return t.length >= min && !t.includes('Starting engine');
          },
          minText,
          { timeout: 10000 },
        );
        await page.waitForTimeout(350);
        if (s.closeRightPanel) {
          const closeBtn = page.locator('[data-testid="right-panel"] button').last();
          if (await closeBtn.isVisible().catch(() => false)) {
            await closeBtn.click();
            await page.waitForTimeout(200);
          }
        }
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
        const textLen = await page.evaluate(() => (document.body.innerText || '').trim().length);
        const outPath = resolve(outDir, `${s.name}-${theme}.png`);
        await page.screenshot({ path: outPath, fullPage: false });
        console.log(`[app] ${s.name}-${theme}.png: overflow=${overflow} textLen=${textLen}`);
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    if (srv) srv.kill('SIGTERM');
  }
}

if (flag('--site-qa')) {
  await runSiteQa();
} else {
  await runAppCapture();
}
