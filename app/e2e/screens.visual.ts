import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import type { SessionKind } from '@pcd/protocol';
import { test, expect } from './fixture';

type Screen = SessionKind | 'settings' | 'connectors' | 'library' | 'palette' | 'onboarding';

// Only the screenshot matrix uses the store to navigate; functional tests use real controls.
async function navigate(page: Page, screen: Screen) {
  await page.evaluate(async (target) => {
    const path = '/src/stores/index.ts';
    const { useUi } = await import(path);
    const state = useUi.getState();
    state.setPaletteOpen(false);
    if (target === 'palette') {
      state.newSession('chat');
      state.setPaletteOpen(true);
    } else if (['settings', 'library', 'connectors', 'onboarding'].includes(target)) {
      state.setPage({ name: target });
    } else {
      state.newSession(target);
    }
  }, screen);
  if (['settings', 'library', 'connectors'].includes(screen)) {
    await expect(page.getByTestId(screen + '-view')).toBeVisible();
  } else if (screen === 'palette') {
    await expect(page.getByRole('dialog')).toBeVisible();
  } else if (screen === 'chat') {
    await expect(page.getByTestId('composer-input')).toBeVisible();
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

for (const theme of ['dark', 'light'] as const) {
  for (const language of ['en', 'ru'] as const) {
    for (const [width, height] of [[1440, 900], [1024, 700]]) {
      test(`screen matrix ${theme} ${language} ${width}x${height}`, async ({ desktop, page }, info) => {
        test.setTimeout(120_000);
        await page.setViewportSize({ width, height });
        await desktop.call('settings.update', { patch: { ui: { language, theme } } });
        await desktop.open();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(page.locator('html')).toHaveAttribute('lang', language);
        await page.waitForFunction(async () => {
          const path = '/src/stores/index.ts';
          const { useApp } = await import(path);
          return useApp.getState().connection === 'ready';
        });
        const screens: Screen[] = ['chat', 'cowork', 'code', 'settings', 'connectors', 'library', 'palette', 'onboarding'];
        for (const screen of screens) {
          await test.step(screen, async () => {
            await navigate(page, screen);
            await page.screenshot({ path: info.outputPath(screen + '.png'), animations: 'disabled' });
            const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
            expect.soft(overflow, screen + ': page width overflow').toBeLessThanOrEqual(1);
            if (width === 1440) {
              const results = await new AxeBuilder({ page }).analyze();
              const serious = results.violations
                .filter((v) => v.impact === 'serious' || v.impact === 'critical')
                .map(({ id, nodes }) => ({ id, targets: nodes.map((n) => n.target) }));
              if (serious.length) {
                await info.attach(screen + '-axe', { body: JSON.stringify(results.violations, null, 2), contentType: 'application/json' });
              }
              expect.soft(serious, screen + ': serious/critical accessibility findings').toEqual([]);
            }
          });
        }
      });
    }
  }
}
