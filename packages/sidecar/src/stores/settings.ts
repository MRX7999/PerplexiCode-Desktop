import * as path from 'node:path';
import type { AgentSettings, DeepPartial, DesktopSettings, PermissionMode, SessionKind } from '@pcd/protocol';
import { normalizeContextLayers } from '@core/core/messageBudget';
import { normalizeModelRouting } from '@core/core/modelRouting';
import { isValidComputeModeInput, normalizeComputeMode } from '@core/api/modelCatalog';
import { MODES } from '@core/agent/modes';
import { PERMISSION_MODES } from '@core/core/types';
import type { SettingsAccess } from '../context';
import { atomicWriteJson, readJsonObject } from './files';

/** Agent defaults: the extension's defaults (src/agent/controller.ts getSettings). */
export function defaultAgentSettings(): AgentSettings {
  return {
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
    allowedCommands: ['git status', 'git diff', 'git log', 'npm test', 'npm run lint', 'npm run build', 'tsc --noEmit'],
    deniedCommands: ['rm -rf /', 'sudo rm', ':(){:|:&};:'],
    maxRequests: 40,
    maxReadLines: 500,
    commandTimeoutSec: 120,
    terminalOutputLines: 300,
    webSearch: 'auto',
    contextStrategy: 'auto',
    maxPromptChars: 38500,
    messageCharLimit: 40000,
    toolResultMaxChars: 8000,
    contextLayers: 'auto',
    threadToolResultMaxChars: 16000,
    rulesInlineMaxChars: 6000,
    threadContextChars: 200000,
    threadMaxMessages: 100,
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
    autoSkills: true,
    fullAuto: false,
    skillRegistries: ['clawhub', 'skills-sh'],
    projectMode: false,
    projectAutoUpload: true,
    projectMaxFiles: 15,
    windowsCompat: true,
    modelRouting: { enabled: false, roles: {} },
  };
}

export const DEFAULT_MODE_BY_KIND: Record<SessionKind, string> = { chat: 'ask', cowork: 'orchestrator', code: 'code' };

