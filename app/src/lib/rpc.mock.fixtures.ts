/**
 * Fixtures of the dev mock transport (rpc.mock.ts). Rich on purpose: QA and the docs screenshots use
 * them. Everything is fictional: no real account, cookie or path of the user's machine.
 */
import type {
  AccountSummary,
  AgentSettings,
  AppInfo,
  ComputeModeOption,
  DesktopSettings,
  DiffLine,
  LibraryItem,
  McpCatalogTemplate,
  McpServerSummary,
  ModeInfo,
  ModelInfo,
  Project,
  SessionKind,
  SessionSnapshot,
  SessionSummary,
  UiMessage,
} from '@pcd/protocol';
import { PROTOCOL_VERSION } from '@pcd/protocol';

export const HOME = '/Users/demo';
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export function mockInfo(): AppInfo {
  return {
    appVersion: '0.1.0',
    coreVersion: '4.6.0',
    coreCommit: '3f9c2a17b0d84e6a9c51f2e7d0a4b8c6e1f3a5d9',
    protocolVersion: PROTOCOL_VERSION,
    platform: 'darwin',
    arch: 'arm64',
    home: HOME,
    dataDir: `${HOME}/.perplexicode`,
    nodeVersion: 'v24.11.0',
  };
}

export const agentDefaults: AgentSettings = {
  autoApprove: {
    enabled: true,
    read: true,
    readOutsideWorkspace: false,
    write: false,
    execute: false,
    modeSwitch: true,
    subtasks: true,
    todo: true,
    retry: true,
    mcp: false,
    web: true,
  },
  allowedCommands: ['npm test', 'npm run lint', 'git status', 'git diff'],
  deniedCommands: ['rm -rf /', 'git push --force'],
  maxRequests: 60,
  maxReadLines: 500,
  commandTimeoutSec: 120,
  terminalOutputLines: 400,
  webSearch: 'auto',
  contextStrategy: 'auto',
  maxPromptChars: 120_000,
  language: 'en',
  customInstructions: '',
  modeInstructions: {},
  diffEnabled: true,
  includeFileListOnStart: true,
  worktreeEnabled: true,
  maxParallelSubtasks: 3,
  autoSkills: true,
  fullAuto: false,
};

