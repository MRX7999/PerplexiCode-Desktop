import type { CheckpointSummary, LibraryItem, McpServerSummary, ModeInfo } from '@pcd/protocol';
import { strings } from './strings';

export type SlashAction =
  | { type: 'mode'; slug: string }
  | { type: 'model' }
  | { type: 'compact' }
  | { type: 'clear' }
  | { type: 'rewind'; seq: number; path: string }
  | { type: 'context' }
  | { type: 'web' }
  | { type: 'page'; page: 'settings' | 'library' | 'connectors' }
  | { type: 'preset'; name: string; mode?: string; model?: string; agent?: string; inputRequired?: boolean; title: string }
  | { type: 'agent'; name: string }
  | { type: 'skill'; name: string }
  | { type: 'mcp'; server: string; prompt: string; args: Array<{ name: string; required?: boolean }> };

export type SlashGroup = 'commands' | 'modes' | 'checkpoints' | 'presets' | 'agents' | 'skills' | 'mcp';

export interface SlashItem {
  id: string;
  /** What the user types, without the leading slash ("compact", "mode code", "github:summarize"). */
  command: string;
  description: string;
  group: SlashGroup;
  action: SlashAction;
  /** Needs an existing session (compact, rewind, context). */
  needsSession?: boolean;
}

/** MCP prompt slash names: lowercase, [a-z0-9_-] (the extension's sanitizeMcpSlashSegment). */
export function slashSegment(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'prompt'
  );
}

export interface SlashSources {
  hasSession: boolean;
  modes: ModeInfo[];
  checkpoints: CheckpointSummary[];
  library: LibraryItem[];
  mcp: McpServerSummary[];
}

export function buildSlashItems(src: SlashSources): SlashItem[] {
  const t = strings.t;
  const items: SlashItem[] = [
    { id: 'model', command: 'model', description: t('slashModel'), group: 'commands', action: { type: 'model' } },
    { id: 'web', command: 'web', description: t('slashWeb'), group: 'commands', action: { type: 'web' } },
    { id: 'compact', command: 'compact', description: t('slashCompact'), group: 'commands', action: { type: 'compact' }, needsSession: true },
    { id: 'context', command: 'context', description: t('slashContext'), group: 'commands', action: { type: 'context' }, needsSession: true },
    { id: 'clear', command: 'clear', description: t('slashClear'), group: 'commands', action: { type: 'clear' } },
    { id: 'settings', command: 'settings', description: t('slashSettings'), group: 'commands', action: { type: 'page', page: 'settings' } },
    { id: 'library', command: 'library', description: t('slashLibrary'), group: 'commands', action: { type: 'page', page: 'library' } },
    { id: 'mcp', command: 'mcp', description: t('slashMcp'), group: 'commands', action: { type: 'page', page: 'connectors' } },
  ];
  for (const mode of src.modes) {
    items.push({
      id: `mode:${mode.slug}`,
      command: `mode ${mode.slug}`,
      description: t('slashMode', { name: mode.name }),
      group: 'modes',
      action: { type: 'mode', slug: mode.slug },
    });
  }
  if (src.hasSession) {
    for (const cp of [...src.checkpoints].sort((a, b) => b.seq - a.seq)) {
      items.push({
        id: `rewind:${cp.seq}`,
        command: `rewind ${cp.seq}`,
        description: t('slashRewind', { path: cp.path }),
        group: 'checkpoints',
        action: { type: 'rewind', seq: cp.seq, path: cp.path },
        needsSession: true,
      });
    }
  }
  for (const item of src.library) {
    if (!item.installed) continue;
    if (item.kind === 'preset' && !src.hasSession) {
      items.push({
        id: `preset:${item.name}`,
        command: item.name,
        description: t('slashPreset', { title: item.details.title ?? item.name }),
        group: 'presets',
        action: {
          type: 'preset',
          name: item.name,
          mode: item.details.mode,
          model: item.details.model,
          agent: item.details.agent,
          inputRequired: item.details.inputRequired,
          title: item.details.title ?? item.name,
        },
      });
    } else if (item.kind === 'agent' && !src.hasSession) {
      items.push({
        id: `agent:${item.name}`,
        command: `agent ${item.name}`,
        description: item.description || t('slashAgent'),
        group: 'agents',
        action: { type: 'agent', name: item.name },
      });
    } else if (item.kind === 'skill') {
      items.push({
        id: `skill:${item.name}`,
        command: `skill ${item.name}`,
        description: item.description || t('slashSkill'),
        group: 'skills',
        action: { type: 'skill', name: item.name },
      });
    }
  }
  for (const server of src.mcp) {
    if (!server.enabled) continue;
    for (const prompt of server.prompts) {
      const args = prompt.arguments ?? [];
      const hint = args.length ? ` (${args.map((a) => (a.required ? `${a.name}*` : a.name)).join(', ')})` : '';
      items.push({
        id: `mcp:${server.name}:${prompt.name}`,
        command: `${slashSegment(server.name)}:${slashSegment(prompt.name)}`,
        description: `${server.name}: ${prompt.description || prompt.name}${hint}`,
        group: 'mcp',
        action: { type: 'mcp', server: server.name, prompt: prompt.name, args },
      });
    }
  }
  return items;
}

/** "key=value key2="quoted value"" → record; a bare value fills the first argument. */
export function parsePromptArgs(raw: string, args: Array<{ name: string }>): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /(\w[\w-]*)=("([^"]*)"|'([^']*)'|(\S+))/g;
  let match: RegExpExecArray | null;
  let rest = raw;
  while ((match = re.exec(raw))) {
    out[match[1]!] = match[3] ?? match[4] ?? match[5] ?? '';
    rest = rest.replace(match[0], '');
  }
  const bare = rest.trim();
  if (bare && args[0] && !(args[0].name in out)) out[args[0].name] = bare;
  return out;
}

/** Finds the item whose command the text starts with (longest match), e.g. "/mode code fix it". */
export function matchSlash(text: string, items: SlashItem[]): { item: SlashItem; rest: string } | undefined {
  if (!text.startsWith('/')) return undefined;
  const body = text.slice(1);
  let best: SlashItem | undefined;
  for (const item of items) {
    const cmd = item.command.toLowerCase();
    const lower = body.toLowerCase();
    if ((lower === cmd || lower.startsWith(`${cmd} `) || lower.startsWith(`${cmd}\n`)) && (!best || cmd.length > best.command.length)) best = item;
  }
  return best ? { item: best, rest: body.slice(best.command.length).trim() } : undefined;
}
