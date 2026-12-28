import type { TaskStateBanner, ToolInfo } from '@pcd/protocol';
import { strings } from './strings';

/**
 * The vendored core emits English UI text (tool titles, banner reasons, route lines). These helpers
 * translate the known shapes on the UI side and keep the variable parts (paths, commands, URLs)
 * verbatim. Unknown text is shown unchanged.
 */
type T = typeof strings.t;
type Key = Parameters<T>[0];

type Rule = [RegExp, (m: RegExpExecArray, t: T) => string];

const TOOL_TITLES: Rule[] = [
  [/^Read MCP resource (.+) from (.+)$/, (m, t) => t('ttMcpResource', { uri: m[1]!, server: m[2]! })],
  [/^List MCP resources of (.+)$/, (m, t) => t('ttMcpResources', { server: m[1]! })],
  [/^List MCP resources$/, (_m, t) => t('ttMcpResourcesAll')],
  [/^Read (.+?) \(lines (\S+)-(\S+)\)$/, (m, t) => t('ttReadLines', { path: m[1]!, from: m[2]!, to: m[3] === 'end' ? t('ttEnd') : m[3]! })],
  [/^Read (.+)$/, (m, t) => t('ttRead', { path: m[1]! })],
  [/^List files in (.+?) \(recursive\)$/, (m, t) => t('ttListRecursive', { path: m[1]! })],
  [/^List files in (.+)$/, (m, t) => t('ttList', { path: m[1]! })],
  [/^Search (.+?) for (\/.*\/) in (.+)$/, (m, t) => t('ttSearchIn', { path: m[1]!, regex: m[2]!, pattern: m[3]! })],
  [/^Search (.+?) for (\/.*\/)$/, (m, t) => t('ttSearch', { path: m[1]!, regex: m[2]! })],
  [/^Glob (.+) in (.+)$/, (m, t) => t('ttGlob', { pattern: m[1]!, path: m[2]! })],
  [/^List definitions in (.+)$/, (m, t) => t('ttDefinitions', { path: m[1]! })],
  [/^Edit failed: (.+)$/, (m, t) => t('ttEditFailed', { path: m[1]! })],
  [/^Replace failed: (.+)$/, (m, t) => t('ttReplaceFailed', { path: m[1]! })],
  [/^Create (.+)$/, (m, t) => t('ttCreate', { path: m[1]! })],
  [/^Edit (.+)$/, (m, t) => t('ttEdit', { path: m[1]! })],
  [/^Updated todo list$/, (_m, t) => t('ttTodo')],
  [/^Switch to (.+) mode$/, (m, t) => t('ttSwitchMode', { mode: m[1]! })],
  [/^New subtask in (.+) mode$/, (m, t) => t('ttNewTask', { mode: m[1]! })],
  [/^Parallel subtasks \((\d+), limit (\d+)\)$/, (m, t) => t('ttParallel', { n: Number(m[1]), limit: Number(m[2]) })],
  [/^Fetch (.+)$/, (m, t) => t('ttFetch', { url: m[1]! })],
  [/^MCP (.+) \/ (.+)$/, (m, t) => t('ttMcp', { server: m[1]!, tool: m[2]! })],
  [/^Search skill registries for "(.*)"$/, (m, t) => t('ttFindSkill', { query: m[1]! })],
  [
    /^Install bundled skill "(.+?)" \((global|project)\)$/,
    (m, t) => t('ttInstallSkill', { name: m[1]!, scope: t(m[2] === 'global' ? 'ttScopeGlobal' : 'ttScopeProject') }),
  ],
  [
    /^Install skill "(.+?)" from (.+) \((global|project)\)$/,
    (m, t) => t('ttInstallSkill', { name: m[1]!, scope: t(m[3] === 'global' ? 'ttScopeGlobal' : 'ttScopeProject') }),
  ],
  [/^Blocked skill (.+?) from (.+)$/, (m, t) => t('ttBlockedSkill', { name: m[1]! })],
  [/^Blocked: (.+)$/, (m, t) => t('ttBlocked', { what: localizeActivity(m[1]!, t) })],
  [/^LSP (\S+) (.+)$/, (m, t) => t('ttLsp', { op: m[1]!, path: m[2]! })],
];

const ACTIVITY: Record<string, Key> = {
  'Reading file': 'act_read',
  'Listing files': 'act_list',
  Searching: 'act_search',
  'Listing definitions': 'act_definitions',
  'Writing file': 'act_write',
  'Preparing edit': 'act_edit',
  'Inserting content': 'act_insert',
  'Preparing command': 'act_command',
  'Switching mode': 'act_mode',
  'Creating subtask': 'act_subtask',
  'Finding files': 'act_glob',
  'Querying LSP': 'act_lsp',
  'Preparing replacement': 'act_replace',
  'Fetching URL': 'act_fetch',
  'Installing skill': 'act_skill',
  'Calling MCP tool': 'act_mcp',
  'Reading MCP resource': 'act_mcpResource',
};

