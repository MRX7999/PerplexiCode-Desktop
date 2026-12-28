import type { LibraryItem, McpServerSummary, ModelSelection, SessionKind, SessionSnapshot } from '@pcd/protocol';
import { clsx } from 'clsx';
import { ArrowUp, AtSign, Bot, FileText, Paperclip, Puzzle, Slash, Sparkles, Square, Undo2, Wand2, X } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type ClipboardEvent, type KeyboardEvent } from 'react';
import { Badge, ConfirmDialog, IconButton, Kbd, Spinner, Tooltip, usePlatform } from '@/components/ui';
import { compactNumber } from '@/features/conversation/format';
import { rpc } from '@/lib/rpc';
import { modesForKind, useCatalog } from '@/stores/catalog';
import { useSessions, useSessionStatus, useSessionSummary, useSessionView } from '@/stores/sessions';
import { useSettings, useSettingsValue } from '@/stores/settings';
import { toast } from '@/stores/toasts';
import { useUi } from '@/stores/ui';
import { filesToAttachments, isLargePaste, pastedTextAttachment, toWire, type DraftAttachment } from './attachments';
import { useComposerBridge } from './bridge';
import { ContextInspector, ContextMeter } from './ContextInspector';
import { draftKey, loadDraft, loadHistory, pushHistory, saveDraft } from './drafts';
import {
  ComputePicker,
  ModelPicker,
  ModePicker,
  PermissionPicker,
  WebToggle,
  WorktreeToggle,
  type ComposerConfig,
  type ConfigPatch,
  useOpenAiProvider,
} from './pickers';
import { buildSlashItems, matchSlash, parsePromptArgs, type SlashAction, type SlashItem } from './slash';
import { strings } from './strings';
import './composer.css';
import { SuggestPopup, type Suggestion } from './SuggestPopup';

export interface ComposerProps {
  sessionId?: string;
  kind: SessionKind;
  cwd?: string;
  projectId?: string;
  onSessionCreated?(snapshot: SessionSnapshot): void;
  autoFocus?: boolean;
  variant?: 'docked' | 'hero';
}

const MAX_HEIGHT = 320;
const FALLBACK_SELECTION: ModelSelection = { baseModelId: '', thinking: false };

type Popup = { kind: 'slash'; query: string } | { kind: 'mention'; query: string; start: number } | null;

/** Detects "/query" at the very start or "@query" before the caret. */
function popupAt(value: string, caret: number): Popup {
  const before = value.slice(0, caret);
  const slash = /^\/([^\s]*(?: [^\s]*)?)$/.exec(before);
  if (slash) return { kind: 'slash', query: slash[1]!.toLowerCase() };
  const mention = /(^|\s)@([^\s@]*)$/.exec(before);
  if (mention) return { kind: 'mention', query: mention[2]!, start: caret - mention[2]!.length - 1 };
  return null;
}

function useNewSessionConfig(kind: SessionKind): [ComposerConfig, (patch: ConfigPatch) => void] {
  const defaults = useSettings((s) => s.settings?.defaults);
  const modes = useCatalog((s) => s.modes);
  const defaultModelId = useCatalog((s) => s.defaultModelId);
  const initial = useCallback((): ComposerConfig => {
    const kindModes = modesForKind(modes, kind);
    const preferred = defaults?.modeByKind[kind];
    return {
      mode: preferred && kindModes.some((m) => m.slug === preferred) ? preferred : (kindModes[0]?.slug ?? preferred ?? ''),
      selection: defaults?.selection ?? { ...FALLBACK_SELECTION, baseModelId: defaultModelId ?? '' },
      permissionMode: defaults?.permissionMode ?? 'default',
      fullAuto: false,
      worktree: false,
    };
  }, [defaults, modes, kind, defaultModelId]);
  const [config, setConfig] = useState<ComposerConfig>(initial);
  const touched = useRef<Set<keyof ComposerConfig>>(new Set());
  // Follow the defaults (they arrive after bootstrap) for everything the user did not change.
  useEffect(() => {
    const base = initial();
    setConfig((current) => {
      const next = { ...current };
      for (const key of Object.keys(base) as Array<keyof ComposerConfig>) if (!touched.current.has(key)) (next as Record<string, unknown>)[key] = base[key];
      return next;
    });
  }, [initial]);
  const patch = useCallback((p: ConfigPatch) => {
    for (const key of Object.keys(p) as Array<keyof ComposerConfig>) touched.current.add(key);
    setConfig((current) => ({
      mode: p.mode ?? current.mode,
      selection: p.selection ? { ...current.selection, ...p.selection } : current.selection,
      permissionMode: p.permissionMode ?? current.permissionMode,
      fullAuto: p.fullAuto ?? current.fullAuto,
      worktree: p.worktree ?? current.worktree,
    }));
  }, []);
  return [config, patch];
}

