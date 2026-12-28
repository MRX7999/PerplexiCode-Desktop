/**
 * Client-side artifact extraction and versioning from session UiMessages.
 *
 * Extracts:
 *  1. Fenced code blocks of previewable kinds: html, svg, mermaid, markdown, json, csv.
 *     Plain JavaScript/TypeScript is intentionally NOT extracted or executed.
 *  2. Files written/edited by the agent (write_to_file, apply_diff, edit_file, create_file)
 *     whose extension is previewable. These carry `sourcePath` so the panel can read the
 *     current content from disk via `fs.read`.
 *
 * Versioning: each later block or file edit with the same normalized title or path
 * becomes a new version (v1, v2, ...) of the same artifact.
 */
import type { UiMessage } from '@pcd/protocol';

export type ArtifactKind = 'html' | 'svg' | 'mermaid' | 'markdown' | 'json' | 'csv';

export interface ArtifactVersion {
  version: number;
  messageId: string;
  ts: number;
  content: string;
  /** Present when backed by a workspace file written by the agent. */
  sourcePath?: string;
  /** True when the version is from a diff/edit tool and needs fs.read for full content. */
  needsDiskRead?: boolean;
}

export interface ArtifactItem {
  id: string;
  title: string;
  kind: ArtifactKind;
  language: string;
  /** Workspace-relative path if this artifact comes from a file tool. */
  sourcePath?: string;
  versions: ArtifactVersion[];
  updatedAt: number;
}

const WRITE_TOOLS = new Set(['write_to_file', 'apply_diff', 'edit_file', 'create_file', 'replace_in_file', 'insert_content', 'write_file']);

const LANG_TO_KIND: Record<string, ArtifactKind> = {
  html: 'html',
  htm: 'html',
  svg: 'svg',
  mermaid: 'mermaid',
  mmd: 'mermaid',
  markdown: 'markdown',
  md: 'markdown',
  json: 'json',
  csv: 'csv',
  tsv: 'csv',
};

const DEFAULT_TITLE: Record<ArtifactKind, string> = {
  html: 'HTML Preview',
  svg: 'SVG Graphic',
  mermaid: 'Mermaid Diagram',
  markdown: 'Markdown Document',
  json: 'JSON Data',
  csv: 'CSV Table',
};

export function kindFromExtension(filePath: string): ArtifactKind | null {
  const base = filePath.split('/').pop() ?? filePath;
  const dot = base.lastIndexOf('.');
  if (dot === -1) return null;
  const ext = base.slice(dot + 1).toLowerCase();
  return LANG_TO_KIND[ext] ?? null;
}

