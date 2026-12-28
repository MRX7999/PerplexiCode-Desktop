import { HOOK_EVENTS } from '@core/core/settings';
import { scrubSecretsFromText } from '@core/core/diagnostics';
import type { HookSummary } from '@pcd/protocol';
import type { ServiceContext } from '../context';
import { isTrusted, layersFor } from './permissions';

export function registerHooks(ctx: ServiceContext): void {
  ctx.rpc.register('hooks.list', ({ cwd }) => {
    const trusted = !!cwd && isTrusted(ctx, cwd);
    const hooks: HookSummary[] = [];
    for (const layer of layersFor(ctx, cwd)) {
      for (const event of HOOK_EVENTS) {
        for (const group of layer.settings.hooks[event] || []) {
          for (const { command, timeout } of group.hooks) {
            hooks.push({
              event,
              matcher: group.matcher || '*',
              command: scrubSecretsFromText(command).replace(/\b(\w+)=("[^"]*"|'[^']*'|[^\s]+)/g, '$1=[redacted]'),
              scope: layer.scope,
              path: layer.file,
              timeout,
              trusted: layer.scope === 'user' || trusted,
            });
          }
        }
      }
    }
    return { hooks };
  });
}
