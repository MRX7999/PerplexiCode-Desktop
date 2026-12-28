/**
 * Dev-only mock transport: serves realistic fixtures without a sidecar, for UI work, Playwright e2e
 * and the docs screenshots. Selected with `?mock=1` (or `?mock=onboarding` for a first run with no
 * account); only available when `import.meta.env.DEV` or the build sets VITE_PCD_MOCK=1 (main.tsx
 * imports this module dynamically behind that check, so release builds do not contain it).
 *
 * Extra query parameters: `lang=en|ru`, `theme=dark|light`, `platform=darwin|win32|linux`.
 * State lives in memory and resets on reload. Unknown methods reject with code 'unsupported'.
 */
import type {
  AccountSummary,
  ContextItem,
  ContextReport,
  DeepPartial,
  DesktopSettings,
  Project,
  RpcError,
  RpcEventName,
  RpcEvents,
  RpcMethod,
  RpcParams,
  RpcResult,
  SessionSnapshot,
  UiMessage,
} from '@pcd/protocol';
import type { Transport } from './rpc';
import {
  HOME,
  REPO,
  answerFor,
  buildSnapshots,
  fuzzyScore,
  mockAccounts,
  mockComputeModes,
  mockInfo,
  mockLibrary,
  mockMcpCatalog,
  mockMcpServers,
  mockModels,
  mockModes,
  mockProjects,
  mockSettings,
  newSummary,
  repoFiles,
  sessionsDiff,
} from './rpc.mock.fixtures';

class MockFailure extends Error {
  constructor(
    readonly code: RpcError['code'],
    message: string,
  ) {
    super(message);
  }
}

type Handler<M extends RpcMethod> = (params: RpcParams<M>) => RpcResult<M> | Promise<RpcResult<M>>;
type Handlers = { [M in RpcMethod]?: Handler<M> };

function merge<T>(base: T, patch: unknown): T {
  if (typeof base !== 'object' || base === null || Array.isArray(base) || typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
    return (patch === undefined ? base : patch) as T;
  }
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(patch)) if (value !== undefined) out[key] = merge(out[key], value);
  return out as T;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// -- context inspector --------------------------------------------------------------------------
const contextReports = new Map<string, ContextReport>();

function recount(report: ContextReport): ContextReport {
  report.usedChars = report.items.filter((i) => !i.excluded && i.status !== 'omitted').reduce((sum, i) => sum + i.chars, 0);
  report.usageRatio = report.usedChars / report.maxChars;
  report.excludedCount = report.items.filter((i) => i.excluded).length;
  report.compactedCharsSaved = report.items.filter((i) => i.status === 'compacted').reduce((sum, i) => sum + (i.originalChars - i.chars), 0);
  return { ...report, items: report.items.map((i) => ({ ...i })) };
}

function contextReport(sessionId: string): ContextReport {
  let report = contextReports.get(sessionId);
  if (!report) {
    const item = (id: string, label: string, kind: ContextItem['kind'], chars: number, extra: Partial<ContextItem> = {}): ContextItem => ({
      id,
      label,
      kind,
      chars,
      originalChars: chars,
      status: 'included',
      reason: kind === 'message' || kind === 'tool_result' ? 'Recent turn' : 'Always included',
      preview: '',
      layer: kind === 'message' || kind === 'tool_result' || kind === 'compacted' ? 'task' : 'setup',
      excluded: false,
      removable: kind === 'mcp' || kind === 'repo_map' || kind === 'tool_result',
      ...extra,
    });
    report = {
      usedChars: 0,
      maxChars: 800_000,
      usageRatio: 0,
      autoCompactThresholdChars: 640_000,
      compactedCharsSaved: 0,
      excludedCount: 0,
      setup: { messages: 4, chars: 30_120 },
      items: [
        item('sys', 'System prompt', 'system', 18_400, { preview: 'You are PerplexiCode, a coding agent…' }),
        item('rules', 'AGENTS.md', 'rules', 2_310, { preview: '# Repository rules\n- Run npm test before committing…' }),
        item('mcp-github', 'MCP: github (14 tools)', 'mcp', 6_890, { preview: 'create_issue, list_pull_requests, …' }),
        item('repo-map', 'Repository map', 'repo_map', 2_520, { preview: 'app/src/App.tsx\napp/src/main.tsx\npackages/protocol/src/wire.ts…' }),
        item('compact-1', 'Summary of turns 1–12', 'compacted', 3_200, {
          originalChars: 48_700,
          status: 'compacted',
          reason: 'Auto-compacted at 80%',
          preview: 'The user asked to refactor the RPC layer…',
          compactionDetail: '12 messages → 1 summary',
        }),
        item('msg-13', 'User: run the tests', 'message', 140, { preview: 'Run the tests and fix what fails.' }),
        item('tool-14', 'Tool result: npm test', 'tool_result', 9_870, { preview: 'FAIL src/stores/sessions.test.ts…' }),
        item('tool-9', 'Tool result: read package-lock.json', 'tool_result', 0, {
          originalChars: 210_000,
          status: 'omitted',
          reason: 'Too large; replaced by a stub',
          preview: '[omitted]',
        }),
      ],
    };
    contextReports.set(sessionId, report);
  }
  return recount(report);
}

