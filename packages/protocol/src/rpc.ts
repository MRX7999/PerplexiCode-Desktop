/**
 * RPC contract between the UI and the sidecar.
 *
 * Transport: newline-delimited JSON. In the packaged app the Tauri shell owns the sidecar's
 * stdin/stdout and relays frames (UI -> `invoke('rpc_call')`, sidecar -> `pcd://frame` events).
 * In browser development the UI talks to the same sidecar over a token-guarded loopback WebSocket
 * (`sidecar --dev-ws`). The frames are identical in both cases.
 *
 *   UI      -> sidecar   RpcRequest            {id, method, params}
 *   sidecar -> UI        RpcResponse           {id, result} | {id, error}
 *   sidecar -> UI        RpcEventFrame         {event, data}
 *   sidecar -> shell     HostRequest           {hostId, host, params}     (never reaches the UI)
 *   shell   -> sidecar   HostResponse          {hostId, result} | {hostId, error}
 *
 * Adding a method: add it to the matching *Methods interface here, implement it in
 * packages/sidecar/src/services/<area>.ts, and tell the UI peers. Never change the meaning of an
 * existing method without bumping PROTOCOL_VERSION.
 */
import type {
  AccountSummary,
  AgentSettings,
  AppInfo,
  Attachment,
  CheckpointSummary,
  ComputeModeOption,
  DesktopSettings,
  FsEntry,
  GitStatus,
  ModeInfo,
  ModelInfo,
  ModelRoutingConfig,
  ModelSelection,
  OpenAIProviderConfig,
  PermissionMode,
  Project,
  RoutingPreset,
  RoutingRoleInfo,
  SessionKind,
  SessionSnapshot,
  SessionSummary,
  SubtaskSummary,
  TaskStatus,
  TimedCoreEvent,
  TodoItem,
  UiMessage,
  UiSettings,
} from './wire';
import type { ServiceEvents, ServiceMethods } from './services';

export const PROTOCOL_VERSION = 1;

/** Deep partial for settings patches. */
export type DeepPartial<T> = T extends Array<infer _U> ? T : T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T;

export interface RpcRequest<M extends RpcMethod = RpcMethod> {
  id: string;
  method: M;
  params: RpcParams<M>;
}

export type RpcErrorCode =
  | 'bad_request'
  | 'not_found'
  | 'no_account'
  | 'not_trusted'
  | 'denied'
  | 'busy'
  | 'unsupported'
  /** The shell's OS keychain is locked/unavailable. Fails closed; PCD_SECRET_BACKEND=file opts into a plaintext 0600 file. */
  | 'keychain_unavailable'
  /** A file, diff or listing exceeds the transfer cap. */
  | 'too_large'
  | 'internal';

export interface RpcError {
  code: RpcErrorCode;
  message: string;
  data?: unknown;
}

export type RpcResponse = { id: string; result: unknown } | { id: string; error: RpcError };

export interface RpcEventFrame<E extends RpcEventName = RpcEventName> {
  event: E;
  data: RpcEvents[E];
}

// ---------------------------------------------------------------------------------------------
// Methods owned by the session layer (packages/sidecar/src/services/{app,settings,accounts,models,sessions,projects}.ts)
// ---------------------------------------------------------------------------------------------

export interface CreateSessionParams {
  kind: SessionKind;
  /** Working directory; omitted for chat sessions (a scratch directory is created). */
  cwd?: string;
  projectId?: string;
  mode?: string;
  selection?: ModelSelection;
  permissionMode?: PermissionMode;
  fullAuto?: boolean;
  /** Run in an isolated git worktree (code sessions in a repository). */
  worktree?: boolean;
  title?: string;
  /** Subagent or preset the session starts as. */
  agent?: string;
}

export interface SendParams {
  sessionId: string;
  text: string;
  attachments?: Attachment[];
}

export interface RespondParams {
  sessionId: string;
  /** Id of the UiMessage that carries the ask. */
  askId: string;
  response: 'yes' | 'no' | 'message';
  /** Feedback or answer text (response = 'message', or a comment on yes/no). */
  text?: string;
  images?: string[];
  /** Persist an allow rule so the same tool/command is not asked again: scope of the rule. */
  remember?: 'session' | 'project' | 'user';
}

export interface ConfigureSessionParams {
  sessionId: string;
  mode?: string;
  selection?: Partial<ModelSelection>;
  permissionMode?: PermissionMode;
  fullAuto?: boolean;
  worktree?: boolean;
  title?: string;
  pinned?: boolean;
  archived?: boolean;
  projectId?: string | null;
}