export function kindFromFenceLang(lang: string): ArtifactKind | null {
  const normalized = lang.trim().toLowerCase();
  return LANG_TO_KIND[normalized] ?? null;
}

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '').trim();
}

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function extractTitleFromFenceInfo(infoRest: string, kind: ArtifactKind, content: string): string {
  const trimmed = infoRest.trim();
  if (trimmed) {
    // Support title="My Title", title='My Title', filename=foo.html, or bare token
    const quoted = /(?:title|name|file|filename)\s*=\s*(?:"([^"]+)"|'([^']+)'|(\S+))/i.exec(trimmed);
    if (quoted) {
      return (quoted[1] ?? quoted[2] ?? quoted[3] ?? '').trim() || DEFAULT_TITLE[kind];
    }
    const bare = trimmed.split(/\s+/)[0];
    if (bare && !bare.includes('=')) {
      return bare.replace(/^["']|["']$/g, '');
    }
  }

  // Content-based heuristic for HTML <title> or Markdown # Heading
  if (kind === 'html') {
    const m = /<title[^>]*>([^<]{1,80})<\/title>/i.exec(content);
    if (m?.[1]?.trim()) return m[1].trim();
  }
  if (kind === 'markdown') {
    const m = /^#\s+(.{1,80})$/m.exec(content);
    if (m?.[1]?.trim()) return m[1].trim();
  }

  return DEFAULT_TITLE[kind];
}

interface ParsedFence {
  lang: string;
  infoRest: string;
  content: string;
}

/**
 * Extracts top-level fenced code blocks (supports 3+ backticks or tildes).
 * Tolerant of nested shorter fences inside markdown artifacts.
 */
function parseFencedBlocks(markdown: string, allowEofClose = true): ParsedFence[] {
  const blocks: ParsedFence[] = [];
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');

  let openChar: '`' | '~' | null = null;
  let openLen = 0;
  let lang = '';
  let infoRest = '';
  let buf: string[] = [];

  for (const line of lines) {
    if (!openChar) {
      const m = /^[ \t]{0,3}(`{3,}|~{3,})([^\n]*)$/.exec(line);
      if (m) {
        const fence = m[1]!;
        const info = (m[2] ?? '').trim();
        const spaceIdx = info.search(/\s/);
        lang = spaceIdx === -1 ? info : info.slice(0, spaceIdx);
        infoRest = spaceIdx === -1 ? '' : info.slice(spaceIdx + 1);
        openChar = fence[0] as '`' | '~';
        openLen = fence.length;
        buf = [];
      }
      continue;
    }

    const closeRe = new RegExp(`^[ \\t]{0,3}${openChar}{${openLen},}[ \\t]*$`);
    if (closeRe.test(line)) {
      blocks.push({ lang, infoRest, content: buf.join('\n') });
      openChar = null;
      openLen = 0;
      lang = '';
      infoRest = '';
      buf = [];
      continue;
    }

    buf.push(line);
  }

  // CommonMark closes open fenced blocks at EOF; accept on finalized (non-partial) messages.
  if (openChar && allowEofClose && buf.length > 0) {
    blocks.push({ lang, infoRest, content: buf.join('\n') });
  }

  return blocks;
}

/**
 * Derives versioned artifacts from a session's messages.
 */
export function extractArtifacts(messages: readonly UiMessage[]): ArtifactItem[] {
  const byId = new Map<string, ArtifactItem>();
  const order: string[] = [];

  const upsert = (id: string, title: string, kind: ArtifactKind, language: string, versionData: Omit<ArtifactVersion, 'version'>, sourcePath?: string) => {
    const existing = byId.get(id);
    if (existing) {
      const prev = existing.versions[existing.versions.length - 1];
      // Avoid duplicating identical consecutive snapshot from the same message
      if (prev && prev.messageId === versionData.messageId && prev.content === versionData.content) {
        return;
      }
      existing.versions.push({
        ...versionData,
        version: existing.versions.length + 1,
      });
      existing.updatedAt = Math.max(existing.updatedAt, versionData.ts);
      if (sourcePath && !existing.sourcePath) existing.sourcePath = sourcePath;
    } else {
      const item: ArtifactItem = {
        id,
        title,
        kind,
        language,
        sourcePath,
        versions: [{ ...versionData, version: 1 }],
        updatedAt: versionData.ts,
      };
      byId.set(id, item);
      order.push(id);
    }
  };

  for (const msg of messages) {
    // Skip streaming partial messages until complete unless it's a tool card
    if (msg.type === 'text' || msg.type === 'completion') {
      if (!msg.text || msg.partial) continue;
      const blocks = parseFencedBlocks(msg.text);
      for (const block of blocks) {
        const kind = kindFromFenceLang(block.lang);
        if (!kind) continue;
        const trimmedContent = block.content.trim();
        if (!trimmedContent) continue;

        const title = extractTitleFromFenceInfo(block.infoRest, kind, trimmedContent);
        const id = `fence:${kind}:${normalizeKey(title)}`;
        upsert(id, title, kind, block.lang.toLowerCase(), {
          messageId: msg.id,
          ts: msg.ts,
          content: trimmedContent,
        });
      }
      continue;
    }

    if (msg.type === 'tool' && msg.tool) {
      const toolName = msg.tool.name.toLowerCase();
      if (!WRITE_TOOLS.has(toolName) || !msg.tool.path) continue;

      const normPath = normalizePath(msg.tool.path);
      const kind = kindFromExtension(normPath);
      if (!kind) continue;

      const ext = normPath.slice(normPath.lastIndexOf('.') + 1).toLowerCase();
      const id = `file:${normalizeKey(normPath)}`;
      const content = msg.tool.content ?? '';
      const needsDiskRead = !content || toolName === 'apply_diff' || toolName === 'edit_file' || toolName === 'replace_in_file';

      upsert(
        id,
        normPath,
        kind,
        ext,
        {
          messageId: msg.id,
          ts: msg.ts,
          content,
          sourcePath: normPath,
          needsDiskRead,
        },
        normPath,
      );
    }
  }

  return order.map((id) => byId.get(id)!);
}
