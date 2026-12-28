import * as path from 'node:path';
import { clearProjectSyncState, loadProjectSyncState, projectUrlFor, syncWorkspaceToProject } from '@core/agent/projectSync';
import type { ProjectHttpFn } from '@core/api/projectClient';
import type { ProjectSpaceStatus } from '@pcd/protocol';
import type { ServiceContext } from '../context';
import { RpcFailure } from '../rpc/server';
import { folder, guardPath } from './lib-files';
import { isTrusted } from './permissions';
import { protectedFile } from './fs';

export function registerSpace(ctx: ServiceContext, httpFn?: ProjectHttpFn): void {
  const busy = new Set<string>();
  function workspace(cwd: string) {
    const root = folder(cwd);
    guardPath(root, path.join(root, '.perplexicode', 'project-sync.json'));
    return root;
  }
  async function status(cwd: string, notify = false, error?: string): Promise<ProjectSpaceStatus> {
    const state = await loadProjectSyncState(workspace(cwd));
    const files = Object.keys(state?.files || {});
    const result = {
      enabled: !!ctx.settings.get().agent.projectMode,
      files,
      uploadedFiles: files.length,
      error,
      spaceName: typeof state?.projectTitle === 'string' ? state.projectTitle : undefined,
      spaceUrl: state ? projectUrlFor(state.projectUuid, state.projectSlug) : undefined,
      lastSyncAt: typeof state?.lastSyncedAt === 'number' ? state.lastSyncedAt : undefined,
    };
    if (notify) ctx.rpc.emit('space.changed', { cwd, status: result });
    return result;
  }
  async function sync(cwd: string, priorityPaths: string[]) {
    const root = workspace(cwd);
    const settings = ctx.settings.get().agent;
    if (!settings.projectMode) throw new RpcFailure('denied', 'Enable Project mode before syncing.');
    if (!isTrusted(ctx, root)) throw new RpcFailure('not_trusted', 'Trust this workspace before syncing.');
    if (busy.has(root)) throw new RpcFailure('busy', 'Project sync in progress.');
    busy.add(root);
    try {
      const account = await ctx.accounts.selectAccount();
      if (!account) throw new RpcFailure('no_account', 'Sign in to a Perplexity account first.');
      const result = await syncWorkspaceToProject({
        workspaceRoot: root,
        account,
        priorityPaths,
        httpFn,
        autoUpload: settings.projectAutoUpload !== false,
        maxFiles: settings.projectMaxFiles ?? 15,
      });
      if (result.skippedReason) throw new RpcFailure('denied', 'Project mode requires a subscribed Perplexity account.');
      return { ...result, projectAccountId: account.id };
    } catch (e) {
      const failure = e instanceof RpcFailure ? e : new RpcFailure('internal', 'Project sync failed.');
      await status(root, true, failure.message);
      throw failure;
    } finally {
      busy.delete(root);
    }
  }
  ctx.providers.space = {
    async prepare(cwd, priorityPaths) {
      const settings = ctx.settings.get();
      if (!settings.agent.projectMode || settings.provider !== 'perplexity' || !isTrusted(ctx, cwd)) return undefined;
      if (ctx.providers.remote?.connected() && ctx.providers.remote.cwd() === cwd) return undefined;
      const root = workspace(cwd);
      const safe = priorityPaths.filter((candidate) => {
        try {
          const full = path.resolve(root, candidate);
          guardPath(root, full);
          return !protectedFile(path.relative(root, full).split(path.sep).join('/'));
        } catch {
          return false;
        }
      });
      const result = await sync(root, safe);
      await status(root, true);
      return result;
    },
  };
  ctx.rpc.register('space.status', ({ cwd }) => status(cwd));
  ctx.rpc.register('space.sync', async ({ cwd }) => {
    await sync(cwd, []);
    return status(cwd, true);
  });
  ctx.rpc.register('space.reset', async ({ cwd }) => {
    const root = workspace(cwd);
    if (busy.has(root)) throw new RpcFailure('busy', 'Project sync in progress.');
    busy.add(root);
    try {
      await clearProjectSyncState(root);
      if (await loadProjectSyncState(root)) throw new RpcFailure('internal', 'Could not clear the project cache.');
      return await status(root, true);
    } finally {
      busy.delete(root);
    }
  });
}
