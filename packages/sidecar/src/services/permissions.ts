import * as fs from 'node:fs';
import * as path from 'node:path';
import { defaultSettings, mergeLayer, projectDefinesHooks, settingsLayers } from '@core/core/settings';
import { projectDefinesStdioMcpServers } from '@core/core/mcp';
import { parseRule } from '@core/core/permissions';
import { PERMISSION_MODES } from '@core/core/types';
import { samePath, stripBom } from '@core/core/winCore';
import type { PermissionRuleLayer, RpcParams } from '@pcd/protocol';
import type { ServiceContext } from '../context';
import { RpcFailure } from '../rpc/server';
import { folder, guardPath, object, readJson, writeJson } from './lib-files';

const trustedFile = (ctx: ServiceContext) => path.join(ctx.dataDir, 'trusted.json');
function trustedFolders(ctx: ServiceContext): string[] {
  const file = trustedFile(ctx);
  if (!fs.existsSync(file)) return [];
  try {
    const list: unknown = JSON.parse(stripBom(fs.readFileSync(file, 'utf8')));
    if (Array.isArray(list) && list.every((s) => typeof s === 'string')) return list;
  } catch {
    /* fail closed */
  }
  throw new RpcFailure('bad_request', 'Invalid folder trust file.');
}

export function isTrusted(ctx: ServiceContext, cwd: string): boolean {
  try {
    return trustedFolders(ctx).some((entry) => samePath(entry, cwd));
  } catch {
    return false;
  }
}

export function layersFor(ctx: ServiceContext, cwd?: string) {
  const root = cwd ? folder(cwd) : undefined;
  return settingsLayers(root || ctx.desktopDir, ctx.userHome)
    .filter(({ scope }) => scope === 'user' || root)
    .map(({ file, scope }) => {
      guardPath(scope === 'user' ? ctx.userHome : folder(root), file);
      const raw = readJson(file);
      const settings = defaultSettings();
      mergeLayer(settings, raw);
      return { file, scope, settings, raw, editable: path.basename(path.dirname(file)) === '.perplexicode' };
    });
}

function rules(ctx: ServiceContext, cwd?: string): PermissionRuleLayer[] {
  return layersFor(ctx, cwd).map(({ file, scope, settings, raw, editable }) => {
    const { allow, ask, deny, defaultMode } = settings.permissions;
    return {
      scope,
      path: file,
      editable,
      exists: fs.existsSync(file),
      allow,
      ask,
      deny,
      defaultMode: object(raw.permissions) && raw.permissions.defaultMode === defaultMode ? defaultMode : undefined,
    };
  });
}

function save(ctx: ServiceContext, input: RpcParams<'permissions.setRules'>) {
  const { cwd, scope, allow, ask, deny, defaultMode } = input;
  const layer = layersFor(ctx, cwd).find((l) => l.scope === scope && l.editable);
  if (
    !layer ||
    (defaultMode !== undefined && !PERMISSION_MODES.includes(defaultMode)) ||
    ![allow, ask, deny].every((list) => Array.isArray(list) && list.every((r) => typeof r === 'string' && parseRule(r)))
  ) {
    throw new RpcFailure('bad_request', 'Invalid rule, mode or scope.');
  }
  const permissions = layer.raw.permissions ?? {};
  if (!object(permissions)) throw new RpcFailure('bad_request', 'Invalid permissions configuration.');
  writeJson(layer.file, { ...layer.raw, permissions: { ...permissions, allow, ask, deny, defaultMode } });
}

export function registerPermissions(ctx: ServiceContext): void {
  ctx.providers.isTrusted = (cwd) => isTrusted(ctx, cwd);
  ctx.providers.rememberRule = async (scope, cwd, rule) => {
    const layer = rules(ctx, cwd).find((l) => l.scope === scope && l.editable);
    if (!layer) throw new RpcFailure('bad_request', 'Invalid permission scope.');
    if (!layer.allow.includes(rule)) save(ctx, { ...layer, cwd, allow: [...layer.allow, rule] });
  };
  ctx.rpc.register('permissions.get', ({ cwd }) => ({ layers: rules(ctx, cwd) }));
  ctx.rpc.register('permissions.setRules', (p) => {
    save(ctx, p);
    return { layers: rules(ctx, p.cwd) };
  });
  ctx.rpc.register('trust.get', ({ cwd }) => ({
    trusted: isTrusted(ctx, folder(cwd)),
    definesHooks: projectDefinesHooks(cwd),
    definesMcp: projectDefinesStdioMcpServers(cwd, { home: ctx.userHome, env: {} }),
  }));
  ctx.rpc.register('trust.set', async ({ cwd, trusted }) => {
    const root = folder(cwd);
    if (typeof trusted !== 'boolean') throw new RpcFailure('bad_request', 'Expected a trust decision.');
    const next = trustedFolders(ctx).filter((entry) => !samePath(entry, root));
    if (trusted) next.push(root);
    writeJson(trustedFile(ctx), next);
    await ctx.providers.mcpFor?.(root);
    return { trusted };
  });
}
