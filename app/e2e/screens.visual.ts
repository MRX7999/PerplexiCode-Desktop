import { AxeBuilder } from '@axe-core/playwright';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import type { SessionKind } from '@pcd/protocol';
import { test, expect } from './fixture';

type Screen = SessionKind | 'settings' | 'connectors' | 'library' | 'palette' | 'onboarding' | 'quick';

// Only the screenshot matrix uses the store to navigate; functional tests use real controls.
async function navigate(page: Page, screen: Screen, sessionId?: string) {
  await page.evaluate(
    async ({ target, id }) => {
      const path = '/src/stores/index.ts';
      const { useUi } = await import(path);
      const state = useUi.getState();
      state.setPaletteOpen(false);
      if (target === 'quick') {
        location.hash = '/quick';
      } else if (id) {
        state.openSession(target, id);
      } else if (target === 'palette') {
        state.newSession('chat');
        state.setPaletteOpen(true);
      } else if (['settings', 'library', 'connectors', 'onboarding'].includes(target)) {
        state.setPage({ name: target });
      } else {
        state.newSession(target);
      }
    },
    { target: screen, id: sessionId },
  );
  if (sessionId) {
    await expect(page.getByTestId(screen === 'code' ? 'approval-bar' : screen === 'chat' ? 'msg-text' : 'completion-card')).toBeVisible();
  } else if (['settings', 'library', 'connectors'].includes(screen)) {
    await expect(page.getByTestId(screen + '-view')).toBeVisible();
  } else if (screen === 'quick') {
    await expect(page.getByTestId('quick-entry-input')).toBeVisible();
  } else if (screen === 'palette') {
    await expect(page.getByRole('dialog')).toBeVisible();
  } else if (screen === 'onboarding') {
    await expect(page.getByTestId('onboarding')).toBeVisible();
  } else {
    await expect(page.getByTestId('start-' + screen)).toBeVisible();
    await expect(page.getByTestId('composer-input')).toBeVisible();
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

test.use({ scenario: 'gallery' });

for (const theme of ['dark', 'light'] as const) {
  for (const language of ['en', 'ru'] as const) {
    for (const [width, height] of [
      [1440, 900],
      [1024, 700],
    ]) {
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
        const capture = async (screen: Screen, id?: string) => {
          const name = id ? screen + '-active' : screen;
          await test.step(name, async () => {
            await navigate(page, screen, id);
            await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
            const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
            expect.soft(overflow, screen + ': page width overflow').toBeLessThanOrEqual(1);
            // Width alone misses clipping inside nested scroll panels. A trial click
            // would scroll the control into view and hide the regression.
            const control = id
              ? screen === 'code'
                ? 'approve-deny-feedback'
                : undefined
              : (
                  {
                    chat: 'composer-send',
                    cowork: 'composer-send',
                    code: 'composer-send',
                    palette: 'palette-input',
                    onboarding: 'onboarding-close',
                  } as Partial<Record<Screen, string>>
                )[screen];
            if (control) {
              const target = page.getByTestId(control);
              await expect.soft(target).toBeInViewport({ ratio: 0.99 });
              const uncovered = await target.evaluate((el) => {
                const rect = el.getBoundingClientRect();
                return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
              });
              expect.soft(uncovered, name + ': ' + control + ' is covered').toBe(true);
            }
            if (width === 1440) {
              const results = await new AxeBuilder({ page }).analyze();
              const serious = results.violations
                .filter((v) => v.impact === 'serious' || v.impact === 'critical')
                .map(({ id, nodes }) => ({ id, targets: nodes.map((n) => n.target) }));
              if (serious.length) {
                const path = info.outputPath(name + '-axe.json');
                await writeFile(path, JSON.stringify(results.violations, null, 2));
                await info.attach(name + '-axe', { path, contentType: 'application/json' });
              }
              expect.soft(serious, screen + ': serious/critical accessibility findings').toEqual([]);
            }
          });
        };
        const screens: Screen[] = ['chat', 'cowork', 'code', 'settings', 'connectors', 'library'];
        await capture('quick');
        await page.evaluate(() => {
          location.hash = '';
        });
        await expect(page.getByTestId('quick-entry-input')).toHaveCount(0);
        for (const screen of screens) await capture(screen);
        await writeFile(join(desktop.workspace, 'example.txt'), 'before\n');
        for (const kind of ['chat', 'cowork', 'code'] as const) {
          const cwd = kind === 'chat' ? undefined : desktop.workspace;
          const { summary } = await desktop.call('sessions.create', { kind, cwd });
          const sessionId = summary.id;
          await desktop.call('sessions.send', {
            sessionId,
            text: {
              chat: 'Show an HTML preview.',
              cowork: 'Plan the next release.',
              code: 'Update example.txt.',
            }[kind],
          });
          await expect
            .poll(async () => {
              const { status, messages } = await desktop.call('sessions.open', { sessionId });
              return messages.length > 1 ? status.state : undefined;
            })
            .toBe({ chat: 'idle', cowork: 'completed', code: 'waiting' }[kind]);
          await capture(kind, sessionId);
        }
        if (process.env.PCD_WORKSPACE_ONLY !== '1') {
          await capture('palette');
          await capture('onboarding');
        }
      });
    }
  }
}