export function mockSettings(language: 'en' | 'ru', theme: 'dark' | 'light' | 'system'): DesktopSettings {
  return {
    ui: {
      theme,
      language,
      quickEntryShortcut: 'Alt+Space',
      launchAtLogin: false,
      closeToTray: true,
      notifications: true,
      sendOnEnter: true,
      fontSize: 14,
      showReasoning: true,
      reducedTransparency: false,
      autoTitle: true,
    },
    agent: { ...agentDefaults, language },
    defaults: {
      selection: { baseModelId: 'claude_sonnet_5', thinking: true, computeMode: 'search' },
      permissionMode: 'default',
      modeByKind: { chat: 'ask', cowork: 'orchestrator', code: 'code' },
    },
    provider: 'perplexity',
    openai: { baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen3-coder:30b', hasApiKey: false },
    rotation: { enabled: true, maxRequestsPerMinute: 20 },
  };
}

export function mockAccounts(now: number): AccountSummary[] {
  return [
    {
      id: 'acc-main',
      alias: 'Personal',
      status: 'active',
      enabled: true,
      plan: 'max',
      email: 'demo@example.com',
      displayName: 'Demo User',
      color: '#9ca9ff',
      addedAt: new Date(now - 40 * DAY).toISOString(),
      lastUsedAt: new Date(now - 4 * MIN).toISOString(),
      queriesToday: 37,
      errorCount: 0,
      quotaLines: ['Pro searches: unlimited', 'Research: 182 left this month', 'Labs: 46 left this month'],
    },
    {
      id: 'acc-work',
      alias: 'Work',
      status: 'rate_limited',
      enabled: true,
      plan: 'pro',
      email: 'demo.work@example.com',
      displayName: 'Demo Work',
      color: '#7dd3fc',
      addedAt: new Date(now - 12 * DAY).toISOString(),
      lastUsedAt: new Date(now - 26 * MIN).toISOString(),
      queriesToday: 112,
      cooldownUntil: new Date(now + 14 * MIN).toISOString(),
      errorCount: 2,
      quotaLines: ['Pro searches: 304 left today'],
    },
  ];
}

export const mockModels: ModelInfo[] = [
  {
    id: 'pplx_pro',
    label: 'Best',
    category: 'Auto',
    description: 'Picks the best model for each request',
    requiredPlan: 'pro',
    supportsThinking: false,
    provider: 'PERPLEXITY',
    available: true,
  },
  {
    id: 'claude_sonnet_5',
    label: 'Claude Sonnet 5',
    category: 'Anthropic',
    description: "Anthropic's fast, capable model",
    requiredPlan: 'pro',
    supportsThinking: true,
    provider: 'ANTHROPIC',
    isNew: true,
    available: true,
  },
  {
    id: 'claude_opus_48',
    label: 'Claude Opus 4.8',
    category: 'Anthropic',
    description: "Anthropic's most capable model",
    requiredPlan: 'max',
    supportsThinking: true,
    provider: 'ANTHROPIC',
    available: true,
  },
  {
    id: 'gpt56_sol',
    label: 'GPT-5.6 Sol',
    category: 'OpenAI',
    description: "OpenAI's most powerful model",
    requiredPlan: 'pro',
    supportsThinking: true,
    provider: 'OPENAI',
    available: true,
  },
  {
    id: 'gpt56_terra',
    label: 'GPT-5.6 Terra',
    category: 'OpenAI',
    description: "OpenAI's versatile model",
    requiredPlan: 'pro',
    supportsThinking: true,
    provider: 'OPENAI',
    available: true,
  },
  {
    id: 'gemini_35_pro',
    label: 'Gemini 3.5 Pro',
    category: 'Google',
    description: "Google's latest model",
    requiredPlan: 'pro',
    supportsThinking: true,
    provider: 'GOOGLE',
    available: true,
  },
  {
    id: 'grok_5',
    label: 'Grok 5',
    category: 'xAI',
    description: "xAI's latest model",
    requiredPlan: 'pro',
    supportsThinking: true,
    provider: 'XAI',
    available: true,
  },
  {
    id: 'sonar',
    label: 'Sonar',
    category: 'Perplexity',
    description: "Perplexity's fast model",
    requiredPlan: 'free',
    supportsThinking: false,
    provider: 'PERPLEXITY',
    available: true,
  },
  {
    id: 'kimi_k3',
    label: 'Kimi K3',
    category: 'Moonshot',
    description: 'Open-weights model hosted by Perplexity',
    requiredPlan: 'max',
    supportsThinking: true,
    provider: 'MOONSHOT',
    isNew: true,
    available: false,
  },
];

export const mockComputeModes: ComputeModeOption[] = [
  { id: 'search', label: 'Search', shortLabel: 'Search', description: 'Fast answers with sources', requiredPlan: 'free', available: true },
  { id: 'standard', label: 'Standard', shortLabel: 'Std', description: 'Balanced reasoning', requiredPlan: 'pro', available: true },
  { id: 'high', label: 'High effort', shortLabel: 'High', description: 'Deeper reasoning, slower', requiredPlan: 'pro', available: true },
  { id: 'research', label: 'Research', shortLabel: 'Research', description: 'Multi-step research report', requiredPlan: 'pro', available: true },
  { id: 'labs', label: 'Labs', shortLabel: 'Labs', description: 'Builds files, apps and dashboards', requiredPlan: 'max', available: true },
];

export const mockModes: ModeInfo[] = [
  { slug: 'code', name: 'Code', icon: 'code', description: 'Write, modify and refactor code', whenToUse: 'Implementation work', kinds: ['code', 'cowork'] },
  {
    slug: 'architect',
    name: 'Architect',
    icon: 'layers',
    description: 'Plan and design before implementation',
    whenToUse: 'Design and planning',
    kinds: ['code', 'cowork', 'chat'],
  },
  {
    slug: 'ask',
    name: 'Ask',
    icon: 'message-circle',
    description: 'Answers and explanations, no edits',
    whenToUse: 'Questions',
    kinds: ['code', 'cowork', 'chat'],
  },
  { slug: 'debug', name: 'Debug', icon: 'bug', description: 'Diagnose and fix problems', whenToUse: 'Bugs and failures', kinds: ['code', 'cowork'] },
  {
    slug: 'orchestrator',
    name: 'Orchestrator',
    icon: 'workflow',
    description: 'Splits work into subtasks for other modes',
    whenToUse: 'Large multi-step tasks',
    kinds: ['code', 'cowork'],
  },
  {
    slug: 'review',
    name: 'Review',
    icon: 'shield-check',
    description: 'Reviews local changes for bugs and regressions',
    whenToUse: 'Before committing',
    kinds: ['code'],
  },
];

export function mockProjects(now: number): Project[] {
  return [
    {
      id: 'prj-desktop',
      name: 'perplexicode-desktop',
      path: `${HOME}/dev/perplexicode-desktop`,
      instructions: 'TypeScript strict. Tests with vitest. Never edit core/upstream.',
      pinned: true,
      trusted: true,
      createdAt: now - 20 * DAY,
      updatedAt: now - 2 * HOUR,
    },
    {
      id: 'prj-site',
      name: 'marketing-site',
      path: `${HOME}/dev/marketing-site`,
      instructions: '',
      pinned: false,
      trusted: false,
      createdAt: now - 9 * DAY,
      updatedAt: now - 3 * DAY,
    },
    {
      id: 'prj-notes',
      name: 'Research notes',
      instructions: 'Answer concisely, cite sources, prefer primary sources.',
      pinned: false,
      trusted: false,
      createdAt: now - 30 * DAY,
      updatedAt: now - 6 * DAY,
    },
  ];
}

// ------------------------------------------------------------------------------------------------
// Workspace files (one fake repository)
// ------------------------------------------------------------------------------------------------

export const REPO = `${HOME}/dev/perplexicode-desktop`;

export const repoFiles: Record<string, string> = {
  'README.md': '# PerplexiCode Desktop\n\nNative desktop app for PerplexiCode.\n',
  'package.json': '{\n  "name": "perplexicode-desktop",\n  "private": true,\n  "workspaces": ["app", "packages/*"]\n}\n',
  'app/src/App.tsx': "import { Shell } from './features/shell';\n\nexport function App() {\n  return <Shell />;\n}\n",
  'app/src/main.tsx':
    "import { createRoot } from 'react-dom/client';\nimport { App } from './App';\n\ncreateRoot(document.getElementById('root')!).render(<App />);\n",
  'app/src/lib/rpc.ts': 'export const rpc = createClient();\n',
  'app/src/stores/sessions.ts': "import { create } from 'zustand';\n\nexport const useSessions = create(() => ({ summaries: {} }));\n",
  'packages/sidecar/src/main.ts':
    "import { startServer } from './rpc/server';\n\nconst server = startServer(process.stdin, process.stdout);\nprocess.on('SIGTERM', () => server.close());\n",
  'packages/sidecar/src/rpc/server.ts':
    'export function startServer(input: NodeJS.ReadableStream, output: NodeJS.WritableStream) {\n  const pending = new Map<string, () => void>();\n  return { close: () => pending.clear() };\n}\n',
  'packages/sidecar/src/services/sessions.ts':
    'export class SessionsService {\n  private readonly sessions = new Map<string, unknown>();\n\n  list() {\n    return [...this.sessions.keys()];\n  }\n}\n',
  'packages/protocol/src/wire.ts': 'export type SessionKind = "chat" | "cowork" | "code";\n',
  'src-tauri/src/main.rs': 'fn main() {\n    perplexicode_desktop::run();\n}\n',
  'src-tauri/tauri.conf.json': '{\n  "productName": "PerplexiCode"\n}\n',
  'docs/index.md': '# Documentation\n',
  'tests/e2e/smoke.spec.ts': "import { test } from '@playwright/test';\n\ntest('opens', async ({ page }) => {\n  await page.goto('/');\n});\n",
};

export function fuzzyScore(path: string, query: string): number {
  const p = path.toLowerCase();
  const q = query.toLowerCase().replace(/\s+/g, '');
  if (!q) return 1;
  let score = 0;
  let index = -1;
  for (const ch of q) {
    const next = p.indexOf(ch, index + 1);
    if (next < 0) return 0;
    score += next === index + 1 ? 3 : 1;
    index = next;
  }
  if (p.endsWith(q) || p.split('/').pop()?.startsWith(q)) score += 10;
  return score;
}

// ------------------------------------------------------------------------------------------------
// Sessions
// ------------------------------------------------------------------------------------------------

const diffLines: DiffLine[] = [
  { type: '@', text: '@@ -1,6 +1,14 @@' },
  { type: ' ', text: 'export class SessionsService {' },
  { type: '-', text: '  private readonly sessions = new Map<string, unknown>();' },
  { type: '+', text: '  private readonly sessions = new Map<string, LiveSession>();' },
  { type: '+', text: '  private readonly order: string[] = [];' },
  { type: ' ', text: '' },
  { type: ' ', text: '  list() {' },
  { type: '-', text: '    return [...this.sessions.keys()];' },
  { type: '+', text: '    return this.order' },
  { type: '+', text: '      .map((id) => this.sessions.get(id))' },
  { type: '+', text: '      .filter((s): s is LiveSession => Boolean(s))' },
  { type: '+', text: '      .map((s) => s.summary());' },
  { type: ' ', text: '  }' },
  { type: '+', text: '' },
  { type: '+', text: '  touch(id: string) {' },
  { type: '+', text: '    this.order.splice(this.order.indexOf(id), 1);' },
  { type: '+', text: '    this.order.unshift(id);' },
  { type: '+', text: '  }' },
  { type: ' ', text: '}' },
];

export const sessionsDiff = `diff --git a/packages/sidecar/src/services/sessions.ts b/packages/sidecar/src/services/sessions.ts
--- a/packages/sidecar/src/services/sessions.ts
+++ b/packages/sidecar/src/services/sessions.ts
${diffLines.map((l) => (l.type === '@' ? l.text : `${l.type}${l.text}`)).join('\n')}
`;

interface Seed {
  summary: Omit<SessionSummary, 'selection' | 'permissionMode' | 'fullAuto' | 'worktree' | 'live' | 'requestCount' | 'pinned' | 'archived'> &
    Partial<SessionSummary>;
  messages: UiMessage[];
  extra?: Partial<SessionSnapshot>;
}

function msg(id: string, ts: number, type: UiMessage['type'], fields: Partial<UiMessage> = {}): UiMessage {
  return { id, ts, type, ...fields };
}

const CHAT_DIR = `${HOME}/.perplexicode/desktop/chats`;

function seeds(now: number): Seed[] {
  const t = (minutesAgo: number) => now - minutesAgo * MIN;
  return [
    // ---------------------------------------------------------------- chat
    {
      summary: {
        id: 's-chat-rust',
        kind: 'chat',
        title: 'Rust ownership vs. borrowing',
        cwd: `${CHAT_DIR}/s-chat-rust`,
        mode: 'ask',
        state: 'completed',
        createdAt: t(50),
        updatedAt: t(42),
        preview: 'Ownership moves a value; borrowing lends a reference…',
      },
      messages: [
        msg('m1', t(50), 'user', { text: 'Explain Rust ownership vs. borrowing with one short example each.' }),
        msg('m2', t(50), 'api_req', { status: 'done', meta: { model: 'Claude Sonnet 5', account: 'Personal', durationMs: 4200, promptChars: 2140 } }),
        msg('m3', t(49), 'reasoning', { text: 'The user wants a concise comparison. Show a move, then a shared and a mutable borrow.' }),
        msg('m4', t(49), 'text', {
          text: '**Ownership** moves a value: after the move, the old binding cannot be used.\n\n```rust\nlet a = String::from("hi");\nlet b = a; // a is moved into b\n// println!("{a}"); // error: borrow of moved value\n```\n\n**Borrowing** lends a reference without moving:\n\n```rust\nfn len(s: &String) -> usize { s.len() }\nlet s = String::from("hello");\nlet n = len(&s); // s is still usable\n```\n\nRules: any number of `&T` **or** exactly one `&mut T` at a time [1].',
          meta: {
            citations: [
              'https://doc.rust-lang.org/book/ch04-01-what-is-ownership.html',
              'https://doc.rust-lang.org/book/ch04-02-references-and-borrowing.html',
            ],
          },
        }),
        msg('m5', t(42), 'followup', {
          suggestions: [{ text: 'What are lifetimes?' }, { text: 'When should I use Rc<RefCell<T>>?' }, { text: 'Show a borrow checker error and its fix' }],
        }),
      ],
    },
    {
      summary: {
        id: 's-chat-stream',
        kind: 'chat',
        title: 'Compare SQLite and DuckDB for analytics',
        cwd: `${CHAT_DIR}/s-chat-stream`,
        mode: 'ask',
        state: 'running',
        createdAt: t(2),
        updatedAt: t(0),
        preview: 'DuckDB is a columnar engine…',
      },
      messages: [
        msg('m1', t(2), 'user', { text: 'Compare SQLite and DuckDB for a local analytics dashboard with ~50M rows.' }),
        msg('m2', t(2), 'api_req', { status: 'running', meta: { model: 'GPT-5.6 Sol' } }),
        msg('m3', t(1), 'text', {
          partial: true,
          text: '**DuckDB** is a columnar, vectorised engine built for analytical scans, so aggregations over 50M rows typically run in',
        }),
      ],
    },
    {
      summary: {
        id: 's-chat-trip',
        kind: 'chat',
        title: 'Weekend in Kazan: itinerary',
        cwd: `${CHAT_DIR}/s-chat-trip`,
        mode: 'ask',
        state: 'completed',
        createdAt: t(26 * 60),
        updatedAt: t(25 * 60),
        preview: 'Day 1: Kremlin and Kul Sharif mosque…',
        pinned: true,
      },
      messages: [
        msg('m1', t(26 * 60), 'user', { text: 'Plan a relaxed two-day weekend in Kazan in winter.' }),
        msg('m2', t(26 * 60), 'text', {
          text: '**Day 1** — Kazan Kremlin and Kul Sharif mosque in the morning, lunch on Bauman Street, evening at the Old Tatar Quarter.\n\n**Day 2** — Temple of All Religions, then the Kazan Family Centre viewpoint at sunset.',
          meta: { citations: ['https://visit-tatarstan.com/en/'] },
        }),
      ],
    },
    {
      summary: {
        id: 's-chat-regex',
        kind: 'chat',
        title: 'Regex for semantic versions',
        cwd: `${CHAT_DIR}/s-chat-regex`,
        mode: 'ask',
        state: 'completed',
        createdAt: t(3 * 24 * 60),
        updatedAt: t(3 * 24 * 60),
        preview: '^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)…',
        projectId: 'prj-notes',
      },
      messages: [
        msg('m1', t(3 * 24 * 60), 'user', { text: 'Regex that validates semver 2.0.0 strings?' }),
        msg('m2', t(3 * 24 * 60), 'text', {
          text: 'Use the official pattern from semver.org:\n\n```regex\n^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)(?:-((?:0|[1-9]\\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\\.(?:0|[1-9]\\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\\+([0-9a-zA-Z-]+(?:\\.[0-9a-zA-Z-]+)*))?$\n```',
        }),
      ],
    },
    {
      summary: {
        id: 's-chat-old',
        kind: 'chat',
        title: 'Kubernetes liveness vs readiness probes',
        cwd: `${CHAT_DIR}/s-chat-old`,
        mode: 'ask',
        state: 'completed',
        createdAt: t(19 * 24 * 60),
        updatedAt: t(19 * 24 * 60),
        preview: 'Readiness gates traffic; liveness restarts…',
      },
      messages: [
        msg('m1', t(19 * 24 * 60), 'user', { text: 'Liveness vs readiness probes?' }),
        msg('m2', t(19 * 24 * 60), 'text', { text: '**Readiness** gates traffic; **liveness** restarts a stuck container.' }),
      ],
    },

    // ---------------------------------------------------------------- cowork
    {
      summary: {
        id: 's-cowork-report',
        kind: 'cowork',
        title: 'Quarterly report from the sales folder',
        cwd: `${HOME}/Documents/Sales Q4`,
        mode: 'orchestrator',
        state: 'running',
        createdAt: t(18),
        updatedAt: t(1),
        preview: 'Merging the three regional spreadsheets…',
      },
      messages: [
        msg('m1', t(18), 'user', { text: 'Read the spreadsheets in this folder and draft a Q4 report (summary, charts, risks) as report.md.' }),
        msg('m2', t(17), 'tool', { status: 'done', tool: { name: 'list_files', title: 'Listed Sales Q4 (6 files)', path: '.' } }),
        msg('m3', t(16), 'subtask', {
          status: 'done',
          text: 'Extract totals per region',
          subtaskId: 'sub-1',
          tool: { name: 'new_task', title: 'Subtask: extract totals per region', mode: 'code' },
        }),
        msg('m4', t(9), 'subtask', {
          status: 'running',
          text: 'Draft the narrative and risks',
          subtaskId: 'sub-2',
          tool: { name: 'new_task', title: 'Subtask: draft the narrative and risks', mode: 'architect' },
        }),
        msg('m5', t(1), 'text', { partial: true, text: 'Merging the three regional spreadsheets. EMEA grew 14% quarter over quarter; APAC is flat' }),
      ],
      extra: {
        todos: [
          { text: 'Inventory the folder', status: 'completed' },
          { text: 'Extract totals per region', status: 'completed' },
          { text: 'Draft the narrative and risks', status: 'in_progress' },
          { text: 'Render charts as PNG', status: 'pending' },
          { text: 'Write report.md', status: 'pending' },
        ],
        subtasks: [
          { taskId: 'sub-1', parentId: 'root', title: 'Extract totals per region', mode: 'code', state: 'completed' },
          { taskId: 'sub-2', parentId: 'root', title: 'Draft the narrative and risks', mode: 'architect', state: 'running' },
        ],
        subtaskMessages: {
          'sub-1': [
            msg('x1', t(16), 'tool', { status: 'done', tool: { name: 'read_file', title: 'Read emea.csv (1 240 rows)', path: 'emea.csv' } }),
            msg('x2', t(12), 'completion', { text: 'EMEA 4.1M, APAC 2.7M, AMER 6.3M.' }),
          ],
          'sub-2': [msg('y1', t(8), 'text', { partial: true, text: 'Outline: 1. Summary 2. Regions 3. Risks' })],
        },
      },
    },
    {
      summary: {
        id: 's-cowork-photos',
        kind: 'cowork',
        title: 'Organise the Downloads folder',
        cwd: `${HOME}/Downloads`,
        mode: 'orchestrator',
        state: 'waiting',
        askKind: 'command',
        createdAt: t(70),
        updatedAt: t(64),
        preview: 'Ready to move 214 files into 7 folders',
      },
      messages: [
        msg('m1', t(70), 'user', { text: 'Sort my Downloads into folders by type and year. Ask before moving anything.' }),
        msg('m2', t(68), 'text', {
          text: 'I grouped 214 files into 7 folders: **Images/2026**, **Images/2025**, **PDF**, **Installers**, **Archives**, **Spreadsheets**, **Other**.',
        }),
        msg('m3', t(64), 'command', {
          status: 'pending',
          ask: { kind: 'command', resolved: false },
          command: { command: 'node organise.mjs --apply', cwd: `${HOME}/Downloads` },
        }),
      ],
      extra: {
        todos: [
          { text: 'Scan Downloads', status: 'completed' },
          { text: 'Propose folder layout', status: 'completed' },
          { text: 'Move files', status: 'in_progress' },
        ],
      },
    },
    {
      summary: {
        id: 's-cowork-research',
        kind: 'cowork',
        title: 'Research: local-first sync engines',
        cwd: `${HOME}/Documents/research`,
        mode: 'architect',
        state: 'completed',
        createdAt: t(5 * 24 * 60),
        updatedAt: t(5 * 24 * 60 - 30),
        preview: 'Wrote comparison.md (Automerge, Yjs, ElectricSQL)',
      },
      messages: [
        msg('m1', t(5 * 24 * 60), 'user', { text: 'Research local-first sync engines and write comparison.md.' }),
        msg('m2', t(5 * 24 * 60 - 20), 'tool', {
          status: 'done',
          tool: { name: 'write_to_file', title: 'Created comparison.md', path: 'comparison.md', isNewFile: true, added: 86, removed: 0 },
        }),
        msg('m3', t(5 * 24 * 60 - 30), 'completion', {
          text: 'Wrote **comparison.md** comparing Automerge, Yjs and ElectricSQL on conflict model, storage and maturity.',
        }),
      ],
    },

    // ---------------------------------------------------------------- code
    {
      summary: {
        id: 's-code-approval',
        kind: 'code',
        title: 'Keep session order by last activity',
        cwd: REPO,
        projectId: 'prj-desktop',
        mode: 'code',
        state: 'waiting',
        askKind: 'tool',
        branch: 'main',
        createdAt: t(12),
        updatedAt: t(3),
        preview: 'Proposed edit to sessions.ts (+9 −2)',
      },
      messages: [
        msg('m1', t(12), 'user', { text: 'The sidebar should list sessions by last activity. Fix SessionsService.list().' }),
        msg('m2', t(11), 'api_req', {
          status: 'done',
          meta: {
            model: 'Claude Sonnet 5',
            account: 'Personal',
            durationMs: 6100,
            promptChars: 18_400,
            routeLine: 'claude_sonnet_5 → claude_sonnet_5, code role',
          },
        }),
        msg('m3', t(11), 'tool', {
          status: 'done',
          tool: { name: 'read_file', title: 'Read packages/sidecar/src/services/sessions.ts', path: 'packages/sidecar/src/services/sessions.ts' },
        }),
        msg('m4', t(10), 'tool', {
          status: 'done',
          tool: { name: 'search_files', title: 'Searched "sessions.list" in packages (4 results)', regex: 'sessions\\.list', path: 'packages' },
        }),
        msg('m5', t(8), 'text', {
          text: 'The service returns map keys in insertion order. I will keep an explicit order list and move a session to the front whenever it changes.',
        }),
        msg('m6', t(3), 'tool', {
          status: 'pending',
          ask: { kind: 'tool', resolved: false },
          tool: {
            name: 'apply_diff',
            title: 'Edit packages/sidecar/src/services/sessions.ts',
            path: 'packages/sidecar/src/services/sessions.ts',
            diff: diffLines,
            added: 9,
            removed: 2,
          },
        }),
      ],
      extra: {
        checkpoints: [{ seq: 1, path: 'packages/sidecar/src/services/sessions.ts', ts: t(3), created: false }],
        todos: [
          { text: 'Find where the order comes from', status: 'completed' },
          { text: 'Track last activity', status: 'in_progress' },
          { text: 'Add a test', status: 'pending' },
        ],
      },
    },
    {
      summary: {
        id: 's-code-tests',
        kind: 'code',
        title: 'Fix flaky rpc reconnect test',
        cwd: REPO,
        projectId: 'prj-desktop',
        mode: 'debug',
        state: 'running',
        branch: 'fix/reconnect',
        createdAt: t(6),
        updatedAt: t(0),
        preview: 'Running npm test…',
      },
      messages: [
        msg('m1', t(6), 'user', { text: 'tests/rpc-reconnect.test.ts fails about 1 run in 5. Find the cause and fix it.' }),
        msg('m2', t(5), 'command', {
          status: 'done',
          command: {
            command: 'npm test -- rpc-reconnect --repeat 10',
            cwd: REPO,
            exitCode: 1,
            output: ' ✓ reconnects after close (41 ms)\n ✗ replays pending calls (timeout 5000 ms)\n\nTests: 1 failed, 9 passed',
          },
        }),
        msg('m3', t(3), 'reasoning', {
          partial: false,
          text: 'The pending map is cleared in onclose before the retry loop re-sends, so a call issued during the close window is lost.',
        }),
        msg('m4', t(1), 'command', {
          status: 'running',
          command: {
            command: 'npm test -- rpc-reconnect --repeat 20',
            cwd: REPO,
            running: true,
            output: ' ✓ reconnects after close (39 ms)\n ✓ replays pending calls (55 ms)\n',
          },
        }),
      ],
      extra: {
        todos: [
          { text: 'Reproduce', status: 'completed' },
          { text: 'Fix the race', status: 'completed' },
          { text: 'Verify 20 runs', status: 'in_progress' },
        ],
      },
    },
    {
      summary: {
        id: 's-code-worktree',
        kind: 'code',
        title: 'Add dark mode toggle to the docs site',
        cwd: `${HOME}/dev/marketing-site`,
        projectId: 'prj-site',
        mode: 'code',
        state: 'completed',
        worktree: true,
        branch: 'pcode/dark-toggle',
        createdAt: t(28 * 60),
        updatedAt: t(27 * 60),
        preview: 'Worktree ready: 3 files changed',
      },
      messages: [
        msg('m1', t(28 * 60), 'user', { text: 'Add a dark mode toggle to the header, remember the choice.' }),
        msg('m2', t(27 * 60), 'completion', {
          text: 'Added `ThemeToggle` to the header and persisted the choice in localStorage. Built and checked both themes.',
        }),
      ],
      extra: {
        status: {
          state: 'completed',
          requestCount: 7,
          worktreeName: 'dark-toggle',
          worktreeCard: {
            worktreeName: 'dark-toggle',
            worktreePath: `${HOME}/dev/.pcode-worktrees/marketing-site/dark-toggle`,
            mainRepoRoot: `${HOME}/dev/marketing-site`,
            baseCommit: '9a1c2e4',
            changedFiles: [
              { path: 'src/components/Header.astro', status: 'modified', additions: 6, deletions: 1 },
              { path: 'src/components/ThemeToggle.astro', status: 'added', additions: 38, deletions: 0 },
              { path: 'src/styles/global.css', status: 'modified', additions: 12, deletions: 3 },
            ],
            totalAdditions: 56,
            totalDeletions: 4,
            unifiedDiff: '',
            verify: {
              status: 'verified',
              detail: 'npm run build passed',
              editedFiles: ['src/components/Header.astro', 'src/components/ThemeToggle.astro', 'src/styles/global.css'],
            },
            state: 'pending',
            conflictFiles: [],
          },
        },
      },
    },
    {
      summary: {
        id: 's-code-error',
        kind: 'code',
        title: 'Upgrade to Vite 8',
        cwd: REPO,
        projectId: 'prj-desktop',
        mode: 'code',
        state: 'error',
        branch: 'main',
        createdAt: t(9 * 24 * 60),
        updatedAt: t(9 * 24 * 60),
        preview: 'Request failed: account rate limited',
        archived: false,
      },
      messages: [
        msg('m1', t(9 * 24 * 60), 'user', { text: 'Upgrade the app to Vite 8 and fix the config.' }),
        msg('m2', t(9 * 24 * 60), 'error', { text: 'The request failed: all enabled accounts are rate limited. Try again in 14 minutes or add an account.' }),
      ],
    },
  ];
}

export function buildSnapshots(now: number, defaults: DesktopSettings['defaults']): Map<string, SessionSnapshot> {
  const map = new Map<string, SessionSnapshot>();
  for (const seed of seeds(now)) {
    const summary: SessionSummary = {
      selection: seed.summary.kind === 'chat' ? { baseModelId: 'gpt56_sol', thinking: false, webSearch: true } : defaults.selection,
      permissionMode: seed.summary.kind === 'cowork' ? 'acceptEdits' : 'default',
      fullAuto: false,
      worktree: false,
      live: seed.summary.state === 'running' || seed.summary.state === 'waiting',
      requestCount: seed.messages.filter((m) => m.type === 'api_req').length + 2,
      pinned: false,
      archived: false,
      ...seed.summary,
    };
    const ask = [...seed.messages].reverse().find((m) => m.ask && !m.ask.resolved);
    map.set(summary.id, {
      summary,
      messages: seed.messages,
      subtaskMessages: {},
      subtasks: [],
      todos: [],
      checkpoints: [],
      status: { state: summary.state, requestCount: summary.requestCount, askId: ask?.id, askKind: ask?.ask?.kind },
      context: { usedChars: 18_400 + seed.messages.length * 2_300, maxChars: 120_000 },
      ...seed.extra,
    });
  }
  return map;
}

export function newSummary(id: string, kind: SessionKind, cwd: string, now: number, defaults: DesktopSettings['defaults']): SessionSummary {
  return {
    id,
    kind,
    title: '',
    cwd,
    mode: defaults.modeByKind[kind],
    selection: defaults.selection,
    permissionMode: defaults.permissionMode,
    fullAuto: false,
    worktree: false,
    state: 'idle',
    pinned: false,
    archived: false,
    createdAt: now,
    updatedAt: now,
    requestCount: 0,
    live: true,
  };
}

// ------------------------------------------------------------------------------------------------
// Services
// ------------------------------------------------------------------------------------------------

export const mockMcpServers: McpServerSummary[] = [
  {
    name: 'github',
    transport: 'http',
    scope: 'user',
    source: '~/.claude.json',
    enabled: true,
    status: 'connected',
    target: 'https://api.githubcopilot.com/mcp/',
    envKeys: [],
    headerKeys: ['Authorization'],
    editable: true,
    tools: [
      { name: 'search_repositories', qualifiedName: 'github__search_repositories', description: 'Search GitHub repositories' },
      { name: 'create_pull_request', qualifiedName: 'github__create_pull_request', description: 'Open a pull request' },
      { name: 'list_issues', qualifiedName: 'github__list_issues', description: 'List issues of a repository' },
    ],
    resources: [],
    prompts: [],
    oauth: { supported: true, loggedIn: true },
  },
  {
    name: 'filesystem',
    transport: 'stdio',
    scope: 'project',
    source: '.mcp.json',
    enabled: true,
    status: 'untrusted',
    target: 'npx -y @modelcontextprotocol/server-filesystem ./docs',
    envKeys: [],
    headerKeys: [],
    editable: true,
    tools: [],
    resources: [],
    prompts: [],
  },
  {
    name: 'postgres',
    transport: 'stdio',
    scope: 'local',
    source: '.claude/settings.local.json',
    enabled: false,
    status: 'disabled',
    target: 'uvx mcp-server-postgres',
    envKeys: ['DATABASE_URL'],
    headerKeys: [],
    editable: true,
    tools: [],
    resources: [],
    prompts: [],
  },
  {
    name: 'linear',
    transport: 'sse',
    scope: 'user',
    source: '~/.claude.json',
    enabled: true,
    status: 'needs_auth',
    target: 'https://mcp.linear.app/sse',
    envKeys: [],
    headerKeys: [],
    editable: true,
    tools: [],
    resources: [],
    prompts: [{ name: 'triage', description: 'Triage new issues' }],
    oauth: { supported: true, loggedIn: false },
  },
];

export const mockMcpCatalog: McpCatalogTemplate[] = [
  {
    id: 'github',
    name: 'GitHub',
    category: 'general',
    description: 'Repositories, issues and pull requests',
    transport: 'http',
    homepage: 'https://github.com/github/github-mcp-server',
    installable: true,
    requirements: [],
    risk: 'sensitive',
    fields: [],
    guide: '',
  },
  {
    id: 'playwright',
    name: 'Playwright',
    category: 'general',
    description: 'Drive a browser for tests and research',
    transport: 'stdio',
    homepage: 'https://github.com/microsoft/playwright-mcp',
    installable: true,
    requirements: ['Node.js 20+'],
    risk: 'active',
    fields: [],
    guide: '',
  },
  {
    id: 'semgrep',
    name: 'Semgrep',
    category: 'security',
    description: 'Static analysis for security issues',
    transport: 'stdio',
    homepage: 'https://semgrep.dev',
    installable: true,
    requirements: ['semgrep CLI'],
    risk: 'standard',
    fields: [],
    guide: '',
  },
];

export const mockLibrary: LibraryItem[] = [
  {
    kind: 'agent',
    name: 'code-reviewer',
    description: 'Reviews diffs for bugs, security and style',
    scope: 'builtin',
    installed: true,
    details: { tools: ['read', 'search'], model: 'claude_opus_48' },
  },
  {
    kind: 'agent',
    name: 'test-writer',
    description: 'Writes focused unit tests for changed code',
    scope: 'user',
    path: `${HOME}/.claude/agents/test-writer.md`,
    installed: true,
    details: { tools: ['read', 'edit', 'command'] },
  },
  {
    kind: 'skill',
    name: 'pdf',
    description: 'Read, fill and merge PDF files',
    scope: 'user',
    path: `${HOME}/.claude/skills/pdf/SKILL.md`,
    installed: true,
    details: { tags: ['documents'] },
  },
  {
    kind: 'skill',
    name: 'release-notes',
    description: 'Drafts release notes from git history',
    scope: 'project',
    path: `${REPO}/.claude/skills/release-notes/SKILL.md`,
    installed: true,
    details: { tags: ['git'] },
  },
  {
    kind: 'preset',
    name: 'security-review',
    description: 'Review the working tree for security issues',
    scope: 'builtin',
    installed: true,
    details: { title: 'Security review', mode: 'review', inputRequired: false },
  },
  {
    kind: 'preset',
    name: 'write-tests',
    description: 'Add tests for the current changes',
    scope: 'builtin',
    installed: true,
    details: { title: 'Write tests', mode: 'code', agent: 'test-writer', inputRequired: false },
  },
];

/** Text streamed by the mock for a new answer, in chunks. */
export function answerFor(prompt: string, language: 'en' | 'ru'): string {
  const head = prompt.trim().split('\n')[0].slice(0, 80);
  if (language === 'ru') {
    return `Вот краткий план по запросу «${head}»:\n\n1. **Уточнить цель** — что именно должно получиться в конце.\n2. **Собрать контекст** — файлы, ограничения, критерии готовности.\n3. **Сделать и проверить** — небольшими шагами, с проверкой каждого.\n\nЭто ответ демонстрационного режима (\`?mock=1\`): реальные запросы к модели не отправляются.`;
  }
  return `Here is a short plan for “${head}”:\n\n1. **Clarify the goal** — what the end result must look like.\n2. **Gather context** — files, constraints and the definition of done.\n3. **Do and verify** — in small steps, checking each one.\n\nThis answer comes from the demo transport (\`?mock=1\`): no request is sent to a model.`;
}