export interface CoreMethods {
  // -- app ------------------------------------------------------------------------------------
  'app.hello': { params: { clientVersion: string; protocolVersion: number }; result: AppInfo };
  /** One-shot bootstrap for the UI: everything the first paint needs. */
  'app.bootstrap': {
    params: Record<string, never>;
    result: {
      info: AppInfo;
      settings: DesktopSettings;
      accounts: AccountSummary[];
      sessions: SessionSummary[];
      projects: Project[];
      models: ModelInfo[];
      computeModes: ComputeModeOption[];
      modes: ModeInfo[];
      /** Problems the first paint must surface (e.g. keychain_unavailable: accounts could not be read). */
      issues: RpcError[];
    };
  };
  'app.doctor': { params: Record<string, never>; result: { checks: Array<{ id: string; label: string; ok: boolean; detail: string }> } };

  // -- settings -------------------------------------------------------------------------------
  'settings.get': { params: Record<string, never>; result: DesktopSettings };
  'settings.update': { params: { patch: DeepPartial<DesktopSettings> }; result: DesktopSettings };
  'settings.reset': { params: { section?: 'ui' | 'agent' | 'defaults' }; result: DesktopSettings };
  /** Stores the OpenAI-compatible API key in the keychain; '' removes it. */
  'settings.setOpenAIKey': { params: { apiKey: string }; result: OpenAIProviderConfig };
  /** Probes the saved OpenAI-compatible endpoint (GET {baseUrl}/models with the stored key). */
  'settings.testOpenAI': { params: Record<string, never>; result: { ok: boolean; detail: string; models: string[] } };

  // -- accounts (Perplexity subscription sessions; tokens never leave the sidecar/keychain) ------
  'accounts.list': { params: Record<string, never>; result: AccountSummary[] };
  /** Adds an account from a pasted cookie string or session token. */
  'accounts.addCookie': { params: { cookie: string; alias?: string }; result: AccountSummary };
  /** Imports the accounts of the pcode CLI / the extension ("Share Accounts with CLI"). */
  'accounts.importCli': { params: Record<string, never>; result: { imported: number; accounts: AccountSummary[] } };
  'accounts.remove': { params: { id: string }; result: AccountSummary[] };
  'accounts.update': { params: { id: string; alias?: string; enabled?: boolean; color?: string }; result: AccountSummary };
  /** Re-reads plan, quotas and the model catalog for every account. */
  'accounts.refresh': { params: Record<string, never>; result: AccountSummary[] };

  // -- models ---------------------------------------------------------------------------------
  'models.list': {
    params: { refresh?: boolean };
    result: { models: ModelInfo[]; computeModes: ComputeModeOption[]; modes: ModeInfo[]; defaultModelId: string };
  };
  'routing.get': { params: Record<string, never>; result: { config: ModelRoutingConfig; presets: RoutingPreset[]; roles: RoutingRoleInfo[] } };
  'routing.set': { params: { config: ModelRoutingConfig }; result: ModelRoutingConfig };
  'routing.applyPreset': { params: { presetId: string }; result: ModelRoutingConfig };
  'routing.reset': { params: Record<string, never>; result: ModelRoutingConfig };

  // -- sessions -------------------------------------------------------------------------------
  'sessions.list': { params: { kind?: SessionKind; projectId?: string; query?: string; includeArchived?: boolean }; result: SessionSummary[] };
  'sessions.create': { params: CreateSessionParams; result: SessionSnapshot };
  /** Loads a session (from disk if needed) and returns everything to render it. */
  'sessions.open': { params: { sessionId: string }; result: SessionSnapshot };
  /** Starts the task (first message) or continues it (follow-up / message while running is queued). */
  'sessions.send': { params: SendParams; result: { accepted: true; queued: boolean } };
  'sessions.respond': { params: RespondParams; result: { ok: true } };
  'sessions.abort': { params: { sessionId: string }; result: { ok: true } };
  'sessions.configure': { params: ConfigureSessionParams; result: SessionSummary };
  'sessions.delete': { params: { sessionId: string }; result: { ok: true } };
  'sessions.clearAll': { params: { kind?: SessionKind }; result: { deleted: number } };
  'sessions.export': { params: { sessionId: string; format: 'markdown' | 'json' }; result: { filename: string; content: string } };
  /** Restores files and conversation to the state before checkpoint `seq`. */
  'sessions.rewind': { params: { sessionId: string; seq: number }; result: SessionSnapshot };
  'sessions.compact': { params: { sessionId: string }; result: { before: number; after: number } };
  'sessions.worktree': { params: { sessionId: string; action: 'apply' | 'discard' }; result: TaskStatus };
  /** Rewrites a draft prompt into a clearer one with the current model. */
  'sessions.enhancePrompt': { params: { text: string; sessionId?: string }; result: { text: string } };
  /** Generates a short title from the first exchange. */
  'sessions.autoTitle': { params: { sessionId: string }; result: { title: string } };

  // -- projects -------------------------------------------------------------------------------
  'projects.list': { params: Record<string, never>; result: Project[] };
  'projects.create': { params: { name: string; path?: string; instructions?: string; icon?: string; color?: string }; result: Project };
  'projects.update': { params: { id: string; patch: Partial<Pick<Project, 'name' | 'path' | 'instructions' | 'icon' | 'color' | 'pinned'>> }; result: Project };
  'projects.delete': { params: { id: string; deleteSessions?: boolean }; result: { ok: true } };

