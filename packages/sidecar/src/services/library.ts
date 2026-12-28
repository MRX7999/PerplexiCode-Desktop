import * as fs from 'node:fs';
import * as path from 'node:path';
import * as lib from '@core/core/library';
import { removeInstalledSkill, skillLockPath } from '@core/core/skillSources';
import { scrubSecretsFromText } from '@core/core/diagnostics';
import type { LibraryItem, LibraryKind, RpcParams } from '@pcd/protocol';
import type { ServiceContext } from '../context';
import { RpcFailure } from '../rpc/server';
import { folder, guardPath } from './lib-files';

export function libraryPaths(ctx: ServiceContext, cwd?: string) {
  return { home: ctx.userHome, cwd: cwd ? folder(cwd) : undefined };
}

type Paths = ReturnType<typeof libraryPaths>;
export function writable(paths: Paths, scope: lib.LibraryScope, kind: LibraryKind, name: string) {
  if (scope !== 'user' && scope !== 'project') throw new RpcFailure('bad_request', 'Invalid installation scope.');
  const root = scope === 'user' ? paths.home : folder(paths.cwd);
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(name)) throw new RpcFailure('bad_request', 'Use a short name with letters, digits, hyphens or underscores.');
  const file =
    kind === 'agent' ? lib.agentFilePath(name, scope, paths) : kind === 'skill' ? lib.skillFilePath(name, scope, paths) : lib.presetsFilePath(scope, paths);
  guardPath(root, file);
  if (kind === 'skill') guardPath(root, skillLockPath(scope, paths));
  if (kind === 'preset' && fs.existsSync(file)) {
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      if (!Array.isArray(data) && !Array.isArray(data?.presets)) throw new Error();
    } catch {
      throw new RpcFailure('bad_request', 'Invalid presets.json. Repair the file before editing.');
    }
  }
  return file;
}

function installed(paths: Paths, scope: lib.LibraryScope): LibraryItem[] {
  const snapshot = lib.librarySnapshot(scope === 'project' ? paths : { home: paths.home });
  return [
    ...snapshot.agents
      .filter((a) => a.scope === scope)
      .map((a) => ({
        kind: 'agent' as const,
        name: a.name,
        description: a.description,
        scope,
        installed: true,
        path: a.file,
        details: { tools: a.tools || undefined, mode: a.mode },
      })),
    ...snapshot.skills
      .filter((s) => s.scope === scope)
      .map((s) => ({
        kind: 'skill' as const,
        name: path.basename(path.dirname(s.file)),
        description: s.description,
        scope,
        installed: true,
        path: s.file,
        details: {},
      })),
    ...snapshot.taskPresets
      .filter((t) => t.source === scope)
      .map((t) => ({
        kind: 'preset' as const,
        name: t.id,
        description: t.description,
        scope,
        installed: true,
        path: lib.presetsFilePath(scope, paths),
        details: { title: t.title, mode: t.mode, agent: t.agent, inputRequired: t.inputRequired },
      })),
  ];
}

function list(paths: Paths): LibraryItem[] {
  const items = [...installed(paths, 'user'), ...(paths.cwd ? installed(paths, 'project') : [])];
  function builtin(kind: LibraryKind, name: string, description: string, details: LibraryItem['details']): LibraryItem {
    return { kind, name, description, details, scope: 'builtin', installed: items.some((i) => i.kind === kind && i.name === name) };
  }
  return [
    ...lib.AGENT_PRESETS.map((p) => builtin('agent', p.id, p.description, { tools: p.tools, mode: p.mode, tags: p.tags })),
    ...lib.SKILL_PRESETS.map((p) => builtin('skill', p.id, p.description, { tags: p.tags })),
    ...lib.BUILTIN_TASK_PRESETS.map((p) =>
      builtin('preset', p.id, p.description, { title: p.title, mode: p.mode, agent: p.agent, inputRequired: p.inputRequired }),
    ),
    ...items,
  ];
}

