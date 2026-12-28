import type { DiffLine } from '@pcd/protocol';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { parseAnsi, stripAnsi, applyCarriageReturns } from '../ansi';
import { DiffView, numberDiff, parseUnifiedDiff, VIRTUALIZE_AFTER } from '../DiffView';

afterEach(cleanup);

describe('diff', () => {
  const lines: DiffLine[] = [
    { type: '@', text: '@@ -10,3 +10,3 @@' },
    { type: ' ', text: 'keep' },
    { type: '-', text: 'old' },
    { type: '+', text: 'new' },
    { type: ' ', text: 'tail' },
  ];
  it('numbers lines from hunk headers', () => {
    const out = numberDiff(lines);
    expect(out.map((l) => [l.kind, l.oldLine, l.newLine])).toEqual([
      ['hunk', undefined, undefined],
      ['ctx', 10, 10],
      ['del', 11, undefined],
      ['add', undefined, 11],
      ['ctx', 12, 12],
    ]);
  });
  it('parses a unified diff: file heading, no ---/+++ lines', () => {
    const out = parseUnifiedDiff('diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n-a\n+b\n c\n');
    expect(out.map((l) => l.kind)).toEqual(['hunk', 'hunk', 'del', 'add', 'ctx']);
    expect(out[0]!.text).toBe('x');
    expect(out[4]).toMatchObject({ oldLine: 2, newLine: 2, text: 'c' });
  });
  it('renders diff lines with kinds', () => {
    const { getAllByTestId } = render(<DiffView lines={lines} />);
    expect(getAllByTestId('diff-line').map((l) => l.dataset.kind)).toEqual(['hunk', 'ctx', 'del', 'add', 'ctx']);
  });
  it('virtualizes long diffs (does not mount every line)', () => {
    const long: DiffLine[] = [{ type: '@', text: '@@ -1,2000 +1,2000 @@' }];
    for (let i = 0; i < VIRTUALIZE_AFTER * 5; i++) long.push({ type: '+', text: `line ${i}` });
    const { queryAllByTestId } = render(<DiffView lines={long} />);
    expect(queryAllByTestId('diff-line').length).toBeLessThan(long.length);
  });
});

describe('ansi', () => {
  it('parses colours and resets', () => {
    const segs = parseAnsi('\u001b[31mred\u001b[0m plain \u001b[1;32mbold green\u001b[0m');
    expect(segs.map((s) => s.text)).toEqual(['red', ' plain ', 'bold green']);
    expect(segs[0]!.style.fg).toBeDefined();
    expect(segs[1]!.style.fg).toBeUndefined();
    expect(segs[2]!.style.bold).toBe(true);
  });
  it('strips escape codes and applies carriage returns', () => {
    expect(stripAnsi('\u001b[33mwarn\u001b[0m')).toBe('warn');
    expect(applyCarriageReturns('10%\r50%\r100%\ndone')).toBe('100%\ndone');
  });
});