  // -- workspace files (only inside the cwd of an existing session or the path of a project) ----
  'fs.list': { params: { root: string; path?: string; depth?: number }; result: { entries: FsEntry[] } };
  'fs.read': { params: { root: string; path: string; maxBytes?: number }; result: { content: string; truncated: boolean; binary: boolean; size: number } };
  'fs.write': { params: { root: string; path: string; content: string }; result: { ok: true } };
  /** Fuzzy file search for @mentions and the command palette. */
  'fs.search': { params: { root: string; query: string; limit?: number }; result: { paths: string[] } };
  'git.status': { params: { root: string }; result: GitStatus };
  'git.diff': { params: { root: string; path?: string; staged?: boolean }; result: { unifiedDiff: string } };
}

// ---------------------------------------------------------------------------------------------
// Events owned by the session layer
// ---------------------------------------------------------------------------------------------

export interface CoreEvents {
  /** The sidecar is ready to accept requests. */
  'app.ready': { info: AppInfo };
  /** A log line for the diagnostics drawer (never contains secrets). */
  'app.log': { level: 'debug' | 'info' | 'warn' | 'error'; line: string; ts: number };
  'settings.changed': { settings: DesktopSettings };
  'accounts.changed': { accounts: AccountSummary[] };
  /** Outcome of a sign-in window capture (shell.loginCookies). Never carries the cookie. */
  'accounts.loginResult': { ok: true; account: AccountSummary } | { ok: false; code: RpcErrorCode; message: string };
  'models.changed': { models: ModelInfo[] };
  /** Created, renamed, state change, pin, archive... */
  'session.updated': { summary: SessionSummary };
  'session.deleted': { sessionId: string };
  /** Upsert by message.id. `taskId` differs from the root for subtask messages. */
  'session.message': { sessionId: string; taskId: string; root: boolean; message: UiMessage };
  'session.messageRemoved': { sessionId: string; taskId: string; messageId: string };
  'session.status': { sessionId: string; status: TaskStatus; context?: { usedChars: number; maxChars: number } };
  'session.todos': { sessionId: string; todos: TodoItem[] };
  'session.subtasks': { sessionId: string; subtasks: SubtaskSummary[] };
  /** The root task's checkpoints (for /rewind) whenever they change: after an edit and after a rewind. */
  'session.checkpoints': { sessionId: string; checkpoints: CheckpointSummary[] };
  /** Raw structured core event (journal entry) for the activity timeline and notifications. */
  'session.event': { sessionId: string; event: TimedCoreEvent };
  'projects.changed': { projects: Project[] };
}

// ---------------------------------------------------------------------------------------------
// Assembled maps
// ---------------------------------------------------------------------------------------------

export type RpcMethods = CoreMethods & ServiceMethods;
export type RpcEvents = CoreEvents & ServiceEvents;
export type RpcMethod = keyof RpcMethods;
export type RpcEventName = keyof RpcEvents;
export type RpcParams<M extends RpcMethod> = RpcMethods[M]['params'];
export type RpcResult<M extends RpcMethod> = RpcMethods[M]['result'];

/** What the UI codes against; implemented by app/src/lib/rpc (Tauri and dev-WebSocket transports). */
export interface RpcClient {
  call<M extends RpcMethod>(method: M, params: RpcParams<M>): Promise<RpcResult<M>>;
  on<E extends RpcEventName>(event: E, listener: (data: RpcEvents[E]) => void): () => void;
}

// ---------------------------------------------------------------------------------------------
// Host requests: sidecar -> Tauri shell. The UI never sees these frames.
// ---------------------------------------------------------------------------------------------

export interface HostMethods {
  /** OS keychain (macOS Keychain, Windows Credential Manager, Secret Service). */
  'secrets.get': { params: { key: string }; result: { value: string | null } };
  'secrets.set': { params: { key: string; value: string }; result: { ok: true } };
  'secrets.delete': { params: { key: string }; result: { ok: true } };
  /** Native notification, shown only when the window is not focused. */
  notify: { params: { title: string; body: string; sessionId?: string }; result: { shown: boolean } };
}

export type HostMethod = keyof HostMethods;

export interface HostRequest<M extends HostMethod = HostMethod> {
  hostId: string;
  host: M;
  params: HostMethods[M]['params'];
}

export type HostResponse = { hostId: string; result: unknown } | { hostId: string; error: RpcError };

/** Shell -> sidecar notifications (no response). */
export interface ShellNotifications {
  /** Cookies captured by the isolated login window; goes straight to accounts, never to the UI. */
  'shell.loginCookies': { cookie: string; alias?: string };
  'shell.windowFocus': { focused: boolean };
  'shell.shutdown': Record<string, never>;
}

export interface ShellNotificationFrame<N extends keyof ShellNotifications = keyof ShellNotifications> {
  shell: N;
  data: ShellNotifications[N];
}

export type { UiSettings, AgentSettings };
