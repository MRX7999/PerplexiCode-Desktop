import type { SessionSummary } from '@pcd/protocol';
import { AlertCircle, Archive, ArchiveRestore, Download, FileJson, MoreHorizontal, Pencil, Pin, PinOff, Sparkles, Trash2 } from 'lucide-react';
import { useCallback, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso';
import {
  Button,
  ConfirmDialog,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  Field,
  Input,
  Spinner,
  StatusDot,
} from '@/components/ui';
import { common } from '@/i18n/common';
import { rpc } from '@/lib/rpc';
import { saveFile } from '@/lib/shell';
import { needsAttention, toast, useSessionList, useSessions, useUi, type Tab } from '@/stores';
import { buildRows, type GroupKey, type SidebarRow } from './groups';
import { sidebarStrings } from './strings';

type T = ReturnType<typeof sidebarStrings.useT>;

async function exportSession(session: SessionSummary, format: 'markdown' | 'json', t: T): Promise<void> {
  try {
    const { filename, content } = await rpc.call('sessions.export', { sessionId: session.id, format });
    if (await saveFile(filename, content)) toast.success(t('exported', { name: filename }));
  } catch (error) {
    toast.error(error, t('exportFailed'));
  }
}

function configure(session: SessionSummary, patch: { pinned?: boolean; archived?: boolean; title?: string }, t: T): void {
  useSessions
    .getState()
    .configure({ sessionId: session.id, ...patch })
    .catch((error: unknown) => toast.error(error, t('actionFailed')));
}

type Dialogs = { kind: 'rename'; session: SessionSummary } | { kind: 'delete'; session: SessionSummary } | null;

interface MenuApi {
  Item: typeof ContextMenuItem | typeof DropdownMenuItem;
  Separator: typeof ContextMenuSeparator | typeof DropdownMenuSeparator;
}

function SessionMenuItems({ session, api, onDialog }: { session: SessionSummary; api: MenuApi; onDialog(d: Dialogs): void }) {
  const t = sidebarStrings.useT();
  const { Item, Separator } = api;
  return (
    <>
      <Item icon={<Pencil size={14} />} onSelect={() => onDialog({ kind: 'rename', session })}>
        {t('rename')}
      </Item>
      <Item
        icon={<Sparkles size={14} />}
        disabled={session.requestCount === 0}
        onSelect={() =>
          void rpc
            .call('sessions.autoTitle', { sessionId: session.id })
            // The new title arrives with session.updated.
            .catch((error: unknown) => toast.error(error, t('autoTitleFailed')))
        }
      >
        {t('autoTitle')}
      </Item>
      <Item icon={session.pinned ? <PinOff size={14} /> : <Pin size={14} />} onSelect={() => configure(session, { pinned: !session.pinned }, t)}>
        {session.pinned ? t('unpin') : t('pin')}
      </Item>
      <Item
        icon={session.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
        onSelect={() => configure(session, { archived: !session.archived }, t)}
      >
        {session.archived ? t('unarchive') : t('archive')}
      </Item>
      <Separator />
      <Item icon={<Download size={14} />} onSelect={() => void exportSession(session, 'markdown', t)}>
        {t('export')}
      </Item>
      <Item icon={<FileJson size={14} />} onSelect={() => void exportSession(session, 'json', t)}>
        {t('exportJson')}
      </Item>
      <Separator />
      <Item icon={<Trash2 size={14} />} destructive onSelect={() => onDialog({ kind: 'delete', session })}>
        {t('delete')}
      </Item>
    </>
  );
}

function Indicator({ session }: { session: SessionSummary }) {
  const t = sidebarStrings.useT();
  if (needsAttention(session)) return <StatusDot tone="warning" pulse label={t('needsApproval')} />;
  if (session.state === 'running') return <Spinner size={12} label={t('running')} className="text-accent" />;
  if (session.state === 'error') return <AlertCircle size={13} className="shrink-0 text-danger" aria-label={t('failed')} />;
  return null;
}

function SessionRow({
  session,
  active,
  focusable,
  index,
  onOpen,
  onDialog,
  onKeyDown,
}: {
  session: SessionSummary;
  active: boolean;
  focusable: boolean;
  index: number;
  onOpen(): void;
  onDialog(d: Dialogs): void;
  onKeyDown(e: KeyboardEvent<HTMLElement>, index: number): void;
}) {
  const t = sidebarStrings.useT();
  const [menuOpen, setMenuOpen] = useState(false);
  const title = session.title || t('newSession');
  return (
    <div role="presentation" className="group relative mx-1">
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <button
            type="button"
            aria-current={active ? 'page' : undefined}
            tabIndex={active || focusable ? 0 : -1}
            data-session-row={index}
            data-testid="session-row"
            data-session-id={session.id}
            onClick={onOpen}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={`flex h-8 w-full cursor-default items-center gap-2 rounded-control pl-2.5 text-left pr-2 text-[13px] group-hover:pr-8 group-focus-within:pr-8 outline-none transition-colors duration-[var(--pc-duration)] focus-visible:ring-2 focus-visible:ring-focus ${
              active ? 'bg-pill-active text-primary' : 'text-secondary hover:bg-pill hover:text-primary'
            }`}
          >
            <span className="min-w-0 flex-1 truncate" title={title}>
              {title}
            </span>
            <span className={`flex shrink-0 items-center ${menuOpen ? 'opacity-0' : 'group-hover:opacity-0'}`}>
              <Indicator session={session} />
            </span>
          </button>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <SessionMenuItems session={session} api={{ Item: ContextMenuItem, Separator: ContextMenuSeparator }} onDialog={onDialog} />
        </ContextMenuContent>
      </ContextMenu>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            tabIndex={-1}
            aria-label={`${t('moreActions')}: ${title}`}
            className={`absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-chip text-muted hover:bg-pill-hover hover:text-primary ${menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'}`}
          >
            <MoreHorizontal size={14} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <SessionMenuItems session={session} api={{ Item: DropdownMenuItem, Separator: DropdownMenuSeparator }} onDialog={onDialog} />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function RenameDialog({ session, onClose }: { session: SessionSummary; onClose(): void }) {
  const t = sidebarStrings.useT();
  const tc = common.useT();
  const [value, setValue] = useState(session.title);
  const submit = () => {
    const next = value.trim();
    if (next && next !== session.title) configure(session, { title: next }, t);
    onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('renameTitle')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tc('cancel')}
          </Button>
          <Button variant="primary" onClick={submit} disabled={!value.trim()} data-testid="rename-submit">
            {tc('save')}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label={t('nameLabel')}>
          <Input autoFocus value={value} onChange={(e) => setValue(e.target.value)} maxLength={200} data-testid="rename-input" />
        </Field>
      </form>
    </Dialog>
  );
}

const HEADER_KEYS: Record<GroupKey, Parameters<T>[0]> = {
  pinned: 'pinned',
  today: 'today',
  yesterday: 'yesterday',
  previous7: 'previous7',
  older: 'older',
  archived: 'archived',
};

export function SessionList({ tab, query, showArchived, footer }: { tab: Tab; query: string; showArchived: boolean; footer?: ReactNode }) {
  const t = sidebarStrings.useT();
  const tc = common.useT();
  const sessions = useSessionList(tab, showArchived);
  const projectFilter = useUi((s) => s.projectFilter);
  const activeId = useUi((s) => s.activeSession[tab]);
  const openSession = useUi((s) => s.openSession);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const virtuoso = useRef<VirtuosoHandle>(null);
  const container = useRef<HTMLDivElement>(null);

  // Day boundaries only need minute precision; recompute when the list changes.
  const rows = useMemo(() => buildRows(sessions, { query, projectId: projectFilter, now: Date.now() }), [sessions, query, projectFilter]);
  const sessionIndexes = useMemo(() => rows.flatMap((row, i) => (row.type === 'session' ? [i] : [])), [rows]);

  const focusRow = useCallback((rowIndex: number) => {
    virtuoso.current?.scrollIntoView({ index: rowIndex, behavior: 'auto' });
    requestAnimationFrame(() => container.current?.querySelector<HTMLElement>(`[data-session-row="${rowIndex}"]`)?.focus());
  }, []);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>, rowIndex: number) => {
      const pos = sessionIndexes.indexOf(rowIndex);
      const row = rows[rowIndex];
      let next: number | undefined;
      if (event.key === 'ArrowDown') next = sessionIndexes[Math.min(pos + 1, sessionIndexes.length - 1)];
      else if (event.key === 'ArrowUp') next = sessionIndexes[Math.max(pos - 1, 0)];
      else if (event.key === 'Home') next = sessionIndexes[0];
      else if (event.key === 'End') next = sessionIndexes[sessionIndexes.length - 1];
      else if ((event.key === 'Enter' || event.key === ' ') && row?.type === 'session') {
        event.preventDefault();
        openSession(tab, row.session.id);
        return;
      } else if ((event.key === 'F2' || (event.key === 'Enter' && event.altKey)) && row?.type === 'session') {
        setDialog({ kind: 'rename', session: row.session });
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && row?.type === 'session') {
        event.preventDefault();
        setDialog({ kind: 'delete', session: row.session });
        return;
      }
      if (next === undefined) return;
      event.preventDefault();
      focusRow(next);
    },
    [rows, sessionIndexes, focusRow, openSession, tab],
  );

  // The first row is focusable when nothing is active, so Tab can enter the list.
  const firstFocusable = activeId && sessions.some((s) => s.id === activeId) ? undefined : sessionIndexes[0];

  if (rows.length === 0) {
    const empty = query.trim()
      ? t('noMatches', { query: query.trim() })
      : tab === 'chat'
        ? t('emptyChat')
        : tab === 'cowork'
          ? t('emptyCowork')
          : t('emptyCode');
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <EmptyState className="flex-1 px-4" title={empty} description={query.trim() ? undefined : t('emptyHint')} />
        {footer}
      </div>
    );
  }

  return (
    <div ref={container} className="flex min-h-0 flex-1 flex-col" role="region" aria-label={t('sessions')} data-testid="session-list">
      <Virtuoso<SidebarRow>
        ref={virtuoso}
        className="min-h-0 flex-1"
        data={rows}
        increaseViewportBy={240}
        computeItemKey={(_, row) => (row.type === 'header' ? `h:${row.key}` : row.session.id)}
        itemContent={(index, row) =>
          row.type === 'header' ? (
            <div
              role="heading"
              aria-level={3}
              className={`px-3.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted ${index === 0 ? 'pt-1' : 'pt-3.5'}`}
            >
              {t(HEADER_KEYS[row.key])}
            </div>
          ) : (
            <SessionRow
              session={row.session}
              active={row.session.id === activeId}
              focusable={firstFocusable === index}
              index={index}
              onOpen={() => openSession(tab, row.session.id)}
              onDialog={setDialog}
              onKeyDown={onKeyDown}
            />
          )
        }
        components={{ Footer: () => <div className="h-2" /> }}
      />
      {footer}
      {dialog?.kind === 'rename' && <RenameDialog session={dialog.session} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setDialog(null)}
          title={t('deleteTitle', { title: dialog.session.title || t('newSession') })}
          description={t('deleteBody')}
          confirmLabel={t('delete')}
          cancelLabel={tc('cancel')}
          destructive
          onConfirm={async () => {
            const session = dialog.session;
            try {
              await useSessions.getState().remove(session.id);
              if (useUi.getState().activeSession[session.kind] === session.id) useUi.getState().openSession(session.kind, undefined);
            } catch (error) {
              toast.error(error, t('deleteFailed'));
            }
          }}
        />
      )}
    </div>
  );
}
