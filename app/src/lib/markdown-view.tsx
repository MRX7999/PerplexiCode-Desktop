import { memo, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { ensureLanguage } from './highlight';
import { hostOf, renderMarkdownDetailed } from './markdown';
import { markdownStrings } from './markdown-strings';
import { openExternal } from './shell';
import './markdown.css';

export interface CodeBlockInfo {
  code: string;
  language: string;
}

export interface MarkdownViewProps {
  text: string;
  /** true while the message streams: unclosed fences are closed for rendering. */
  streaming?: boolean;
  citations?: string[];
  className?: string;
  /** Shows the "open as artifact" button on code blocks. */
  onOpenArtifact?: (block: CodeBlockInfo) => void;
}

interface CitationPreview {
  n: number;
  url: string;
  left: number;
  top: number;
}

/** Copies text to the clipboard (with a legacy fallback); resolves false when both ways failed. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

/**
 * Renders Markdown produced by the model. Links and citation chips open in the system browser,
 * code blocks have copy / wrap / open-as-artifact buttons (event delegation, the HTML is a string).
 */
export const MarkdownView = memo(function MarkdownView({ text, streaming, citations, className, onOpenArtifact }: MarkdownViewProps) {
  const t = markdownStrings.useT();
  const ref = useRef<HTMLDivElement>(null);
  const wrapped = useRef(new Set<number>());
  const [grammarTick, setGrammarTick] = useState(0);
  const [preview, setPreview] = useState<CitationPreview>();

  const hasArtifact = Boolean(onOpenArtifact);
  // While streaming, React may skip intermediate chunks under load instead of re-parsing each one.
  const deferred = useDeferredValue(text);
  const source = streaming ? deferred : text;
  const result = useMemo(
    () => {
      // grammarTick: render again once a lazily loaded grammar is registered.
      void grammarTick;
      return renderMarkdownDetailed(source, {
        streaming,
        citations,
        artifactButton: hasArtifact,
        labels: { copy: t('copy'), wrap: t('wrap'), artifact: t('artifact'), image: t('image') },
      });
    },
    [source, streaming, citations, hasArtifact, t, grammarTick]
  );

  useEffect(() => {
    if (result.missingLanguages.length === 0) return;
    let alive = true;
    void Promise.all(result.missingLanguages.map((lang) => ensureLanguage(lang))).then((loaded) => {
      if (alive && loaded.some(Boolean)) setGrammarTick((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, [result.missingLanguages]);

  // Re-apply the wrap toggles after every render (the HTML is replaced while streaming).
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    for (const block of root.querySelectorAll<HTMLElement>('.pc-code')) {
      const on = wrapped.current.has(Number(block.dataset.codeIndex));
      block.classList.toggle('pc-code-wrap', on);
      block.querySelector('[data-code-action="wrap"]')?.setAttribute('aria-pressed', String(on));
    }
  }, [result.html]);

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const button = target.closest<HTMLButtonElement>('[data-code-action]');
    if (button) {
      event.preventDefault();
      const block = button.closest<HTMLElement>('.pc-code');
      if (!block) return;
      const code = block.querySelector('pre code')?.textContent ?? '';
      const action = button.dataset.codeAction;
      if (action === 'copy') {
        void copyText(code).then(() => {
          button.dataset.copied = 'true';
          button.title = t('copied');
          window.setTimeout(() => {
            delete button.dataset.copied;
            button.title = t('copy');
          }, 1400);
        });
      } else if (action === 'wrap') {
        const index = Number(block.dataset.codeIndex);
        if (wrapped.current.has(index)) wrapped.current.delete(index);
        else wrapped.current.add(index);
        const on = wrapped.current.has(index);
        block.classList.toggle('pc-code-wrap', on);
        button.setAttribute('aria-pressed', String(on));
      } else if (action === 'artifact') {
        onOpenArtifact?.({ code, language: block.dataset.lang || 'text' });
      }
      return;
    }
    const link = target.closest<HTMLAnchorElement>('a[href]');
    if (link) {
      event.preventDefault();
      if (link.dataset.external) void openExternal(link.href).catch(() => undefined);
    }
  };

  const showPreview = (target: EventTarget) => {
    const chip = (target as HTMLElement).closest<HTMLAnchorElement>('a.pc-cite');
    if (!chip) return;
    const rect = chip.getBoundingClientRect();
    setPreview({ n: Number(chip.dataset.cite), url: chip.href, left: rect.left, top: rect.bottom + 6 });
  };

  const hidePreview = (target: EventTarget) => {
    if ((target as HTMLElement).closest('a.pc-cite')) setPreview(undefined);
  };

  return (
    <>
      {/* Delegation only: the targets are native <button>/<a> elements, so Enter/Space already reach onClick. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events */}
      <div
        ref={ref}
        className={`pc-markdown${className ? ` ${className}` : ''}`}
        onClick={onClick}
        onAuxClick={(event) => {
          // Middle-click must never navigate the webview.
          if ((event.target as HTMLElement).closest('a[href]')) event.preventDefault();
        }}
        onMouseOver={(event) => showPreview(event.target)}
        onMouseOut={(event) => hidePreview(event.target)}
        onFocus={(event) => showPreview(event.target)}
        onBlur={(event) => hidePreview(event.target)}
        dangerouslySetInnerHTML={{ __html: result.html }}
      />
      {preview &&
        createPortal(
          <div
            role="tooltip"
            className="pc-glass-strong pointer-events-none fixed z-50 max-w-[360px] rounded-control px-3 py-2 text-xs"
            style={{ left: Math.min(preview.left, window.innerWidth - 370), top: preview.top }}
          >
            <div className="font-medium text-primary">
              {t('source', { n: preview.n })} · {hostOf(preview.url)}
            </div>
            <div className="mt-0.5 break-all text-secondary">{preview.url}</div>
            <div className="mt-1 text-muted">{t('openLink')}</div>
          </div>,
          document.body
        )}
    </>
  );
});
