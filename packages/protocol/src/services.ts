/**
 * RPC contract of the service layer: MCP connectors, the agents/skills/presets library, permissions,
 * hooks, context inspector, remote core, Perplexity Project (Space) sync.
 *
 * OWNER: the sidecar services engineer. This seed lists the method names and first-draft shapes so the
 * UI can start; the owner replaces every `unknown`/loose shape with a precise wire type (declared in
 * this file, no imports from the core) within the first working hour and announces the change.
 */
import type { PermissionMode } from './wire';

export type McpTransportKind = 'stdio' | 'http' | 'sse';
export type McpScope = 'user' | 'project' | 'local';

export interface McpToolSummary {
  name: string;
  description: string;
}

export interface McpServerSummary {
  name: string;
  transport: McpTransportKind;
  scope: McpScope;
  /** Where the definition was read from (~/.claude.json, .mcp.json, ...). */
  source: string;
  enabled: boolean;
  status: 'disconnected' | 'connecting' | 'connected' | 'error' | 'needs_auth' | 'untrusted';
  error?: string;
  /** Command line or URL, with secrets redacted. */
  target: string;
  tools: McpToolSummary[];
  resources: number;
  prompts: string[];
  oauth?: { supported: boolean; loggedIn: boolean };
}

export interface McpCatalogField {
  key: string;
  label: string;
  secret: boolean;
  required: boolean;
  placeholder?: string;
  help?: string;
}

export interface McpCatalogTemplate {
  id: string;
  name: string;
  category: 'general' | 'security';
  description: string;
  transport: McpTransportKind;
  homepage?: string;
  fields: McpCatalogField[];
  /** Markdown setup guide (security tools). */
  guide?: string;
}

export type LibraryKind = 'agent' | 'skill' | 'preset';
export type LibraryScope = 'builtin' | 'user' | 'project';

export interface LibraryItem {
  kind: LibraryKind;
  name: string;
  description: string;
  scope: LibraryScope;
  /** Absolute path of the definition file when installed. */
  path?: string;
  installed: boolean;
  /** Tools of an agent, mode/agent of a preset, etc. */
  details: Record<string, string>;
}

export interface SkillSearchResult {
  id: string;
  name: string;
  description: string;
  registry: string;
  source: string;
  stars?: number;
}

export interface SkillScanReport {
  verdict: 'clean' | 'review' | 'blocked';
  findings: Array<{ rule: string; detail: string }>;
}

export interface PermissionRuleLayer {
  scope: 'user' | 'project' | 'local' | 'managed';
  path: string;
  exists: boolean;
  allow: string[];
  ask: string[];
  deny: string[];
  defaultMode?: PermissionMode;
}

export interface HookSummary {
  event: string;
  matcher: string;
  command: string;
  scope: 'user' | 'project' | 'local';
  trusted: boolean;
}

export interface ContextItem {
  id: string;
  label: string;
  kind: string;
  chars: number;
  excluded: boolean;
  removable: boolean;
}

export interface ContextReport {
  usedChars: number;
  maxChars: number;
  items: ContextItem[];
}

export interface RemoteCoreStatus {
  connected: boolean;
  endpoint?: string;
  remoteCwd?: string;
  error?: string;
}

export interface ProjectSpaceStatus {
  enabled: boolean;
  spaceName?: string;
  spaceUrl?: string;
  uploadedFiles: number;
  lastSyncAt?: number;
  error?: string;
}

