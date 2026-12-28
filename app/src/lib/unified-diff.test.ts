import { describe, expect, it } from 'vitest';
import { buildSideBySideRows, parseUnifiedDiff } from './unified-diff';

describe('parseUnifiedDiff', () => {
  it('returns empty array for empty or whitespace input', () => {
    expect(parseUnifiedDiff('')).toEqual([]);
    expect(parseUnifiedDiff('   \n\r\n  ')).toEqual([]);
  });

  it('parses a standard multi-hunk git unified diff', () => {
    const raw = [
      'diff --git a/src/app.ts b/src/app.ts',
      'index 1234567..89abcdef 100644',
      '--- a/src/app.ts',
      '+++ b/src/app.ts',
      '@@ -1,4 +1,5 @@ import { foo } from "./foo";',
      ' const a = 1;',
      '-const b = 2;',
      '+const b = 20;',
      '+const c = 30;',
      ' export { a, b };',
      '@@ -10,2 +11,1 @@',
      '-console.log("old");',
      ' export default a;',
    ].join('\n');

    const files = parseUnifiedDiff(raw);
    expect(files).toHaveLength(1);
    const file = files[0]!;
    expect(file.status).toBe('modified');
    expect(file.displayPath).toBe('src/app.ts');
    expect(file.additions).toBe(2);
    expect(file.deletions).toBe(2);
    expect(file.hunks).toHaveLength(2);

    const h1 = file.hunks[0]!;
    expect(h1.contextHeading).toBe('import { foo } from "./foo";');
    expect(h1.lines.map((l) => [l.kind, l.oldLine, l.newLine, l.text])).toEqual([
      ['context', 1, 1, 'const a = 1;'],
      ['del', 2, null, 'const b = 2;'],
      ['add', null, 2, 'const b = 20;'],
      ['add', null, 3, 'const c = 30;'],
      ['context', 3, 4, 'export { a, b };'],
    ]);
  });

  it('handles new files and deleted files', () => {
    const raw = [
      'diff --git a/src/new.ts b/src/new.ts',
      'new file mode 100644',
      'index 0000000..1111111',
      '--- /dev/null',
      '+++ b/src/new.ts',
      '@@ -0,0 +1,2 @@',
      '+export const hello = "world";',
      '+export const num = 42;',
      'diff --git a/src/old.ts b/src/old.ts',
      'deleted file mode 100644',
      'index 2222222..0000000',
      '--- a/src/old.ts',
      '+++ /dev/null',
      '@@ -1,2 +0,0 @@',
      '-export const legacy = true;',
      '-export const drop = 1;',
    ].join('\n');

    const files = parseUnifiedDiff(raw);
    expect(files).toHaveLength(2);

    expect(files[0]!.status).toBe('added');
    expect(files[0]!.displayPath).toBe('src/new.ts');
    expect(files[0]!.additions).toBe(2);
    expect(files[0]!.deletions).toBe(0);

    expect(files[1]!.status).toBe('deleted');
    expect(files[1]!.displayPath).toBe('src/old.ts');
    expect(files[1]!.additions).toBe(0);
    expect(files[1]!.deletions).toBe(2);
  });

  it('handles pure renames and renames with edits', () => {
    const raw = [
      'diff --git a/src/old-name.ts b/src/new-name.ts',
      'similarity index 100%',
      'rename from src/old-name.ts',
      'rename to src/new-name.ts',
      'diff --git a/src/a.ts b/src/b.ts',
      'similarity index 85%',
      'rename from src/a.ts',
      'rename to src/b.ts',
      '--- a/src/a.ts',
      '+++ b/src/b.ts',
      '@@ -1,2 +1,2 @@',
      '-export const name = "a";',
      '+export const name = "b";',
      ' export const ok = true;',
    ].join('\n');

    const files = parseUnifiedDiff(raw);
    expect(files).toHaveLength(2);

    expect(files[0]!.status).toBe('renamed');
    expect(files[0]!.oldPath).toBe('src/old-name.ts');
    expect(files[0]!.newPath).toBe('src/new-name.ts');
    expect(files[0]!.similarity).toBe(100);
    expect(files[0]!.hunks).toHaveLength(0);

    expect(files[1]!.status).toBe('renamed');
    expect(files[1]!.similarity).toBe(85);
    expect(files[1]!.additions).toBe(1);
    expect(files[1]!.deletions).toBe(1);
  });

  it('handles no-newline-at-end-of-file markers', () => {
    const raw = [
      'diff --git a/README.md b/README.md',
      '--- a/README.md',
      '+++ b/README.md',
      '@@ -1 +1 @@',
      '-hello',
      '\\ No newline at end of file',
      '+hello world',
      '\\ No newline at end of file',
    ].join('\n');

    const files = parseUnifiedDiff(raw);
    expect(files).toHaveLength(1);
    const lines = files[0]!.hunks[0]!.lines;
    expect(lines[0]).toMatchObject({ kind: 'del', text: 'hello', noNewline: true });
    expect(lines[1]).toMatchObject({ kind: 'meta', text: '\\ No newline at end of file' });
    expect(lines[2]).toMatchObject({ kind: 'add', text: 'hello world', noNewline: true });
    expect(lines[3]).toMatchObject({ kind: 'meta', text: '\\ No newline at end of file' });
  });

  it('normalizes CRLF line endings cleanly', () => {
    const raw = [
      'diff --git a/win.txt b/win.txt',
      '--- a/win.txt',
      '+++ b/win.txt',
      '@@ -1,2 +1,2 @@',
      ' line1',
      '-line2',
      '+line2-edited',
    ].join('\r\n') + '\r\n';

    const files = parseUnifiedDiff(raw);
    expect(files).toHaveLength(1);
    const lines = files[0]!.hunks[0]!.lines;
    expect(lines.every((l) => !l.text.includes('\r'))).toBe(true);
    expect(lines[2]?.text).toBe('line2-edited');
  });

  it('handles binary file diffs and plain non-git diffs', () => {
    const raw = [
      'diff --git a/logo.png b/logo.png',
      'index 111..222 100644',
      'Binary files a/logo.png and b/logo.png differ',
    ].join('\n');

    const files = parseUnifiedDiff(raw);
    expect(files).toHaveLength(1);
    expect(files[0]!.isBinary).toBe(true);

    const plain = [
      '--- foo.txt\t2026-01-01 00:00:00',
      '+++ foo.txt\t2026-01-02 00:00:00',
      '@@ -1,1 +1,1 @@',
      '-old',
      '+new',
    ].join('\n');
    const plainFiles = parseUnifiedDiff(plain);
    expect(plainFiles).toHaveLength(1);
    expect(plainFiles[0]!.displayPath).toBe('foo.txt');
    expect(plainFiles[0]!.additions).toBe(1);
    expect(plainFiles[0]!.deletions).toBe(1);
  });

  it('aligns side-by-side rows properly for uneven deletion/addition blocks', () => {
    const raw = [
      'diff --git a/a.ts b/a.ts',
      '--- a/a.ts',
      '+++ b/a.ts',
      '@@ -1,3 +1,4 @@',
      ' ctx1',
      '-del1',
      '+add1',
      '+add2',
      ' ctx2',
    ].join('\n');

    const file = parseUnifiedDiff(raw)[0]!;
    const rows = buildSideBySideRows(file.hunks[0]!);
    expect(rows).toEqual([
      {
        left: { lineNumber: 1, text: 'ctx1', kind: 'context', noNewline: undefined },
        right: { lineNumber: 1, text: 'ctx1', kind: 'context', noNewline: undefined },
      },
      {
        left: { lineNumber: 2, text: 'del1', kind: 'del', noNewline: undefined },
        right: { lineNumber: 2, text: 'add1', kind: 'add', noNewline: undefined },
      },
      {
        left: { lineNumber: null, text: '', kind: 'empty' },
        right: { lineNumber: 3, text: 'add2', kind: 'add', noNewline: undefined },
      },
      {
        left: { lineNumber: 3, text: 'ctx2', kind: 'context', noNewline: undefined },
        right: { lineNumber: 4, text: 'ctx2', kind: 'context', noNewline: undefined },
      },
    ]);
  });
});
