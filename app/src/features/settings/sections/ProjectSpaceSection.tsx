import { useEffect, useState } from 'react';
import type { DeepPartial, DesktopSettings, Project, ProjectSpaceStatus } from '@pcd/protocol';
import { ExternalLink, RefreshCw, RotateCcw } from 'lucide-react';
import { rpc, RpcCallError } from '../../../lib/rpc';
import { formatLocalizedDateTime, type TranslateFn } from '../shared/i18n';
import {
  ActionButton,
  NumberInput,
  SectionCard,
  SectionHeader,
  SettingRow,
  StatusBadge,
  ToggleSwitch,
} from '../shared/ui';
import { shellOpenExternal } from '../shared/shellBridge';

export interface ProjectSpaceSectionProps {
  settings: DesktopSettings;
  projects: Project[];
  activeCwd?: string;
  t: TranslateFn;
  onPatch: (patch: DeepPartial<DesktopSettings>) => Promise<void>;
  onNotify: (tone: 'info' | 'success' | 'warning' | 'error', message: string) => void;
}

export function ProjectSpaceSection({
  settings,
  projects,
  activeCwd,
  t,
  onPatch,
  onNotify,
}: ProjectSpaceSectionProps) {
  const [statuses, setStatuses] = useState<Record<string, ProjectSpaceStatus>>({});
  const [busyCwd, setBusyCwd] = useState<string | null>(null);

  const workspaces = Array.from(
    new Set([
      ...projects.map((p) => p.path).filter((p): p is string => Boolean(p)),
      ...(activeCwd ? [activeCwd] : []),
    ]),
  );

  useEffect(() => {
    let mounted = true;
    for (const cwd of workspaces) {
      rpc
        .call('space.status', { cwd })
        .then((res) => {
          if (mounted) setStatuses((prev) => ({ ...prev, [cwd]: res }));
        })
        .catch(() => undefined);
    }
    const off = rpc.on('space.changed', ({ cwd, status }) => {
      setStatuses((prev) => ({ ...prev, [cwd]: status }));
    });
    return () => {
      mounted = false;
      off();
    };
  }, [workspaces.join('|')]);

  const handleError = (err: unknown) => {
    if (err instanceof RpcCallError && err.code === 'unsupported') {
      onNotify('warning', err.message || t('settings.unsupported'));
      return;
    }
    onNotify('error', err instanceof Error ? err.message : String(err));
  };

  const handleSync = async (cwd: string) => {
    setBusyCwd(cwd);
    try {
      const next = await rpc.call('space.sync', { cwd });
      setStatuses((prev) => ({ ...prev, [cwd]: next }));
      if (next.error) {
        onNotify('error', next.error);
      } else {
        onNotify('success', t('space.syncedToast'));
      }
    } catch (err) {
      handleError(err);
    } finally {
      setBusyCwd(null);
    }
  };

  const handleReset = async (cwd: string) => {
    setBusyCwd(cwd);
    try {
      const next = await rpc.call('space.reset', { cwd });
      setStatuses((prev) => ({ ...prev, [cwd]: next }));
      onNotify('info', t('space.resetToast'));
    } catch (err) {
      handleError(err);
    } finally {
      setBusyCwd(null);
    }
  };

  return (
    <div>
      <SectionHeader title={t('space.title')} description={t('space.desc')} />

      <SectionCard
        title={t('space.settingsCard')}
        badge={<StatusBadge tone="warning">{t('space.experimental')}</StatusBadge>}
      >
        <SettingRow
          label={t('space.enable')}
          description={t('space.enableDesc')}
          control={
            <ToggleSwitch
              checked={Boolean(settings.agent.projectMode)}
              ariaLabel={t('space.enable')}
              onChange={(projectMode) => void onPatch({ agent: { projectMode } })}
            />
          }
        />
        <SettingRow
          label={t('space.autoUpload')}
          description={t('space.autoUploadDesc')}
          control={
            <ToggleSwitch
              checked={settings.agent.projectAutoUpload !== false}
              disabled={!settings.agent.projectMode}
              ariaLabel={t('space.autoUpload')}
              onChange={(projectAutoUpload) => void onPatch({ agent: { projectAutoUpload } })}
            />
          }
        />
        <SettingRow
          label={t('space.maxFiles')}
          description={t('space.maxFilesDesc')}
          htmlFor="space-max-files"
          control={
            <NumberInput
              id="space-max-files"
              ariaLabel={t('space.maxFiles')}
              value={settings.agent.projectMaxFiles ?? 15}
              min={1}
              max={30}
              disabled={!settings.agent.projectMode}
              onCommit={(projectMaxFiles) => void onPatch({ agent: { projectMaxFiles } })}
            />
          }
        />
      </SectionCard>

      <SectionCard title={t('space.workspacesCard')} description={t('space.workspacesDesc')}>
        {workspaces.length === 0 ? (
          <div className="py-6 text-center text-xs text-[var(--pc-text-muted)]">{t('space.noWorkspaces')}</div>
        ) : (
          workspaces.map((cwd) => {
            const st = statuses[cwd];
            const isBusy = busyCwd === cwd;
            return (
              <div key={cwd} className="space-y-2 py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <code className="truncate font-mono text-xs text-[var(--pc-text-primary)]">{cwd}</code>
                      {st?.spaceName && <StatusBadge tone="accent">{st.spaceName}</StatusBadge>}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--pc-text-secondary)]">
                      <span>{t('space.uploadedFiles', { count: st?.uploadedFiles ?? 0 })}</span>
                      <span>
                        {st?.lastSyncAt
                          ? t('space.lastSync', {
                              time: formatLocalizedDateTime(st.lastSyncAt, settings.ui.language),
                            })
                          : t('space.neverSynced')}
                      </span>
                    </div>
                    {st?.error && <div className="mt-1 text-xs text-[var(--pc-danger)]">{st.error}</div>}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <ActionButton
                      variant="secondary"
                      size="xs"
                      disabled={isBusy || !settings.agent.projectMode}
                      onClick={() => void handleSync(cwd)}
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                      <span>{isBusy ? t('space.syncing') : t('space.syncNow')}</span>
                    </ActionButton>
                    {st?.spaceUrl && (
                      <ActionButton
                        variant="ghost"
                        size="xs"
                        onClick={() => void shellOpenExternal(st.spaceUrl!)}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>{t('space.openSpace')}</span>
                      </ActionButton>
                    )}
                    <ActionButton
                      variant="ghost"
                      size="xs"
                      disabled={isBusy}
                      onClick={() => void handleReset(cwd)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{t('space.resetLink')}</span>
                    </ActionButton>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </SectionCard>
    </div>
  );
}
