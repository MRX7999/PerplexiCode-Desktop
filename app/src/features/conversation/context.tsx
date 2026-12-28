import type { SessionKind } from '@pcd/protocol';
import { createContext, useContext, type ReactNode } from 'react';

/** What every message row needs to know about where it is rendered. */
export interface ConversationScope {
  sessionId: string;
  /** Subtask list: the child taskId; undefined for the root task. */
  taskId?: string;
  kind: SessionKind;
  /** Working directory of the session (for opening files). */
  cwd?: string;
  /** Nested (subtask) lists are read-only: no approvals, no rewinds. */
  nested: boolean;
}

const Scope = createContext<ConversationScope | null>(null);

export function ConversationScopeProvider({ value, children }: { value: ConversationScope; children: ReactNode }) {
  return <Scope.Provider value={value}>{children}</Scope.Provider>;
}

export function useScope(): ConversationScope {
  const scope = useContext(Scope);
  if (!scope) throw new Error('useScope outside ConversationScopeProvider');
  return scope;
}

/** Facts about the whole list that a few rows need (which message is the last one of a kind). */
export interface ListFacts {
  lastUserId?: string;
  lastTextId?: string;
  lastId?: string;
  /** The task is running or waiting: regenerate / edit are not offered. */
  busy: boolean;
  /** State of the task the list belongs to. */
  state?: string;
}

const Facts = createContext<ListFacts>({ busy: false });

export function ListFactsProvider({ value, children }: { value: ListFacts; children: ReactNode }) {
  return <Facts.Provider value={value}>{children}</Facts.Provider>;
}

export function useListFacts(): ListFacts {
  return useContext(Facts);
}
