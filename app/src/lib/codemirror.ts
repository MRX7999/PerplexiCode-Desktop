/**
 * CodeMirror 6 configuration for PerplexiCode Desktop.
 *
 * - Token-driven theme using CSS custom properties from `app/src/styles/tokens.css`,
 *   so dark and light themes switch instantaneously without rebuilding EditorView.
 * - On-demand dynamic language extension loader covering every installed `@codemirror/lang-*`
 *   package so language parsers are code-split into individual lazy chunks.
 */
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, foldGutter, foldKeymap, HighlightStyle, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { highlightSelectionMatches, openSearchPanel, search, searchKeymap } from '@codemirror/search';
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

/** Syntax highlight style mapped strictly to `--pc-tok-*` CSS variables. */
const pcdHighlightStyle = HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.controlKeyword, t.moduleKeyword, t.definitionKeyword], color: 'var(--pc-tok-keyword)' },
  { tag: [t.typeName, t.className, t.namespace, t.tagName, t.standard(t.typeName)], color: 'var(--pc-tok-type)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.labelName], color: 'var(--pc-tok-fn)' },
  { tag: [t.string, t.special(t.string), t.regexp, t.attributeValue], color: 'var(--pc-tok-string)' },
  { tag: [t.number, t.bool, t.null, t.atom, t.constant(t.name)], color: 'var(--pc-tok-number)' },
  { tag: [t.meta, t.processingInstruction, t.attributeName, t.macroName], color: 'var(--pc-tok-macro)' },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: 'var(--pc-tok-comment)' },
  { tag: [t.operator, t.punctuation, t.separator, t.bracket], color: 'var(--pc-tok-op)' },
  { tag: [t.variableName, t.propertyName], color: 'var(--pc-text-primary)' },
  { tag: t.heading, color: 'var(--pc-tok-fn)', fontWeight: '600' },
  { tag: t.link, color: 'var(--pc-link)', textDecoration: 'underline' },
  { tag: t.inserted, color: 'var(--pc-diff-add-fg)', backgroundColor: 'var(--pc-diff-add-bg)' },
  { tag: t.deleted, color: 'var(--pc-diff-del-fg)', backgroundColor: 'var(--pc-diff-del-bg)' },
  { tag: t.invalid, color: 'var(--pc-danger)' },
]);

/** Editor chrome theme using `--pc-*` CSS custom properties (works for both dark and light). */
export const pcdEditorTheme: Extension = [
  EditorView.theme({
    '&': {
      backgroundColor: 'var(--pc-matte-code)',
      color: 'var(--pc-text-primary)',
      fontFamily: 'var(--pc-font-mono)',
      fontSize: '13px',
      lineHeight: '1.55',
      height: '100%',
    },
    '.cm-scroller': {
      fontFamily: 'var(--pc-font-mono)',
      overflow: 'auto',
    },
    '.cm-content': {
      caretColor: 'var(--pc-accent)',
      padding: '8px 0',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: 'var(--pc-accent)',
      borderLeftWidth: '2px',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'var(--pc-accent-soft)',
    },
    '.cm-activeLine': {
      backgroundColor: 'var(--pc-matte-hover)',
    },
    '.cm-gutters': {
      backgroundColor: 'var(--pc-matte-code)',
      color: 'var(--pc-text-muted)',
      borderRight: '1px solid var(--pc-matte-border)',
      userSelect: 'none',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'var(--pc-matte-hover)',
      color: 'var(--pc-text-secondary)',
    },
    '.cm-lineNumbers .cm-gutterElement': {
      padding: '0 10px 0 12px',
      minWidth: '38px',
    },
    '.cm-foldGutter .cm-gutterElement': {
      padding: '0 4px',
      cursor: 'pointer',
    },
    '.cm-selectionMatch': {
      backgroundColor: 'var(--pc-warning-soft)',
      borderRadius: '2px',
    },
    '.cm-searchMatch': {
      backgroundColor: 'var(--pc-warning-soft)',
      outline: '1px solid var(--pc-warning)',
      borderRadius: '2px',
    },
    '.cm-searchMatch.cm-searchMatch-selected': {
      backgroundColor: 'var(--pc-accent-soft)',
      outline: '1px solid var(--pc-accent)',
    },
    '.cm-panels': {
      backgroundColor: 'var(--pc-matte-header)',
      color: 'var(--pc-text-primary)',
      borderColor: 'var(--pc-matte-border)',
    },
    '.cm-panels.cm-panels-top': {
      borderBottom: '1px solid var(--pc-matte-border)',
    },
    '.cm-panels.cm-panels-bottom': {
      borderTop: '1px solid var(--pc-matte-border)',
    },
    '.cm-search': {
      fontSize: '12px',
      fontFamily: 'var(--pc-font-sans)',
      padding: '6px 10px',
      display: 'flex',
      flexWrap: 'wrap',
      gap: '6px',
      alignItems: 'center',
    },
    '.cm-textfield': {
      backgroundColor: 'var(--pc-matte-card)',
      color: 'var(--pc-text-primary)',
      border: '1px solid var(--pc-matte-border)',
      borderRadius: '6px',
      padding: '3px 8px',
      outline: 'none',
    },
    '.cm-textfield:focus': {
      borderColor: 'var(--pc-focus)',
    },
    '.cm-button': {
      backgroundImage: 'none',
      backgroundColor: 'var(--pc-glass-pill)',
      color: 'var(--pc-text-primary)',
      border: '1px solid var(--pc-matte-border)',
      borderRadius: '6px',
      padding: '3px 8px',
      cursor: 'pointer',
    },
    '.cm-button:hover': {
      backgroundColor: 'var(--pc-glass-pill-hover)',
    },
    '&.cm-focused': {
      outline: 'none',
    },
  }),
  syntaxHighlighting(pcdHighlightStyle),
];

