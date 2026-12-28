import DOMPurify from 'dompurify';
import { Marked, type Tokens, type TokenizerAndRendererExtension } from 'marked';
import { highlightCode, isOverHighlightBudget, resolveLanguage } from './highlight';

/**
 * Markdown renderer of the conversation (assistant text, reasoning, completion results, artifacts).
 *
 * Safety model: raw HTML written by the model is never interpreted, it is shown as text; links are
 * limited to http(s)/mailto and carry `data-external` so the view opens them in the system browser;
 * images become links (no silent remote loads); the final HTML still goes through DOMPurify.
 *
 * Streaming: `streaming: true` closes an unterminated code fence so a partial message renders as
 * a code block instead of swallowing the rest of the message.
 */

export interface MarkdownLabels {
  copy: string;
  wrap: string;
  artifact: string;
  image: string;
}

export interface RenderOptions {
  streaming?: boolean;
  /** Citation URLs of the message; `[n]` in the text becomes a chip pointing at citations[n-1]. */
  citations?: string[];
  labels?: Partial<MarkdownLabels>;
  /** Show the "open as artifact" button on code blocks. */
  artifactButton?: boolean;
}

export interface RenderResult {
  html: string;
  /** Fence languages whose grammar is not loaded yet (call ensureLanguage, then re-render). */
  missingLanguages: string[];
}

const DEFAULT_LABELS: MarkdownLabels = { copy: 'Copy', wrap: 'Wrap lines', artifact: 'Open as artifact', image: 'Image' };

// Lucide icon paths (ISC licence), inlined because the renderer produces HTML strings.
const svg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON_COPY = svg('<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>');
const ICON_WRAP = svg('<path d="M3 6h18"/><path d="M3 12h15a3 3 0 1 1 0 6h-4"/><path d="m16 16-2 2 2 2"/><path d="M3 18h7"/>');
const ICON_ARTIFACT = svg('<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/>');

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

