import type {
  AccountSummary,
  AppInfo,
  ComputeModeOption,
  DesktopSettings,
  ModeInfo,
  ModelInfo,
  Project,
  UiLanguage,
} from '@pcd/protocol';

export type SettingsSection =
  | 'general'
  | 'appearance'
  | 'accounts'
  | 'models'
  | 'permissions'
  | 'agent'
  | 'connectors'
  | 'library'
  | 'hooks'
  | 'remote'
  | 'space'
  | 'advanced'
  | 'about';

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  'general',
  'appearance',
  'accounts',
  'models',
  'permissions',
  'agent',
  'connectors',
  'library',
  'hooks',
  'remote',
  'space',
  'advanced',
  'about',
] as const;

export interface SettingsViewProps {
  /** Initial or controlled active section (supports deep links like settings/accounts). */
  section?: SettingsSection | string;
  initialSection?: SettingsSection;
  onSectionChange?: (section: SettingsSection) => void;
  /** Currently active workspace cwd (for project-scoped MCP, permissions, hooks, space). */
  cwd?: string;
  activeCwd?: string;
  /** Optional external language override; falls back to settings.ui.language. */
  language?: UiLanguage;
  /** Optional callback when user wants to close settings (e.g. Escape or Back). */
  onClose?: () => void;
  /** Optional preloaded data from app store so Settings paints without extra round-trips. */
  initialSettings?: DesktopSettings;
  initialInfo?: AppInfo;
  initialAccounts?: AccountSummary[];
  initialModels?: ModelInfo[];
  initialComputeModes?: ComputeModeOption[];
  initialModes?: ModeInfo[];
  initialProjects?: Project[];
}

export interface LogEntry {
  id: number;
  level: 'debug' | 'info' | 'warn' | 'error';
  line: string;
  ts: number;
}

export interface ToastItem {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

export const DEFAULT_DESKTOP_SETTINGS: DesktopSettings = {
  ui: {
    theme: 'system',
    language: 'en',
    quickEntryShortcut: 'CommandOrControl+Shift+Space',
    launchAtLogin: false,
    closeToTray: true,
    notifications: true,
    sendOnEnter: true,
    fontSize: 14,
    showReasoning: true,
    reducedTransparency: false,
    autoTitle: true,
  },
  agent: {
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
      web: false,
    },
    allowedCommands: ['npm test', 'npm run', 'git status', 'git diff', 'git log', 'ls', 'cat', 'pwd'],
    deniedCommands: ['rm -rf', 'sudo', 'git push --force'],
    maxRequests: 40,
    maxReadLines: 500,
    commandTimeoutSec: 120,
    terminalOutputLines: 300,
    webSearch: 'auto',
    contextStrategy: 'auto',
    maxPromptChars: 38500,
    messageCharLimit: 40000,
    toolResultMaxChars: 8000,
    rulesInlineMaxChars: 6000,
    threadContextChars: 200000,
    threadMaxMessages: 100,
    contextLayers: 'auto',
    threadToolResultMaxChars: 16000,
    language: 'auto',
    customInstructions: '',
    modeInstructions: {},
    diffEnabled: true,
    includeFileListOnStart: true,
    stopOnFallback: false,
    repoMapEnabled: true,
    repoMapMaxChars: 6000,
    autoCompactThreshold: 0.8,
    autoCompactKeepSteps: 4,
    worktreeEnabled: false,
    maxParallelSubtasks: 3,
    crossModelReview: false,
    crossModelReviewModel: '',
    autoSkills: true,
    fullAuto: false,
    skillRegistries: ['clawhub', 'skills-sh'],
    projectMode: false,
    projectAutoUpload: true,
    projectMaxFiles: 15,
    windowsCompat: true,
    modelRouting: {
      enabled: false,
      roles: {},
    },
  },
  defaults: {
    selection: {
      baseModelId: 'turbo',
      thinking: false,
      computeMode: 'search',
    },
    permissionMode: 'default',
    modeByKind: {
      chat: 'ask',
      cowork: 'orchestrator',
      code: 'code',
    },
  },
  provider: 'perplexity',
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    hasApiKey: false,
  },
  rotation: {
    enabled: true,
    maxRequestsPerMinute: 12,
  },
};
