import type { SessionKind } from '@pcd/protocol';
import { ArrowUp, Briefcase, Code2, Loader2, MessageSquare, Sparkles, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Kbd } from '@/components/ui';
import { hideQuickEntry, isTauri, showMain } from '@/lib/shell';
import { modelLabel, modesForKind, useCatalog } from '@/stores/catalog';
import { useSessions } from '@/stores/sessions';
import { useSettings } from '@/stores/settings';
import { toast } from '@/stores/toasts';
import { useUi } from '@/stores/ui';
import { quickEntryStrings } from './strings';

const TABS: Array<{ id: SessionKind; labelKey: 'tabChat' | 'tabCowork' | 'tabCode'; icon: typeof MessageSquare }> = [
  { id: 'chat', labelKey: 'tabChat', icon: MessageSquare },
  { id: 'cowork', labelKey: 'tabCowork', icon: Briefcase },
  { id: 'code', labelKey: 'tabCode', icon: Code2 },
];

export function QuickEntry() {
  const t = quickEntryStrings.useT();
  const models = useCatalog((s) => s.models);
  const modes = useCatalog((s) => s.modes);
  const catalogDefaultModel = useCatalog((s) => s.defaultModelId);
  const settings = useSettings((s) => s.settings);
  const folders = useUi((s) => s.folder);

  const [tab, setTab] = useState<SessionKind>('chat');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [chosenModel, setChosenModel] = useState<string | undefined>(undefined);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const defaultModelId = settings?.defaults.selection.baseModelId || catalogDefaultModel || models[0]?.id;
  const activeModelId = chosenModel || defaultModelId;
  const activeModelName = modelLabel(models, activeModelId);

  const kindModes = useMemo(() => modesForKind(modes, tab), [modes, tab]);
  const defaultModeSlug = settings?.defaults.modeByKind[tab] ?? kindModes[0]?.slug;
  const activeMode = useMemo(() => kindModes.find((m) => m.slug === defaultModeSlug) ?? kindModes[0], [kindModes, defaultModeSlug]);

  const activeFolder = tab === 'chat' ? undefined : folders[tab];

  // Focus input on mount and whenever the frameless quick-entry window regains focus
  useEffect(() => {
    inputRef.current?.focus();
    const onFocus = () => inputRef.current?.focus();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  const handleDismiss = useCallback(() => {
    void hideQuickEntry();
  }, []);

  // Global Escape handler inside the quick-entry window
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDismiss]);

  const handleSubmit = useCallback(async () => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    try {
      const snapshot = await useSessions.getState().create({
        kind: tab,
        cwd: activeFolder?.cwd,
        projectId: activeFolder?.projectId,
        mode: activeMode?.slug || defaultModeSlug || undefined,
        selection: activeModelId
          ? {
              baseModelId: activeModelId,
              thinking: settings?.defaults.selection.thinking ?? false,
              computeMode: settings?.defaults.selection.computeMode,
            }
          : undefined,
        permissionMode: settings?.defaults.permissionMode,
      });
      await useSessions.getState().send({ sessionId: snapshot.summary.id, text: trimmed });
      setText('');
      if (isTauri()) {
        await showMain(snapshot.summary.id);
        await hideQuickEntry();
      } else {
        useUi.getState().openSession(tab, snapshot.summary.id);
        window.location.hash = '';
      }
    } catch (error) {
      toast.error(error, t('sendFailed'));
    } finally {
      setSending(false);
    }
  }, [activeFolder?.cwd, activeFolder?.projectId, activeMode?.slug, activeModelId, defaultModeSlug, sending, settings, t, tab, text]);

  const handleInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void handleSubmit();
    }
  };

  const placeholder = tab === 'cowork' ? t('placeholderCowork') : tab === 'code' ? t('placeholderCode') : t('placeholderChat');

  return (
    <main data-testid="quick-entry" aria-label={t('title')} className="flex h-screen w-screen items-center justify-center bg-transparent p-2">
      <div className="pc-glass-strong flex h-full max-h-[168px] w-full max-w-[664px] flex-col justify-between overflow-hidden rounded-panel border border-glass-border-subtle px-3.5 py-2.5 shadow-[var(--pc-shadow-lg)]">
        {/* Top bar: Tab selector + Model / Mode chips + Dismiss */}
        <div className="flex items-center justify-between gap-2">
          <div role="tablist" aria-label={t('tabsAria')} className="inline-flex items-center gap-0.5 rounded-chip border border-matte bg-pill p-0.5">
            {TABS.map(({ id, labelKey, icon: Icon }) => {
              const selected = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  data-testid={`quick-tab-${id}`}
                  aria-selected={selected}
                  onClick={() => {
                    setTab(id);
                    inputRef.current?.focus();
                  }}
                  className={`inline-flex items-center gap-1 rounded-chip px-2 py-0.5 text-[11.5px] font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    selected ? 'bg-card text-primary shadow-xs' : 'text-secondary hover:text-primary'
                  }`}
                >
                  <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{t(labelKey)}</span>
                </button>
              );
            })}
          </div>

          <div className="flex min-w-0 items-center gap-1.5">
            {models.length > 0 ? (
              <label className="inline-flex items-center gap-1 rounded-chip border border-matte bg-pill px-2 py-0.5 text-[11px] text-secondary">
                <Sparkles className="h-3 w-3 shrink-0 text-accent" aria-hidden="true" />
                <select
                  aria-label={t('modelAria')}
                  data-testid="quick-model-select"
                  value={activeModelId ?? ''}
                  onChange={(e) => setChosenModel(e.target.value)}
                  className="max-w-[140px] cursor-pointer truncate bg-transparent text-[11px] font-medium text-primary outline-none"
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : activeModelName ? (
              <span className="inline-flex items-center gap-1 rounded-chip border border-matte bg-pill px-2 py-0.5 text-[11px] text-secondary">
                <Sparkles className="h-3 w-3 text-accent" aria-hidden="true" />
                <span>{activeModelName}</span>
              </span>
            ) : null}

            {activeMode && (
              <span
                data-testid="quick-mode-badge"
                className="hidden rounded-chip border border-matte bg-pill px-2 py-0.5 text-[11px] text-secondary sm:inline-flex"
              >
                {activeMode.name}
              </span>
            )}

            <button
              type="button"
              onClick={handleDismiss}
              aria-label={t('dismiss')}
              title={t('dismiss')}
              className="rounded-chip p-1 text-muted hover:bg-hover hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Hero prompt input */}
        <textarea
          ref={inputRef}
          data-testid="quick-entry-input"
          aria-label={t('inputAria')}
          rows={2}
          value={text}
          disabled={sending}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleInputKeyDown}
          placeholder={placeholder}
          className="my-1.5 w-full flex-1 resize-none bg-transparent text-[15px] leading-snug text-primary placeholder:text-muted outline-none focus:outline-none focus-visible:outline-none !outline-none"
        />

        {/* Footer: hints + send button */}
        <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
          <div className="flex min-w-0 items-center gap-3">
            {activeFolder?.cwd ? (
              <span className="max-w-[240px] truncate font-mono text-[11px] text-secondary">{activeFolder.cwd}</span>
            ) : (
              <>
                <span className="inline-flex items-center gap-1">
                  <Kbd keys="Enter" />
                  <span>{t('hintSend')}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Kbd keys="Escape" />
                  <span>{t('hintDismiss')}</span>
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            data-testid="quick-entry-send"
            disabled={!text.trim() || sending}
            onClick={() => void handleSubmit()}
            aria-label={sending ? t('sending') : t('send')}
            className="inline-flex h-7 items-center gap-1.5 rounded-pill bg-accent px-3 text-xs font-medium text-white transition-opacity motion-reduce:transition-none hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {sending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{sending ? t('sending') : t('send')}</span>
          </button>
        </div>
      </div>
    </main>
  );
}
