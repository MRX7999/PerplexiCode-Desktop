import * as os from 'node:os';
import * as path from 'node:path';
import type { AppInfo, DeepPartial, DesktopSettings, SessionKind } from '@pcd/protocol';
import { PROTOCOL_VERSION } from '@pcd/protocol';
import type { AgentTask, McpToolProvider } from '@core/agent/task';
import type { AgentHost } from '@core/agent/tools';
import type { ProjectSyncResult } from '@core/agent/projectSync';
import type { CoreSession } from '@core/core/runner';
import type { AccountSession } from '@core/api/types';
import type { AccountManager } from '@core/storage/accountManager';
import type { RpcServer } from './rpc/server';

/**
 * What every service gets. Services live in src/services/<area>.ts and export
 * `register<Area>(ctx: ServiceContext): void`, which calls ctx.rpc.register(...) for its methods.
 *
 * Every field below exists before the first register<Area>() call runs (main.ts builds them first),
 * so services may capture them at registration time. Late-bound cross-layer hooks go through
 * `ctx.providers` and are read lazily (at call time), so the registration order never matters.
 */
export interface ServiceContext {
  rpc: RpcServer;
  info: AppInfo;
  /** ~/.perplexicode (or $PERPLEXICODE_HOME) — shared with the extension and the pcode CLI. */
  dataDir: string;
  /** <dataDir>/desktop — state owned by the desktop app only. */
  desktopDir: string;
  /**
   * User home handed to every core call that takes `home` (~/.claude, ~/.perplexicode/agents ...):
   * dirname(dataDir) when dataDir ends with '.perplexicode', else dataDir. Tests point
   * PERPLEXICODE_HOME at <tmp>/.perplexicode so nothing under the real ~ is read.
   */
  userHome: string;
  log(level: 'debug' | 'info' | 'warn' | 'error', line: string): void;
  /** OS keychain through the shell when one is attached, else a 0600 file under desktopDir. */
  secrets: SecretStore;
  /** Persisted DesktopSettings (<desktopDir>/settings.json). */
  settings: SettingsAccess;
  /** Perplexity accounts (tokens stay inside the sidecar). */
  accounts: AccountsAccess;
  /** Live sessions of the session layer. */
  sessions: SessionsAccess;
  /** Hooks other layers install for the session layer; read them at call time. */
  providers: ServiceProviders;
  /** Runs on shutdown (shell.shutdown, SIGINT/SIGTERM, stdin closed). Awaited with a 5 s budget. */
  onShutdown(fn: () => void | Promise<void>): void;
}

export interface SecretStore {
  /** 'keychain' when the Tauri shell answered, 'file' otherwise (dev WebSocket, tests). */
  backend(): 'keychain' | 'file';
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface SettingsAccess {
  get(): DesktopSettings;
  update(patch: DeepPartial<DesktopSettings>): Promise<DesktopSettings>;
  /** Returns an unsubscribe function. */
  onDidChange(listener: (settings: DesktopSettings) => void): () => void;
}

export interface AccountsAccess {
  /** Initialized AccountManager backed by the desktop stores. */
  manager(): Promise<AccountManager>;
  /**
   * The account the rotation engine would use next, WITH tokens (for PerplexityProjectClient and the
   * like). Never put it, or anything derived from its tokens, into an RPC result, event or log.
   */
  selectAccount(): Promise<AccountSession | undefined>;
}

export interface LiveSessionInfo {
  sessionId: string;
  kind: SessionKind;
  /** Session cwd (the worktree path when the session runs in an isolated worktree). */
  cwd: string;
  projectId?: string;
}

export interface SessionsAccess {
  /** The CoreSession of a loaded session (undefined when it is only on disk). */
  getCoreSession(sessionId: string): CoreSession | undefined;
  /** Root AgentTask of a loaded session, after its first message. */
  getRootTask(sessionId: string): AgentTask | undefined;
  info(sessionId: string): LiveSessionInfo | undefined;
  /** Every cwd of a known session (live or persisted) and every project path. Used for fs/trust roots. */
  knownRoots(): string[];
}

export interface ServiceProviders {
  /** Shared MCP registry for a cwd; the session layer never disposes it. Installed by services/mcp.ts. */
  mcpFor?: (cwd: string) => Promise<McpToolProvider | undefined>;
  /** Folder trust (hooks, stdio MCP). Installed by services/permissions.ts. */
  isTrusted?: (cwd: string) => boolean;
  /** Persists an allow rule (Claude Code syntax, e.g. "Bash(npm test)") at project or user scope. */
  rememberRule?: (scope: 'project' | 'user', cwd: string, rule: string) => Promise<void>;
  /**
   * Remote core (services/remote.ts). While connected, new sessions that do not run in a worktree
   * execute their tools through createAgentHost() with remote cwd() as the session cwd.
   */
  /**
   * Perplexity Space sync for Project Mode (services/space.ts): handed to AgentTask as
   * prepareProjectContext. undefined result = no Space for this request.
   */
  space?: {
    prepare(cwd: string, priorityPaths: string[]): Promise<(ProjectSyncResult & { projectAccountId: string }) | undefined>;
  };
  remote?: {
    connected(): boolean;
    cwd(): string | undefined;
    createAgentHost(): AgentHost | undefined;
  };
}

export function resolveDataDir(): string {
  return process.env.PERPLEXICODE_HOME || path.join(os.homedir(), '.perplexicode');
}

export function resolveUserHome(dataDir: string): string {
  return path.basename(dataDir) === '.perplexicode' ? path.dirname(dataDir) : dataDir;
}

export function buildAppInfo(dataDir: string): AppInfo {
  return {
    appVersion: __PCD_APP_VERSION__,
    coreVersion: __PCD_CORE_VERSION__,
    coreCommit: __PCD_CORE_COMMIT__,
    protocolVersion: PROTOCOL_VERSION,
    platform: process.platform as AppInfo['platform'],
    arch: process.arch,
    home: os.homedir(),
    dataDir,
    nodeVersion: process.versions.node,
  };
}
