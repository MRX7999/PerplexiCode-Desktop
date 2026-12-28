import { AlertTriangle, Loader2 } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useUi } from '@/stores/ui';
import { artifactsStrings } from './strings';

interface MermaidPreviewProps {
  content: string;
}

export function MermaidPreview({ content }: MermaidPreviewProps) {
  const t = artifactsStrings.useT();
  const theme = useUi((s) => s.theme);
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    void import('mermaid')
      .then(async ({ default: mermaid }) => {
        if (cancelled) return;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: theme === 'light' ? 'default' : 'dark',
          fontFamily: 'var(--pc-font-sans)',
        });
        const id = `pcd-mmd-${reactId}-${Date.now()}`;
        const rendered = await mermaid.render(id, content);
        if (!cancelled) {
          setSvg(rendered.svg);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setSvg(null);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [content, theme, reactId]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-secondary">
        <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      </div>
    );
  }

  if (error || !svg) {
    return (
      <div className="p-4">
        <div className="rounded-control border border-matte bg-danger-soft p-3 text-xs text-danger">
          <div className="mb-1 flex items-center gap-1.5 font-medium">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>{t('mermaidError')}</span>
          </div>
          {error && <pre className="whitespace-pre-wrap font-mono text-[11px]">{error}</pre>}
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex h-full w-full items-center justify-center overflow-auto bg-card p-4 [&_svg]:max-w-full [&_svg]:h-auto"
      // Mermaid is initialized with securityLevel: 'strict', which produces sanitized SVG
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
