import { useEffect, useRef, useState } from 'react';
import type { AppInfo } from '@pcd/protocol';
import { PROTOCOL_VERSION } from '@pcd/protocol';
import { DownloadCloud, ExternalLink, RefreshCw } from 'lucide-react';
import type { TranslateFn } from '../shared/i18n';
import { ActionButton, SectionCard, SectionHeader, SettingRow, StatusBadge } from '../shared/ui';
import {
  shellCheckForUpdate,
  shellOpenExternal,
  shellRestartApp,
  type UpdateInfo,
} from '../shared/shellBridge';

export interface AboutSectionProps {
  info?: AppInfo;
  t: TranslateFn;
  onNotify: (tone: 'info' | 'success' | 'warning' | 'error', message: string) => void;
}

const UPSTREAM_REPO = 'https://github.com/MRX7999/PerplexiCode-Kilo';

export function AboutSection({ info, t, onNotify }: AboutSectionProps) {
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [updateState, setUpdateState] = useState<
    { kind: 'idle' } | { kind: 'upToDate' } | { kind: 'unsupported' } | { kind: 'available'; update: UpdateInfo }
  >({ kind: 'idle' });
  const pendingUpdateRef = useRef<UpdateInfo | null>(null);
  const installingRef = useRef(false);

  const releasePendingUpdate = () => {
    const prev = pendingUpdateRef.current;
    pendingUpdateRef.current = null;
    if (prev && typeof prev.close === 'function') {
      void prev.close().catch(() => undefined);
    }
  };

  useEffect(() => {
    return () => {
      if (!installingRef.current) {
        releasePendingUpdate();
      }
    };
  }, []);

  const handleCheckUpdates = async () => {
    setChecking(true);
    try {
      const res = await shellCheckForUpdate();
      releasePendingUpdate();
      if (!res.supported) {
        setUpdateState({ kind: 'unsupported' });
        return;
      }
      if (res.error) {
        onNotify('error', res.error);
        return;
      }
      if (res.update) {
        pendingUpdateRef.current = res.update;
        setUpdateState({ kind: 'available', update: res.update });
      } else {
        setUpdateState({ kind: 'upToDate' });
      }
    } finally {
      setChecking(false);
    }
  };

  const handleInstallUpdate = async (update: UpdateInfo) => {
    installingRef.current = true;
    setInstalling(true);
    try {
      await update.downloadAndInstall();
      pendingUpdateRef.current = null;
      await shellRestartApp();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      installingRef.current = false;
      setInstalling(false);
    }
  };

  const commitShort = info?.coreCommit ? info.coreCommit.slice(0, 7) : '';
  const commitUrl = info?.coreCommit ? `${UPSTREAM_REPO}/commit/${info.coreCommit}` : UPSTREAM_REPO;

  return (
    <div>
      <SectionHeader title={t('about.title')} description={t('about.desc')} />

      <SectionCard title={t('about.versionCard')}>
        <SettingRow
          label={t('about.appVersion')}
          control={<code className="font-mono text-xs text-[var(--pc-text-primary)]">{info?.appVersion || '0.1.0'}</code>}
        />
        <SettingRow
          label={t('about.coreVersion')}
          control={
            <div className="flex items-center gap-2">
              <StatusBadge tone="accent">v{info?.coreVersion || '4.6.0'}</StatusBadge>
              {commitShort && (
                <button
                  type="button"
                  onClick={() => void shellOpenExternal(commitUrl)}
                  className="inline-flex cursor-pointer items-center gap-1 font-mono text-xs text-[var(--pc-link)] hover:underline"
                >
                  <span>{commitShort}</span>
                  <ExternalLink className="h-3 w-3" />
                </button>
              )}
            </div>
          }
        />
        <SettingRow
          label={t('about.protocolVersion')}
          control={
            <code className="font-mono text-xs text-[var(--pc-text-primary)]">
              v{info?.protocolVersion ?? PROTOCOL_VERSION}
            </code>
          }
        />
        <SettingRow
          label={t('about.runtime')}
          control={
            <code className="font-mono text-xs text-[var(--pc-text-secondary)]">
              {info ? `${info.platform}/${info.arch} · Node ${info.nodeVersion}` : '—'}
            </code>
          }
        />
      </SectionCard>

      <SectionCard
        title={t('about.updatesCard')}
        actions={
          <ActionButton variant="secondary" size="xs" disabled={checking} onClick={() => void handleCheckUpdates()}>
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? t('about.checkingUpdates') : t('about.checkUpdates')}</span>
          </ActionButton>
        }
      >
        <div className="py-3.5 text-xs text-[var(--pc-text-secondary)]">
          {updateState.kind === 'idle' && <span>{t('about.checkUpdates')}</span>}
          {updateState.kind === 'upToDate' && (
            <span className="text-[var(--pc-success)]">{t('about.upToDate')}</span>
          )}
          {updateState.kind === 'unsupported' && <span>{t('about.updaterUnavailable')}</span>}
          {updateState.kind === 'available' && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-medium text-[var(--pc-text-primary)]">
                {t('about.updateAvailable', { version: updateState.update.version })}
              </span>
              <ActionButton
                variant="primary"
                size="xs"
                disabled={installing}
                onClick={() => void handleInstallUpdate(updateState.update)}
              >
                <DownloadCloud className="h-3.5 w-3.5" />
                <span>{t('about.installRestart')}</span>
              </ActionButton>
            </div>
          )}
        </div>
      </SectionCard>

      <SectionCard title={t('about.licensesCard')}>
        <div className="space-y-3 py-3.5 text-xs leading-relaxed text-[var(--pc-text-secondary)]">
          <p>{t('about.licensesBody')}</p>
          <ActionButton variant="ghost" size="xs" onClick={() => void shellOpenExternal(UPSTREAM_REPO)}>
            <ExternalLink className="h-3.5 w-3.5" />
            <span>{t('about.upstreamRepo')}</span>
          </ActionButton>
        </div>
      </SectionCard>
    </div>
  );
}
