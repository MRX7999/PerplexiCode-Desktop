/**
 * Wire types shared by the sidecar (Node, runs the vendored PerplexiCode core) and the UI (webview).
 *
 * Rules of this file:
 *  - No imports. The UI must never pull core sources (they need Node typings); the sidecar proves that
 *    the real core types are assignable to these in packages/sidecar/src/typecheck/wireParity.ts.
 *  - Everything here is plain JSON. No functions, classes, Dates, Maps or Buffers.
 *  - Secrets (session tokens, cookies, OAuth tokens, API keys) are never part of a wire type.
 */

// ---------------------------------------------------------------------------------------------
// Conversation (mirrors core/upstream/src/agent/types.ts)
// ---------------------------------------------------------------------------------------------

export type DiffLine = { type: ' ' | '+' | '-' | '@'; text: string };

export type AskKind =
  'tool' | 'command' | 'followup' | 'completion_result' | 'mode_switch' | 'new_task' | 'request_limit' | 'mistake_limit' | 'api_failed' | 'resume_task';

export interface ToolInfo {
  name: string;
  path?: string;
  /** Short human readable description, for example "Read src/app.ts (lines 1-200)". */
  title: string;
  content?: string;
  diff?: DiffLine[];
  added?: number;
  removed?: number;
  isNewFile?: boolean;
  regex?: string;
  mode?: string;
  reason?: string;
  outsideWorkspace?: boolean;
  /** MCP server name (use_mcp_tool / access_mcp_resource). */
  server?: string;
  /** Target URL (web_fetch) or resource URI. */
  url?: string;
}

export type UiMessageType =
  'user' | 'text' | 'reasoning' | 'tool' | 'command' | 'completion' | 'followup' | 'error' | 'info' | 'checkpoint' | 'subtask' | 'api_req';

export interface UiMessage {
  id: string;
  ts: number;
  type: UiMessageType;
  text?: string;
  /** true while the message is still streaming; the same id is re-sent until partial is false/absent. */
  partial?: boolean;
  tool?: ToolInfo;
  command?: { command: string; cwd?: string; output?: string; exitCode?: number | null; running?: boolean; unconfirmed?: boolean };
  suggestions?: Array<{ text: string; mode?: string }>;
  ask?: { kind: AskKind; resolved: boolean; response?: 'yes' | 'no' | 'message'; autoApproved?: boolean };
  status?: 'pending' | 'approved' | 'rejected' | 'done' | 'error' | 'running';
  meta?: {
    model?: string;
    account?: string;
    citations?: string[];
    promptChars?: number;
    setupChars?: number;
    setupMessages?: number;
    followUp?: boolean;
    durationMs?: number;
    routeLine?: string;
    routedRole?: string;
  };
  checkpoint?: { seq: number; restored?: boolean };
  images?: string[];
  /** Desktop only (set by the sidecar on 'subtask' cards): taskId of the child task the card spawned. */
  subtaskId?: string;
}

export interface TodoItem {
  text: string;
  status: 'pending' | 'in_progress' | 'completed';
}

export type TaskState = 'idle' | 'running' | 'waiting' | 'completed' | 'aborted' | 'error';

export type TaskBannerPhase = 'waiting_approval' | 'retrying' | 'verifying' | 'needs_attention';

export interface TaskStateBanner {
  phase: TaskBannerPhase;
  label: string;
  reason: string;
  rule: string;
}

export interface WorktreeChangedFile {
  path: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  additions: number;
  deletions: number;
}

export interface WorktreeResultCard {
  worktreeName: string;
  worktreePath: string;
  mainRepoRoot: string;
  baseCommit: string;
  changedFiles: WorktreeChangedFile[];
  totalAdditions: number;
  totalDeletions: number;
  unifiedDiff: string;
  verify: {
    status: VerificationStatus;
    detail: string;
    editedFiles: string[];
  };
  state: 'pending' | 'applied' | 'discarded' | 'conflict';
  conflictFiles: string[];
  statusMessage?: string;
}

