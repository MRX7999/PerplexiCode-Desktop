import type { TaskStatus, WorktreeResultCard } from '@pcd/protocol';
import { ArrowDown, CheckCheck, Download, FileJson, FileText, MessageSquare, MoreHorizontal } from 'lucide-react';
import { forwardRef, useCallback, useEffect, useMemo, useRef, useState, type HTMLAttributes } from 'react';
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso';
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, EmptyState, IconButton, Notice, Skeleton } from '@/components/ui';
import { rpc } from '@/lib/rpc';
import { saveFile } from '@/lib/shell';
import { copyText } from '@/lib/markdown-view';
import { useSettingsValue } from '@/stores/settings';
import { useMessageIds, useSessions, useSessionStatus, useSessionSummary, useSessionView } from '@/stores/sessions';
import { toast } from '@/stores/toasts';
import { approveAll, pendingApprovals } from './actions';
import { startActivity } from './activity';
import { ConversationScopeProvider, ListFactsProvider, type ListFacts } from './context';
import { MessageRow } from './MessageRow';
import { StatusBanner, TodoProgress } from './StatusParts';
import { strings } from './strings';
import { WorktreeCard } from './WorktreeCard';
import './conversation.css';

export interface ConversationViewProps {
  sessionId: string;
}

function liveStatusText(t: ReturnType<typeof strings.useT>, status: TaskStatus | undefined, streaming: boolean): string {
  if (!status) return '';
  if (status.state === 'waiting') return status.askKind === 'followup' ? t('liveQuestion') : t('liveWaiting');
  if (status.state === 'running') return streaming ? t('liveResponding') : t('liveWorking');
  if (status.state === 'completed') return t('liveCompleted');
  if (status.state === 'error') return t('liveError');
  if (status.state === 'aborted') return t('liveAborted');
  return '';
}

interface ListContext {
  sessionId: string;
  worktreeCard?: WorktreeResultCard;
}

const Scroller = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement> & { context?: ListContext }>(function Scroller(
  { context: _context, ...props },
  ref,
) {
  return <div {...props} ref={ref} className="pc-conv-scroller" />;
});

function ListHeader() {
  return <div className="h-12" />;
}

function ListFooter({ context }: { context?: ListContext }) {
  return (
    <div className="mx-auto w-full max-w-[var(--pc-content-max)] px-6 pb-6">
      {context?.worktreeCard && <WorktreeCard sessionId={context.sessionId} card={context.worktreeCard} />}
    </div>
  );
}

const LIST_COMPONENTS = { Scroller, Header: ListHeader, Footer: ListFooter };

export async function exportConversation(sessionId: string, format: 'markdown' | 'json'): Promise<void> {
  const t = strings.t;
  try {
    const { filename, content } = await rpc.call('sessions.export', { sessionId, format });
    if (await saveFile(filename, content)) toast.success(t('exported'));
  } catch (error) {
    toast.error(error, t('exportFailed'));
  }
}

async function copyConversation(sessionId: string): Promise<void> {
  const t = strings.t;
  try {
    const { content } = await rpc.call('sessions.export', { sessionId, format: 'markdown' });
    if (await copyText(content)) toast.success(t('copied'));
  } catch (error) {
    toast.error(error, t('exportFailed'));
  }
}

