import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '@/i18n';
import { bannerReason, routeText, ruleInfo, toolTitle } from '../coreText';

afterEach(() => setLanguage('en'));

describe('core text localization', () => {
  it('maps core tool titles and keeps paths verbatim', () => {
    setLanguage('ru');
    expect(toolTitle({ name: 'edit', title: 'Edit example.txt' })).toBe('Изменение example.txt');
    expect(toolTitle({ name: 'todo', title: 'Updated todo list' })).toBe('Список задач обновлён');
    expect(toolTitle({ name: 'read_file', title: 'Read src/a b.ts (lines 3-end)' })).toBe('Чтение src/a b.ts (строки 3–конец)');
    expect(toolTitle({ name: 'x', title: 'Something new' })).toBe('Something new');
    expect(toolTitle({ name: 'x', title: '' })).toBe('x');
  });

  it('localizes banner reasons through the tool title map', () => {
    setLanguage('ru');
    expect(bannerReason('Waiting for approval: Edit example.txt')).toBe('Подтвердите, чтобы продолжить: Изменение example.txt');
    expect(bannerReason('Running this command requires approval: rm -rf build')).toContain('rm -rf build');
  });

  it('turns rule ids into human labels with a settings target', () => {
    expect(ruleInfo('autoApprove.write=false')).toEqual({ label: 'Auto-approve is off for file edits', settings: 'permissions' });
    expect(ruleInfo('transport.retry').settings).toBeUndefined();
    expect(ruleInfo('weird.rule').label).toBe('Policy rule');
  });

  it('shows the route line only when it carries information and never for OpenAI', () => {
    const asRequested = 'Search (Standard) (fixture) → Search (Standard) (not reported), as requested';
    expect(routeText(asRequested, false)).toBeUndefined();
    expect(routeText('Pro (GPT) → Pro (claude), model chosen by server', true)).toBeUndefined();
    expect(routeText('Pro (GPT) → Pro (claude), model chosen by server', false)).toBe('Requested Pro (GPT) → served Pro (claude): the server chose the model');
    expect(routeText('Pro (GPT) → Standard (not reported), quota exhausted', false)).toBe(
      'Requested Pro (GPT) → served Standard (model not reported): quota exhausted',
    );
  });
});