const languageCache = new Map<string, Promise<Extension>>();

/** Lazily loads the CodeMirror language extension matching a file path or language name. */
export function loadLanguageExtensionForPath(pathOrLang: string): Promise<Extension> {
  const lower = pathOrLang.toLowerCase();
  const base = lower.split('/').pop() ?? lower;
  const ext = base.includes('.') ? base.slice(base.lastIndexOf('.') + 1) : base;

  const cached = languageCache.get(ext);
  if (cached) return cached;

  let loader: Promise<Extension>;
  switch (ext) {
    case 'ts':
    case 'mts':
    case 'cts':
      loader = import('@codemirror/lang-javascript').then((m) => m.javascript({ typescript: true }));
      break;
    case 'tsx':
      loader = import('@codemirror/lang-javascript').then((m) => m.javascript({ typescript: true, jsx: true }));
      break;
    case 'jsx':
      loader = import('@codemirror/lang-javascript').then((m) => m.javascript({ jsx: true }));
      break;
    case 'js':
    case 'mjs':
    case 'cjs':
    case 'javascript':
      loader = import('@codemirror/lang-javascript').then((m) => m.javascript());
      break;
    case 'json':
    case 'jsonc':
      loader = import('@codemirror/lang-json').then((m) => m.json());
      break;
    case 'md':
    case 'markdown':
    case 'mdx':
      loader = import('@codemirror/lang-markdown').then((m) => m.markdown());
      break;
    case 'py':
    case 'pyw':
    case 'python':
      loader = import('@codemirror/lang-python').then((m) => m.python());
      break;
    case 'rs':
    case 'rust':
      loader = import('@codemirror/lang-rust').then((m) => m.rust());
      break;
    case 'html':
    case 'htm':
      loader = import('@codemirror/lang-html').then((m) => m.html());
      break;
    case 'css':
    case 'scss':
      loader = import('@codemirror/lang-css').then((m) => m.css());
      break;
    case 'yml':
    case 'yaml':
      loader = import('@codemirror/lang-yaml').then((m) => m.yaml());
      break;
    case 'go':
    case 'golang':
      loader = import('@codemirror/lang-go').then((m) => m.go());
      break;
    case 'c':
    case 'h':
    case 'cc':
    case 'cpp':
    case 'cxx':
    case 'hpp':
    case 'hh':
      loader = import('@codemirror/lang-cpp').then((m) => m.cpp());
      break;
    case 'java':
      loader = import('@codemirror/lang-java').then((m) => m.java());
      break;
    case 'sql':
      loader = import('@codemirror/lang-sql').then((m) => m.sql());
      break;
    case 'xml':
    case 'svg':
    case 'plist':
    case 'xhtml':
      loader = import('@codemirror/lang-xml').then((m) => m.xml());
      break;
    case 'php':
      loader = import('@codemirror/lang-php').then((m) => m.php());
      break;
    default:
      return Promise.resolve([]);
  }

  languageCache.set(ext, loader);
  return loader;
}

export interface CreateEditorExtensionsOptions {
  readOnly?: boolean;
  readOnlyCompartment?: Compartment;
  languageCompartment?: Compartment;
  initialLanguage?: Extension;
  onChange?: (content: string) => void;
  onSave?: () => void;
  onGoToLine?: () => void;
}

export function createEditorExtensions(opts: CreateEditorExtensionsOptions): Extension[] {
  const readOnlyExt = EditorState.readOnly.of(Boolean(opts.readOnly));
  const langExt = opts.initialLanguage ?? [];

  const customKeymap = keymap.of([
    {
      key: 'Mod-s',
      preventDefault: true,
      run: () => {
        opts.onSave?.();
        return true;
      },
    },
    {
      key: 'Mod-g',
      preventDefault: true,
      run: () => {
        opts.onGoToLine?.();
        return true;
      },
    },
  ]);

  const extensions: Extension[] = [
    pcdEditorTheme,
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightActiveLine(),
    history(),
    foldGutter(),
    drawSelection(),
    indentOnInput(),
    bracketMatching(),
    highlightSelectionMatches(),
    search({ top: true }),
    customKeymap,
    keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap, ...searchKeymap, ...foldKeymap]),
    opts.readOnlyCompartment ? opts.readOnlyCompartment.of(readOnlyExt) : readOnlyExt,
    opts.languageCompartment ? opts.languageCompartment.of(langExt) : langExt,
  ];

  if (opts.onChange) {
    const onChange = opts.onChange;
    extensions.push(
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          onChange(update.state.doc.toString());
        }
      }),
    );
  }

  return extensions;
}

/** Scrolls and moves cursor to 1-based line number in a CodeMirror EditorView. */
export function scrollToLine(view: EditorView, lineNumber: number): void {
  const clamped = Math.max(1, Math.min(lineNumber, view.state.doc.lines));
  const line = view.state.doc.line(clamped);
  view.dispatch({
    selection: { anchor: line.from },
    effects: EditorView.scrollIntoView(line.from, { y: 'center' }),
  });
  view.focus();
}

export { Compartment, EditorState, EditorView, openSearchPanel };