function localizeActivity(text: string, t: T): string {
  for (const [en, key] of Object.entries(ACTIVITY)) {
    if (text === en) return t(key);
    if (text.startsWith(`${en} `)) return `${t(key)} ${text.slice(en.length + 1)}`;
  }
  return text;
}

function apply(rules: Rule[], text: string, t: T): string {
  for (const [re, fn] of rules) {
    const m = re.exec(text);
    if (m) return fn(m, t);
  }
  return text;
}

export function toolTitle(tool: Pick<ToolInfo, 'title' | 'name'>, t: T = strings.t): string {
  if (!tool.title) return tool.name;
  return apply(TOOL_TITLES, tool.title, t);
}

const BANNER_REASONS: Rule[] = [
  [/^Waiting for approval: (.+)$/s, (m, t) => t('brApproval', { what: apply(TOOL_TITLES, m[1]!, t) })],
  [/^Running this command requires approval: (.+)$/s, (m, t) => t('brCommand', { command: m[1]! })],
  [/^The command touches a protected config \((.+)\)$/, (m, t) => t('brProtectedCommand', { path: m[1]! })],
  [/^Unparseable shell syntax requires approval$/, (_m, t) => t('brUnparseable')],
  [/^Checking IDE diagnostics for (.+)$/, (m, t) => t('brDiagnostics', { path: m[1]! })],
  [/^Stopped by a hook$/, (_m, t) => t('brHook')],
];

export function bannerReason(reason: string, t: T = strings.t): string {
  return apply(BANNER_REASONS, reason, t);
}

export type RuleInfo = { label: string; settings?: 'permissions' | 'agent' | 'hooks' };

const AUTO_APPROVE_KIND: Partial<Record<string, Key>> = {
  enabled: 'aaAll',
  write: 'aaWrite',
  read: 'aaRead',
  execute: 'aaExecute',
  modeSwitch: 'aaModeSwitch',
  subtasks: 'aaSubtasks',
  tool: 'aaTool',
  retry: 'aaRetry',
  todo: 'aaTodo',
};

/** Human label for a core policy rule id (the raw id stays available as a tooltip). */
export function ruleInfo(rule: string, t: T = strings.t): RuleInfo {
  const auto = /^autoApprove\.(\w+)=false$/.exec(rule);
  if (auto) {
    const key = AUTO_APPROVE_KIND[auto[1]!];
    return { label: key ? t('ruleAutoApproveOff', { what: t(key) }) : t('rulePolicy'), settings: 'permissions' };
  }
  if (/^protected-config/.test(rule)) return { label: t('ruleProtected'), settings: 'permissions' };
  if (rule === 'deniedCommands' || rule === 'sudo' || rule === 'allowedCommands' || rule === 'shell.unparseable')
    return { label: t('ruleCommands'), settings: 'permissions' };
  if (/^(Bash|Edit|Read|WebFetch|mcp)/.test(rule)) return { label: t('rulePermission'), settings: 'permissions' };
  if (rule === 'rateLimit.rpm') return { label: t('ruleRateLimit'), settings: 'agent' };
  if (/^transport\./.test(rule)) return { label: t('ruleTransport') };
  if (/^hook\./.test(rule)) return { label: t('ruleHook'), settings: 'hooks' };
  if (/^ide\./.test(rule)) return { label: t('ruleDiagnostics') };
  if (/^skills\./.test(rule)) return { label: t('ruleSkills') };
  return { label: t('rulePolicy') };
}

export function bannerLabel(banner: TaskStateBanner, t: T = strings.t): string {
  return t(`banner_${banner.phase}` as const);
}

/**
 * "<requested> → <actual>, <reason>". Returns undefined when it carries no information
 * (served as requested, or an OpenAI-compatible provider where routing does not apply).
 */
export function routeText(line: string | undefined, openAiProvider: boolean, t: T = strings.t): string | undefined {
  if (!line || openAiProvider) return undefined;
  const m = /^(.*) → (.*), (.*)$/.exec(line);
  if (!m) return line;
  const [, requested, actual, reason] = m as unknown as [string, string, string, string];
  if (reason === 'as requested') return undefined;
  const served = actual.replace('(not reported)', `(${t('routeNotReported')})`);
  const why = reason === 'model chosen by server' ? t('routeServerChose') : reason;
  return t('routeLine', { requested, actual: served, reason: why });
}
