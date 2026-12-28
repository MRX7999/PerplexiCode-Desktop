import type {
  CheckpointSummary,
  ConfigureSessionParams,
  CreateSessionParams,
  RespondParams,
  RpcEvents,
  SendParams,
  SessionKind,
  SessionSnapshot,
  SessionSummary,
  SubtaskSummary,
  TaskStatus,
  TodoItem,
  UiMessage,
} from '@pcd/protocol';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { rpc } from '@/lib/rpc';

/**
 * Sessions: summaries for the sidebar plus a live view of every opened session.
 *
 * Messages are kept as `ids` (display order) + `byId`. A streaming update of an existing message
 * replaces only `byId[id]`, so the list (subscribed to `ids`) does not re-render; only the row
 * subscribed to that id does. Use the selector hooks at the bottom of this file.
 */

export interface MessageList {
  ids: string[];
  byId: Record<string, UiMessage>;
}

export interface SessionView {
  messages: MessageList;
  /** Subtask messages keyed by taskId. */
  subtaskMessages: Record<string, MessageList>;
  subtasks: SubtaskSummary[];
  todos: TodoItem[];
  status: TaskStatus;
  checkpoints: CheckpointSummary[];
  context?: { usedChars: number; maxChars: number };
}

interface SessionsState {
  summaries: Record<string, SessionSummary>;
  views: Record<string, SessionView>;
  /** Sessions whose snapshot is being loaded. */
  opening: Record<string, boolean>;

  receiveList(summaries: SessionSummary[]): void;
  receiveSnapshot(snapshot: SessionSnapshot): void;
  /** Applies one rpc event (exported for tests and the mock transport). */
  reduce<E extends SessionEventName>(event: E, data: RpcEvents[E]): void;

  open(sessionId: string): Promise<SessionView>;
  create(params: CreateSessionParams): Promise<SessionSnapshot>;
  send(params: SendParams): Promise<{ queued: boolean }>;
  respond(params: RespondParams): Promise<void>;
  abort(sessionId: string): Promise<void>;
  configure(params: ConfigureSessionParams): Promise<SessionSummary>;
  remove(sessionId: string): Promise<void>;
  rewind(sessionId: string, seq: number): Promise<void>;
}

export type SessionEventName =
  | 'session.updated'
  | 'session.deleted'
  | 'session.message'
  | 'session.messageRemoved'
  | 'session.status'
  | 'session.todos'
  | 'session.subtasks'
  | 'session.checkpoints';

export const SESSION_EVENTS: SessionEventName[] = [
  'session.updated',
  'session.deleted',
  'session.message',
  'session.messageRemoved',
  'session.status',
  'session.todos',
  'session.subtasks',
  'session.checkpoints',
];

const EMPTY_LIST: MessageList = { ids: [], byId: {} };

/**
 * Ids removed by session.messageRemoved, per session. A throttled partial for the
 * same id can still arrive just after the removal; it must not resurrect the
 * message (final messages always get fresh ids, so ignoring these is safe).
 */
const removedIds = new Map<string, Set<string>>();
const MAX_TOMBSTONES = 200;

function tombstone(sessionId: string, messageId: string): void {
  let set = removedIds.get(sessionId);
  if (!set) removedIds.set(sessionId, (set = new Set()));
  set.add(messageId);
  if (set.size > MAX_TOMBSTONES) set.delete(set.values().next().value as string);
}

export function toList(messages: UiMessage[]): MessageList {
  const byId: Record<string, UiMessage> = {};
  const ids: string[] = [];
  for (const message of messages) {
    if (!(message.id in byId)) ids.push(message.id);
    byId[message.id] = message;
  }
  return { ids, byId };
}

function upsertMessage(list: MessageList, message: UiMessage): MessageList {
  if (message.id in list.byId) {
    if (list.byId[message.id] === message) return list;
    return { ids: list.ids, byId: { ...list.byId, [message.id]: message } };
  }
  return { ids: [...list.ids, message.id], byId: { ...list.byId, [message.id]: message } };
}

function removeMessage(list: MessageList, id: string): MessageList {
  if (!(id in list.byId)) return list;
  const byId = { ...list.byId };
  delete byId[id];
  return { ids: list.ids.filter((x) => x !== id), byId };
}

