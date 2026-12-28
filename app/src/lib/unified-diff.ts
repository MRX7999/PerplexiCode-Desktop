/**
 * Tolerant unified-diff parser for git diffs and tool diffs.
 *
 * Handles:
 *  - Standard git unified diffs (`diff --git a/... b/...`, `---`, `+++`, `@@ ... @@`)
 *  - Plain unified diffs without `diff --git` headers
 *  - New files (`/dev/null` -> `b/...`, `new file mode ...`)
 *  - Deleted files (`a/...` -> `/dev/null`, `deleted file mode ...`)
 *  - Renamed / copied files (`rename from`, `rename to`, `similarity index`, pure renames with 0 hunks)
 *  - Binary file notices (`Binary files ... differ`, `GIT binary patch`)
 *  - `\ No newline at end of file` markers
 *  - CRLF (`\r\n`) and LF (`\n`) line endings
 *  - Side-by-side row alignment for split diff views
 */

export type DiffFileStatus = 'modified' | 'added' | 'deleted' | 'renamed';

export type UnifiedDiffLineKind = 'context' | 'add' | 'del' | 'meta';

export interface UnifiedDiffLine {
  kind: UnifiedDiffLineKind;
  text: string;
  oldLine: number | null;
  newLine: number | null;
  noNewline?: boolean;
}

export interface UnifiedDiffHunk {
  header: string;
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  contextHeading: string;
  lines: UnifiedDiffLine[];
}

export interface UnifiedDiffFile {
  oldPath: string;
  newPath: string;
  /** Best display path (newPath unless deleted). */
  displayPath: string;
  status: DiffFileStatus;
  isBinary: boolean;
  similarity?: number;
  additions: number;
  deletions: number;
  hunks: UnifiedDiffHunk[];
}

export interface SideBySideRow {
  left: { lineNumber: number | null; text: string; kind: 'context' | 'del' | 'empty'; noNewline?: boolean };
  right: { lineNumber: number | null; text: string; kind: 'context' | 'add' | 'empty'; noNewline?: boolean };
}

const HUNK_HEADER_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/;
const DIFF_GIT_RE = /^diff --git (?:"?a\/(.+?)"?|a\/(.+?)) (?:"?b\/(.+?)"?|b\/(.+?))$/;