export function defaultDesktopSettings(): DesktopSettings {
  return {
    ui: {
      theme: 'system',
      language: 'en',
      quickEntryShortcut: 'CommandOrControl+Shift+Space',
      launchAtLogin: false,
      closeToTray: true,
      notifications: true,
      autoTitle: true,
      sendOnEnter: true,
      fontSize: 14,
      showReasoning: true,
      reducedTransparency: false,
    },
    agent: defaultAgentSettings(),
    defaults: {
      selection: { baseModelId: 'turbo', thinking: false, computeMode: 'search' },
      permissionMode: 'default',
      modeByKind: { ...DEFAULT_MODE_BY_KIND },
    },
    provider: 'perplexity',
    openai: { baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5-coder:14b', hasApiKey: false },
    rotation: { enabled: true },
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Optional leaves that have no default value but are valid patch targets. */
const OPTIONAL_KEYS: Record<string, readonly string[]> = {
  agent: ['crossModelReviewModel'],
  'defaults.selection': ['webSearch', 'computeMode'],
  rotation: ['maxRequestsPerMinute'],
};
/** Records with user-defined keys (validated by normalizeSettings / normalizeModelRouting). */
const OPEN_RECORDS = new Set(['agent.modeInstructions', 'agent.modelRouting']);

/**
 * Keeps only keys the settings tree knows (defaults + OPTIONAL_KEYS), so neither a patch nor a
 * hand-edited settings.json can put arbitrary keys on disk or into the core settings.
 */
export function pickKnown(patch: unknown, template: unknown = defaultDesktopSettings(), at = ''): unknown {
  if (!isPlainObject(patch) || !isPlainObject(template) || OPEN_RECORDS.has(at)) {
    return patch;
  }
  const out: Record<string, unknown> = {};
  const optional = OPTIONAL_KEYS[at] || [];
  for (const [key, value] of Object.entries(patch)) {
    if (key in template) {
      out[key] = pickKnown(value, template[key], at ? `${at}.${key}` : key);
    } else if (optional.includes(key)) {
      out[key] = value;
    }
  }
  return out;
}

/**
 * OpenAI-compatible base URL: http(s) only, no credentials, query or fragment (those would end up
 * in logs and frames). Returns undefined when the input is not acceptable.
 */
export function normalizeBaseUrl(input: unknown): string | undefined {
  if (typeof input !== 'string' || !input.trim()) return undefined;
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return undefined;
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password || url.search || url.hash) {
    return undefined;
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

/** Origin the OpenAI-compatible key is bound to. */
export function baseUrlOrigin(baseUrl: string): string {
  return new URL(baseUrl).origin;
}

/**
 * Deep merge of a patch into a settings tree. Objects merge, arrays and primitives replace, `null`
 * deletes an optional key. A value whose JSON type differs from the current one is ignored, so a bad
 * patch cannot turn a boolean into a string.
 */
export function deepMerge<T>(base: T, patch: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) {
    return base;
  }
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const current = out[key];
    if (value === null) {
      delete out[key];
    } else if (isPlainObject(value) && (isPlainObject(current) || current === undefined)) {
      out[key] = deepMerge(current ?? {}, value);
    } else if (value !== undefined && (current === undefined || jsonType(current) === jsonType(value))) {
      out[key] = value;
    }
  }
  return out as T;
}

function jsonType(value: unknown): string {
  return Array.isArray(value) ? 'array' : typeof value;
}

function clamp(value: number | undefined, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function stringList(value: unknown, fallback: string[]): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : fallback;
}

/** Clamps numbers to the extension's ranges and drops invalid enum values (falls back to defaults). */
export function normalizeSettings(raw: DesktopSettings): DesktopSettings {
  const d = defaultDesktopSettings();
  const a = raw.agent;
  const modeSlugs = MODES.map((mode) => mode.slug);
  const threshold = typeof a.autoCompactThreshold === 'number' ? a.autoCompactThreshold : 0.8;
  const agent: AgentSettings = {
    ...a,
    autoApprove: { ...d.agent.autoApprove, ...a.autoApprove },
    allowedCommands: stringList(a.allowedCommands, d.agent.allowedCommands),
    deniedCommands: stringList(a.deniedCommands, d.agent.deniedCommands),
    maxRequests: clamp(a.maxRequests, 1, 500, 40),
    maxReadLines: clamp(a.maxReadLines, 50, 20000, 500),
    commandTimeoutSec: clamp(a.commandTimeoutSec, 0, 3600, 120),
    terminalOutputLines: clamp(a.terminalOutputLines, 20, 5000, 300),
    webSearch: oneOf(a.webSearch, ['auto', 'always', 'never'] as const, 'auto'),
    contextStrategy: oneOf(a.contextStrategy, ['auto', 'full', 'thread'] as const, 'auto'),
    maxPromptChars: clamp(a.maxPromptChars, 8000, 400000, 38500),
    messageCharLimit: clamp(a.messageCharLimit, 8000, 400000, 40000),
    toolResultMaxChars: clamp(a.toolResultMaxChars, 2000, 100000, 8000),
    contextLayers: normalizeContextLayers(a.contextLayers),
    threadToolResultMaxChars: clamp(a.threadToolResultMaxChars, 2000, 100000, 16000),
    rulesInlineMaxChars: clamp(a.rulesInlineMaxChars, 1000, 60000, 6000),
    threadContextChars: clamp(a.threadContextChars, 40000, 2000000, 200000),
    threadMaxMessages: clamp(a.threadMaxMessages, 2, 1000, 100),
    repoMapMaxChars: clamp(a.repoMapMaxChars, 500, 60000, 6000),
    autoCompactThreshold: threshold <= 0 ? 0 : Math.min(0.98, Math.max(0.3, threshold)),
    autoCompactKeepSteps: clamp(a.autoCompactKeepSteps, 1, 20, 4),
    maxParallelSubtasks: clamp(a.maxParallelSubtasks, 1, 16, 3),
    projectMaxFiles: clamp(a.projectMaxFiles, 1, 30, 15),
    crossModelReviewModel: a.crossModelReviewModel?.trim() || undefined,
    skillRegistries: (a.skillRegistries || []).filter((entry) => entry === 'clawhub' || entry === 'skills-sh'),
    modelRouting: normalizeModelRouting(a.modelRouting),
  };
  const selection = raw.defaults.selection;
  const modeByKind = { ...d.defaults.modeByKind };
  for (const kind of Object.keys(modeByKind) as SessionKind[]) {
    modeByKind[kind] = oneOf(raw.defaults.modeByKind?.[kind], modeSlugs, d.defaults.modeByKind[kind]);
  }
  return {
    ui: {
      ...raw.ui,
      theme: oneOf(raw.ui.theme, ['system', 'dark', 'light'] as const, 'system'),
      language: oneOf(raw.ui.language, ['en', 'ru'] as const, 'en'),
      fontSize: clamp(raw.ui.fontSize, 10, 24, 14),
    },
    agent,
    defaults: {
      selection: {
        baseModelId: selection.baseModelId || d.defaults.selection.baseModelId,
        thinking: Boolean(selection.thinking),
        webSearch: typeof selection.webSearch === 'boolean' ? selection.webSearch : undefined,
        computeMode:
          selection.computeMode && isValidComputeModeInput(selection.computeMode)
            ? normalizeComputeMode(selection.computeMode)
            : d.defaults.selection.computeMode,
      },
      permissionMode: oneOf<PermissionMode>(raw.defaults.permissionMode, PERMISSION_MODES, 'default'),
      modeByKind,
    },
    provider: oneOf(raw.provider, ['perplexity', 'openai'] as const, 'perplexity'),
    openai: {
      baseUrl: normalizeBaseUrl(raw.openai.baseUrl) || d.openai.baseUrl,
      model: raw.openai.model.trim() || d.openai.model,
      hasApiKey: Boolean(raw.openai.hasApiKey),
    },
    rotation: {
      enabled: raw.rotation.enabled !== false,
      maxRequestsPerMinute:
        typeof raw.rotation.maxRequestsPerMinute === 'number' && raw.rotation.maxRequestsPerMinute > 0
          ? Math.min(600, Math.round(raw.rotation.maxRequestsPerMinute))
          : undefined,
    },
  };
}

/** DesktopSettings persisted in <desktopDir>/settings.json. Writes are atomic and serialised. */
export class SettingsStore implements SettingsAccess {
  private current: DesktopSettings;
  private readonly listeners = new Set<(settings: DesktopSettings) => void>();
  private readonly file: string;

  constructor(desktopDir: string) {
    this.file = path.join(desktopDir, 'settings.json');
    this.current = normalizeSettings(deepMerge(defaultDesktopSettings(), pickKnown(readJsonObject(this.file))));
  }

  get(): DesktopSettings {
    return structuredClone(this.current);
  }

  async update(patch: DeepPartial<DesktopSettings>): Promise<DesktopSettings> {
    // hasApiKey reflects the keychain; only settings.setOpenAIKey may change it.
    const guarded = pickKnown(structuredClone(patch)) as DeepPartial<DesktopSettings>;
    if (guarded.openai) delete guarded.openai.hasApiKey;
    return this.apply(normalizeSettings(deepMerge(this.current, guarded)));
  }

  /** Internal writes that bypass the patch guards (hasApiKey, section resets). */
  async replace(next: DesktopSettings): Promise<DesktopSettings> {
    return this.apply(normalizeSettings(pickKnown(next) as DesktopSettings));
  }

  onDidChange(listener: (settings: DesktopSettings) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private apply(next: DesktopSettings): DesktopSettings {
    this.current = next;
    atomicWriteJson(this.file, next, 0o600);
    const copy = this.get();
    for (const listener of this.listeners) listener(copy);
    return copy;
  }
}
