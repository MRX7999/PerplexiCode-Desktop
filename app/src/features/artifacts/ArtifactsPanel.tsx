import { Check, Code2, Copy, Download, ExternalLink, Eye, FileCode2, Layers, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useWorkbenchStore } from '@/features/workbench/store';
import { rpc } from '@/lib/rpc';
import { revealInFolder, saveFile } from '@/lib/shell';
import { listMessages, useSessionSummary, useSessionView } from '@/stores/sessions';
import { toast } from '@/stores/toasts';
import { useUi } from '@/stores/ui';
import { CsvPreview } from './CsvPreview';
import { extractArtifacts, type ArtifactItem, type ArtifactKind } from './extract';
import { JsonPreview } from './JsonPreview';
import { MarkdownPreview } from './MarkdownPreview';
import { MermaidPreview } from './MermaidPreview';
import { buildHtmlSandboxDoc, buildSvgSandboxDoc } from './sandbox';
import { artifactsStrings } from './strings';

export interface ArtifactsPanelProps {
  sessionId?: string;
}

interface DisplayArtifact {
  id: string;
  title: string;
  kind: ArtifactKind | 'code';
  language: string;
  sourcePath?: string;
  versions: Array<{
    version: number;
    content: string;
    ts: number;
    sourcePath?: string;
    needsDiskRead?: boolean;
  }>;
}

