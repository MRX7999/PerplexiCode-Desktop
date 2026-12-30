import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { AgentTask, AskResponse } from '@core/agent/task';
import { type AgentHost, toPosixRelative } from '@core/agent/tools';
import type { PersistedTask, UiMessage as CoreUiMessage } from '@core/agent/types';
import { toolCategory } from '@core/core/permissions';
import { CoreSession } from '@core/core/runner';
import { loadSettings } from '@core/core/settings';
import { type IsolatedWorktreeHandle, loadManagedWorktree, safeRealpath } from '@core/core/worktree';
import type { CoreEvent } from '@core/core/types';
import type {
  AgentSettings,
  Attachment,
  CheckpointSummary,
  ConfigureSessionParams,
  CreateSessionParams,
  ModelSelection,
  RespondParams,
  SessionKind,
  SessionSnapshot,
  SessionSummary,
  SubtaskSummary,
  TaskStatus,
  UiMessage,
} from '@pcd/protocol';
import type { LiveSessionInfo, ServiceContext, SessionsAccess } from '../context';
import { RpcFailure } from '../rpc/server';
import type { ProjectStore } from '../stores/projects';
import { DEFAULT_MODE_BY_KIND } from '../stores/settings';
import type { ModelsService } from '../services/models';
import type { DesktopProvider } from './provider';
import { isSessionId, type SessionFile, SessionStore, type StoredSummary } from './store';

/** Partial (streaming) messages are sent at most this often per message (~30/s). */
const PARTIAL_INTERVAL_MS = 33;
const PERSIST_DELAY_MS = 400;
const PREVIEW_CHARS = 160;
const MAX_ATTACHMENT_TEXT = 200_000;

/**
 * The core supports consecutive new_task batches, but its generic tool protocol says "one tool per
 * message". Orchestrators otherwise tend to wait for each child result and serialize independent
 * work. Spell out the desktop exception so independent delegations are emitted in one response.
 */
const ORCHESTRATOR_PARALLEL_INSTRUCTIONS = [
  'PARALLEL DELEGATION — this is an explicit exception to any generic one-tool-per-message instruction.',
  'When 2 or more subtasks are independent, emit ALL their <new_task>...</new_task> calls consecutively in ONE assistant message, before waiting for any result.',
  'Each call must be complete (<mode>, <message>, optional <todos>); put no prose and no other tool between the calls.',
  'Do not serialize independent research, review, or file-scoped work: the runtime runs the batch concurrently (bounded by maxParallelSubtasks) and returns all results together.',
  'Use separate turns only when the next subtask genuinely depends on an earlier subtask result.',
].join('\n');

interface PendingAsk {
  task: AgentTask;
  kind: string;
  message: CoreUiMessage;
  resolve: (response: AskResponse) => void;
}

/** One loaded session: its CoreSession (created on the first message) and the streaming state. */
class LiveSession {
  core?: CoreSession;
  readonly tasks = new Map<string, AgentTask>();
  readonly asks = new Map<string, PendingAsk>();
  /** Archived subtasks of a reopened session (display only). */
  restoredSubtasks: PersistedTask[] = [];
  agentSettings?: AgentSettings;
  running?: Promise<void>;
  closed = false;
  private readonly partials = new Map<string, { timer?: NodeJS.Timeout; last: number; pending?: () => void }>();
  statusQueued = false;
  /** Ids core removed (a streamed text it replaced); later updates for them are stale. */
  readonly removed = new Set<string>();
  persistTimer?: NodeJS.Timeout;
  lastNotifiedState?: string;
  /** Last emitted status and todos, so streaming partials do not repeat identical frames. */
  lastStatusKey?: string;
  lastTodosKey?: string;
  lastSubtasksKey?: string;
  lastCheckpointsKey?: string;
  context?: { usedChars: number; maxChars: number };
  /** Images of the first message, picked up by the root task's start(). */
  pendingImages: string[] = [];

  constructor(public file: SessionFile) {}

  takeImages(): string[] {
    const images = this.pendingImages;
    this.pendingImages = [];
    return images;
  }

  get id(): string {
    return this.file.summary.id;
  }

  get root(): AgentTask | undefined {
    return this.core?.root;
  }

  /** Drops a pending partial update, so a removed message is not resurrected by a late timer. */
  cancelPartial(messageId: string): void {
    this.removed.add(messageId);
    const entry = this.partials.get(messageId);
    if (entry?.timer) clearTimeout(entry.timer);
    this.partials.delete(messageId);
  }

  /** Throttles partial updates per message; a final (non-partial) update is always sent at once. */
  throttle(messageId: string, partial: boolean, send: () => void): void {
    const entry = this.partials.get(messageId) || { last: 0 };
    this.partials.set(messageId, entry);
    if (!partial) {
      if (entry.timer) clearTimeout(entry.timer);
      this.partials.delete(messageId);
      send();
      return;
    }
    const now = Date.now();
    if (now - entry.last >= PARTIAL_INTERVAL_MS && !entry.timer) {
      entry.last = now;
      send();
      return;
    }
    entry.pending = send;
    if (!entry.timer) {
      entry.timer = setTimeout(
        () => {
          entry.timer = undefined;
          entry.last = Date.now();
          const pending = entry.pending;
          entry.pending = undefined;
          pending?.();
        },
        Math.max(0, PARTIAL_INTERVAL_MS - (now - entry.last)),
      );
    }
  }

  clearTimers(): void {
    for (const entry of this.partials.values()) if (entry.timer) clearTimeout(entry.timer);
    this.partials.clear();
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = undefined;
  }
}

function gitBranch(cwd: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd, timeout: 3000, windowsHide: true }, (error, stdout) => {
      const branch = String(stdout || '').trim();
      resolve(error || !branch || branch === 'HEAD' ? undefined : branch);
    });
  });
}