function viewFromSnapshot(snapshot: SessionSnapshot): SessionView {
  const subtaskMessages: Record<string, MessageList> = {};
  for (const [taskId, messages] of Object.entries(snapshot.subtaskMessages)) subtaskMessages[taskId] = toList(messages);
  return {
    messages: toList(snapshot.messages),
    subtaskMessages,
    subtasks: snapshot.subtasks,
    todos: snapshot.todos,
    status: snapshot.status,
    checkpoints: snapshot.checkpoints,
    context: snapshot.context,
  };
}

const inflightOpens = new Map<string, Promise<SessionView>>();

export const useSessions = create<SessionsState>((set, get) => {
  const patchView = (sessionId: string, fn: (view: SessionView) => SessionView | undefined): void => {
    const current = get().views[sessionId];
    if (!current) return; // not opened: the snapshot fetched on open will contain the change
    const next = fn(current);
    if (next && next !== current) set({ views: { ...get().views, [sessionId]: next } });
  };

  return {
    summaries: {},
    views: {},
    opening: {},

    receiveList(summaries) {
      const map: Record<string, SessionSummary> = {};
      for (const summary of summaries) map[summary.id] = summary;
      set({ summaries: map });
    },

    receiveSnapshot(snapshot) {
      set({
        summaries: { ...get().summaries, [snapshot.summary.id]: snapshot.summary },
        views: { ...get().views, [snapshot.summary.id]: viewFromSnapshot(snapshot) },
      });
    },

    reduce(event, data) {
      switch (event) {
        case 'session.updated': {
          const { summary } = data as RpcEvents['session.updated'];
          set({ summaries: { ...get().summaries, [summary.id]: summary } });
          return;
        }
        case 'session.deleted': {
          const { sessionId } = data as RpcEvents['session.deleted'];
          const summaries = { ...get().summaries };
          const views = { ...get().views };
          delete summaries[sessionId];
          delete views[sessionId];
          removedIds.delete(sessionId);
          set({ summaries, views });
          return;
        }
        case 'session.message': {
          const { sessionId, taskId, root, message } = data as RpcEvents['session.message'];
          if (removedIds.get(sessionId)?.has(message.id)) return;
          patchView(sessionId, (view) => {
            if (root) {
              const messages = upsertMessage(view.messages, message);
              return messages === view.messages ? view : { ...view, messages };
            }
            const before = view.subtaskMessages[taskId] ?? EMPTY_LIST;
            const after = upsertMessage(before, message);
            return after === before ? view : { ...view, subtaskMessages: { ...view.subtaskMessages, [taskId]: after } };
          });
          return;
        }
        case 'session.messageRemoved': {
          const { sessionId, taskId, messageId } = data as RpcEvents['session.messageRemoved'];
          tombstone(sessionId, messageId);
          patchView(sessionId, (view) => {
            const rootList = removeMessage(view.messages, messageId);
            if (rootList !== view.messages) return { ...view, messages: rootList };
            const sub = view.subtaskMessages[taskId];
            if (!sub) return view;
            const next = removeMessage(sub, messageId);
            return next === sub ? view : { ...view, subtaskMessages: { ...view.subtaskMessages, [taskId]: next } };
          });
          return;
        }
        case 'session.status': {
          const { sessionId, status, context } = data as RpcEvents['session.status'];
          patchView(sessionId, (view) => ({ ...view, status, context: context ?? view.context }));
          const summary = get().summaries[sessionId];
          if (summary && (summary.state !== status.state || summary.askKind !== status.askKind || summary.requestCount !== status.requestCount)) {
            set({
              summaries: {
                ...get().summaries,
                [sessionId]: {
                  ...summary,
                  state: status.state,
                  askKind: status.state === 'waiting' ? status.askKind : undefined,
                  requestCount: status.requestCount,
                },
              },
            });
          }
          return;
        }
        case 'session.checkpoints': {
          const { sessionId, checkpoints } = data as RpcEvents['session.checkpoints'];
          patchView(sessionId, (view) => ({ ...view, checkpoints }));
          return;
        }
        case 'session.todos': {
          const { sessionId, todos } = data as RpcEvents['session.todos'];
          patchView(sessionId, (view) => ({ ...view, todos }));
          return;
        }
        case 'session.subtasks': {
          const { sessionId, subtasks } = data as RpcEvents['session.subtasks'];
          patchView(sessionId, (view) => ({ ...view, subtasks }));
          return;
        }
      }
    },

    open(sessionId) {
      const existing = inflightOpens.get(sessionId);
      if (existing) return existing;
      set({ opening: { ...get().opening, [sessionId]: true } });
      const promise = rpc
        .call('sessions.open', { sessionId })
        .then((snapshot) => {
          get().receiveSnapshot(snapshot);
          return get().views[sessionId];
        })
        .finally(() => {
          inflightOpens.delete(sessionId);
          const opening = { ...get().opening };
          delete opening[sessionId];
          set({ opening });
        });
      inflightOpens.set(sessionId, promise);
      return promise;
    },

    async create(params) {
      const snapshot = await rpc.call('sessions.create', params);
      get().receiveSnapshot(snapshot);
      return snapshot;
    },

    async send(params) {
      const result = await rpc.call('sessions.send', params);
      return { queued: result.queued };
    },

    async respond(params) {
      await rpc.call('sessions.respond', params);
    },

    async abort(sessionId) {
      await rpc.call('sessions.abort', { sessionId });
    },

    async configure(params) {
      const before = get().summaries[params.sessionId];
      if (before) {
        const { sessionId: _id, selection, projectId, ...rest } = params;
        const optimistic: SessionSummary = {
          ...before,
          ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)),
          selection: selection ? { ...before.selection, ...selection } : before.selection,
          projectId: projectId === null ? undefined : (projectId ?? before.projectId),
        };
        set({ summaries: { ...get().summaries, [params.sessionId]: optimistic } });
      }
      try {
        const summary = await rpc.call('sessions.configure', params);
        set({ summaries: { ...get().summaries, [summary.id]: summary } });
        return summary;
      } catch (error) {
        if (before) set({ summaries: { ...get().summaries, [before.id]: before } });
        throw error;
      }
    },

    async remove(sessionId) {
      await rpc.call('sessions.delete', { sessionId });
      get().reduce('session.deleted', { sessionId });
    },

    async rewind(sessionId, seq) {
      get().receiveSnapshot(await rpc.call('sessions.rewind', { sessionId, seq }));
    },
  };
});