export interface ServiceMethods {
  // -- MCP connectors -------------------------------------------------------------------------
  'mcp.list': { params: { cwd?: string }; result: { servers: McpServerSummary[] } };
  'mcp.catalog': { params: Record<string, never>; result: { templates: McpCatalogTemplate[] } };
  'mcp.install': { params: { templateId: string; values: Record<string, string>; scope: McpScope; cwd?: string }; result: { servers: McpServerSummary[] } };
  'mcp.add': {
    params: { name: string; transport: McpTransportKind; command?: string; args?: string[]; url?: string; env?: Record<string, string>; headers?: Record<string, string>; scope: McpScope; cwd?: string };
    result: { servers: McpServerSummary[] };
  };
  'mcp.remove': { params: { name: string; scope: McpScope; cwd?: string }; result: { servers: McpServerSummary[] } };
  'mcp.setEnabled': { params: { name: string; enabled: boolean; cwd?: string }; result: { servers: McpServerSummary[] } };
  /** Connects (or reconnects) and lists tools: the "Test" button. */
  'mcp.connect': { params: { name: string; cwd?: string }; result: McpServerSummary };
  'mcp.oauthLogin': { params: { name: string; cwd?: string }; result: McpServerSummary };
  'mcp.oauthLogout': { params: { name: string; cwd?: string }; result: McpServerSummary };

  // -- Library: subagents, skills, task presets ---------------------------------------------------
  'library.list': { params: { cwd?: string }; result: { items: LibraryItem[] } };
  'library.install': { params: { kind: LibraryKind; name: string; scope: 'user' | 'project'; cwd?: string }; result: { items: LibraryItem[] } };
  'library.create': { params: { kind: LibraryKind; name: string; description: string; body: string; scope: 'user' | 'project'; cwd?: string }; result: LibraryItem };
  'library.remove': { params: { kind: LibraryKind; name: string; scope: 'user' | 'project'; cwd?: string }; result: { items: LibraryItem[] } };
  'library.read': { params: { kind: LibraryKind; name: string; scope: LibraryScope; cwd?: string }; result: { content: string } };
  'skills.search': { params: { query: string }; result: { results: SkillSearchResult[] } };
  'skills.install': { params: { source: string; as?: string; scope: 'user' | 'project'; cwd?: string; allowRisky?: boolean }; result: { item: LibraryItem; scan: SkillScanReport } };

  // -- Permissions, trust, hooks ------------------------------------------------------------------
  'permissions.get': { params: { cwd?: string }; result: { layers: PermissionRuleLayer[] } };
  'permissions.setRules': { params: { scope: 'user' | 'project' | 'local'; cwd?: string; allow: string[]; ask: string[]; deny: string[]; defaultMode?: PermissionMode }; result: { layers: PermissionRuleLayer[] } };
  'trust.get': { params: { cwd: string }; result: { trusted: boolean; definesHooks: boolean; definesMcp: boolean } };
  'trust.set': { params: { cwd: string; trusted: boolean }; result: { trusted: boolean } };
  'hooks.list': { params: { cwd?: string }; result: { hooks: HookSummary[] } };

  // -- Context inspector --------------------------------------------------------------------------
  'context.inspect': { params: { sessionId: string }; result: ContextReport };
  'context.setExcluded': { params: { sessionId: string; itemId: string; excluded: boolean }; result: ContextReport };

  // -- Remote core (pcode serve) ------------------------------------------------------------------
  'remote.status': { params: Record<string, never>; result: RemoteCoreStatus };
  /** The bearer token is read from the keychain entry the shell stored; it is never a parameter. */
  'remote.connect': { params: { endpoint: string; remoteCwd?: string }; result: RemoteCoreStatus };
  'remote.disconnect': { params: Record<string, never>; result: RemoteCoreStatus };

  // -- Perplexity Project (Space) mode, experimental ------------------------------------------------
  'space.status': { params: { cwd: string }; result: ProjectSpaceStatus };
  'space.sync': { params: { cwd: string }; result: ProjectSpaceStatus };
  'space.reset': { params: { cwd: string }; result: ProjectSpaceStatus };
}

export interface ServiceEvents {
  'mcp.changed': { servers: McpServerSummary[] };
  'library.changed': { items: LibraryItem[] };
  'remote.changed': { status: RemoteCoreStatus };
  'space.changed': { cwd: string; status: ProjectSpaceStatus };
}