export function ConversationView({ sessionId }: ConversationViewProps) {
  const t = strings.useT();
  const summary = useSessionSummary(sessionId);
  const view = useSessionView(sessionId);
  const status = useSessionStatus(sessionId);
  const ids = useMessageIds(sessionId);
  const showReasoning = useSettingsValue((s) => s.ui.showReasoning) ?? true;
  const [loadError, setLoadError] = useState<unknown>();
  const virtuoso = useRef<VirtuosoHandle>(null);
  const atBottomRef = useRef(true);
  const [atBottom, setAtBottom] = useState(true);

  useEffect(() => {
    startActivity();
    setLoadError(undefined);
    useSessions
      .getState()
      .open(sessionId)
      .catch((error: unknown) => setLoadError(error));
  }, [sessionId]);

  // Message types never change once created, so filtering by type only depends on ids.
  const visibleIds = useMemo(() => {
    const byId = useSessions.getState().views[sessionId]?.messages.byId ?? {};
    return ids.filter((id) => {
      const message = byId[id];
      if (!message) return false;
      if (message.type === 'reasoning' && !showReasoning) return false;
      return true;
    });
  }, [ids, showReasoning, sessionId]);

  const state = status?.state;
  const facts = useMemo<ListFacts>(() => {
    const byId = useSessions.getState().views[sessionId]?.messages.byId ?? {};
    let lastUserId: string | undefined;
    let lastTextId: string | undefined;
    for (let i = ids.length - 1; i >= 0 && (!lastUserId || !lastTextId); i--) {
      const type = byId[ids[i]!]?.type;
      if (!lastUserId && type === 'user') lastUserId = ids[i];
      if (!lastTextId && type === 'text' && !lastUserId) lastTextId = ids[i];
    }
    return { lastUserId, lastTextId, lastId: ids[ids.length - 1], busy: state === 'running' || state === 'waiting', state };
  }, [ids, state, sessionId]);

  const scope = useMemo(() => ({ sessionId, kind: summary?.kind ?? 'chat', cwd: summary?.cwd, nested: false }), [sessionId, summary?.kind, summary?.cwd]);
  const pending = useMemo(() => pendingApprovals(view), [view]);
  const lastMessage = view && facts.lastId ? view.messages.byId[facts.lastId] : undefined;
  const streaming = Boolean(lastMessage?.partial);

  const jumpToLatest = useCallback(() => {
    virtuoso.current?.scrollToIndex({ index: 'LAST', align: 'end', behavior: 'smooth' });
  }, []);

  // Keep the bottom pinned while the last message grows (streaming) when the user is at the bottom.
  const onHeightChange = useCallback(() => {
    if (atBottomRef.current) virtuoso.current?.scrollToIndex({ index: 'LAST', align: 'end', behavior: 'auto' });
  }, []);

  const worktreeCard = status?.worktreeCard;
  const listContext = useMemo<ListContext>(() => ({ sessionId, worktreeCard }), [sessionId, worktreeCard]);

  if (!view) {
    if (loadError) {
      return (
        <div className="flex h-full items-center justify-center p-6">
          <Notice tone="danger" title={t('loadFailed')}>
            {loadError instanceof Error ? loadError.message : String(loadError)}
          </Notice>
        </div>
      );
    }
    return (
      <div className="mx-auto flex h-full w-full max-w-[var(--pc-content-max)] flex-col gap-4 px-6 py-8" aria-busy="true" aria-label={t('loading')}>
        <Skeleton className="ml-auto h-10 w-2/5" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-4 w-3/5" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return (
    <ConversationScopeProvider value={scope}>
      <ListFactsProvider value={facts}>
        <div className="pc-conversation relative flex h-full min-h-0 flex-col" data-testid="conversation-view">
          <div className="sr-only" aria-live="polite" aria-atomic="true" data-testid="live-status">
            {liveStatusText(t, status, streaming)}
          </div>
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 px-4 pt-2">
            <span className="w-8" />
            <div className="pointer-events-auto flex min-w-0 justify-center">
              <TodoProgress todos={view.todos} />
            </div>
            <div className="pointer-events-auto">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton label={t('conversationMenu')} icon={<MoreHorizontal size={16} />} data-testid="conversation-menu" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem icon={<FileText size={14} />} onSelect={() => void exportConversation(sessionId, 'markdown')}>
                    {t('exportMarkdown')}
                  </DropdownMenuItem>
                  <DropdownMenuItem icon={<FileJson size={14} />} onSelect={() => void exportConversation(sessionId, 'json')}>
                    {t('exportJson')}
                  </DropdownMenuItem>
                  <DropdownMenuItem icon={<Download size={14} />} onSelect={() => void copyConversation(sessionId)}>
                    {t('copyConversation')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <div className="relative flex min-h-0 flex-1 flex-col">
            {visibleIds.length === 0 ? (
              <div className="flex flex-1 items-center justify-center p-6">
                <EmptyState icon={<MessageSquare size={20} />} title={t('emptyTitle')} description={t('emptyDescription')} />
              </div>
            ) : (
              <Virtuoso<string, ListContext>
                ref={virtuoso}
                className="min-h-0 flex-1"
                data={visibleIds}
                computeItemKey={(_, id) => id}
                initialTopMostItemIndex={{ index: 'LAST', align: 'end' }}
                followOutput={(bottom) => (bottom ? 'smooth' : false)}
                atBottomThreshold={80}
                atBottomStateChange={(bottom) => {
                  atBottomRef.current = bottom;
                  setAtBottom(bottom);
                }}
                totalListHeightChanged={onHeightChange}
                increaseViewportBy={{ top: 600, bottom: 400 }}
                context={listContext}
                components={LIST_COMPONENTS}
                role="log"
                aria-label={t('conversationLabel')}
                itemContent={(_, id) => (
                  <div className="mx-auto w-full max-w-[var(--pc-content-max)] px-6 py-2">
                    <MessageRow id={id} />
                  </div>
                )}
              />
            )}

            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-2 px-6 pb-3">
              {pending.length > 1 && (
                <div className="pointer-events-auto">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<CheckCheck size={14} />}
                    onClick={() => void approveAll(sessionId, pending)}
                    data-testid="approve-all"
                    className="pc-glass shadow-[var(--pc-shadow-sm)]"
                  >
                    {t('approveAll', { n: pending.length })}
                  </Button>
                </div>
              )}
              {!atBottom && visibleIds.length > 0 && (
                <button
                  type="button"
                  data-testid="jump-latest"
                  onClick={jumpToLatest}
                  className="pc-glass pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-pill px-3 text-[12.5px] font-medium text-primary shadow-[var(--pc-shadow-sm)]"
                >
                  <ArrowDown size={14} />
                  {streaming ? t('jumpLatestStreaming') : t('jumpLatest')}
                </button>
              )}
            </div>
          </div>
          {status?.banner && (
            <div className="shrink-0 px-6 pb-2 pt-1">
              <div className="mx-auto w-full max-w-[var(--pc-content-max)]">
                <StatusBanner status={status} />
              </div>
            </div>
          )}
        </div>
      </ListFactsProvider>
    </ConversationScopeProvider>
  );
}
