import type { Update } from '@tauri-apps/plugin-updater';
import { Download, KeyRound, PlugZap, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, IconButton, Notice } from '@/components/ui';
import { common } from '@/i18n/common';
import { checkForUpdate, isTauri, restartApp } from '@/lib/shell';
import { toast, useApp } from '@/stores';
import { shellStrings } from './strings';

/** Full-window state when no engine answers (first bootstrap failed). */
export function OfflineScreen() {
  const t = shellStrings.useT();
  const tc = common.useT();
  const error = useApp((s) => s.error);
  const bootstrap = useApp((s) => s.bootstrap);
  const [details, setDetails] = useState(false);
  return (
    <div className="flex flex-1 items-center justify-center p-8" data-testid="offline-screen">
      <div className="pc-matte w-full max-w-[520px] p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-danger-soft text-danger">
            <PlugZap size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-[16px] font-semibold text-primary">{t('offlineTitle')}</h1>
            <p className="mt-1.5 text-[13px] leading-relaxed text-secondary">{t('offlineBody')}</p>
            {!isTauri() && <p className="mt-2 text-[12.5px] leading-relaxed text-muted">{t('offlineBrowser')}</p>}
            {details && error && (
              <pre className="mt-3 max-h-40 overflow-auto whitespace-pre-wrap rounded-chip bg-code p-2.5 font-mono text-[12px] text-secondary">{error}</pre>
            )}
            <div className="mt-4 flex items-center gap-2">
              <Button variant="primary" onClick={() => void bootstrap()} data-testid="offline-retry">
                {t('reconnect')}
              </Button>
              {error && (
                <Button variant="ghost" onClick={() => setDetails((v) => !v)} aria-expanded={details}>
                  {details ? tc('close') : t('offlineDetails')}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Problems reported by app.bootstrap that block secure storage. */
export function KeychainBanner() {
  const t = shellStrings.useT();
  const issue = useApp((s) => s.issues.find((i) => i.code === 'keychain_unavailable'));
  const bootstrap = useApp((s) => s.bootstrap);
  if (!issue) return null;
  return (
    <div className="px-3 pb-2" data-testid="keychain-banner">
      <Notice
        tone="danger"
        icon={<KeyRound size={16} />}
        title={t('keychainTitle')}
        action={
          <Button size="sm" variant="secondary" onClick={() => void bootstrap()}>
            {t('keychainRetry')}
          </Button>
        }
      >
        {t('keychainBody')}
      </Notice>
    </div>
  );
}

/** Update-available banner (signed Tauri updater; absent in browsers and unsigned builds). */
export function UpdateBanner() {
  const t = shellStrings.useT();
  const tc = common.useT();
  const [update, setUpdate] = useState<Update | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  // Update objects hold a native resource: close every one we stop using
  // (replaced, dismissed, unmounted) unless it is being installed.
  const current = useRef<Update | null>(null);
  const installing = useRef(false);
  const dismissedRef = useRef(false);

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    const release = (update: Update | null) => {
      if (update) void update.close().catch(() => undefined);
    };
    const run = () =>
      checkForUpdate()
        .then((found) => {
          if (!found) return;
          if (cancelled || dismissedRef.current || installing.current || found.version === current.current?.version) return release(found);
          release(current.current);
          current.current = found;
          setUpdate(found);
        })
        .catch(() => undefined);
    const first = window.setTimeout(run, 8000);
    const interval = window.setInterval(run, 6 * 60 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearTimeout(first);
      window.clearInterval(interval);
      if (!installing.current) release(current.current);
      current.current = null;
    };
  }, []);

  const dismiss = () => {
    setDismissed(true);
    dismissedRef.current = true;
    const update = current.current;
    current.current = null;
    if (update) void update.close().catch(() => undefined);
  };

  if (!update || dismissed) return null;

  const install = async () => {
    installing.current = true;
    setProgress(0);
    let total = 0;
    let done = 0;
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') total = event.data.contentLength ?? 0;
        else if (event.event === 'Progress') {
          done += event.data.chunkLength;
          setProgress(total ? Math.min(99, Math.round((done / total) * 100)) : 0);
        } else if (event.event === 'Finished') setProgress(100);
      });
      await restartApp();
    } catch (error) {
      installing.current = false;
      setProgress(null);
      toast.error(error, t('updateFailed'));
    }
  };

  return (
    <div className="px-3 pb-2" data-testid="update-banner">
      <div className="pc-matte flex items-center gap-3 px-3 py-2">
        <Download size={15} className="shrink-0 text-accent" />
        <span className="min-w-0 flex-1 truncate text-[13px] text-primary">{t('updateAvailable', { version: update.version })}</span>
        <Button size="sm" variant="secondary" loading={progress !== null} onClick={() => void install()}>
          {progress === null ? t('updateInstall') : progress > 0 ? t('updateDownloading', { percent: progress }) : t('updateInstalling')}
        </Button>
        {progress === null && <IconButton label={tc('dismiss')} icon={<X size={14} />} size="xs" onClick={dismiss} />}
      </div>
    </div>
  );
}