export function createMockTransport(search: string): Transport {
  const query = new URLSearchParams(search);
  const variant = query.get('mock') ?? '1';
  const language = query.get('lang') === 'ru' ? 'ru' : 'en';
  const theme = query.get('theme') === 'light' ? 'light' : query.get('theme') === 'system' ? 'system' : 'dark';
  const now = Date.now();
  const info = mockInfo();
  const platform = query.get('platform');
  if (platform === 'win32' || platform === 'linux' || platform === 'darwin') info.platform = platform;

  let settings: DesktopSettings = mockSettings(language, theme);
  let accounts: AccountSummary[] = variant === 'onboarding' || variant === 'keychain' ? [] : mockAccounts(now);
  let projects: Project[] = variant === 'onboarding' ? [] : mockProjects(now);
  const snapshots = variant === 'onboarding' ? new Map<string, SessionSnapshot>() : buildSnapshots(now, settings.defaults);
  let servers = mockMcpServers.map((s) => ({ ...s }));
  let seq = 0;
  let listener: (event: string, data: unknown) => void = () => undefined;

  const emit = <E extends RpcEventName>(event: E, data: RpcEvents[E]) => setTimeout(() => listener(event, data), 0);
  const nextId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq += 1)}`;

  const snapshot = (sessionId: string): SessionSnapshot => {
    const found = snapshots.get(sessionId);
    if (!found) throw new MockFailure('not_found', `Session ${sessionId} not found`);
    return found;
  };

  const upsert = (sessionId: string, message: UiMessage) => {
    const snap = snapshot(sessionId);
    const index = snap.messages.findIndex((m) => m.id === message.id);
    if (index < 0) snap.messages.push(message);
    else snap.messages[index] = message;
    emit('session.message', { sessionId, taskId: 'root', root: true, message });
  };

  const setState = (sessionId: string, state: SessionSnapshot['status']['state'], extra: Partial<SessionSnapshot['status']> = {}) => {
    const snap = snapshot(sessionId);
    snap.status = { ...snap.status, state, askId: undefined, askKind: undefined, ...extra };
    snap.summary = { ...snap.summary, state, askKind: extra.askKind, updatedAt: Date.now(), requestCount: snap.status.requestCount };
    emit('session.status', { sessionId, status: snap.status, context: snap.context });
    emit('session.updated', { summary: snap.summary });
  };

  /** Streams an answer into a session the way the sidecar does: same id re-sent while partial. */
  const stream = async (sessionId: string, text: string, startFrom = '', messageId = nextId('m')) => {
    const snap = snapshot(sessionId);
    const ts = Date.now();
    const api: UiMessage = {
      id: nextId('m'),
      ts,
      type: 'api_req',
      status: 'running',
      meta: { model: mockModels.find((m) => m.id === snap.summary.selection.baseModelId)?.label ?? 'Claude Sonnet 5' },
    };
    if (!startFrom) upsert(sessionId, api);
    setState(sessionId, 'running', { requestCount: snap.status.requestCount + 1 });
    const words = text.slice(startFrom.length).split(/(?<=\s)/);
    let out = startFrom;
    for (const word of words) {
      if (snapshot(sessionId).status.state !== 'running') return;
      out += word;
      upsert(sessionId, { id: messageId, ts, type: 'text', text: out, partial: true });
      await wait(35);
    }
    upsert(sessionId, { id: messageId, ts, type: 'text', text: out });
    if (!startFrom) upsert(sessionId, { ...api, status: 'done', meta: { ...api.meta, durationMs: Date.now() - ts, account: 'Personal' } });
    upsert(sessionId, {
      id: nextId('m'),
      ts: Date.now(),
      type: 'followup',
      suggestions: [{ text: language === 'ru' ? 'Расскажи подробнее' : 'Tell me more' }, { text: language === 'ru' ? 'Покажи пример' : 'Show an example' }],
    });
    snap.summary = { ...snap.summary, preview: out.slice(0, 120) };
    setState(sessionId, 'completed');
  };

  const handlers: Handlers = {
    'app.hello': () => info,
    'app.bootstrap': () => ({
      info,
      settings,
      accounts,
      sessions: [...snapshots.values()].map((s) => s.summary),
      projects,
      models: mockModels,
      computeModes: mockComputeModes,
      modes: mockModes,
      issues:
        variant === 'keychain'
          ? [
              {
                code: 'keychain_unavailable',
                message:
                  'System keychain unavailable. Unlock your keychain or enable a Secret Service provider. PCD_SECRET_BACKEND=file explicitly opts into local plaintext storage.',
              },
            ]
          : [],
    }),
    'app.doctor': () => ({
      checks: [
        { id: 'core', label: 'Core', ok: true, detail: `PerplexiCode-Kilo ${info.coreVersion}` },
        { id: 'keychain', label: 'Keychain', ok: true, detail: 'macOS Keychain' },
        { id: 'git', label: 'git', ok: true, detail: 'git version 2.47.1' },
      ],
    }),

    'settings.get': () => settings,
    'settings.update': ({ patch }: { patch: DeepPartial<DesktopSettings> }) => {
      settings = merge(settings, patch);
      emit('settings.changed', { settings });
      return settings;
    },
    'settings.reset': () => settings,
    'settings.setOpenAIKey': ({ apiKey }) => {
      settings = { ...settings, openai: { ...settings.openai, hasApiKey: apiKey.length > 0 } };
      emit('settings.changed', { settings });
      return settings.openai;
    },

    'settings.testOpenAI': () => {
      const url = settings.openai.baseUrl;
      if (!/^https?:\/\//.test(url) || url.includes('unreachable')) return { ok: false, detail: `connect ECONNREFUSED ${url || '(empty)'}`, models: [] };
      return { ok: true, detail: 'GET /v1/models: 200', models: ['llama3.2:latest', 'qwen2.5-coder:7b', 'deepseek-r1:14b'] };
    },

    'accounts.list': () => accounts,
    'accounts.addCookie': ({ cookie, alias }) => {
      if (cookie.trim().length < 20) throw new MockFailure('bad_request', 'This does not look like a Perplexity session cookie');
      const account: AccountSummary = {
        id: nextId('acc'),
        alias: alias || `Account ${accounts.length + 1}`,
        status: 'active',
        enabled: true,
        plan: 'pro',
        addedAt: new Date().toISOString(),
        queriesToday: 0,
        errorCount: 0,
        quotaLines: ['Pro searches: 600 left today'],
      };
      accounts = [...accounts, account];
      emit('accounts.changed', { accounts });
      return account;
    },
    'accounts.importCli': () => {
      const imported = mockAccounts(now).filter((a) => !accounts.some((b) => b.id === a.id));
      accounts = [...accounts, ...imported];
      emit('accounts.changed', { accounts });
      return { imported: imported.length, accounts };
    },
    'accounts.remove': ({ id }) => {
      accounts = accounts.filter((a) => a.id !== id);
      emit('accounts.changed', { accounts });
      return accounts;
    },
    'accounts.update': ({ id, ...patch }) => {
      accounts = accounts.map((a) => (a.id === id ? { ...a, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) } : a));
      emit('accounts.changed', { accounts });
      const found = accounts.find((a) => a.id === id);
      if (!found) throw new MockFailure('not_found', 'No such account');
      return found;
    },
    'accounts.refresh': () => accounts,

    'models.list': () => ({ models: mockModels, computeModes: mockComputeModes, modes: mockModes, defaultModelId: settings.defaults.selection.baseModelId }),

    'sessions.list': ({ kind, query: q, includeArchived }) =>
      [...snapshots.values()]
        .map((s) => s.summary)
        .filter((s) => (!kind || s.kind === kind) && (includeArchived || !s.archived) && (!q || s.title.toLowerCase().includes(q.toLowerCase()))),
    'sessions.create': (params) => {
      const id = nextId('s');
      const cwd = params.cwd ?? `${HOME}/.perplexicode/desktop/chats/${id}`;
      const summary = { ...newSummary(id, params.kind, cwd, Date.now(), settings.defaults), projectId: params.projectId, title: params.title ?? '' };
      if (params.mode) summary.mode = params.mode;
      if (params.selection) summary.selection = params.selection;
      if (params.permissionMode) summary.permissionMode = params.permissionMode;
      if (params.worktree !== undefined) summary.worktree = params.worktree;
      if (params.kind !== 'chat' && cwd === REPO) summary.branch = 'main';
      const snap: SessionSnapshot = {
        summary,
        messages: [],
        subtaskMessages: {},
        subtasks: [],
        todos: [],
        status: { state: 'idle', requestCount: 0 },
        checkpoints: [],
        context: { usedChars: 0, maxChars: 120_000 },
      };
      snapshots.set(id, snap);
      emit('session.updated', { summary });
      return snap;
    },
    'sessions.open': ({ sessionId }) => structuredClone(snapshot(sessionId)),
    'sessions.send': ({ sessionId, text }) => {
      const snap = snapshot(sessionId);
      const queued = snap.status.state === 'running';
      upsert(sessionId, { id: nextId('m'), ts: Date.now(), type: 'user', text });
      if (!snap.summary.title) {
        snap.summary = { ...snap.summary, title: text.trim().split('\n')[0].slice(0, 60) };
        emit('session.updated', { summary: snap.summary });
      }
      if (!queued) void stream(sessionId, answerFor(text, settings.ui.language));
      return { accepted: true, queued };
    },
    'sessions.respond': ({ sessionId, askId, response }) => {
      const snap = snapshot(sessionId);
      const message = snap.messages.find((m) => m.id === askId);
      if (!message?.ask) throw new MockFailure('not_found', 'No pending question with this id');
      upsert(sessionId, { ...message, ask: { ...message.ask, resolved: true, response }, status: response === 'no' ? 'rejected' : 'approved' });
      void stream(
        sessionId,
        response === 'no'
          ? language === 'ru'
            ? 'Хорошо, не применяю это изменение.'
            : 'Understood, I will not apply this change.'
          : language === 'ru'
            ? 'Изменение применено, тесты проходят.'
            : 'Applied the change; the tests pass.',
      );
      return { ok: true };
    },
    'sessions.abort': ({ sessionId }) => {
      setState(sessionId, 'aborted');
      return { ok: true };
    },
    'sessions.configure': ({ sessionId, selection, projectId, ...rest }) => {
      const snap = snapshot(sessionId);
      snap.summary = {
        ...snap.summary,
        ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)),
        selection: selection ? { ...snap.summary.selection, ...selection } : snap.summary.selection,
        projectId: projectId === null ? undefined : (projectId ?? snap.summary.projectId),
        updatedAt: rest.title !== undefined || rest.pinned !== undefined || rest.archived !== undefined ? snap.summary.updatedAt : Date.now(),
      };
      emit('session.updated', { summary: snap.summary });
      return snap.summary;
    },
    'sessions.delete': ({ sessionId }) => {
      snapshots.delete(sessionId);
      emit('session.deleted', { sessionId });
      return { ok: true };
    },
    'sessions.clearAll': ({ kind }) => {
      let deleted = 0;
      for (const [id, s] of snapshots) {
        if (!kind || s.summary.kind === kind) {
          snapshots.delete(id);
          emit('session.deleted', { sessionId: id });
          deleted += 1;
        }
      }
      return { deleted };
    },
    'sessions.export': ({ sessionId, format }) => {
      const snap = snapshot(sessionId);
      const slug = (snap.summary.title || 'session')
        .toLowerCase()
        .replace(/[^a-z0-9а-яё]+/gi, '-')
        .slice(0, 40);
      if (format === 'json') return { filename: `${slug}.json`, content: JSON.stringify(snap, null, 2) };
      const body = snap.messages
        .filter((m) => m.type === 'user' || m.type === 'text' || m.type === 'completion')
        .map((m) => `## ${m.type === 'user' ? 'User' : 'Assistant'}\n\n${m.text ?? ''}`)
        .join('\n\n');
      return { filename: `${slug}.md`, content: `# ${snap.summary.title}\n\n${body}\n` };
    },
    'sessions.rewind': ({ sessionId }) => snapshot(sessionId),
    'sessions.compact': () => ({ before: 64_000, after: 21_000 }),
    'sessions.worktree': ({ sessionId, action }) => {
      const snap = snapshot(sessionId);
      if (snap.status.worktreeCard)
        snap.status = { ...snap.status, worktreeCard: { ...snap.status.worktreeCard, state: action === 'apply' ? 'applied' : 'discarded' } };
      emit('session.status', { sessionId, status: snap.status });
      return snap.status;
    },
    'sessions.enhancePrompt': ({ text }) => ({ text: `${text.trim()}\n\nBe specific: list the files involved, the expected behaviour and how to verify it.` }),
    'sessions.autoTitle': ({ sessionId }) => ({ title: snapshot(sessionId).summary.title || 'New session' }),

    'projects.list': () => projects,
    'projects.create': ({ name, path, instructions }) => {
      const project: Project = {
        id: nextId('prj'),
        name,
        path,
        instructions: instructions ?? '',
        pinned: false,
        trusted: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      projects = [...projects, project];
      emit('projects.changed', { projects });
      return project;
    },
    'projects.update': ({ id, patch }) => {
      projects = projects.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: Date.now() } : p));
      emit('projects.changed', { projects });
      const found = projects.find((p) => p.id === id);
      if (!found) throw new MockFailure('not_found', 'No such project');
      return found;
    },
    'projects.delete': ({ id, deleteSessions }) => {
      projects = projects.filter((p) => p.id !== id);
      for (const [sid, s] of snapshots) {
        if (s.summary.projectId !== id) continue;
        if (deleteSessions) {
          snapshots.delete(sid);
          emit('session.deleted', { sessionId: sid });
        } else {
          s.summary = { ...s.summary, projectId: undefined };
          emit('session.updated', { summary: s.summary });
        }
      }
      emit('projects.changed', { projects });
      return { ok: true };
    },

    'fs.list': ({ path = '' }) => {
      const prefix = path ? `${path.replace(/\/$/, '')}/` : '';
      const entries = new Map<string, { name: string; path: string; kind: 'file' | 'dir'; size?: number }>();
      for (const [file, content] of Object.entries(repoFiles)) {
        if (!file.startsWith(prefix)) continue;
        const rest = file.slice(prefix.length);
        const [head, ...tail] = rest.split('/');
        const entryPath = prefix + head;
        entries.set(
          entryPath,
          tail.length ? { name: head, path: entryPath, kind: 'dir' } : { name: head, path: entryPath, kind: 'file', size: content.length },
        );
      }
      return { entries: [...entries.values()].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'dir' ? -1 : 1)) };
    },
    'fs.read': ({ path }) => {
      const content = repoFiles[path];
      if (content === undefined) throw new MockFailure('not_found', `${path} not found`);
      return { content, truncated: false, binary: false, size: content.length };
    },
    'fs.write': ({ path, content }) => {
      repoFiles[path] = content;
      return { ok: true };
    },
    'fs.search': ({ query: q, limit = 20 }) => ({
      paths: Object.keys(repoFiles)
        .map((path) => ({ path, score: fuzzyScore(path, q) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map((x) => x.path),
    }),
    'git.status': () => ({
      isRepo: true,
      branch: 'main',
      ahead: 1,
      behind: 0,
      changes: [
        { path: 'packages/sidecar/src/services/sessions.ts', status: 'modified', staged: false, additions: 9, deletions: 2 },
        { path: 'app/src/stores/sessions.ts', status: 'modified', staged: true, additions: 4, deletions: 1 },
        { path: 'tests/e2e/sidebar.spec.ts', status: 'untracked', staged: false, additions: 31, deletions: 0 },
      ],
    }),
    'git.diff': () => ({ unifiedDiff: sessionsDiff }),

    'mcp.list': () => ({ servers }),
    'mcp.catalog': () => ({ templates: mockMcpCatalog }),
    'mcp.setEnabled': ({ name, enabled }) => {
      servers = servers.map((s) => (s.name === name ? { ...s, enabled, status: enabled ? 'disconnected' : 'disabled' } : s));
      emit('mcp.changed', { servers });
      return { servers };
    },
    'mcp.connect': ({ name }) => {
      const server = servers.find((s) => s.name === name);
      if (!server) throw new MockFailure('not_found', `No MCP server ${name}`);
      return server;
    },
    'library.list': () => ({ items: mockLibrary }),
    'library.read': ({ name }) => ({
      content: `---\nname: ${name}\ndescription: ${mockLibrary.find((i) => i.name === name)?.description ?? ''}\n---\n\nInstructions of ${name}.\n`,
    }),
    'permissions.get': () => ({
      layers: [
        {
          scope: 'user',
          editable: true,
          path: `${HOME}/.claude/settings.json`,
          exists: true,
          allow: ['Bash(npm test:*)', 'Read(**)'],
          ask: ['Bash(git push:*)'],
          deny: ['Read(.env)'],
          defaultMode: 'default',
        },
        { scope: 'project', editable: true, path: `${REPO}/.claude/settings.json`, exists: true, allow: ['Bash(npm run lint)'], ask: [], deny: [] },
        { scope: 'local', editable: true, path: `${REPO}/.claude/settings.local.json`, exists: false, allow: [], ask: [], deny: [] },
      ],
    }),
    'hooks.list': () => ({
      hooks: [
        {
          event: 'PostToolUse',
          path: `${REPO}/.claude/settings.json`,
          matcher: 'Edit|Write',
          command: 'npx prettier --write "$CLAUDE_FILE_PATHS"',
          scope: 'project',
          trusted: true,
        },
      ],
    }),
    'trust.get': ({ cwd }) => ({ trusted: projects.some((p) => p.path === cwd && p.trusted), definesHooks: cwd === REPO, definesMcp: cwd === REPO }),
    'trust.set': ({ cwd, trusted }) => {
      const index = projects.findIndex((p) => p.path === cwd);
      if (index >= 0) {
        projects[index] = { ...projects[index]!, trusted, updatedAt: Date.now() };
        emit('projects.changed', { projects: [...projects] });
      }
      return { trusted };
    },
    'context.inspect': ({ sessionId }) => contextReport(sessionId),
    'context.setExcluded': ({ sessionId, itemId, excluded }) => {
      const report = contextReport(sessionId);
      const item = report.items.find((i) => i.id === itemId);
      if (!item) throw new MockFailure('not_found', `No context item ${itemId}`);
      if (!item.removable) throw new MockFailure('bad_request', `${item.label} cannot be excluded`);
      item.excluded = excluded;
      item.status = excluded ? 'excluded' : item.originalChars > item.chars ? 'compacted' : 'included';
      return recount(report);
    },
    'remote.status': () => ({ connected: false }),
  };

  return {
    kind: 'mock',
    async request(frame) {
      const handler = handlers[frame.method as RpcMethod] as ((params: unknown) => unknown) | undefined;
      await wait(40 + Math.random() * 60);
      if (!handler) return { id: frame.id, error: { code: 'unsupported', message: `${frame.method} is not part of the demo transport` } };
      try {
        return { id: frame.id, result: structuredClone(await handler(frame.params)) };
      } catch (error) {
        const code = error instanceof MockFailure ? error.code : 'internal';
        return { id: frame.id, error: { code, message: error instanceof Error ? error.message : String(error) } };
      }
    },
    subscribe(onEvent) {
      listener = onEvent;
      emit('app.ready', { info });
      // Keep the fixture that is "streaming" alive so the UI shows a live answer.
      const live = snapshots.get('s-chat-stream');
      const partial = live?.messages.find((m) => m.partial);
      if (live && partial?.text) {
        const full = `${partial.text} well under a second on a laptop, while SQLite has to walk rows one by one.\n\n| | SQLite | DuckDB |\n|---|---|---|\n| Storage | Row-oriented | Columnar |\n| Best at | Transactions, point lookups | Scans, aggregations |\n| 50M-row GROUP BY | Seconds to minutes | Sub-second |\n\nFor a read-mostly dashboard, use **DuckDB**; keep SQLite if the same file also takes many small writes.`;
        setTimeout(() => void stream('s-chat-stream', full, partial.text, partial.id), 600);
      }
    },
  };
}

/** Installs the mock as the transport of `rpc` (must run before '@/lib/rpc' is first imported). */
export function installMockTransport(search: string): void {
  (globalThis as { __PCD_TRANSPORT__?: Transport }).__PCD_TRANSPORT__ = createMockTransport(search);
}
