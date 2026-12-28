import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from './fixture';

test('@smoke onboarding configures the local endpoint and streams a first chat', async ({ desktop, page }) => {
  await desktop.firstRun();
  await page.getByTestId('onboarding-start').click();
  await page.getByTestId('onboarding-openai-open').click();
  await page.getByTestId('onboarding-openai-url').fill(desktop.providerUrl);
  await page.getByTestId('onboarding-openai-submit').click();
  await page.getByTestId('onboarding-openai-use').click();
  await expect(page.getByTestId('onboarding')).toHaveAttribute('data-step', 'folder');
  await page.getByTestId('onboarding-next').click();
  await page.getByTestId('onboarding-finish').click();
  const settings = await desktop.call('settings.get', {});
  expect(settings).toMatchObject({ provider: 'openai', openai: { baseUrl: desktop.providerUrl, model: 'fixture' } });
  await page.getByTestId('composer-input').fill('My first offline chat');
  await page.getByTestId('composer-send').click();
  await expect(page.getByTestId('msg-text')).toContainText('Hello from the offline fixture.');
});

test('@smoke keyboard-only chat sends a prompt and receives a real answer', async ({ desktop, page }) => {
  await desktop.open();
  const input = page.getByTestId('composer-input');
  await expect(input).toBeVisible();
  for (let i = 0; i < 50 && !(await input.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(input).toBeFocused();
  await page.keyboard.type('Reply using the offline fixture.');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('msg-text')).toContainText('Hello from the offline fixture.');
  const chats = await desktop.call('sessions.list', { kind: 'chat' });
  expect(chats).toHaveLength(1);
  const snapshot = await desktop.call('sessions.open', { sessionId: chats[0].id });
  expect(snapshot.messages.some((m) => m.type === 'user' && m.text?.includes('offline fixture'))).toBeTruthy();
});

test.describe('streaming', () => {
  test.use({ scenario: 'long' });
  test('renders incremental Markdown and a fenced code block', async ({ desktop, page }) => {
    await desktop.open();
    await page.getByTestId('composer-input').fill('Show the streaming example');
    await page.getByTestId('composer-send').click();
    const text = page.getByTestId('msg-text');
    await expect(text).toContainText('Streaming example');
    await expect(page.getByTestId('composer-stop')).toBeVisible();
    await expect(text).toContainText('End of stream.');
    await expect(text.locator('pre')).toContainText('const square');
    await expect(text.getByRole('heading')).toContainText('Streaming example');
  });
});

test.describe('code', () => {
  test.use({ scenario: 'write_to_file' });
  test('approve the proposed edit, review its diff and confirm the result on disk', async ({ desktop, page }) => {
    const file = join(desktop.workspace, 'example.txt');
    await writeFile(file, 'before\n');
    await desktop.open();
    await page.getByTestId('tab-code').click();
    await page.getByTestId('folder-picker').click();
    await page.getByRole('menuitem', { name: /Choose folder/ }).click();
    await page.getByTestId('folder-path-input').fill(desktop.workspace);
    await page.getByTestId('folder-path-submit').click();
    await expect(page.getByTestId('folder-picker')).toContainText('Example');
    await page.getByTestId('composer-input').fill('Update example.txt');
    await page.getByTestId('composer-send').click();
    await expect(page.getByTestId('approval-bar')).toBeVisible();
    expect(await readFile(file, 'utf8')).toBe('before\n');
    const card = page.getByTestId('tool-card').filter({ hasText: 'example.txt' });
    await expect(card).toBeVisible();
    await expect(page.getByTestId('diff-view').first()).toContainText('after');
    await page.getByTestId('approve-primary').click();
    await expect(page.getByTestId('completion-card')).toContainText('Fixture complete.');
    expect((await readFile(file, 'utf8')).trim()).toBe('after');
  });
});

for (const scenario of ['html', 'svg']) {
  test.describe(`${scenario} artifact`, () => {
    test.use({ scenario });
    test('preview uses an opaque sandbox with a local-only policy', async ({ desktop, page }) => {
      await desktop.open();
      await page.getByTestId('composer-input').fill('Create an offline preview');
      await page.getByTestId('composer-send').click();
      await expect(page.getByTestId('msg-text')).toContainText('Offline preview');
      const toggle = page.getByTestId('toggle-right-panel');
      await expect(toggle).toBeVisible();
      if ((await toggle.getAttribute('aria-pressed')) === 'false') await toggle.click();
      const preview = page.getByTestId('artifact-sandbox-frame');
      await expect(preview).toHaveAttribute('sandbox', scenario === 'html' ? 'allow-scripts' : '');
      await expect(preview).toHaveAttribute('srcdoc', /connect-src 'none'/);
      await expect(preview).toHaveAttribute('srcdoc', /frame-src 'none'/);
      await expect(preview.contentFrame().locator('body')).toContainText('Offline preview');
    });
  });
}

test('appearance and language persist after reload', async ({ desktop, page }) => {
  await desktop.open();
  await page.getByTestId('nav-settings').click();
  await page.getByTestId('settings-nav-appearance').click();
  await page.getByTestId('settings-theme-light').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByTestId('settings-nav-general').click();
  await page.getByTestId('settings-language-select').selectOption('ru');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect.poll(async () => (await desktop.call('settings.get', {})).ui).toMatchObject({ language: 'ru', theme: 'light' });
  await page.reload();
  await expect(page.getByTestId('settings-language-select')).toHaveValue('ru');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
});

test('connectors shows the local stdio MCP fixture', async ({ desktop, page }) => {
  const name = 'qa-echo';
  const fixture = fileURLToPath(new URL('../../packages/sidecar/test/fixtures/mcp-test-server.js', import.meta.url));
  await desktop.call('mcp.add', { name, transport: 'stdio', scope: 'user', command: process.execPath, args: [fixture] });
  await desktop.open();
  await page.getByTestId('nav-connectors').click();
  await expect(page.getByTestId('connectors-view')).toContainText(name);
});