/** http(s) and mailto only; everything else (javascript:, data:, file:, relative) is refused. */
export function safeExternalUrl(href: string | undefined | null): string | undefined {
  if (!href) return undefined;
  const trimmed = href.trim();
  if (/^mailto:/i.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Appends a closing fence when the text ends inside an open ``` / ~~~ block. */
export function closeOpenFences(text: string): string {
  let open: { char: string; length: number } | undefined;
  for (const line of text.split('\n')) {
    const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (!match) continue;
    const fence = match[1]!;
    if (!open) {
      if (fence[0] === '`' && match[2]!.includes('`')) continue;
      open = { char: fence[0]!, length: fence.length };
    } else if (fence[0] === open.char && fence.length >= open.length && !match[2]!.trim()) {
      open = undefined;
    }
  }
  if (!open) return text;
  return `${text}${text.endsWith('\n') ? '' : '\n'}${open.char.repeat(open.length)}`;
}

// Per-render context (parsing is synchronous, so a module-level slot is safe).
interface Context {
  citations: string[];
  labels: MarkdownLabels;
  artifactButton: boolean;
  missing: Set<string>;
  codeIndex: number;
}
let ctx: Context = { citations: [], labels: DEFAULT_LABELS, artifactButton: false, missing: new Set(), codeIndex: 0 };

const citationExtension: TokenizerAndRendererExtension = {
  name: 'citation',
  level: 'inline',
  start(src) {
    const index = src.search(/\[\d{1,3}\]/);
    return index < 0 ? undefined : index;
  },
  tokenizer(src) {
    const match = /^\[(\d{1,3})\](?![(:[])/.exec(src);
    if (!match) return undefined;
    return { type: 'citation', raw: match[0], n: Number(match[1]) };
  },
  renderer(token) {
    const n = (token as unknown as { n: number }).n;
    const url = safeExternalUrl(ctx.citations[n - 1]);
    if (!url) return escapeHtml(token.raw);
    return `<a class="pc-cite" href="${escapeHtml(url)}" data-external="1" rel="noopener noreferrer" data-cite="${n}" aria-label="${escapeHtml(`[${n}] ${hostOf(url)}`)}">${n}</a>`;
  },
};

/** Math is left as text: `$…$`, `$$…$$`, `\(…\)`, `\[…\]` are protected from emphasis parsing. */
const mathExtension: TokenizerAndRendererExtension = {
  name: 'math',
  level: 'inline',
  start(src) {
    const index = src.search(/\$|\\\(|\\\[/);
    return index < 0 ? undefined : index;
  },
  tokenizer(src) {
    const match =
      /^\$\$([\s\S]+?)\$\$/.exec(src) || /^\\\[([\s\S]+?)\\\]/.exec(src) || /^\\\(([\s\S]+?)\\\)/.exec(src) || /^\$(?=\S)([^$\n]*?\S)\$(?!\d)/.exec(src);
    if (!match) return undefined;
    return { type: 'math', raw: match[0], display: match[0].startsWith('$$') || match[0].startsWith('\\[') };
  },
  renderer(token) {
    const display = (token as unknown as { display: boolean }).display;
    return `<span class="pc-math${display ? ' pc-math-display' : ''}">${escapeHtml(token.raw)}</span>`;
  },
};

const marked = new Marked({
  gfm: true,
  breaks: false,
  extensions: [citationExtension, mathExtension],
  renderer: {
    html({ text }: Tokens.HTML | Tokens.Tag) {
      return escapeHtml(text);
    },
    code({ text, lang }: Tokens.Code) {
      const info = (lang || '').trim();
      const name = resolveLanguage(info);
      const label = info.split(/\s+/)[0] || 'text';
      let body = highlightCode(text, info);
      if (body === null) {
        if (name && !isOverHighlightBudget(text)) ctx.missing.add(name);
        body = escapeHtml(text);
      }
      const index = ctx.codeIndex++;
      const actions = [
        `<button type="button" class="pc-code-btn" data-code-action="wrap" title="${escapeHtml(ctx.labels.wrap)}" aria-label="${escapeHtml(ctx.labels.wrap)}" aria-pressed="false">${ICON_WRAP}</button>`,
        ctx.artifactButton
          ? `<button type="button" class="pc-code-btn" data-code-action="artifact" title="${escapeHtml(ctx.labels.artifact)}" aria-label="${escapeHtml(ctx.labels.artifact)}">${ICON_ARTIFACT}</button>`
          : '',
        `<button type="button" class="pc-code-btn" data-code-action="copy" title="${escapeHtml(ctx.labels.copy)}" aria-label="${escapeHtml(ctx.labels.copy)}">${ICON_COPY}</button>`,
      ].join('');
      return `<div class="pc-code" data-code-index="${index}" data-lang="${escapeHtml(label)}"><div class="pc-code-head"><span class="pc-code-lang">${escapeHtml(label)}</span><span class="pc-code-actions">${actions}</span></div><pre><code class="hljs${name ? ` language-${name}` : ''}">${body}</code></pre></div>`;
    },
    link({ href, title, tokens }: Tokens.Link) {
      const inner = this.parser.parseInline(tokens);
      const url = safeExternalUrl(href);
      if (!url) return inner;
      return `<a href="${escapeHtml(url)}" data-external="1" rel="noopener noreferrer" title="${escapeHtml(title || url)}">${inner}</a>`;
    },
    image({ href, text }: Tokens.Image) {
      const url = safeExternalUrl(href);
      const label = text || ctx.labels.image;
      if (!url) return escapeHtml(label);
      return `<a href="${escapeHtml(url)}" data-external="1" rel="noopener noreferrer" class="pc-md-image" title="${escapeHtml(url)}">${escapeHtml(label)}</a>`;
    },
  },
});

const PURIFY_CONFIG = {
  USE_PROFILES: { html: true, svg: true },
  FORBID_TAGS: [
    'style',
    'form',
    'textarea',
    'select',
    'iframe',
    'object',
    'embed',
    'img',
    'video',
    'audio',
    'source',
    'link',
    'meta',
    'base',
    'image',
    'feImage',
    'use',
    'foreignObject',
    'script',
    'animate',
    'set',
  ],
  FORBID_ATTR: ['style', 'srcset', 'action', 'formaction', 'xlink:href'],
  // DOMPurify's default pattern narrowed to http(s)/mailto; scheme-less values (e.g. type="checkbox") stay valid.
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
  ALLOW_DATA_ATTR: true,
};

export function renderMarkdownDetailed(text: string, options: RenderOptions = {}): RenderResult {
  ctx = {
    citations: options.citations || [],
    labels: { ...DEFAULT_LABELS, ...options.labels },
    artifactButton: Boolean(options.artifactButton),
    missing: new Set(),
    codeIndex: 0,
  };
  const source = options.streaming ? closeOpenFences(text) : text;
  const raw = marked.parse(source, { async: false });
  const html = DOMPurify.sanitize(raw, PURIFY_CONFIG);
  return { html, missingLanguages: [...ctx.missing] };
}

/** Sanitized HTML of `text`. */
export function renderMarkdown(text: string, options: RenderOptions = {}): string {
  return renderMarkdownDetailed(text, options).html;
}