function stripDiffPrefix(rawPath: string): string {
  let p = rawPath.trim();
  // Remove trailing tab + timestamp if present in non-git unified diffs
  const tabIdx = p.indexOf('\t');
  if (tabIdx !== -1) {
    p = p.slice(0, tabIdx);
  }
  // Unquote C-style quoted git paths
  if (p.startsWith('"') && p.endsWith('"') && p.length >= 2) {
    p = p.slice(1, -1).replace(/\\(["\\])/g, '$1');
  }
  if (p === '/dev/null') return '/dev/null';
  if (p.startsWith('a/') || p.startsWith('b/')) {
    return p.slice(2);
  }
  return p;
}

function finalizeFile(file: UnifiedDiffFile): UnifiedDiffFile {
  if (file.status === 'modified') {
    if (file.oldPath === '/dev/null' && file.newPath !== '/dev/null') {
      file.status = 'added';
    } else if (file.newPath === '/dev/null' && file.oldPath !== '/dev/null') {
      file.status = 'deleted';
    } else if (file.oldPath && file.newPath && file.oldPath !== file.newPath) {
      file.status = 'renamed';
    }
  }
  file.displayPath =
    file.status === 'deleted'
      ? file.oldPath !== '/dev/null'
        ? file.oldPath
        : file.newPath
      : file.newPath !== '/dev/null' && file.newPath
        ? file.newPath
        : file.oldPath;
  return file;
}

function createEmptyFile(oldPath = '', newPath = ''): UnifiedDiffFile {
  return {
    oldPath,
    newPath,
    displayPath: newPath || oldPath,
    status: 'modified',
    isBinary: false,
    additions: 0,
    deletions: 0,
    hunks: [],
  };
}

/**
 * Parses a unified diff string into structured file diffs and hunks.
 * Never throws on malformed or partial input.
 */
export function parseUnifiedDiff(input: string): UnifiedDiffFile[] {
  if (!input || !input.trim()) return [];

  // Normalize CRLF -> LF while keeping empty lines intact
  const normalized = input.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized.split('\n');
  // Drop single trailing empty line produced by trailing LF
  if (rawLines.length > 0 && rawLines[rawLines.length - 1] === '') {
    rawLines.pop();
  }

  const files: UnifiedDiffFile[] = [];
  let currentFile: UnifiedDiffFile | null = null;
  let currentHunk: UnifiedDiffHunk | null = null;
  let oldLineNum = 0;
  let newLineNum = 0;

  const pushCurrentFile = () => {
    if (currentFile) {
      files.push(finalizeFile(currentFile));
      currentFile = null;
      currentHunk = null;
    }
  };

  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i] ?? '';

    // 1. New git diff section
    if (line.startsWith('diff --git ')) {
      pushCurrentFile();
      const match = DIFF_GIT_RE.exec(line);
      const oldP = match ? (match[1] ?? match[2] ?? '') : '';
      const newP = match ? (match[3] ?? match[4] ?? '') : '';
      currentFile = createEmptyFile(oldP, newP);
      continue;
    }

    // 2. Non-git unified diff starting directly with `--- ` when not inside a file or after hunks
    if (line.startsWith('--- ')) {
      // If we already have hunks in the current file, this starts a brand new file
      if (!currentFile || currentFile.hunks.length > 0 || (currentFile.oldPath && currentFile.newPath && currentHunk)) {
        if (currentFile && currentFile.hunks.length > 0) {
          pushCurrentFile();
        }
        if (!currentFile) {
          currentFile = createEmptyFile();
        }
      }
      currentHunk = null;
      currentFile.oldPath = stripDiffPrefix(line.slice(4));
      continue;
    }

    if (line.startsWith('+++ ') && currentFile && !currentHunk) {
      currentFile.newPath = stripDiffPrefix(line.slice(4));
      continue;
    }

    // 3. Git extended header lines (only outside hunks)
    if (currentFile && !currentHunk) {
      if (line.startsWith('new file mode ')) {
        currentFile.status = 'added';
        continue;
      }
      if (line.startsWith('deleted file mode ')) {
        currentFile.status = 'deleted';
        continue;
      }
      if (line.startsWith('rename from ')) {
        currentFile.status = 'renamed';
        currentFile.oldPath = stripDiffPrefix(line.slice('rename from '.length));
        continue;
      }
      if (line.startsWith('rename to ')) {
        currentFile.status = 'renamed';
        currentFile.newPath = stripDiffPrefix(line.slice('rename to '.length));
        continue;
      }
      if (line.startsWith('similarity index ')) {
        const pct = Number.parseInt(line.slice('similarity index '.length), 10);
        if (!Number.isNaN(pct)) currentFile.similarity = pct;
        continue;
      }
      if (line.startsWith('Binary files ') || line === 'GIT binary patch') {
        currentFile.isBinary = true;
        continue;
      }
      if (
        line.startsWith('index ') ||
        line.startsWith('old mode ') ||
        line.startsWith('new mode ') ||
        line.startsWith('copy from ') ||
        line.startsWith('copy to ') ||
        line.startsWith('dissimilarity index ')
      ) {
        continue;
      }
    }

    // 4. Hunk header
    const hunkMatch = HUNK_HEADER_RE.exec(line);
    if (hunkMatch) {
      if (!currentFile) {
        currentFile = createEmptyFile('(unknown)', '(unknown)');
      }
      const oldStart = Number.parseInt(hunkMatch[1] ?? '0', 10);
      const oldCount = hunkMatch[2] !== undefined ? Number.parseInt(hunkMatch[2], 10) : 1;
      const newStart = Number.parseInt(hunkMatch[3] ?? '0', 10);
      const newCount = hunkMatch[4] !== undefined ? Number.parseInt(hunkMatch[4], 10) : 1;
      const contextHeading = (hunkMatch[5] ?? '').trim();

      currentHunk = {
        header: line,
        oldStart,
        oldCount,
        newStart,
        newCount,
        contextHeading,
        lines: [],
      };
      currentFile.hunks.push(currentHunk);
      oldLineNum = oldStart;
      newLineNum = newStart;
      continue;
    }

    // 5. Hunk body lines
    if (currentFile && currentHunk) {
      if (line.startsWith('\\ No newline at end of file')) {
        const prev = currentHunk.lines[currentHunk.lines.length - 1];
        if (prev) {
          prev.noNewline = true;
        }
        currentHunk.lines.push({
          kind: 'meta',
          text: line,
          oldLine: null,
          newLine: null,
        });
        continue;
      }

      const prefix = line[0];
      if (prefix === '+') {
        currentHunk.lines.push({
          kind: 'add',
          text: line.slice(1),
          oldLine: null,
          newLine: newLineNum,
        });
        newLineNum += 1;
        currentFile.additions += 1;
        continue;
      }

      if (prefix === '-') {
        currentHunk.lines.push({
          kind: 'del',
          text: line.slice(1),
          oldLine: oldLineNum,
          newLine: null,
        });
        oldLineNum += 1;
        currentFile.deletions += 1;
        continue;
      }

      if (prefix === ' ' || line === '') {
        currentHunk.lines.push({
          kind: 'context',
          text: prefix === ' ' ? line.slice(1) : '',
          oldLine: oldLineNum,
          newLine: newLineNum,
        });
        oldLineNum += 1;
        newLineNum += 1;
        continue;
      }
    }
  }

  pushCurrentFile();
  return files;
}

/**
 * Aligns a hunk's unified lines into side-by-side rows by pairing consecutive
 * deletion runs with consecutive addition runs.
 */
export function buildSideBySideRows(hunk: UnifiedDiffHunk): SideBySideRow[] {
  const rows: SideBySideRow[] = [];
  const lines = hunk.lines.filter((l) => l.kind !== 'meta');

  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.kind === 'context') {
      rows.push({
        left: { lineNumber: line.oldLine, text: line.text, kind: 'context', noNewline: line.noNewline },
        right: { lineNumber: line.newLine, text: line.text, kind: 'context', noNewline: line.noNewline },
      });
      i += 1;
      continue;
    }

    const dels: UnifiedDiffLine[] = [];
    const adds: UnifiedDiffLine[] = [];

    while (i < lines.length && lines[i]!.kind === 'del') {
      dels.push(lines[i]!);
      i += 1;
    }
    while (i < lines.length && lines[i]!.kind === 'add') {
      adds.push(lines[i]!);
      i += 1;
    }

    const count = Math.max(dels.length, adds.length);
    for (let k = 0; k < count; k += 1) {
      const d = dels[k];
      const a = adds[k];
      rows.push({
        left: d
          ? { lineNumber: d.oldLine, text: d.text, kind: 'del', noNewline: d.noNewline }
          : { lineNumber: null, text: '', kind: 'empty' },
        right: a
          ? { lineNumber: a.newLine, text: a.text, kind: 'add', noNewline: a.noNewline }
          : { lineNumber: null, text: '', kind: 'empty' },
      });
    }
  }

  return rows;
}