// ------------------------------------------------------------------------------------------------
// Selector hooks (render-cheap during streaming)
// ------------------------------------------------------------------------------------------------

export function useSessionSummary(sessionId: string | undefined): SessionSummary | undefined {
  return useSessions((s) => (sessionId ? s.summaries[sessionId] : undefined));
}

export function useSessionView(sessionId: string | undefined): SessionView | undefined {
  return useSessions((s) => (sessionId ? s.views[sessionId] : undefined));
}

/** Message ids in display order; stable while existing messages stream. */
export function useMessageIds(sessionId: string | undefined, taskId?: string): string[] {
  return useSessions((s) => {
    const view = sessionId ? s.views[sessionId] : undefined;
    if (!view) return EMPTY_LIST.ids;
    return (taskId ? (view.subtaskMessages[taskId] ?? EMPTY_LIST) : view.messages).ids;
  });
}

export function useMessage(sessionId: string | undefined, messageId: string, taskId?: string): UiMessage | undefined {
  return useSessions((s) => {
    const view = sessionId ? s.views[sessionId] : undefined;
    if (!view) return undefined;
    return (taskId ? (view.subtaskMessages[taskId] ?? EMPTY_LIST) : view.messages).byId[messageId];
  });
}

export function useSessionStatus(sessionId: string | undefined): TaskStatus | undefined {
  return useSessions((s) => (sessionId ? s.views[sessionId]?.status : undefined));
}

/** Non-archived summaries of a kind, newest first. */
export function useSessionList(kind?: SessionKind, includeArchived = false): SessionSummary[] {
  return useSessions(
    useShallow((s) =>
      Object.values(s.summaries)
        .filter((x) => (!kind || x.kind === kind) && (includeArchived || !x.archived))
        .sort((a, b) => b.updatedAt - a.updatedAt),
    ),
  );
}

/** Messages of a view as an array (for exports and non-streaming consumers). */
export function listMessages(list: MessageList): UiMessage[] {
  return list.ids.map((id) => list.byId[id]);
}

export function needsAttention(summary: SessionSummary): boolean {
  return summary.state === 'waiting' && Boolean(summary.askKind) && summary.askKind !== 'completion_result';
}
