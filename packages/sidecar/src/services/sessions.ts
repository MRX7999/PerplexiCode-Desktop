import type { ServiceContext } from '../context';
import { RpcFailure } from '../rpc/server';
import type { SessionManager } from '../session/manager';
import type { ProjectStore } from '../stores/projects';

export function registerSessions(ctx: ServiceContext, sessions: SessionManager): void {
  ctx.rpc.register('sessions.list', (params) => sessions.list(params || {}));
  ctx.rpc.register('sessions.create', (params) => sessions.create(params));
  ctx.rpc.register('sessions.open', (params) => sessions.open(params.sessionId));
  ctx.rpc.register('sessions.send', (params) => sessions.send(params.sessionId, params.text, params.attachments));
  ctx.rpc.register('sessions.respond', (params) => sessions.respond(params));
  ctx.rpc.register('sessions.abort', (params) => sessions.abort(params.sessionId));
  ctx.rpc.register('sessions.configure', (params) => sessions.configure(params));
  ctx.rpc.register('sessions.delete', (params) => sessions.delete(params.sessionId));
  ctx.rpc.register('sessions.clearAll', (params) => sessions.clearAll(params?.kind));
  ctx.rpc.register('sessions.export', (params) => {
    if (params.format !== 'markdown' && params.format !== 'json') throw new RpcFailure('bad_request', "format must be 'markdown' or 'json'");
    return sessions.export(params.sessionId, params.format);
  });
  ctx.rpc.register('sessions.rewind', (params) => sessions.rewind(params.sessionId, params.seq));
  ctx.rpc.register('sessions.compact', (params) => sessions.compact(params.sessionId));
  ctx.rpc.register('sessions.worktree', (params) => sessions.worktree(params.sessionId, params.action));
  ctx.rpc.register('sessions.enhancePrompt', (params) => sessions.enhancePrompt(params.text, params.sessionId));
  ctx.rpc.register('sessions.autoTitle', (params) => sessions.autoTitle(params.sessionId));
}

export function registerProjects(ctx: ServiceContext, projects: ProjectStore, sessions: SessionManager): void {
  projects.onDidChange((list) => ctx.rpc.emit('projects.changed', { projects: list }));
  ctx.rpc.register('projects.list', () => projects.list());
  ctx.rpc.register('projects.create', (params) => projects.create(params));
  ctx.rpc.register('projects.update', (params) => projects.update(params.id, params.patch || {}));
  ctx.rpc.register('projects.delete', async (params) => {
    projects.require(params.id);
    await sessions.deleteByProject(params.id, Boolean(params.deleteSessions));
    projects.delete(params.id);
    return { ok: true as const };
  });
}