function absoluteWorkspacePath(root: string, relative: string): string {
  const sep = root.includes('\\') ? '\\' : '/';
  const cleanRoot = root.replace(/[\\/]+$/, '');
  const cleanRel = relative.replace(/^[\\/]+/, '').replace(/\//g, sep);
  return cleanRel ? `${cleanRoot}${sep}${cleanRel}` : cleanRoot;
}

function defaultFilename(item: DisplayArtifact): string {
  if (item.sourcePath) {
    return item.sourcePath.split('/').pop() ?? 'artifact.txt';
  }
  const safeBase =
    item.title
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'artifact';
  const extMap: Record<string, string> = {
    html: 'html',
    svg: 'svg',
    mermaid: 'mmd',
    markdown: 'md',
    json: 'json',
    csv: 'csv',
  };
  const ext = extMap[item.kind] ?? (item.language || 'txt');
  return safeBase.endsWith(`.${ext}`) ? safeBase : `${safeBase}.${ext}`;
}

export function ArtifactsPanel({ sessionId }: ArtifactsPanelProps) {
  const t = artifactsStrings.useT();
  const summary = useSessionSummary(sessionId);
  const view = useSessionView(sessionId);
  const theme = useUi((s) => s.theme);
  const setRightPanelWidth = useUi((s) => s.setRightPanelWidth);

  const selectedArtifactId = useWorkbenchStore((s) => s.selectedArtifactId);
  const selectedArtifactVersion = useWorkbenchStore((s) => s.selectedArtifactVersion);
  const artifactViewMode = useWorkbenchStore((s) => s.artifactViewMode);
  const adHocArtifacts = useWorkbenchStore((s) => s.adHocArtifacts);
  const selectArtifact = useWorkbenchStore((s) => s.selectArtifact);
  const setArtifactViewMode = useWorkbenchStore((s) => s.setArtifactViewMode);
  const openFile = useWorkbenchStore((s) => s.openFile);

  const [diskCache, setDiskCache] = useState<Record<string, string>>({});
  const [diskLoading, setDiskLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  // Extract session artifacts from root + subtask messages
  const extracted = useMemo<ArtifactItem[]>(() => {
    if (!view) return [];
    const all = [...listMessages(view.messages)];
    for (const sub of Object.values(view.subtaskMessages)) {
      all.push(...listMessages(sub));
    }
    all.sort((a, b) => a.ts - b.ts);
    return extractArtifacts(all);
  }, [view]);

  const items = useMemo<DisplayArtifact[]>(() => {
    const merged: DisplayArtifact[] = extracted.map((a) => ({
      id: a.id,
      title: a.title,
      kind: a.kind,
      language: a.language,
      sourcePath: a.sourcePath,
      versions: a.versions,
    }));
    for (const adHoc of adHocArtifacts) {
      if (!merged.some((m) => m.id === adHoc.id)) {
        merged.push({
          id: adHoc.id,
          title: adHoc.title,
          kind: adHoc.kind,
          language: adHoc.language,
          versions: [{ version: 1, content: adHoc.content, ts: adHoc.ts }],
        });
      }
    }
    return merged;
  }, [extracted, adHocArtifacts]);

  const activeItem = useMemo<DisplayArtifact | null>(() => {
    if (items.length === 0) return null;
    if (selectedArtifactId) {
      const found = items.find((i) => i.id === selectedArtifactId);
      if (found) return found;
    }
    return items[items.length - 1] ?? null;
  }, [items, selectedArtifactId]);

  const activeVersion = useMemo(() => {
    if (!activeItem) return null;
    if (selectedArtifactVersion !== null) {
      const found = activeItem.versions.find((v) => v.version === selectedArtifactVersion);
      if (found) return found;
    }
    return activeItem.versions[activeItem.versions.length - 1] ?? null;
  }, [activeItem, selectedArtifactVersion]);

  const isLatestVersion = Boolean(activeItem && activeVersion) && activeVersion!.version === activeItem!.versions[activeItem!.versions.length - 1]!.version;

  // Read live file content from disk for file-backed artifacts (when latest version or needsDiskRead)
  useEffect(() => {
    const cwd = summary?.cwd;
    const sourcePath = activeVersion?.sourcePath ?? activeItem?.sourcePath;
    if (!cwd || !sourcePath || (!isLatestVersion && !activeVersion?.needsDiskRead)) return;

    let cancelled = false;
    setDiskLoading(true);
    void rpc
      .call('fs.read', { root: cwd, path: sourcePath })
      .then((res) => {
        if (!cancelled && !res.binary) {
          setDiskCache((prev) => ({ ...prev, [sourcePath]: res.content }));
        }
      })
      .catch(() => {
        /* keep tool snapshot fallback */
      })
      .finally(() => {
        if (!cancelled) setDiskLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [summary?.cwd, activeItem?.sourcePath, activeVersion?.sourcePath, activeVersion?.version, activeVersion?.needsDiskRead, isLatestVersion]);

  // Refresh disk cache when agent edits a file
  useEffect(() => {
    if (!sessionId || !summary?.cwd) return;
    const cwd = summary.cwd;
    return rpc.on('session.event', (payload) => {
      if (payload.sessionId !== sessionId || payload.event.type !== 'file_edit') return;
      const p = payload.event.path.replace(/\\/g, '/').replace(/^\.\//, '');
      void rpc
        .call('fs.read', { root: cwd, path: p })
        .then((res) => {
          if (!res.binary) {
            setDiskCache((prev) => ({ ...prev, [p]: res.content }));
          }
        })
        .catch(() => undefined);
    });
  }, [sessionId, summary?.cwd]);

  const resolvedContent = useMemo(() => {
    if (!activeVersion) return '';
    const sp = activeVersion.sourcePath ?? activeItem?.sourcePath;
    if (sp && (isLatestVersion || activeVersion.needsDiskRead) && diskCache[sp] !== undefined) {
      return diskCache[sp]!;
    }
    return activeVersion.content;
  }, [activeVersion, activeItem?.sourcePath, isLatestVersion, diskCache]);

  const sandboxDoc = useMemo(() => {
    if (!activeItem || artifactViewMode !== 'preview') return null;
    if (activeItem.kind === 'html') return buildHtmlSandboxDoc(resolvedContent, theme);
    if (activeItem.kind === 'svg') return buildSvgSandboxDoc(resolvedContent, theme);
    return null;
  }, [activeItem, artifactViewMode, resolvedContent, theme]);

  const handleCopy = () => {
    void navigator.clipboard?.writeText(resolvedContent).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    });
  };

  const handleDownload = async () => {
    if (!activeItem) return;
    const filename = defaultFilename(activeItem);
    try {
      const ok = await saveFile(filename, resolvedContent);
      if (ok) toast.success(t('downloaded', { filename }));
    } catch (err) {
      toast.error(err, t('downloadFailed'));
    }
  };

  const handleOpenInEditor = () => {
    if (!activeItem) return;
    if (activeItem.sourcePath) {
      openFile(activeItem.sourcePath, { root: summary?.cwd });
    } else {
      openFile(defaultFilename(activeItem), { virtualContent: resolvedContent });
    }
  };

  const handleReveal = () => {
    const cwd = summary?.cwd;
    const sourcePath = activeVersion?.sourcePath ?? activeItem?.sourcePath;
    if (cwd && sourcePath) void revealInFolder(absoluteWorkspacePath(cwd, sourcePath));
  };

  const canReveal = Boolean(summary?.cwd && (activeVersion?.sourcePath ?? activeItem?.sourcePath));

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = useUi.getState().rightPanelWidth;
    const onMove = (ev: PointerEvent) => {
      setRightPanelWidth(startWidth + (startX - ev.clientX));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <section
      data-testid="artifacts-panel"
      aria-label={t('panelTitle')}
      className="relative flex h-full w-full flex-col overflow-hidden border-l border-matte bg-canvas-elevated"
    >
      {/* Left-edge resize handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t('panelTitle')}
        onPointerDown={startResize}
        className="absolute inset-y-0 left-0 z-10 w-1 cursor-col-resize bg-transparent transition-colors motion-reduce:transition-none hover:bg-accent/50"
      />

      {/* Artifact selector bar */}
      {items.length > 0 && activeItem && activeVersion ? (
        <>
          <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-matte bg-header px-2 py-1.5">
            {items.map((item) => {
              const isSelected = item.id === activeItem.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectArtifact(item.id, null)}
                  title={item.title}
                  className={`flex max-w-[180px] shrink-0 items-center gap-1.5 rounded-chip px-2 py-1 text-xs transition-colors ${
                    isSelected ? 'border border-matte bg-card font-medium text-primary shadow-xs' : 'text-secondary hover:bg-hover hover:text-primary'
                  }`}
                >
                  <span className="truncate">{item.title}</span>
                  <span className="rounded bg-pill px-1 font-mono text-[10px] uppercase text-muted">{item.kind}</span>
                </button>
              );
            })}
          </div>

          {/* Controls bar: version selector, Preview/Code toggle, actions */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-matte px-2.5 py-1.5 text-xs">
            <div className="flex items-center gap-1.5">
              {/* Preview / Code toggle */}
              <div className="inline-flex rounded-chip border border-matte bg-code p-0.5">
                <button
                  type="button"
                  disabled={activeItem.kind === 'code'}
                  onClick={() => setArtifactViewMode('preview')}
                  aria-pressed={artifactViewMode === 'preview'}
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] disabled:opacity-40 ${
                    artifactViewMode === 'preview' ? 'bg-card font-medium text-primary shadow-xs' : 'text-secondary hover:text-primary'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  {t('preview')}
                </button>
                <button
                  type="button"
                  onClick={() => setArtifactViewMode('code')}
                  aria-pressed={artifactViewMode === 'code'}
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] ${
                    artifactViewMode === 'code' ? 'bg-card font-medium text-primary shadow-xs' : 'text-secondary hover:text-primary'
                  }`}
                >
                  <Code2 className="h-3 w-3" />
                  {t('code')}
                </button>
              </div>

              {/* Version picker */}
              {activeItem.versions.length > 1 && (
                <select
                  aria-label={t('artifactVersionAria')}
                  value={activeVersion.version}
                  onChange={(e) => selectArtifact(activeItem.id, Number(e.target.value))}
                  className="rounded-chip border border-matte bg-code px-1.5 py-0.5 font-mono text-[11px] text-primary focus:border-focus focus:outline-none"
                >
                  {activeItem.versions.map((v) => (
                    <option key={v.version} value={v.version}>
                      {t('versionLabel', { version: v.version })}
                    </option>
                  ))}
                </select>
              )}

              {(activeItem.kind === 'html' || activeItem.kind === 'svg') && artifactViewMode === 'preview' && (
                <span
                  className="inline-flex items-center gap-1 rounded-pill bg-success-soft px-2 py-0.5 text-[10px] font-medium text-success"
                  title={t('sandboxTooltip')}
                >
                  <ShieldCheck className="h-3 w-3" />
                  {t('sandboxBadge')}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleCopy}
                title={t('copy')}
                aria-label={t('copy')}
                className="rounded-chip p-1 text-secondary hover:bg-hover hover:text-primary"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => void handleDownload()}
                title={t('download')}
                aria-label={t('download')}
                className="rounded-chip p-1 text-secondary hover:bg-hover hover:text-primary"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
              {canReveal && (
                <button
                  type="button"
                  onClick={handleReveal}
                  title={t('revealInFinder')}
                  aria-label={t('revealInFinder')}
                  data-testid="artifact-reveal"
                  className="rounded-chip p-1 text-secondary hover:bg-hover hover:text-primary"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleOpenInEditor}
                title={t('openInEditor')}
                aria-label={t('openInEditor')}
                className="rounded-chip p-1 text-secondary hover:bg-hover hover:text-primary"
              >
                <FileCode2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Preview or Code body */}
          <div className="min-h-0 flex-1 overflow-hidden">
            {diskLoading && !resolvedContent ? (
              <div className="flex h-full items-center justify-center text-xs text-muted">{t('loadingDisk')}</div>
            ) : artifactViewMode === 'code' || activeItem.kind === 'code' ? (
              <div className="h-full overflow-auto bg-code p-4">
                <pre className="whitespace-pre-wrap break-words font-mono text-[12px] leading-relaxed text-primary">
                  <code>{resolvedContent}</code>
                </pre>
              </div>
            ) : sandboxDoc ? (
              <iframe
                data-testid="artifact-sandbox-frame"
                title={activeItem.title}
                sandbox={sandboxDoc.sandbox}
                srcDoc={sandboxDoc.srcDoc}
                referrerPolicy="no-referrer"
                className="h-full w-full border-0 bg-card"
              />
            ) : activeItem.kind === 'mermaid' ? (
              <MermaidPreview content={resolvedContent} />
            ) : activeItem.kind === 'markdown' ? (
              <MarkdownPreview content={resolvedContent} />
            ) : activeItem.kind === 'json' ? (
              <JsonPreview content={resolvedContent} />
            ) : activeItem.kind === 'csv' ? (
              <CsvPreview content={resolvedContent} delimiter={activeItem.language === 'tsv' ? '\t' : undefined} />
            ) : (
              <div className="p-4 text-xs text-muted">{t('codeOnlyNotice')}</div>
            )}
          </div>
        </>
      ) : (
        <div className="flex h-full flex-col items-center justify-center p-6 text-center text-secondary">
          <Layers className="mb-2 h-8 w-8 text-muted" aria-hidden="true" />
          <p className="text-sm font-medium text-primary">{t('emptyTitle')}</p>
          <p className="mt-1 max-w-[260px] text-xs text-muted">{t('emptyHint')}</p>
        </div>
      )}
    </section>
  );
}