export interface TaskStatus {
  state: TaskState;
  askId?: string;
  askKind?: AskKind;
  requestCount: number;
  banner?: TaskStateBanner;
  /** Last request route line: "<requested> → <actual>, <reason>". */
  routeLine?: string;
  worktreeName?: string;
  worktreeWarning?: string;
  worktreeCard?: WorktreeResultCard;
}

export type VerificationStatus = 'verified' | 'needs_review' | 'failed' | 'blocked' | 'no_changes';

/** Claude Code compatible permission modes. */
export type PermissionMode = 'default' | 'acceptEdits' | 'plan' | 'bypassPermissions';

export type ComputeMode = 'search' | 'computer' | 'light' | 'standard' | 'high' | 'ultra' | 'research' | 'agentic_research' | 'labs';

export interface ModelSelection {
  baseModelId: string;
  thinking: boolean;
  /** undefined = follow the mode default. */
  webSearch?: boolean;
  computeMode?: ComputeMode;
}

/** Structured events of the agent loop (mirrors core/upstream/src/core/types.ts CoreEvent). */
export type CoreEvent =
  | { type: 'session_start'; mode: string; cwd: string; resumed: boolean }
  | { type: 'user'; text: string }
  | { type: 'request_start'; model: string }
  | {
      type: 'request_end';
      model: string;
      account?: string;
      promptChars: number;
      setupChars?: number;
      setupMessages?: number;
      durationMs: number;
      followUp: boolean;
      ok: boolean;
      error?: string;
      routeLine?: string;
    }
  | { type: 'assistant'; text: string; tools: string[] }
  | { type: 'tool_start'; tool: string; params: Record<string, string> }
  | { type: 'tool_end'; tool: string; ok: boolean; summary: string }
  | { type: 'denied'; tool: string; reason: string; source: string }
  | { type: 'command_start'; command: string; cwd: string }
  | { type: 'command_end'; command: string; exitCode: number | null; timedOut: boolean; outputTail: string }
  | { type: 'command_unconfirmed'; command: string; status: 'outcome not confirmed' }
  | { type: 'banner'; phase: TaskBannerPhase; label: string; reason: string; rule: string }
  | { type: 'file_edit'; path: string; created: boolean; added: number; removed: number; checkpoint: number }
  | { type: 'rewind'; checkpoint: number; restoredFiles: number; apiMessagesAfter: number }
  | { type: 'mode'; mode: string }
  | { type: 'compacted'; before: number; after: number }
  | { type: 'thread_rotated'; chars: number; limit: number; messages: number; maxMessages: number }
  | { type: 'completion'; result: string }
  | { type: 'verification'; status: VerificationStatus; detail: string }
  | { type: 'state'; state: string };

export type TimedCoreEvent = CoreEvent & { ts: number; seq: number; taskId: string };

// ---------------------------------------------------------------------------------------------
// Agent settings (mirrors AgentSettings of the core; all optional fields keep the core defaults)
// ---------------------------------------------------------------------------------------------

export interface AutoApproveSettings {
  enabled: boolean;
  read: boolean;
  readOutsideWorkspace: boolean;
  write: boolean;
  execute: boolean;
  modeSwitch: boolean;
  subtasks: boolean;
  todo: boolean;
  retry: boolean;
  mcp: boolean;
  web: boolean;
}

/** Roles of multi-model action routing (core/modelRouting.ts MODEL_ACTION_ROLES). */
export type ModelActionRole = 'architect' | 'code' | 'debug' | 'review' | 'ask' | 'orchestrator' | 'subtask' | 'quickEdit' | 'compact';

export interface ModelRouteRule {
  /** Base model id; undefined = inherit the picker model. */
  modelId?: string;
  thinking?: boolean;
  computeMode?: ComputeMode;
}

export interface ModelRoutingConfig {
  enabled: boolean;
  /** Omitted roles inherit the active picker selection. */
  roles: Partial<Record<ModelActionRole, ModelRouteRule>>;
}