export function Composer({ sessionId, kind, cwd, projectId, onSessionCreated, autoFocus, variant = 'docked' }: ComposerProps) {
  const t = strings.useT();
  const platform = usePlatform();
  const summary = useSessionSummary(sessionId);
  const view = useSessionView(sessionId);
  const status = useSessionStatus(sessionId);
  const sendOnEnter = useSettingsValue((s) => s.ui.sendOnEnter) ?? true;
  const allModes = useCatalog((s) => s.modes);
  const openAi = useOpenAiProvider();
  const [localConfig, patchLocal] = useNewSessionConfig(kind);
  const key = draftKey(sessionId, kind);
  const [text, setText] = useState(() => loadDraft(key));
  const [attachments, setAttachments] = useState<DraftAttachment[]>([]);
  const [sending, setSending] = useState(false);
  const [enhancing, setEnhancing] = useState(false);
  const [undoText, setUndoText] = useState<string | null>(null);
  const [popup, setPopup] = useState<Popup>(null);
  const [active, setActive] = useState(0);
  const [mentionResults, setMentionResults] = useState<string[]>([]);
  const [library, setLibrary] = useState<LibraryItem[]>([]);
  const [mcp, setMcp] = useState<McpServerSummary[]>([]);
  const [modelTick, setModelTick] = useState(0);
  const [contextOpen, setContextOpen] = useState(false);
  const [rewind, setRewind] = useState<{ seq: number; path: string } | null>(null);
  const [preset, setPreset] = useState<Extract<SlashAction, { type: 'preset' }> | null>(null);
  const [agent, setAgent] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [isRepo, setIsRepo] = useState(false);
  const [queued, setQueued] = useState(0);
  const historyIndex = useRef(-1);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const popupId = useId();

  const root = summary?.cwd ?? cwd;
  const config: ComposerConfig = summary
    ? { mode: summary.mode, selection: summary.selection, permissionMode: summary.permissionMode, fullAuto: summary.fullAuto, worktree: summary.worktree }
    : localConfig;
  const state = status?.state;
  const running = state === 'running';
  const waiting = state === 'waiting';
  const hasContent = text.trim().length > 0 || attachments.length > 0;
  const noMessages = !view || view.messages.ids.length === 0;

  // -- draft persistence ------------------------------------------------------------------------
  const keyRef = useRef(key);
  useEffect(() => {
    if (keyRef.current !== key) {
      keyRef.current = key;
      setText(loadDraft(key));
      setAttachments([]);
      setUndoText(null);
      setPreset(null);
      setAgent(null);
    }
  }, [key]);
  useEffect(() => {
    const id = window.setTimeout(() => saveDraft(key, text), 250);
    return () => window.clearTimeout(id);
  }, [key, text]);

  // -- auto grow ---------------------------------------------------------------------------------
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(MAX_HEIGHT, el.scrollHeight)}px`;
    el.style.overflowY = el.scrollHeight > MAX_HEIGHT ? 'auto' : 'hidden';
  }, [text, variant]);

  // -- focus requests, drafts from the shell, bridge -------------------------------------------
  const focus = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const focusTick = useUi((s) => s.focusComposerTick);
  useEffect(() => {
    if (focusTick) focus();
  }, [focusTick, focus]);
  useEffect(() => {
    if (autoFocus) focus();
  }, [autoFocus, focus, sessionId]);
  const draftTick = useUi((s) => s.draft?.tick);
  useEffect(() => {
    if (sessionId || !draftTick) return;
    const draft = useUi.getState().takeDraft(kind);
    if (!draft) return;
    setText(draft.text);
    if (draft.mode) patchLocal({ mode: draft.mode });
    if (draft.worktree !== undefined) patchLocal({ worktree: draft.worktree });
    requestAnimationFrame(focus);
  }, [draftTick, sessionId, kind, patchLocal, focus]);
  const request = useComposerBridge((s) => s.request);
  useEffect(() => {
    if (!request || (request.sessionId && request.sessionId !== sessionId)) return;
    if (request.mode === 'replace') setText(request.text);
    else {
      const el = textareaRef.current;
      const caret = el?.selectionStart ?? text.length;
      setText((current) => {
        const before = current.slice(0, caret);
        const pad = before && !/\s$/.test(before) ? ' ' : '';
        return `${before}${pad}${request.text}${current.slice(caret)}`;
      });
    }
    requestAnimationFrame(focus);
  }, [request?.tick]); // eslint-disable-line react-hooks/exhaustive-deps

  // -- queued indicator --------------------------------------------------------------------------
  useEffect(() => {
    if (!running) setQueued(0);
  }, [running]);

  // -- repository check for the worktree toggle -----------------------------------------------
  useEffect(() => {
    if (kind !== 'code' || !root || !noMessages) return;
    let alive = true;
    rpc
      .call('git.status', { root })
      .then((git) => alive && setIsRepo(git.isRepo))
      .catch(() => alive && setIsRepo(false));
    return () => {
      alive = false;
    };
  }, [kind, root, noMessages]);

  // -- slash sources -----------------------------------------------------------------------------
  const slashOpen = popup?.kind === 'slash';
  useEffect(() => {
    if (!slashOpen) return;
    let alive = true;
    rpc
      .call('library.list', { cwd: root })
      .then((r) => alive && setLibrary(r.items))
      .catch(() => undefined);
    rpc
      .call('mcp.list', { cwd: root })
      .then((r) => alive && setMcp(r.servers))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [slashOpen, root]);

  const slashItems = useMemo(
    () =>
      buildSlashItems({ hasSession: Boolean(sessionId), modes: modesForKind(allModes, kind), checkpoints: view?.checkpoints ?? [], library, mcp }).filter(
        (item) => (!item.needsSession || sessionId) && !(openAi && item.id === 'web'),
      ),
    [sessionId, allModes, kind, view?.checkpoints, library, mcp, openAi],
  );

  // -- mention search ----------------------------------------------------------------------------
  const mentionQuery = popup?.kind === 'mention' ? popup.query : null;
  useEffect(() => {
    if (mentionQuery === null || !root) return;
    let alive = true;
    const id = window.setTimeout(() => {
      rpc
        .call('fs.search', { root, query: mentionQuery, limit: 30 })
        .then((r) => alive && setMentionResults(r.paths))
        .catch(() => alive && setMentionResults([]));
    }, 110);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
  }, [mentionQuery, root]);

  const groupLabel = (group: SlashItem['group']) => t(`slashGroup_${group}`);
  const filteredSlash = useMemo(() => {
    if (popup?.kind !== 'slash') return [];
    const q = popup.query;
    return slashItems.filter((item) => item.command.toLowerCase().startsWith(q) || (q.length > 1 && item.command.toLowerCase().includes(q))).slice(0, 40);
  }, [popup, slashItems]);

  const suggestions: Suggestion[] = useMemo(() => {
    if (popup?.kind === 'slash')
      return filteredSlash.map((item) => ({
        id: item.id,
        label: `/${item.command}`,
        description: item.description,
        group: groupLabel(item.group),
        icon:
          item.group === 'skills' ? (
            <Puzzle size={13} />
          ) : item.group === 'agents' ? (
            <Bot size={13} />
          ) : item.group === 'presets' ? (
            <Sparkles size={13} />
          ) : (
            <Slash size={13} />
          ),
      }));
    if (popup?.kind === 'mention') return mentionResults.map((path) => ({ id: path, label: path, icon: <FileText size={13} /> }));
    return [];
  }, [popup, filteredSlash, mentionResults]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => setActive(0), [popup?.kind, popup?.query]);

  const refreshPopup = (value: string, caret: number) => setPopup(popupAt(value, caret));

  // -- configuration -------------------------------------------------------------------------------
  const applyConfig = useCallback(
    async (patch: ConfigPatch) => {
      if (!sessionId) {
        patchLocal(patch);
        return;
      }
      try {
        await useSessions.getState().configure({ sessionId, ...patch });
      } catch (error) {
        toast.error(error, t('configureFailed'));
      }
    },
    [sessionId, patchLocal, t],
  );

  const cycleWeb = () => {
    const value = config.selection.webSearch;
    void applyConfig({ selection: { webSearch: value === undefined ? true : value ? false : undefined } });
  };

  // -- slash actions -------------------------------------------------------------------------------
  const runSlash = async (action: SlashAction, rest: string, fromSubmit: boolean): Promise<void> => {
    const ui = useUi.getState();
    const clear = (keep = rest) => setText(keep);
    switch (action.type) {
      case 'mode':
        await applyConfig({ mode: action.slug });
        clear();
        return;
      case 'model':
        clear();
        setModelTick((n) => n + 1);
        return;
      case 'web':
        cycleWeb();
        clear();
        return;
      case 'compact':
        clear('');
        if (!sessionId) return;
        try {
          const result = await rpc.call('sessions.compact', { sessionId });
          toast.success(t('compactDone', { before: compactNumber(result.before), after: compactNumber(result.after) }));
        } catch (error) {
          toast.error(error, t('compactFailed'));
        }
        return;
      case 'context':
        clear('');
        setContextOpen(true);
        return;
      case 'clear':
        clear('');
        saveDraft(draftKey(undefined, kind), rest);
        ui.newSession(kind);
        if (rest) ui.setDraft(kind, rest);
        return;
      case 'rewind':
        clear('');
        setRewind({ seq: action.seq, path: action.path });
        return;
      case 'page':
        clear('');
        if (action.page === 'settings') ui.openSettings();
        else if (action.page === 'library') ui.openLibrary();
        else ui.openConnectors();
        return;
      case 'preset':
        setPreset(action);
        setAgent(null);
        if (action.mode) patchLocal({ mode: action.mode });
        if (action.model) patchLocal({ selection: { baseModelId: action.model } });
        clear();
        return;
      case 'agent':
        setAgent(action.name);
        setPreset(null);
        clear();
        return;
      case 'skill':
        setText(`${t('useSkill', { name: action.name })} ${rest}`.trimEnd() + ' ');
        return;
      case 'mcp': {
        const missing = action.args.filter((a) => a.required).map((a) => a.name);
        const parsed = parsePromptArgs(rest, action.args);
        if (!fromSubmit && missing.some((name) => !(name in parsed))) {
          toast.info(t('mcpArgsNeeded', { args: missing.map((a) => `${a}=…`).join(' ') }));
          return;
        }
        try {
          const result = await rpc.call('mcp.getPrompt', { name: action.server, prompt: action.prompt, args: parsed, cwd: root });
          setText(result.text);
          requestAnimationFrame(focus);
        } catch (error) {
          toast.error(error, t('mcpPromptFailed'));
        }
        return;
      }
    }
  };

  const pick = (index: number) => {
    if (popup?.kind === 'slash') {
      const item = filteredSlash[index];
      if (!item) return;
      setPopup(null);
      if (item.action.type === 'mcp' && item.action.args.some((a) => a.required)) {
        setText(`/${item.command} `);
        void runSlash(item.action, '', false);
        requestAnimationFrame(focus);
        return;
      }
      void runSlash(item.action, '', false);
      requestAnimationFrame(focus);
    } else if (popup?.kind === 'mention') {
      const path = mentionResults[index];
      if (!path) return;
      const el = textareaRef.current;
      const caret = el?.selectionStart ?? text.length;
      const next = `${text.slice(0, popup.start)}@${path} ${text.slice(caret)}`;
      setText(next);
      setPopup(null);
      const pos = popup.start + path.length + 2;
      requestAnimationFrame(() => {
        el?.focus();
        el?.setSelectionRange(pos, pos);
      });
    }
  };

  // -- send ------------------------------------------------------------------------------------------
  const send = async () => {
    if (sending) return;
    const value = text.trim();
    const slash = matchSlash(value, slashItems);
    if (slash && attachments.length === 0) {
      setPopup(null);
      await runSlash(slash.item.action, slash.rest, true);
      return;
    }
    if (!value && attachments.length === 0) return;
    if (preset?.inputRequired && !value) {
      toast.info(t('presetNeedsInput', { title: preset.title }));
      return;
    }
    setSending(true);
    setPopup(null);
    const wire = attachments.length ? toWire(attachments) : undefined;
    try {
      if (sessionId) {
        const result = await useSessions.getState().send({ sessionId, text: value, attachments: wire });
        if (result.queued) setQueued((n) => n + 1);
      } else {
        const snapshot = await useSessions.getState().create({
          kind,
          cwd: kind === 'chat' ? cwd : (cwd ?? root),
          projectId,
          mode: config.mode || undefined,
          selection: config.selection.baseModelId ? config.selection : undefined,
          permissionMode: config.permissionMode,
          fullAuto: config.fullAuto,
          worktree: kind === 'code' && isRepo ? config.worktree : undefined,
          agent: preset?.name ?? agent ?? undefined,
        });
        await useSessions.getState().send({ sessionId: snapshot.summary.id, text: value, attachments: wire });
        saveDraft(key, '');
        if (onSessionCreated) onSessionCreated(snapshot);
        else useUi.getState().openSession(kind, snapshot.summary.id);
      }
      pushHistory(value);
      historyIndex.current = -1;
      setText('');
      setAttachments([]);
      setUndoText(null);
      setPreset(null);
      setAgent(null);
      saveDraft(key, '');
    } catch (error) {
      toast.error(error, t('sendFailed'));
    } finally {
      setSending(false);
    }
  };

  const stop = async () => {
    if (!sessionId) return;
    try {
      await useSessions.getState().abort(sessionId);
    } catch (error) {
      toast.error(error, t('stopFailed'));
    }
  };

  const enhance = async () => {
    const value = text.trim();
    if (!value || enhancing) return;
    setEnhancing(true);
    try {
      const result = await rpc.call('sessions.enhancePrompt', { text: value, sessionId });
      setUndoText(text);
      setText(result.text);
    } catch (error) {
      toast.error(error, t('enhanceFailed'));
    } finally {
      setEnhancing(false);
    }
  };

  // -- keyboard -------------------------------------------------------------------------------------
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // IME composition (Japanese, Chinese, ...): Enter confirms the candidate, never sends.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const mod = platform === 'darwin' ? event.metaKey : event.ctrlKey;
    if (popup && suggestions.length > 0) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        setActive((i) => (i + delta + suggestions.length) % suggestions.length);
        return;
      }
      if ((event.key === 'Enter' && !event.shiftKey && !mod) || event.key === 'Tab') {
        event.preventDefault();
        pick(active);
        return;
      }
    }
    if (popup && event.key === 'Escape') {
      event.preventDefault();
      setPopup(null);
      return;
    }
    if (event.key === 'Enter') {
      const wantsSend = mod || (sendOnEnter && !event.shiftKey && !event.altKey);
      if (wantsSend) {
        event.preventDefault();
        void send();
      }
      return;
    }
    if (event.key === 'Escape' && running && !text) {
      event.preventDefault();
      void stop();
      return;
    }
    const el = event.currentTarget;
    if (event.key === 'ArrowUp' && !event.shiftKey && el.selectionStart === 0 && el.selectionEnd === 0 && (!text || historyIndex.current >= 0)) {
      const history = loadHistory();
      const next = historyIndex.current + 1;
      if (next < history.length) {
        event.preventDefault();
        historyIndex.current = next;
        setText(history[next]!);
      }
    } else if (event.key === 'ArrowDown' && historyIndex.current >= 0 && el.selectionStart === el.value.length) {
      event.preventDefault();
      const next = historyIndex.current - 1;
      historyIndex.current = next;
      setText(next >= 0 ? loadHistory()[next]! : '');
    }
  };

  const onChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    setText(event.target.value);
    historyIndex.current = -1;
    if (undoText !== null) setUndoText(null);
    refreshPopup(event.target.value, event.target.selectionStart ?? event.target.value.length);
  };

  // -- attachments -----------------------------------------------------------------------------------
  const addFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      const { attachments: added, rejected } = await filesToAttachments(files);
      if (added.length) setAttachments((list) => [...list, ...added]);
      for (const r of rejected) toast.warning(t(r.reason === 'tooLarge' ? 'fileTooLarge' : 'fileUnsupported', { name: r.name }));
    },
    [t],
  );

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(event.clipboardData.files);
    if (files.length > 0) {
      event.preventDefault();
      void addFiles(files);
      return;
    }
    const pasted = event.clipboardData.getData('text/plain');
    if (pasted && isLargePaste(pasted)) {
      event.preventDefault();
      const n = attachments.filter((a) => a.kind === 'text' && a.name.startsWith(t('pastedName', { n: '' }).trim())).length + 1;
      setAttachments((list) => [...list, pastedTextAttachment(pasted, t('pastedName', { n }))]);
    }
  };

  // Drag and drop anywhere in the window (only the docked/hero composer that is mounted listens).
  useEffect(() => {
    let depth = 0;
    const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files');
    const enter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth += 1;
      setDragging(true);
    };
    const leave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const over = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      void addFiles(Array.from(event.dataTransfer?.files ?? []));
      focus();
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [addFiles, focus]);

  // -- render ----------------------------------------------------------------------------------------
  const placeholder = waiting
    ? status?.askKind === 'followup'
      ? t('placeholderAnswer')
      : t('placeholderWaiting')
    : running
      ? t('placeholderQueue')
      : sessionId
        ? t('placeholderReply')
        : t(`placeholderNew_${kind}`);
  const sendLabel = running ? t('queue') : t('send');
  const sendShortcut = sendOnEnter ? 'enter' : 'mod+enter';
  const context = view?.context;
  const showWorktree = kind === 'code' && noMessages && !sessionId;

  return (
    <div
      className={clsx('relative mx-auto w-full', variant === 'hero' ? 'max-w-[720px]' : 'max-w-[var(--pc-content-max)] px-6 pb-4')}
      data-testid="composer"
      data-variant={variant}
    >
      {(queued > 0 || (running && sessionId)) && (
        <div className="mb-1.5 flex items-center justify-center gap-2 text-[12px] text-muted" aria-live="polite">
          {queued > 0 ? (
            <Badge tone="info" icon={<Spinner size={11} label={t('queuedLabel')} />}>
              {t('queuedCount', { n: queued })}
            </Badge>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <Spinner size={11} label={t('working')} />
              {t('working')} · <Kbd keys="esc" /> {t('toStop')}
            </span>
          )}
        </div>
      )}
      <div
        className={clsx(
          'pc-glass pc-composer-card relative rounded-[22px] border border-glass-border transition-[box-shadow,border-color]',
          dragging && 'pc-composer-drop',
        )}
      >
        {popup && (suggestions.length > 0 || popup.kind === 'mention') && (
          <SuggestPopup
            id={popupId}
            items={suggestions}
            active={active}
            onPick={pick}
            onHover={setActive}
            label={popup.kind === 'slash' ? t('slashLabel') : t('mentionLabel')}
            empty={popup.kind === 'mention' ? (root ? t('mentionEmpty') : t('mentionNoFolder')) : undefined}
          />
        )}
        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-[22px] bg-[color-mix(in_srgb,var(--pc-canvas)_70%,transparent)] text-[13px] font-medium text-primary">
            <Paperclip size={15} className="mr-2" /> {t('dropFiles')}
          </div>
        )}
        {(preset || agent || attachments.length > 0 || undoText !== null) && (
          <div className="flex flex-wrap items-center gap-1.5 px-3 pt-2.5">
            {preset && (
              <Chip
                icon={<Sparkles size={12} />}
                label={t('presetChip', { title: preset.title })}
                onRemove={() => setPreset(null)}
                removeLabel={t('removePreset')}
              />
            )}
            {agent && <Chip icon={<Bot size={12} />} label={`@${agent}`} onRemove={() => setAgent(null)} removeLabel={t('removeAgent')} />}
            {attachments.map((a) =>
              a.kind === 'image' && a.dataUrl ? (
                <div key={a.id} className="group/att relative" data-testid="attachment-image">
                  <img src={a.dataUrl} alt={a.name} className="h-12 w-12 rounded-control border border-matte object-cover" />
                  <button
                    type="button"
                    aria-label={t('removeAttachment', { name: a.name })}
                    onClick={() => setAttachments((list) => list.filter((x) => x.id !== a.id))}
                    className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--pc-text-primary)] text-[var(--pc-canvas)] opacity-0 transition-opacity focus:opacity-100 group-hover/att:opacity-100"
                  >
                    <X size={10} />
                  </button>
                </div>
              ) : (
                <Chip
                  key={a.id}
                  testId="attachment-text"
                  icon={<FileText size={12} />}
                  label={a.name}
                  detail={a.text ? t('lines', { n: a.text.split('\n').length }) : undefined}
                  onRemove={() => setAttachments((list) => list.filter((x) => x.id !== a.id))}
                  removeLabel={t('removeAttachment', { name: a.name })}
                />
              ),
            )}
            {undoText !== null && (
              <button
                type="button"
                onClick={() => {
                  setText(undoText);
                  setUndoText(null);
                }}
                className="inline-flex h-6 items-center gap-1 rounded-pill bg-accent-soft px-2 text-[12px] text-accent"
                data-testid="enhance-undo"
              >
                <Undo2 size={12} /> {t('undoEnhance')}
              </button>
            )}
          </div>
        )}
        {attachments.some((a) => a.kind === 'image') && (
          <p className="px-3.5 pt-1.5 text-[11.5px] text-warning" data-testid="image-notice" role="note">
            {t('imageNotSent')}
          </p>
        )}
        <textarea
          ref={textareaRef}
          data-testid="composer-input"
          aria-label={t('inputLabel')}
          aria-autocomplete="list"
          aria-controls={popup ? popupId : undefined}
          aria-activedescendant={popup && suggestions.length > 0 ? `${popupId}-${active}` : undefined}
          aria-expanded={popup ? true : undefined}
          role={popup ? 'combobox' : undefined}
          rows={variant === 'hero' ? 2 : 1}
          value={text}
          placeholder={placeholder}
          onChange={onChange}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onSelect={(event) => popup && refreshPopup(event.currentTarget.value, event.currentTarget.selectionStart ?? 0)}
          onBlur={() => setPopup(null)}
          className={clsx(
            'block w-full resize-none bg-transparent px-4 focus:outline-none focus-visible:outline-none focus-visible:shadow-none text-[14.5px] leading-[1.55] text-primary outline-none placeholder:text-muted',
            variant === 'hero' ? 'min-h-[68px] pt-3.5' : 'min-h-[48px] pt-3',
          )}
        />
        <div className="flex items-end gap-1 px-2 pb-2 pt-1">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-0.5 gap-y-1">
            <IconButton label={t('attach')} icon={<Paperclip size={15} />} onClick={() => fileRef.current?.click()} data-testid="composer-attach" />
            <input
              ref={fileRef}
              type="file"
              multiple
              hidden
              onChange={(event) => {
                void addFiles(Array.from(event.target.files ?? []));
                event.target.value = '';
              }}
            />
            <IconButton
              label={t('mention')}
              icon={<AtSign size={15} />}
              disabled={!root}
              onClick={() => {
                const el = textareaRef.current;
                const caret = el?.selectionStart ?? text.length;
                const pad = caret > 0 && !/\s/.test(text[caret - 1] ?? '') ? ' ' : '';
                const next = `${text.slice(0, caret)}${pad}@${text.slice(caret)}`;
                setText(next);
                const pos = caret + pad.length + 1;
                setPopup({ kind: 'mention', query: '', start: pos - 1 });
                requestAnimationFrame(() => {
                  el?.focus();
                  el?.setSelectionRange(pos, pos);
                });
              }}
            />
            <ModePicker kind={kind} value={config.mode} onChange={(mode) => void applyConfig({ mode })} />
            <ModelPicker selection={config.selection} openTick={modelTick} onChange={(selection) => void applyConfig({ selection })} />
            <ComputePicker value={config.selection.computeMode} onChange={(computeMode) => void applyConfig({ selection: { computeMode } })} />
            <WebToggle value={config.selection.webSearch} onChange={(webSearch) => void applyConfig({ selection: { webSearch } })} />
            {kind !== 'chat' && <PermissionPicker value={config.permissionMode} fullAuto={config.fullAuto} onChange={(patch) => void applyConfig(patch)} />}
            {showWorktree && (
              <WorktreeToggle
                value={config.worktree && isRepo}
                disabled={!isRepo}
                reason={isRepo ? undefined : t('worktreeNotRepo')}
                onChange={(worktree) => void applyConfig({ worktree })}
              />
            )}
          </div>
          {context && context.maxChars > 0 && sessionId && <ContextMeter used={context.usedChars} max={context.maxChars} onOpen={() => setContextOpen(true)} />}
          <IconButton
            label={t('enhance')}
            icon={enhancing ? <Spinner size={14} label={t('enhancing')} /> : <Wand2 size={15} />}
            disabled={!text.trim() || enhancing}
            onClick={() => void enhance()}
            data-testid="composer-enhance"
          />
          {(running || waiting) && sessionId && (
            <IconButton
              label={t('stop')}
              shortcut="esc"
              icon={<Square size={13} fill="currentColor" />}
              variant="secondary"
              size="md"
              onClick={() => void stop()}
              data-testid="composer-stop"
              className="rounded-full"
            />
          )}
          {(!running || hasContent) && (
            <Tooltip content={sendLabel} shortcut={sendShortcut}>
              <button
                type="button"
                data-testid="composer-send"
                aria-label={sendLabel}
                disabled={!hasContent || sending}
                onClick={() => void send()}
                className="pc-opal inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full disabled:opacity-40"
              >
                {sending ? <Spinner size={14} label={t('sending')} /> : <ArrowUp size={16} strokeWidth={2.4} />}
              </button>
            </Tooltip>
          )}
        </div>
      </div>
      {variant === 'hero' && (
        <div className="mt-2 text-center text-[11.5px] text-muted">
          {sendOnEnter ? t('hintEnter') : t('hintModEnter', { key: platform === 'darwin' ? '⌘' : 'Ctrl' })}
        </div>
      )}
      {sessionId && <ContextInspector sessionId={sessionId} open={contextOpen} onOpenChange={setContextOpen} />}
      <ConfirmDialog
        open={rewind !== null}
        onOpenChange={(next) => !next && setRewind(null)}
        title={t('rewindTitle', { n: rewind?.seq ?? '' })}
        description={t('rewindDescription', { path: rewind?.path ?? '' })}
        confirmLabel={t('rewindConfirm')}
        destructive
        onConfirm={async () => {
          if (!sessionId || !rewind) return;
          try {
            await useSessions.getState().rewind(sessionId, rewind.seq);
            toast.success(t('rewindDone'));
          } catch (error) {
            toast.error(error, t('rewindFailed'));
            throw error;
          }
        }}
      />
    </div>
  );
}

function Chip({
  icon,
  label,
  detail,
  onRemove,
  removeLabel,
  testId,
}: {
  icon: React.ReactNode;
  label: string;
  detail?: string;
  onRemove(): void;
  removeLabel: string;
  testId?: string;
}) {
  return (
    <span
      data-testid={testId}
      className="inline-flex h-6 max-w-[260px] items-center gap-1.5 rounded-pill border border-glass-border-subtle bg-pill pl-2 pr-1 text-[12px] text-primary"
    >
      <span className="shrink-0 text-secondary">{icon}</span>
      <span className="truncate">{label}</span>
      {detail && <span className="shrink-0 text-muted">{detail}</span>}
      <button
        type="button"
        aria-label={removeLabel}
        onClick={onRemove}
        className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-muted hover:bg-pill-hover hover:text-primary"
      >
        <X size={11} />
      </button>
    </span>
  );
}