function realDirectory(input: string): string {
  if (!path.isAbsolute(input)) throw new RpcFailure('bad_request', 'cwd must be an absolute path.');
  let real: string;
  try {
    real = fs.realpathSync(input);
  } catch {
    throw new RpcFailure('not_found', `Folder not found: ${input}`);
  }
  if (!fs.statSync(real).isDirectory()) throw new RpcFailure('bad_request', `Not a folder: ${input}`);
  return real;
}

function isInside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/** Allow rule for "always allow" on an approval (same shapes as the pcode CLI). */
export function ruleForAsk(message: CoreUiMessage): string | undefined {
  if (message.ask?.kind === 'command') {
    const prefix = (message.command?.command || '').trim().split(/\s+/).slice(0, 2).join(' ');
    return prefix ? `Bash(${prefix}:*)` : undefined;
  }
  if (message.ask?.kind !== 'tool' || !message.tool) return undefined;
  const tool = message.tool;
  switch (toolCategory(tool.name)) {
    case 'edit':
      return 'Edit';
    case 'read':
      return 'Read';
    case 'mcp':
      return tool.server ? `mcp__${tool.server.replace(/[^a-zA-Z0-9_-]+/g, '_')}` : 'mcp';
    case 'web': {
      try {
        return tool.url ? `WebFetch(domain:${new URL(tool.url).hostname})` : undefined;
      } catch {
        return undefined;
      }
    }
    default:
      return tool.name;
  }
}

function lastAssistantText(messages: CoreUiMessage[]): string | undefined {
  const found = [...messages].reverse().find((entry) => (entry.type === 'text' || entry.type === 'completion') && entry.text);
  return found?.text?.replace(/\s+/g, ' ').trim().slice(0, PREVIEW_CHARS);
}

function idleStatus(summary: StoredSummary, root?: PersistedTask): TaskStatus {
  return {
    state: summary.state,
    requestCount: root?.requestCount ?? summary.requestCount,
    routeLine: root?.routeLine,
    worktreeName: root?.worktreeName,
    worktreeWarning: root?.worktreeWarning,
    worktreeCard: root?.worktreeCard,
  };
}

/** Message text for the model: the typed text plus attachments (files as @mentions, pasted text inline). */
export function composeMessage(text: string, attachments: Attachment[] | undefined, cwd: string): { text: string; images: string[] } {
  const parts: string[] = [text];
  const images: string[] = [];
  for (const attachment of attachments || []) {
    if (attachment.kind === 'image') {
      if (typeof attachment.dataUrl === 'string' && attachment.dataUrl.startsWith('data:image/')) images.push(attachment.dataUrl);
    } else if (attachment.kind === 'file' && typeof attachment.path === 'string') {
      const absolute = path.resolve(cwd, attachment.path);
      if (!isInside(cwd, absolute)) throw new RpcFailure('denied', `Attachment outside the session folder: ${attachment.name}`);
      const relative = toPosixRelative(cwd, absolute);
      parts.push(`@${relative.includes(' ') ? `"${relative}"` : relative}`);
    } else if (attachment.kind === 'text' && typeof attachment.text === 'string') {
      const body = attachment.text.slice(0, MAX_ATTACHMENT_TEXT);
      parts.push(`Pasted text${attachment.name ? ` (${attachment.name})` : ''}:\n\`\`\`\n${body}\n\`\`\``);
    }
  }
  return { text: parts.filter(Boolean).join('\n\n'), images };
}

export class SessionManager implements SessionsAccess {
  readonly store: SessionStore;
  private readonly live = new Map<string, LiveSession>();
  private windowFocused = true;

  constructor(
    private readonly ctx: ServiceContext,
    private readonly projects: ProjectStore,
    private readonly models: ModelsService,
    private readonly provider: DesktopProvider,
  ) {
    this.store = new SessionStore(ctx.desktopDir);
    ctx.rpc.onShell('shell.windowFocus', (data) => {
      this.windowFocused = data.focused;
    });
    ctx.settings.onDidChange(() => {
      for (const session of this.live.values()) this.refreshAgentSettings(session);
    });
    projects.onDidChange(() => {
      for (const session of this.live.values()) this.refreshAgentSettings(session);
    });
    ctx.onShutdown(() => this.shutdown());
  }

  // -- SessionsAccess -----------------------------------------------------------------------------

  getCoreSession(sessionId: string): CoreSession | undefined {
    return this.live.get(sessionId)?.core;
  }

  getRootTask(sessionId: string): AgentTask | undefined {
    return this.live.get(sessionId)?.root;
  }

  info(sessionId: string): LiveSessionInfo | undefined {
    const summary = this.live.get(sessionId)?.file.summary || this.store.summary(sessionId);
    if (!summary) return undefined;
    const worktree = this.live.get(sessionId)?.core?.worktreeHandle?.worktreePath;
    return { sessionId, kind: summary.kind, cwd: worktree || summary.cwd, projectId: summary.projectId };
  }

  /** Local folders only: a remote session's cwd names a path on the remote machine. */
  knownRoots(): string[] {
    const roots = new Set<string>(this.projects.paths());
    for (const summary of this.store.summaries()) {
      if (!this.isRemote(summary.id)) roots.add(summary.cwd);
    }
    for (const session of this.live.values()) {
      if (session.file.remote) continue;
      roots.add(session.file.summary.cwd);
      const worktree = session.core?.worktreeHandle?.worktreePath;
      if (worktree) roots.add(worktree);
    }
    return [...roots];
  }

  private readonly remoteIds = new Map<string, boolean>();