export interface AgentSettings {
  autoApprove: AutoApproveSettings;
  allowedCommands: string[];
  deniedCommands: string[];
  maxRequests: number;
  maxReadLines: number;
  commandTimeoutSec: number;
  terminalOutputLines: number;
  webSearch: 'auto' | 'always' | 'never';
  contextStrategy: 'auto' | 'full' | 'thread';
  maxPromptChars: number;
  messageCharLimit?: number;
  toolResultMaxChars?: number;
  rulesInlineMaxChars?: number;
  threadContextChars?: number;
  threadMaxMessages?: number;
  contextLayers?: 'auto' | 'always' | 'off';
  threadToolResultMaxChars?: number;
  language: string;
  customInstructions: string;
  modeInstructions: Record<string, string>;
  diffEnabled: boolean;
  includeFileListOnStart: boolean;
  stopOnFallback?: boolean;
  repoMapEnabled?: boolean;
  repoMapMaxChars?: number;
  autoCompactThreshold?: number;
  autoCompactKeepSteps?: number;
  worktreeEnabled?: boolean;
  maxParallelSubtasks?: number;
  crossModelReview?: boolean;
  crossModelReviewModel?: string;
  autoSkills?: boolean;
  fullAuto?: boolean;
  skillRegistries?: Array<'clawhub' | 'skills-sh'>;
  projectMode?: boolean;
  projectAutoUpload?: boolean;
  projectMaxFiles?: number;
  windowsCompat?: boolean;
  modelRouting?: ModelRoutingConfig;
}

// ---------------------------------------------------------------------------------------------
// Desktop model: sessions, projects, accounts, models
// ---------------------------------------------------------------------------------------------

/**
 * The three workspaces of the app, like the Chat / Cowork / Code tabs of Claude Desktop.
 *  - chat:   conversation without a project folder (Ask mode by default, web search on).
 *  - cowork: an agentic task in a folder the user picked (Orchestrator mode, todo list, artifacts).
 *  - code:   a coding session in a repository (Code/Architect/Debug/Review, diffs, worktrees).
 */
export type SessionKind = 'chat' | 'cowork' | 'code';

export interface SessionSummary {
  id: string;
  kind: SessionKind;
  title: string;
  /** Absolute working directory. Chat sessions get a private scratch directory. */
  cwd: string;
  projectId?: string;
  mode: string;
  selection: ModelSelection;
  permissionMode: PermissionMode;
  fullAuto: boolean;
  worktree: boolean;
  state: TaskState;
  /** Set while the session waits for the user (approval, question). */
  askKind?: AskKind;
  pinned: boolean;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
  requestCount: number;
  /** First characters of the last assistant text, for the sidebar. */
  preview?: string;
  /** Git branch of cwd when it is a repository. */
  branch?: string;
  /** true when the session is loaded in the sidecar (has a live task object). */
  live: boolean;
}

export interface SubtaskSummary {
  taskId: string;
  parentId?: string;
  title: string;
  mode: string;
  state: TaskState;
}

export interface CheckpointSummary {
  seq: number;
  path: string;
  ts: number;
  created: boolean;
}

export interface SessionSnapshot {
  summary: SessionSummary;
  /** Messages of the root task in display order. Subtask messages carry their taskId in `subtasks`. */
  messages: UiMessage[];
  /** Messages of subtasks keyed by taskId. */
  subtaskMessages: Record<string, UiMessage[]>;
  subtasks: SubtaskSummary[];
  todos: TodoItem[];
  status: TaskStatus;
  checkpoints: CheckpointSummary[];
  /** Characters of context in use and the limit, for the composer meter. */
  context?: { usedChars: number; maxChars: number };
}

export interface Project {
  id: string;
  name: string;
  /** Folder of the project; absent for chat-only projects. */
  path?: string;
  /** Custom instructions added to every session of the project. */
  instructions: string;
  icon?: string;
  color?: string;
  pinned: boolean;
  /** true when the folder is trusted to run its hooks and stdio MCP servers. */
  trusted: boolean;
  createdAt: number;
  updatedAt: number;
}

export type AccountStatus = 'active' | 'rate_limited' | 'expired' | 'error' | 'disabled';
export type AccountPlan = 'free' | 'pro' | 'max' | 'enterprise' | 'unknown';