function read(paths: Paths, { scope, kind, name }: RpcParams<'library.read'>): string {
  if (scope === 'builtin') {
    const a = lib.AGENT_PRESETS.find((p) => p.id === name);
    const s = lib.SKILL_PRESETS.find((p) => p.id === name);
    const t = lib.BUILTIN_TASK_PRESETS.find((p) => p.id === name);
    if (kind === 'agent' && a) return lib.renderAgentMarkdown({ name, ...a });
    if (kind === 'skill' && s) return lib.renderSkillMarkdown({ name, ...s });
    if (kind === 'preset' && t) return t.prompt;
  } else {
    const item = installed(paths, scope).find((i) => i.name === name && i.kind === kind);
    if (item?.path) {
      guardPath(scope === 'user' ? paths.home : folder(paths.cwd), item.path);
      if (kind !== 'preset') return fs.readFileSync(item.path, 'utf8');
      const preset = lib.loadTaskPresets(scope === 'user' ? { home: paths.home } : paths).find((p) => p.id === name && p.source === scope);
      if (preset) return preset.prompt;
    }
  }
  throw new RpcFailure('not_found', 'Library item not found.');
}

export function libraryChanged(ctx: ServiceContext, paths: Paths) {
  const items = list(paths);
  ctx.rpc.emit('library.changed', { cwd: paths.cwd, items });
  return { items };
}

export function registerLibrary(ctx: ServiceContext): void {
  ctx.rpc.register('library.list', ({ cwd }) => ({ items: list(libraryPaths(ctx, cwd)) }));
  ctx.rpc.register('library.read', (p) => ({ content: scrubSecretsFromText(read(libraryPaths(ctx, p.cwd), p), '') }));
  function add(p: RpcParams<'library.create'> | RpcParams<'library.install'>) {
    const { scope, kind, cwd } = p;
    const paths = libraryPaths(ctx, cwd);
    const name = lib.normalizeName(p.name);
    writable(paths, scope, kind, name);
    if (installed(paths, scope).some((i) => i.kind === kind && i.name === name)) {
      throw new RpcFailure('bad_request', 'Already installed in this scope.');
    }
    if ('body' in p) {
      const { body, description, details } = p;
      if (kind === 'agent')
        lib.createCustomAgent({ name, description, prompt: body, tools: details?.tools, mode: details?.mode, model: details?.model }, scope, paths);
      else if (kind === 'skill') lib.createCustomSkill({ name, description, body }, scope, paths);
      else if (kind === 'preset')
        lib.savePresetToFile(
          {
            id: name,
            title: details?.title || p.name,
            description,
            prompt: body,
            mode: details?.mode || 'code',
            agent: details?.agent,
            inputRequired: details?.inputRequired,
          },
          scope,
          paths,
        );
      else throw new RpcFailure('bad_request', 'Unknown item kind.');
    } else if (kind === 'agent') lib.installAgentPreset(name, scope, paths);
    else if (kind === 'skill') lib.installSkillPreset(name, scope, paths);
    else {
      const preset = lib.BUILTIN_TASK_PRESETS.find((t) => t.id === name);
      if (!preset || kind !== 'preset') throw new RpcFailure('not_found', 'Unknown preset.');
      lib.savePresetToFile(preset, scope, paths);
    }
    const { items } = libraryChanged(ctx, paths);
    const item = items.find((i) => i.scope === scope && i.name === name && i.kind === kind);
    if (!item) throw new RpcFailure('internal', 'Could not load saved library item.');
    return { item, items };
  }
  ctx.rpc.register('library.install', (p) => ({ items: add(p).items }));
  ctx.rpc.register('library.create', (p) => add(p).item);
  ctx.rpc.register('library.remove', ({ scope, name, kind, cwd }) => {
    const paths = libraryPaths(ctx, cwd);
    const file = writable(paths, scope, kind, name);
    const item = installed(paths, scope).find((i) => i.name === name && i.kind === kind);
    if (!item?.path) throw new RpcFailure('not_found', 'Library item not installed.');
    if (kind === 'preset') lib.deletePresetFromFile(name, scope, paths);
    else {
      guardPath(scope === 'user' ? paths.home : folder(paths.cwd), item.path);
      if (kind === 'skill' && file === item.path) removeInstalledSkill(name, scope, paths);
      else lib.removeLibraryItem(kind, item.path, paths);
    }
    return libraryChanged(ctx, paths);
  });
}