  private isRemote(sessionId: string): boolean {
    const live = this.live.get(sessionId);
    if (live) return Boolean(live.file.remote);
    let known = this.remoteIds.get(sessionId);
    if (known === undefined) {
      known = Boolean(this.store.read(sessionId)?.remote);
      this.remoteIds.set(sessionId, known);
    }
    return known;
  }

  // -- listing ------------------------------------------------------------------------------------

  private toSummary(stored: StoredSummary): SessionSummary {
    return { ...stored, live: Boolean(this.live.get(stored.id)?.core) };
  }

  list(filter: { kind?: SessionKind; projectId?: string; query?: string; includeArchived?: boolean } = {}): SessionSummary[] {
    const query = filter.query?.trim().toLowerCase();
    return this.store
      .summaries()
      .map((stored) => this.live.get(stored.id)?.file.summary || stored)
      .filter(
        (summary) =>
          (!filter.kind || summary.kind === filter.kind) &&
          (!filter.projectId || summary.projectId === filter.projectId) &&
          (filter.includeArchived || !summary.archived) &&
          (!query || summary.title.toLowerCase().includes(query) || (summary.preview || '').toLowerCase().includes(query)),
      )
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)
      .map((summary) => this.toSummary(summary));
  }

  // -- create / open ------------------------------------------------------------------------------

  async create(params: CreateSessionParams): Promise<SessionSnapshot> {
    if (params.kind !== 'chat' && params.kind !== 'cowork' && params.kind !== 'code') {
      throw new RpcFailure('bad_request', `Unknown session kind '${String(params.kind)}'.`);
    }
    const settings = this.ctx.settings.get();
    const project = params.projectId ? this.projects.require(params.projectId) : undefined;
    const id = randomUUID();
    const remote = this.ctx.providers.remote;
    const useRemote = params.kind !== 'chat' && !params.worktree && Boolean(remote?.connected());
    let cwd: string;
    if (useRemote && remote?.cwd()) {
      cwd = remote.cwd() as string;
    } else if (params.kind === 'chat' && !params.cwd) {
      cwd = path.join(this.ctx.desktopDir, 'chats', id);
      fs.mkdirSync(cwd, { recursive: true, mode: 0o700 });
    } else {
      const requested = params.cwd || project?.path;
      if (!requested) throw new RpcFailure('bad_request', `A ${params.kind} session needs a folder (cwd or a project with a path).`);
      cwd = realDirectory(requested);
    }
    const mode = params.mode || settings.defaults.modeByKind[params.kind] || DEFAULT_MODE_BY_KIND[params.kind];
    if (!CoreSession.isKnownMode(mode)) throw new RpcFailure('bad_request', `Unknown mode '${mode}'.`);
    const selection: ModelSelection = { ...settings.defaults.selection, ...params.selection };
    // New sessions start in Search unless the caller/user explicitly picked another compute mode.
    if (selection.computeMode === undefined) selection.computeMode = 'search';
    if (params.kind === 'chat' && selection.webSearch === undefined) selection.webSearch = true;
    const now = Date.now();
    const summary: StoredSummary = {
      id,
      kind: params.kind,
      title: params.title?.trim().slice(0, 140) || 'New session',
      cwd,
      projectId: project?.id,
      mode,
      selection,
      permissionMode: params.permissionMode || settings.defaults.permissionMode,
      fullAuto: params.fullAuto ?? Boolean(settings.agent.fullAuto),
      worktree: params.kind !== 'chat' && Boolean(params.worktree ?? settings.agent.worktreeEnabled),
      state: 'idle',
      pinned: false,
      archived: false,
      createdAt: now,
      updatedAt: now,
      requestCount: 0,
      branch: params.kind === 'chat' || useRemote ? undefined : await gitBranch(cwd),
    };
    const session = new LiveSession({
      version: 1,
      summary,
      remote: useRemote || undefined,
      agent: params.agent,
      extraAllow: [],
      subtasks: [],
      subtaskLinks: {},
      titled: Boolean(params.title?.trim()) || undefined,
    });
    this.live.set(id, session);
    this.remoteIds.set(id, useRemote);
    this.store.write(session.file);
    this.emitUpdated(session);
    return this.snapshot(session);
  }

  private load(sessionId: string): LiveSession {
    const existing = this.live.get(sessionId);
    if (existing) return existing;
    if (!isSessionId(sessionId)) throw new RpcFailure('bad_request', 'Invalid session id.');
    const file = this.store.read(sessionId);
    if (!file) throw new RpcFailure('not_found', `Session ${sessionId} not found.`);
    const session = new LiveSession(file);
    session.restoredSubtasks = file.subtasks;
    if (file.summary.state === 'running' || file.summary.state === 'waiting') {
      file.summary.state = 'idle';
      file.summary.askKind = undefined;
    }
    this.live.set(sessionId, session);
    return session;
  }

  async open(sessionId: string): Promise<SessionSnapshot> {
    return this.snapshot(this.load(sessionId));
  }

  /** Checkpoint paths are relative to the folder the task edits (the worktree, when there is one). */
  private checkpointSummaries(session: LiveSession): CheckpointSummary[] {
    const root = session.root;
    const persisted = root ? undefined : session.file.root;
    const base = session.core?.worktreeHandle?.worktreePath || root?.worktreePath || persisted?.worktreePath || session.file.summary.cwd;
    return (root ? root.checkpoints : persisted?.checkpoints || []).map((record) => ({
      seq: record.seq,
      path: toPosixRelative(base, record.path),
      ts: record.ts,
      created: record.before === null,
    }));
  }

  private snapshot(session: LiveSession): SessionSnapshot {
    const root = session.root;
    const persistedRoot = root ? undefined : session.file.root;
    const subtasks = this.subtaskSummaries(session);
    const subtaskMessages: Record<string, UiMessage[]> = {};
    for (const task of session.restoredSubtasks) subtaskMessages[task.id] = task.uiMessages;
    for (const task of session.tasks.values()) if (task.parentId) subtaskMessages[task.id] = task.uiMessages;
    const messages = (root ? root.uiMessages : persistedRoot?.uiMessages || []).map((message) => this.withSubtaskId(session, message));
    const checkpoints = this.checkpointSummaries(session);
    return {
      summary: this.toSummary(session.file.summary),
      messages,
      subtaskMessages,
      subtasks,
      todos: root ? root.todos : persistedRoot?.todos || [],
      status: root ? { ...root.status } : idleStatus(session.file.summary, persistedRoot),
      checkpoints,
      context: session.context,
    };
  }

  private subtaskSummaries(session: LiveSession): SubtaskSummary[] {
    const out = new Map<string, SubtaskSummary>();
    for (const task of session.restoredSubtasks) {
      out.set(task.id, { taskId: task.id, parentId: task.parentId, title: task.title, mode: task.mode, state: task.status });
    }
    for (const task of session.tasks.values()) {
      if (!task.parentId) continue;
      out.set(task.id, { taskId: task.id, parentId: task.parentId, title: task.title, mode: task.mode, state: task.status.state });
    }
    return [...out.values()];
  }

  private withSubtaskId(session: LiveSession, message: CoreUiMessage): UiMessage {
    const subtaskId = message.type === 'subtask' ? session.file.subtaskLinks[message.id] : undefined;
    return subtaskId ? { ...message, subtaskId } : message;
  }

  // -- core session -------------------------------------------------------------------------------

  private composeAgentSettings(session: LiveSession): AgentSettings {
    const settings = this.ctx.settings.get();
    const project = this.projects.get(session.file.summary.projectId);
    const instructions = [settings.agent.customInstructions, project?.instructions ? `# Project instructions (${project.name})\n${project.instructions}` : '']
      .map((entry) => entry.trim())
      .filter(Boolean)
      .join('\n\n');
    const modeInstructions = {
      ...settings.agent.modeInstructions,
      orchestrator: [ORCHESTRATOR_PARALLEL_INSTRUCTIONS, settings.agent.modeInstructions.orchestrator?.trim()].filter(Boolean).join('\n\n'),
    };
    return {
      ...settings.agent,
      customInstructions: instructions,
      modeInstructions,
      fullAuto: session.file.summary.fullAuto,
    };
  }

  /** Global/project settings changes reach running sessions (CoreSession reads agentSettings per request). */
  private refreshAgentSettings(session: LiveSession): void {
    if (session.agentSettings) Object.assign(session.agentSettings, this.composeAgentSettings(session));
  }

  private async ensureCore(session: LiveSession): Promise<CoreSession> {
    if (session.core) return session.core;
    const summary = session.file.summary;
    const remote = this.ctx.providers.remote;
    let host: AgentHost | undefined;
    if (session.file.remote) {
      host = remote?.connected() ? remote.createAgentHost() : undefined;
      if (!host) throw new RpcFailure('unsupported', 'This session runs on the remote core, which is not connected.');
    }
    const cwd = summary.cwd;
    const restoredWorktree = host ? undefined : this.restoredWorktree(session);
    const trusted = host ? false : Boolean(this.ctx.providers.isTrusted?.(cwd));
    session.agentSettings = this.composeAgentSettings(session);
    const core = new CoreSession({
      cwd,
      provider: this.provider,
      agentSettings: session.agentSettings,
      selection: { ...summary.selection, webSearch: summary.selection.webSearch },
      mode: summary.mode,
      agent: session.file.agent,
      permissionMode: summary.permissionMode,
      settings: loadSettings(cwd, { home: this.ctx.userHome, trustProjectHooks: trusted }),
      host,
      extraAllow: session.file.extraAllow,
      journalDir: path.join(this.ctx.desktopDir, 'journal'),
      home: this.ctx.userHome,
      trustProjectHooks: trusted,
      mcp: host ? undefined : await this.ctx.providers.mcpFor?.(cwd),
      worktree: summary.worktree && !session.file.root ? true : undefined,
      getModelLabel: (modelId, thinking) => this.models.label(modelId, thinking),
      onAsk: (task, message) => this.onAsk(session, task, message),
      onMessage: (task, message) => this.onMessage(session, task, message),
      onEvent: (task, event) => this.onEvent(session, task, event),
      onRemoveMessage: (task, id) => {
        session.cancelPartial(id);
        this.ctx.rpc.emit('session.messageRemoved', { sessionId: session.id, taskId: task.id, messageId: id });
        this.schedulePersist(session);
      },
      onWorktreeWarning: (warning) => this.ctx.log('warn', `[${session.id}] ${warning}`),
      log: (line) => this.ctx.log('debug', `[${session.id}] ${line}`),
    });
    this.instrument(session, core, Boolean(host));
    if (restoredWorktree) {
      // CoreSession has no public way to adopt an existing worktree, and its `worktree` option would
      // recreate (and wipe) it. Setting the private handle before any task exists gives restored and new
      // tasks the worktree host and isolation gate, and keeps applyWorktree/discardWorktree working.
      core['rootWorktree'] = restoredWorktree;
    }
    if (session.file.root) {
      const task = core.createTask({ mode: session.file.root.mode, restore: session.file.root });
      task.markResumed();
      core.root = task;
      session.tasks.set(task.id, task);
    }
    session.core = core;
    return core;
  }

  /** The isolated worktree of a reopened session, from core's metadata next to the worktree. */
  private restoredWorktree(session: LiveSession): IsolatedWorktreeHandle | undefined {
    const root = session.file.root;
    if (!session.file.summary.worktree || !root?.worktreeName || !root.worktreePath) return undefined;
    const handle = loadManagedWorktree(session.file.summary.cwd, root.worktreeName);
    if (!handle || handle.removed || safeRealpath(handle.worktreePath) !== safeRealpath(root.worktreePath)) {
      this.ctx.log('warn', `[${session.id}] worktree '${root.worktreeName}' is gone; the session continues in ${session.file.summary.cwd}.`);
      return undefined;
    }
    return handle;
  }

  /**
   * The desktop analog of the extension controller's buildTask, on top of CoreSession: every task the
   * session creates (root, subtasks, parallel subtasks) gets Project Mode sync (prepareProjectContext),
   * and the root task's first message carries the user's images. Done by wrapping the instance's
   * createTask, so CoreSession keeps its gate, subagents, worktrees, journal and verification.
   */
  private instrument(session: LiveSession, core: CoreSession, remoteHost: boolean): void {
    const createTask = core.createTask.bind(core);
    core.createTask = (options) => {
      const task = createTask(options);
      session.tasks.set(task.id, task);
      const space = this.ctx.providers.space;
      if (space && !remoteHost) {
        // TaskOptions is private to AgentTask; element access keeps the assignment type-checked.
        task['options'].prepareProjectContext = (priorityPaths) => space.prepare(task.worktreePath || session.file.summary.cwd, priorityPaths);
      }
      if (!task.parentId) {
        const start = task.start.bind(task);
        task.start = (text, images = []) => start(text, images.length > 0 ? images : session.takeImages());
      }
      return task;
    };
  }

  private onMessage(session: LiveSession, task: AgentTask, message: CoreUiMessage): void {
    if (session.closed) return;
    session.tasks.set(task.id, task);
    if (task.parentId && !Object.values(session.file.subtaskLinks).includes(task.id)) {
      this.linkSubtask(session, task);
    }
    if (session.removed.has(message.id)) return;
    if (message.ask?.resolved) session.asks.delete(message.id);
    const snapshot = { ...message };
    session.throttle(message.id, Boolean(message.partial), () => {
      this.ctx.rpc.emit('session.message', {
        sessionId: session.id,
        taskId: task.id,
        root: !task.parentId,
        message: this.withSubtaskId(session, snapshot),
      });
    });
    this.scheduleStatus(session);
    if (!message.partial) this.schedulePersist(session);
  }

  /** The child's first message: attach it to the parent's latest unlinked 'subtask' card. */
  private linkSubtask(session: LiveSession, child: AgentTask): void {
    const parent = child.parentId ? session.tasks.get(child.parentId) : undefined;
    if (!parent) return;
    const linked = new Set(Object.keys(session.file.subtaskLinks));
    const card = [...parent.uiMessages].reverse().find((entry) => entry.type === 'subtask' && !linked.has(entry.id));
    if (!card) return;
    session.file.subtaskLinks[card.id] = child.id;
    this.ctx.rpc.emit('session.message', { sessionId: session.id, taskId: parent.id, root: !parent.parentId, message: this.withSubtaskId(session, card) });
  }

  private eventSeq = 0;

  private onEvent(session: LiveSession, task: AgentTask, event: CoreEvent): void {
    if (session.closed) return;
    session.tasks.set(task.id, task);
    this.eventSeq += 1;
    this.ctx.rpc.emit('session.event', { sessionId: session.id, event: { ...event, ts: Date.now(), seq: this.eventSeq, taskId: task.id } });
    if (event.type === 'request_end' && !task.parentId) {
      session.context = { usedChars: event.promptChars, maxChars: session.agentSettings?.maxPromptChars || this.ctx.settings.get().agent.maxPromptChars };
    }
    if (event.type === 'mode' && !task.parentId) session.file.summary.mode = event.mode;
    this.scheduleStatus(session);
  }

  private onAsk(session: LiveSession, task: AgentTask, message: CoreUiMessage): Promise<AskResponse> {
    // A result is accepted at once; a later send is a follow-up in the same task.
    if (message.ask?.kind === 'completion_result') return Promise.resolve({ response: 'yes' });
    return new Promise((resolve) => {
      session.asks.set(message.id, { task, kind: message.ask?.kind || 'tool', message, resolve });
      this.scheduleStatus(session);
    });
  }

  /** Status, todos and summary are coalesced per tick: core state events fire before the status is updated. */
  private scheduleStatus(session: LiveSession): void {
    if (session.statusQueued) return;
    session.statusQueued = true;
    setImmediate(() => {
      session.statusQueued = false;
      if (session.closed) return;
      this.flushStatus(session);
    });
  }

  private flushStatus(session: LiveSession): void {
    const root = session.root;
    if (!root) return;
    const status: TaskStatus = { ...root.status };
    const statusKey = JSON.stringify([status, session.context]);
    if (statusKey !== session.lastStatusKey) {
      session.lastStatusKey = statusKey;
      this.ctx.rpc.emit('session.status', { sessionId: session.id, status, context: session.context });
    }
    const todosKey = JSON.stringify(root.todos);
    if (todosKey !== session.lastTodosKey) {
      session.lastTodosKey = todosKey;
      this.ctx.rpc.emit('session.todos', { sessionId: session.id, todos: root.todos });
    }
    const checkpoints = this.checkpointSummaries(session);
    const checkpointsKey = JSON.stringify(checkpoints);
    if (checkpointsKey !== (session.lastCheckpointsKey ?? '[]')) {
      session.lastCheckpointsKey = checkpointsKey;
      this.ctx.rpc.emit('session.checkpoints', { sessionId: session.id, checkpoints });
    }
    // Subtask states are read here, after core has updated them, rather than from the raw events.
    const subtasks = this.subtaskSummaries(session);
    const subtasksKey = JSON.stringify(subtasks);
    if (subtasks.length && subtasksKey !== session.lastSubtasksKey) {
      session.lastSubtasksKey = subtasksKey;
      this.ctx.rpc.emit('session.subtasks', { sessionId: session.id, subtasks });
    }
    const summary = session.file.summary;
    const before = JSON.stringify([summary.state, summary.askKind, summary.requestCount, summary.title, summary.preview, summary.mode]);
    summary.state = status.state;
    summary.askKind = status.state === 'waiting' ? status.askKind : undefined;
    summary.requestCount = status.requestCount;
    summary.mode = root.mode;
    if (root.title && summary.title === 'New session') summary.title = root.title.slice(0, 140);
    summary.preview = lastAssistantText(root.uiMessages) || summary.preview;
    if (JSON.stringify([summary.state, summary.askKind, summary.requestCount, summary.title, summary.preview, summary.mode]) !== before) {
      summary.updatedAt = Date.now();
      this.emitUpdated(session);
      this.schedulePersist(session);
    }
    this.maybeNotify(session, status);
    this.maybeAutoTitle(session, status);
  }

  /** After the first answer, replace the first-message title by a short generated one (once). */
  private maybeAutoTitle(session: LiveSession, status: TaskStatus): void {
    const finished = status.state === 'completed' || (status.state === 'idle' && status.requestCount > 0);
    if (!finished || session.file.titled || !this.ctx.settings.get().ui.autoTitle) return;
    session.file.titled = true;
    this.autoTitle(session.id).catch((error: unknown) => {
      this.ctx.log('warn', `Automatic title skipped: ${(error as Error).message}`);
    });
  }

  private maybeNotify(session: LiveSession, status: TaskStatus): void {
    const key = status.state === 'waiting' ? `waiting:${status.askId || ''}` : status.state;
    if (key === session.lastNotifiedState) return;
    session.lastNotifiedState = key;
    const attention = status.state === 'waiting' || status.state === 'completed' || status.state === 'error';
    if (!attention || this.windowFocused || !this.ctx.rpc.hasShell() || !this.ctx.settings.get().ui.notifications) return;
    const title = session.file.summary.title;
    const body = status.state === 'waiting' ? 'Waiting for your answer.' : status.state === 'completed' ? 'Finished.' : 'Stopped with an error.';
    this.ctx.rpc.host('notify', { title, body, sessionId: session.id }).catch((error: Error) => this.ctx.log('debug', `notify failed: ${error.message}`));
  }

  private emitUpdated(session: LiveSession): void {
    this.ctx.rpc.emit('session.updated', { summary: this.toSummary(session.file.summary) });
  }

  private schedulePersist(session: LiveSession): void {
    if (session.persistTimer || session.closed) return;
    session.persistTimer = setTimeout(() => {
      session.persistTimer = undefined;
      this.persist(session);
    }, PERSIST_DELAY_MS);
  }

  private persist(session: LiveSession): void {
    if (session.closed) return;
    const root = session.root;
    if (root) session.file.root = root.toJSON();
    const subtasks = new Map(session.restoredSubtasks.map((task) => [task.id, task] as const));
    for (const task of session.tasks.values()) if (task.parentId) subtasks.set(task.id, task.toJSON());
    session.file.subtasks = [...subtasks.values()];
    try {
      this.store.write(session.file);
    } catch (error) {
      this.ctx.log('error', `Could not save session ${session.id}: ${(error as Error).message}`);
    }
  }

  // -- send / respond / abort ---------------------------------------------------------------------

  async send(sessionId: string, text: string, attachments?: Attachment[]): Promise<{ accepted: true; queued: boolean }> {
    if (typeof text !== 'string') throw new RpcFailure('bad_request', 'text must be a string');
    const session = this.load(sessionId);
    const core = await this.ensureCore(session);
    const composed = composeMessage(text.trim(), attachments, this.info(sessionId)?.cwd || session.file.summary.cwd);
    if (!composed.text && composed.images.length === 0) throw new RpcFailure('bad_request', 'Nothing to send.');
    const root = core.root;
    if (root && (root.isBusy || root.status.state === 'waiting')) {
      const queued = root.isBusy && root.status.state !== 'waiting';
      // Answers a pending question/approval with a message, or queues behind the current step.
      void root.submitUserMessage(composed.text, composed.images).catch((error: Error) => this.failRun(session, error));
      return { accepted: true, queued };
    }
    if (root?.hasStarted && composed.images.length > 0) {
      this.track(session, root.submitUserMessage(composed.text, composed.images));
    } else {
      if (!root?.hasStarted) session.pendingImages = composed.images;
      this.track(
        session,
        core.run(composed.text).then(() => undefined),
      );
    }
    return { accepted: true, queued: false };
  }

  private track(session: LiveSession, work: Promise<void>): void {
    const running = work
      .catch((error: Error) => this.failRun(session, error))
      .finally(() => {
        if (session.running === running) session.running = undefined;
        this.scheduleStatus(session);
        this.schedulePersist(session);
      });
    session.running = running;
  }

  private failRun(session: LiveSession, error: Error): void {
    this.ctx.log('error', `[${session.id}] ${error.message}`);
    const root = session.root;
    const message: CoreUiMessage = { id: `err-${randomUUID()}`, ts: Date.now(), type: 'error', text: error.message };
    if (root) {
      root.addNote(error.message);
    } else {
      this.ctx.rpc.emit('session.message', { sessionId: session.id, taskId: session.id, root: true, message });
      session.file.summary.state = 'error';
      this.emitUpdated(session);
    }
  }

  async respond(params: RespondParams): Promise<{ ok: true }> {
    const session = this.load(params.sessionId);
    const pending = session.asks.get(params.askId);
    if (!pending) throw new RpcFailure('not_found', 'This question was already answered or has expired.');
    if (params.response !== 'yes' && params.response !== 'no' && params.response !== 'message') {
      throw new RpcFailure('bad_request', `Unknown response '${String(params.response)}'.`);
    }
    if (params.remember && params.response === 'yes') {
      const rule = ruleForAsk(pending.message);
      if (!rule) throw new RpcFailure('bad_request', 'Only tool and command approvals can be remembered.');
      if (params.remember === 'session') {
        if (!session.file.extraAllow.includes(rule)) session.file.extraAllow.push(rule);
      } else {
        if (!this.ctx.providers.rememberRule) throw new RpcFailure('unsupported', 'Saving permission rules is not available.');
        await this.ctx.providers.rememberRule(params.remember, this.info(session.id)?.cwd || session.file.summary.cwd, rule);
        if (!session.file.extraAllow.includes(rule)) session.file.extraAllow.push(rule);
      }
    }
    session.asks.delete(params.askId);
    pending.resolve({ response: params.response, text: params.text, images: params.images });
    this.schedulePersist(session);
    return { ok: true };
  }

  abort(sessionId: string): { ok: true } {
    const session = this.load(sessionId);
    session.core?.abort();
    session.asks.clear();
    this.scheduleStatus(session);
    return { ok: true };
  }

  // -- configure ----------------------------------------------------------------------------------

  async configure(params: ConfigureSessionParams): Promise<SessionSummary> {
    const session = this.load(params.sessionId);
    const summary = session.file.summary;
    const root = session.root;
    const busy = Boolean(root?.isBusy);
    if (params.mode !== undefined && params.mode !== summary.mode) {
      if (!CoreSession.isKnownMode(params.mode)) throw new RpcFailure('bad_request', `Unknown mode '${params.mode}'.`);
      if (busy) throw new RpcFailure('busy', 'Change the mode when the task is idle.');
      root?.setMode(params.mode);
      summary.mode = params.mode;
    }
    if (params.selection) {
      summary.selection = { ...summary.selection, ...params.selection };
      if (session.core) Object.assign(session.core.selection, summary.selection);
    }
    if (params.permissionMode !== undefined) {
      summary.permissionMode = params.permissionMode;
      if (session.core) {
        session.core.permissionMode = params.permissionMode;
        root?.recheckPendingApproval();
      }
    }
    if (params.fullAuto !== undefined) {
      summary.fullAuto = Boolean(params.fullAuto);
      this.refreshAgentSettings(session);
    }
    if (params.worktree !== undefined && params.worktree !== summary.worktree) {
      if (root?.hasStarted || summary.kind === 'chat') throw new RpcFailure('busy', 'The worktree choice is fixed once the session has started.');
      summary.worktree = Boolean(params.worktree);
      // The CoreSession takes the worktree option at construction; rebuild it before the first message.
      if (session.core) {
        await session.core.close();
        session.core = undefined;
      }
    }
    if (typeof params.title === 'string' && params.title.trim()) {
      summary.title = params.title.trim().slice(0, 140);
      session.file.titled = true;
    }
    if (typeof params.pinned === 'boolean') summary.pinned = params.pinned;
    if (typeof params.archived === 'boolean') summary.archived = params.archived;
    if (params.projectId !== undefined) {
      summary.projectId = params.projectId === null ? undefined : this.projects.require(params.projectId).id;
      this.refreshAgentSettings(session);
    }
    summary.updatedAt = Date.now();
    this.persist(session);
    this.emitUpdated(session);
    return this.toSummary(summary);
  }

  // -- delete / export ----------------------------------------------------------------------------

  private async closeSession(session: LiveSession): Promise<void> {
    session.closed = true;
    session.clearTimers();
    session.asks.clear();
    this.live.delete(session.id);
    await session.core?.close().catch((error: Error) => this.ctx.log('warn', `[${session.id}] close: ${error.message}`));
  }

  async delete(sessionId: string): Promise<{ ok: true }> {
    const summary = this.live.get(sessionId)?.file.summary || this.store.summary(sessionId);
    if (!summary) throw new RpcFailure('not_found', `Session ${sessionId} not found.`);
    const session = this.live.get(sessionId);
    if (session) await this.closeSession(session);
    this.store.delete(sessionId);
    this.remoteIds.delete(sessionId);
    const scratch = path.join(this.ctx.desktopDir, 'chats', sessionId);
    if (summary.kind === 'chat' && path.resolve(summary.cwd) === scratch) fs.rmSync(scratch, { recursive: true, force: true });
    this.ctx.rpc.emit('session.deleted', { sessionId });
    return { ok: true };
  }

  async clearAll(kind?: SessionKind): Promise<{ deleted: number }> {
    let deleted = 0;
    for (const summary of this.store.summaries()) {
      if (kind && summary.kind !== kind) continue;
      if (summary.pinned) continue;
      await this.delete(summary.id);
      deleted += 1;
    }
    return { deleted };
  }

  async deleteByProject(projectId: string, deleteSessions: boolean): Promise<void> {
    for (const stored of this.store.summaries()) {
      if (stored.projectId !== projectId) continue;
      if (deleteSessions) {
        await this.delete(stored.id);
      } else {
        await this.configure({ sessionId: stored.id, projectId: null });
      }
    }
  }

  export(sessionId: string, format: 'markdown' | 'json'): { filename: string; content: string } {
    const session = this.load(sessionId);
    if (session.root) this.persist(session);
    const file = session.file;
    const base =
      file.summary.title
        .replace(/[^\p{L}\p{N} _-]+/gu, '')
        .trim()
        .replace(/\s+/g, '-')
        .slice(0, 60) || 'session';
    if (format === 'json') {
      return { filename: `${base}.json`, content: JSON.stringify(file, null, 2) };
    }
    const lines: string[] = [
      `# ${file.summary.title}`,
      '',
      `- Kind: ${file.summary.kind}`,
      `- Folder: ${file.summary.cwd}`,
      `- Mode: ${file.summary.mode}`,
      `- Created: ${new Date(file.summary.createdAt).toISOString()}`,
      '',
    ];
    for (const message of file.root?.uiMessages || []) {
      if (message.type === 'user') lines.push('## You', '', message.text || '', '');
      else if (message.type === 'text' && message.text) lines.push('## Assistant', '', message.text, '');
      else if (message.type === 'completion') lines.push('## Result', '', message.text || '', '');
      else if (message.type === 'followup') lines.push('## Question', '', message.text || '', '');
      else if (message.type === 'tool' && message.tool)
        lines.push(`> Tool: ${message.tool.title || message.tool.name}${message.status ? ` (${message.status})` : ''}`, '');
      else if (message.type === 'command' && message.command)
        lines.push('```sh', `$ ${message.command.command}`, (message.command.output || '').slice(0, 4000), '```', '');
      else if (message.type === 'error' && message.text) lines.push(`> Error: ${message.text}`, '');
    }
    return { filename: `${base}.md`, content: lines.join('\n') };
  }

  // -- rewind / compact / worktree ----------------------------------------------------------------

  private async idleCore(session: LiveSession, action: string): Promise<CoreSession> {
    const core = await this.ensureCore(session);
    const root = core.root;
    if (!root) throw new RpcFailure('bad_request', `Nothing to ${action} yet.`);
    if (!(await root.settle())) throw new RpcFailure('busy', `Stop the task before you ${action} it.`);
    return core;
  }

  async rewind(sessionId: string, seq: number): Promise<SessionSnapshot> {
    if (!Number.isInteger(seq) || seq < 0) throw new RpcFailure('bad_request', 'seq must be a checkpoint number.');
    const session = this.load(sessionId);
    const core = await this.idleCore(session, 'rewind');
    try {
      await core.rewind(seq);
    } catch (error) {
      throw new RpcFailure('bad_request', (error as Error).message);
    }
    this.persist(session);
    this.flushStatus(session);
    return this.snapshot(session);
  }

  async compact(sessionId: string): Promise<{ before: number; after: number }> {
    const session = this.load(sessionId);
    const core = await this.idleCore(session, 'compact');
    const result = await core.compact();
    this.persist(session);
    return result;
  }

  async worktree(sessionId: string, action: 'apply' | 'discard'): Promise<TaskStatus> {
    const session = this.load(sessionId);
    const core = await this.idleCore(session, `${action} the worktree of`);
    if (!core.worktreeHandle) throw new RpcFailure('bad_request', 'This session has no active worktree.');
    if (action === 'apply') await core.applyWorktree();
    else if (action === 'discard') await core.discardWorktree();
    else throw new RpcFailure('bad_request', `Unknown action '${String(action)}'.`);
    this.persist(session);
    this.flushStatus(session);
    return { ...(core.root as AgentTask).status };
  }

  // -- prompt helpers -----------------------------------------------------------------------------

  private async completeText(prompt: string, selection: ModelSelection): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
    try {
      const result = await this.provider.complete({
        fullPrompt: prompt,
        baseModelId: selection.baseModelId,
        thinking: false,
        webSearch: false,
        signal: controller.signal,
      });
      return result.text.trim();
    } finally {
      clearTimeout(timer);
    }
  }

  async enhancePrompt(text: string, sessionId?: string): Promise<{ text: string }> {
    if (typeof text !== 'string' || !text.trim()) throw new RpcFailure('bad_request', 'Nothing to enhance.');
    const selection = sessionId ? this.load(sessionId).file.summary.selection : this.ctx.settings.get().defaults.selection;
    const prompt = [
      'Rewrite the request below into a clear, specific prompt for an AI coding and research assistant.',
      'Keep the language and intent of the original, keep every concrete detail, add structure where it helps.',
      'Answer with the rewritten prompt only: no preamble, no quotes, no tool calls.',
      '',
      '<request>',
      text.trim(),
      '</request>',
    ].join('\n');
    return { text: (await this.completeText(prompt, selection)) || text };
  }

  async autoTitle(sessionId: string): Promise<{ title: string }> {
    const session = this.load(sessionId);
    const messages = session.root?.uiMessages || session.file.root?.uiMessages || [];
    const firstUser = messages.find((message) => message.type === 'user')?.text;
    if (!firstUser) throw new RpcFailure('bad_request', 'The session has no message yet.');
    const answer = lastAssistantText(messages) || '';
    const prompt = [
      'Give this conversation a short title (at most 6 words, no quotes, no trailing period) in the language of the user.',
      'Answer with the title only, no tool calls.',
      '',
      `User: ${firstUser.slice(0, 2000)}`,
      answer ? `Assistant: ${answer}` : '',
    ].join('\n');
    const raw = await this.completeText(prompt, session.file.summary.selection);
    const title =
      raw
        .split('\n')[0]
        .replace(/^["'«“]+|["'»”.]+$/g, '')
        .trim()
        .slice(0, 80) || firstUser.slice(0, 60);
    await this.configure({ sessionId, title });
    return { title };
  }

  // -- shutdown -----------------------------------------------------------------------------------

  private async shutdown(): Promise<void> {
    for (const session of [...this.live.values()]) {
      if (session.root) this.persist(session);
      else if (session.persistTimer) this.persist(session);
      await this.closeSession(session);
    }
  }
}