export interface AccountSummary {
  id: string;
  alias: string;
  status: AccountStatus;
  /** false when the user switched the account off (status 'disabled'). */
  enabled: boolean;
  plan?: AccountPlan;
  email?: string;
  /** Profile name fetched from the Perplexity account (capabilities.displayName). */
  displayName?: string;
  color?: string;
  addedAt: string;
  lastUsedAt?: string;
  queriesToday: number;
  cooldownUntil?: string;
  errorCount: number;
  /** Human readable quota lines ("Pro searches: 512 left"). */
  quotaLines: string[];
}

export interface ModelInfo {
  id: string;
  label: string;
  category: string;
  description: string;
  requiredPlan: AccountPlan;
  supportsThinking: boolean;
  provider?: string | null;
  isNew?: boolean;
  /** false when no enabled account can use the model. */
  available: boolean;
}

export interface ComputeModeOption {
  id: ComputeMode;
  label: string;
  shortLabel: string;
  description: string;
  requiredPlan: AccountPlan;
  /** false when no enabled account has the plan (always true for the OpenAI provider: not applicable). */
  available: boolean;
}

export interface ModeInfo {
  slug: string;
  name: string;
  icon: string;
  description: string;
  whenToUse: string;
  /** Which workspaces offer the mode in their picker. */
  kinds: SessionKind[];
}

export interface RoutingPreset {
  id: 'balanced' | 'flagship' | 'speed';
  label: string;
  description: string;
  requiredPlan: 'pro' | 'max';
  roles: Partial<Record<ModelActionRole, ModelRouteRule>>;
}

export interface RoutingRoleInfo {
  role: ModelActionRole;
  label: string;
  shortLabel: string;
  description: string;
  category: 'mode' | 'action';
}

export type ProviderKind = 'perplexity' | 'openai';

/** OpenAI-compatible endpoint (OpenAI, Ollama, LM Studio, vLLM, ...). The key lives in the keychain. */
export interface OpenAIProviderConfig {
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
}

export type ThemePreference = 'system' | 'dark' | 'light';
export type UiLanguage = 'en' | 'ru';

export interface UiSettings {
  theme: ThemePreference;
  language: UiLanguage;
  /** Global shortcut of the Quick Entry window in Tauri accelerator syntax, '' disables it. */
  quickEntryShortcut: string;
  launchAtLogin: boolean;
  closeToTray: boolean;
  notifications: boolean;
  /** Name a session with one short model request after its first answer. */
  autoTitle: boolean;
  /** Send with Enter (true) or with Cmd/Ctrl+Enter (false). */
  sendOnEnter: boolean;
  fontSize: number;
  showReasoning: boolean;
  reducedTransparency: boolean;
}

export interface SessionDefaults {
  selection: ModelSelection;
  permissionMode: PermissionMode;
  modeByKind: Record<SessionKind, string>;
}

export interface DesktopSettings {
  ui: UiSettings;
  agent: AgentSettings;
  defaults: SessionDefaults;
  provider: ProviderKind;
  openai: OpenAIProviderConfig;
  rotation: { enabled: boolean; maxRequestsPerMinute?: number };
}

export interface AppInfo {
  appVersion: string;
  /** Version and commit of the vendored PerplexiCode-Kilo core. */
  coreVersion: string;
  coreCommit: string;
  protocolVersion: number;
  platform: 'darwin' | 'win32' | 'linux';
  arch: string;
  home: string;
  /** ~/.perplexicode: shared with the extension and the pcode CLI. */
  dataDir: string;
  nodeVersion: string;
}

/** A file or folder entry of a workspace tree. `path` is POSIX-relative to the workspace root. */
export interface FsEntry {
  name: string;
  path: string;
  kind: 'file' | 'dir';
  size?: number;
  ignored?: boolean;
}

export interface GitFileChange {
  path: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed' | 'untracked' | 'conflicted';
  staged: boolean;
  additions?: number;
  deletions?: number;
}

export interface GitStatus {
  isRepo: boolean;
  branch?: string;
  ahead?: number;
  behind?: number;
  changes: GitFileChange[];
}

export interface Attachment {
  /** 'file' = path inside the workspace (sent as an @mention), 'image' = data URL, 'text' = pasted blob. */
  kind: 'file' | 'image' | 'text';
  name: string;
  path?: string;
  dataUrl?: string;
  text?: string;
}
