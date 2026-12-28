import { useEffect, useState } from 'react';
import type { HookSummary } from '@pcd/protocol';
import { Info, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { rpc, RpcCallError } from '../../../lib/rpc';
import type { TranslateFn } from '../shared/i18n';
import { ActionButton, SectionCard, SectionHeader, StatusBadge } from '../shared/ui';

export interface HooksSectionProps {
  activeCwd?: string;
  t: TranslateFn;
  onNotify: (tone: 'info' | 'success' | 'warning' | 'error', message: string) => void;
}

export function HooksSection({ activeCwd, t, onNotify }: HooksSectionProps) {
  const [hooks, setHooks] = useState<HookSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await rpc.call('hooks.list', { cwd: activeCwd });
      setHooks(res.hooks);
    } catch (err) {
      if (err instanceof RpcCallError && err.code === 'unsupported') {
        onNotify('warning', err.message || t('settings.unsupported'));
      } else {
        onNotify('error', err instanceof Error ? err.message : String(err));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [activeCwd]);

  return (
    <div>
      <SectionHeader
        title={t('hooks.title')}
        description={t('hooks.desc')}
        actions={
          <ActionButton variant="secondary" size="xs" disabled={loading} onClick={() => void load()}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('settings.refresh')}</span>
          </ActionButton>
        }
      />

      <div className="mb-4 flex items-start gap-2.5 rounded-[var(--pc-radius-card)] border border-[var(--pc-matte-border)] bg-[var(--pc-matte-card)] p-3.5 text-xs">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pc-info)]" />
        <div>
          <div className="font-semibold text-[var(--pc-text-primary)]">{t('hooks.infoTitle')}</div>
          <p className="mt-0.5 leading-relaxed text-[var(--pc-text-secondary)]">{t('hooks.infoBody')}</p>
        </div>
      </div>

      <SectionCard>
        {loading ? (
          <div className="py-6 text-center text-xs text-[var(--pc-text-muted)]">{t('settings.loading')}</div>
        ) : hooks.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--pc-text-muted)]">{t('hooks.empty')}</div>
        ) : (
          <div className="overflow-x-auto py-2">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--pc-matte-border)] text-[11px] text-[var(--pc-text-muted)]">
                  <th className="py-2 pr-3 font-medium">{t('hooks.event')}</th>
                  <th className="px-2 py-2 font-medium">{t('hooks.matcher')}</th>
                  <th className="px-2 py-2 font-medium">{t('hooks.command')}</th>
                  <th className="px-2 py-2 font-medium">{t('hooks.scope')}</th>
                  <th className="py-2 pl-2 font-medium">{t('hooks.trust')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--pc-matte-border)]">
                {hooks.map((hook, idx) => (
                  <tr key={`${hook.event}-${hook.matcher}-${idx}`}>
                    <td className="py-2.5 pr-3 font-mono font-medium text-[var(--pc-text-primary)]">{hook.event}</td>
                    <td className="px-2 py-2.5 font-mono text-[var(--pc-text-secondary)]">{hook.matcher || '*'}</td>
                    <td className="max-w-xs truncate px-2 py-2.5 font-mono text-[var(--pc-text-primary)]" title={hook.command}>
                      {hook.command}
                    </td>
                    <td className="px-2 py-2.5">
                      <StatusBadge tone="neutral">
                        {t(`hooks.scope.${hook.scope}`) === `hooks.scope.${hook.scope}`
                          ? hook.scope
                          : t(`hooks.scope.${hook.scope}`)}
                      </StatusBadge>
                    </td>
                    <td className="py-2.5 pl-2">
                      <StatusBadge tone={hook.trusted ? 'success' : 'danger'}>
                        {hook.trusted ? (
                          <>
                            <ShieldCheck className="h-3 w-3" />
                            <span>{t('hooks.trusted')}</span>
                          </>
                        ) : (
                          <>
                            <ShieldAlert className="h-3 w-3" />
                            <span>{t('hooks.untrusted')}</span>
                          </>
                        )}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
