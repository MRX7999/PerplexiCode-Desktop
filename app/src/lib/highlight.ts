import hljs from 'highlight.js/lib/core';
import type { LanguageFn } from 'highlight.js';

/**
 * Syntax highlighting for Markdown code blocks with lazy language loading.
 *
 * `highlightCode` is synchronous: it highlights with a language that is already registered and
 * returns null otherwise. `ensureLanguage` loads the grammar (a separate Vite chunk per language)
 * so the caller can re-render once it resolves.
 */

type Loader = () => Promise<{ default: LanguageFn }>;

const LOADERS: Record<string, Loader> = {
  bash: () => import('highlight.js/lib/languages/bash'),
  c: () => import('highlight.js/lib/languages/c'),
  cpp: () => import('highlight.js/lib/languages/cpp'),
  csharp: () => import('highlight.js/lib/languages/csharp'),
  css: () => import('highlight.js/lib/languages/css'),
  diff: () => import('highlight.js/lib/languages/diff'),
  dockerfile: () => import('highlight.js/lib/languages/dockerfile'),
  go: () => import('highlight.js/lib/languages/go'),
  graphql: () => import('highlight.js/lib/languages/graphql'),
  ini: () => import('highlight.js/lib/languages/ini'),
  java: () => import('highlight.js/lib/languages/java'),
  javascript: () => import('highlight.js/lib/languages/javascript'),
  json: () => import('highlight.js/lib/languages/json'),
  kotlin: () => import('highlight.js/lib/languages/kotlin'),
  lua: () => import('highlight.js/lib/languages/lua'),
  makefile: () => import('highlight.js/lib/languages/makefile'),
  markdown: () => import('highlight.js/lib/languages/markdown'),
  nginx: () => import('highlight.js/lib/languages/nginx'),
  objectivec: () => import('highlight.js/lib/languages/objectivec'),
  perl: () => import('highlight.js/lib/languages/perl'),
  php: () => import('highlight.js/lib/languages/php'),
  plaintext: () => import('highlight.js/lib/languages/plaintext'),
  powershell: () => import('highlight.js/lib/languages/powershell'),
  python: () => import('highlight.js/lib/languages/python'),
  r: () => import('highlight.js/lib/languages/r'),
  ruby: () => import('highlight.js/lib/languages/ruby'),
  rust: () => import('highlight.js/lib/languages/rust'),
  scala: () => import('highlight.js/lib/languages/scala'),
  scss: () => import('highlight.js/lib/languages/scss'),
  shell: () => import('highlight.js/lib/languages/shell'),
  sql: () => import('highlight.js/lib/languages/sql'),
  swift: () => import('highlight.js/lib/languages/swift'),
  typescript: () => import('highlight.js/lib/languages/typescript'),
  xml: () => import('highlight.js/lib/languages/xml'),
  yaml: () => import('highlight.js/lib/languages/yaml'),
  x86asm: () => import('highlight.js/lib/languages/x86asm'),
  armasm: () => import('highlight.js/lib/languages/armasm'),
  haskell: () => import('highlight.js/lib/languages/haskell'),
  elixir: () => import('highlight.js/lib/languages/elixir'),
  dart: () => import('highlight.js/lib/languages/dart'),
  protobuf: () => import('highlight.js/lib/languages/protobuf'),
};

const ALIASES: Record<string, string> = {
  sh: 'bash',
  zsh: 'bash',
  console: 'shell',
  shellsession: 'shell',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  mts: 'typescript',
  py: 'python',
  rb: 'ruby',
  rs: 'rust',
  kt: 'kotlin',
  kts: 'kotlin',
  cs: 'csharp',
  'c#': 'csharp',
  'c++': 'cpp',
  cc: 'cpp',
  hpp: 'cpp',
  h: 'c',
  objc: 'objectivec',
  yml: 'yaml',
  toml: 'ini',
  html: 'xml',
  svg: 'xml',
  vue: 'xml',
  md: 'markdown',
  ps1: 'powershell',
  pwsh: 'powershell',
  docker: 'dockerfile',
  make: 'makefile',
  golang: 'go',
  text: 'plaintext',
  txt: 'plaintext',
  plain: 'plaintext',
  asm: 'x86asm',
  proto: 'protobuf',
  patch: 'diff',
  gql: 'graphql',
  jsonc: 'json',
  json5: 'json',
  hs: 'haskell',
  ex: 'elixir',
  exs: 'elixir',
};

const loading = new Map<string, Promise<boolean>>();

/** Canonical grammar name for a fence info string, or undefined when no grammar exists. */
export function resolveLanguage(lang: string | undefined): string | undefined {
  if (!lang) return undefined;
  const key = lang.trim().toLowerCase().split(/[\s{]/)[0] ?? '';
  const name = ALIASES[key] || key;
  return LOADERS[name] ? name : undefined;
}

export function isLanguageLoaded(lang: string | undefined): boolean {
  const name = resolveLanguage(lang);
  return Boolean(name && hljs.getLanguage(name));
}

/** Loads the grammar of `lang`; resolves false when the language is unknown or fails to load. */
export function ensureLanguage(lang: string | undefined): Promise<boolean> {
  const name = resolveLanguage(lang);
  if (!name) return Promise.resolve(false);
  if (hljs.getLanguage(name)) return Promise.resolve(true);
  let pending = loading.get(name);
  if (!pending) {
    const loader = LOADERS[name]!;
    pending = loader()
      .then((module) => {
        hljs.registerLanguage(name, module.default);
        return true;
      })
      .catch(() => false);
    loading.set(name, pending);
  }
  return pending;
}

/** Highlighted HTML (hljs spans, input escaped by hljs) or null when the grammar is not loaded yet. */
/** Larger blocks are shown as plain text: synchronous highlighting would block the UI thread. */
export const HIGHLIGHT_MAX_CHARS = 30_000;
export const HIGHLIGHT_MAX_LINES = 1_000;

export function isOverHighlightBudget(code: string): boolean {
  if (code.length > HIGHLIGHT_MAX_CHARS) return true;
  let lines = 1;
  for (let i = 0; i < code.length; i++) if (code.charCodeAt(i) === 10 && ++lines > HIGHLIGHT_MAX_LINES) return true;
  return false;
}

export function highlightCode(code: string, lang: string | undefined): string | null {
  if (isOverHighlightBudget(code)) return null;
  const name = resolveLanguage(lang);
  if (!name || !hljs.getLanguage(name)) return null;
  try {
    return hljs.highlight(code, { language: name, ignoreIllegals: true }).value;
  } catch {
    return null;
  }
}
