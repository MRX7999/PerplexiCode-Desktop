import type { ContextReport } from '@pcd/protocol';
import type { ServiceContext } from '../context';
import { RpcFailure } from '../rpc/server';

export function registerContext(ctx: ServiceContext): void {
  async function inspect(sessionId: string, change?: { itemId: string; excluded: boolean }): Promise<ContextReport> {
    const task = ctx.sessions.getRootTask(sessionId);
    if (!task) throw new RpcFailure('not_found', 'Start a task before inspecting its context.');
    if (change) {
      const item = (await task.inspectContext()).items.find((i) => i.id === change.itemId);
      if (!item?.canExclude || typeof change.excluded !== 'boolean') {
        throw new RpcFailure('bad_request', 'This context item cannot be changed.');
      }
      task.setContextItemExcluded(item.id, change.excluded);
    }
    const report = await task.inspectContext();
    return {
      usedChars: report.totalChars,
      maxChars: report.maxPromptChars,
      usageRatio: report.usageRatio,
      autoCompactThresholdChars: report.autoCompactThresholdChars,
      setup: report.setup,
      compactedCharsSaved: report.compactedCharsSaved,
      excludedCount: report.excludedCount,
      items: report.items.map(({ category, canExclude, ...item }) => ({ ...item, kind: category, removable: canExclude })),
    };
  }
  ctx.rpc.register('context.inspect', ({ sessionId }) => inspect(sessionId));
  ctx.rpc.register('context.setExcluded', (p) => inspect(p.sessionId, p));
}
