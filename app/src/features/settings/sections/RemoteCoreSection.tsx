import { useEffect, useState } from 'react';
import type { RemoteCoreStatus } from '@pcd/protocol';
import { Plug, Unplug, Trash2 } from 'lucide-react';
import { rpc, RpcCallError } from '../../../lib/rpc';
import type { TranslateFn } from '../shared/i18n';
import {
  ActionButton,
  SectionCard,
  SectionHeader,
  SettingRow,
  StatusBadge,
  TextInput,
} from '../shared/ui';
import { shellSetRemoteToken } from '../shared/shellBridge';
import { validateRemoteEndpoint } from '../shared/validation';

export interface RemoteCoreSectionProps {
  t: TranslateFn;
  onNotify: (tone: 'info' | 'success' | 'warning' | 'error', message: string) => void;
}

export function RemoteCoreSection({ t, onNotify }: RemoteCoreSectionProps) {
  const [status, setStatus] = useState<RemoteCoreStatus>({ connected: false });
  const [endpoint, setEndpoint] = useState('');
  const [endpointError, setEndpointError] = useState<string | null>(null);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let mounted = true;
    rpc
      .call('remote.status', {})
      .then((res) => {
        if (!mounted) return;
        setStatus(res);
        if (res.endpoint) setEndpoint(res.endpoint);
      })
      .catch(() => undefined);

    const off = rpc.on('remote.changed', ({ status: next }) => {
      setStatus(next);
    });
    return () => {
      mounted = false;
      off();
    };
  }, []);

  const handleError = (err: unknown) => {
    if (err instanceof RpcCallError) {
      if (err.code === 'unsupported') {
        onNotify('warning', err.message || t('settings.unsupported'));
        return;
      }
      if ((err.code as string) === 'keychain_unavailable') {
        onNotify('error', t('settings.keychainUnavailableRemote'));
        return;
      }
    }
    onNotify('error', err instanceof Error ? err.message : String(err));
  };

  const handleConnect = async () => {
    const check = validateRemoteEndpoint(endpoint);
    if (!check.valid) {
      setEndpointError(t(check.errorKey ?? 'validation.endpointInvalid'));
      return;
    }
    setEndpointError(null);
    setBusy(true);
    try {
      const cleanEndpoint = endpoint.trim();
      if (token.trim()) {
        const keyRes = await shellSetRemoteToken(token.trim(), cleanEndpoint);
        setToken('');
        if (keyRes.unsupported) {
          onNotify('warning', t('settings.unsupported'));
          setBusy(false);
          return;
        }
        if (!keyRes.ok && keyRes.error) {
          onNotify('error', keyRes.error);
          setBusy(false);
          return;
        }
      }
      const next = await rpc.call('remote.connect', { endpoint: cleanEndpoint });
      setStatus(next);
      if (next.connected) {
        onNotify('success', t('remote.connectedToast'));
      } else if (next.error) {
        onNotify('error', next.error);
      }
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      const next = await rpc.call('remote.disconnect', {});
      setStatus(next);
      onNotify('info', t('remote.disconnectedToast'));
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleClearToken = async () => {
    const res = await shellSetRemoteToken('', endpoint.trim());
    if (res.unsupported) {
      onNotify('warning', t('settings.unsupported'));
    } else if (res.ok) {
      setToken('');
      onNotify('info', t('remote.tokenCleared'));
    } else if (res.error) {
      onNotify('error', res.error);
    }
  };

  return (
    <div>
      <SectionHeader title={t('remote.title')} description={t('remote.desc')} />

      <SectionCard
        title={t('remote.statusCard')}
        badge={
          <StatusBadge tone={status.connected ? 'success' : 'neutral'}>
            {status.connected ? t('remote.connected') : t('remote.disconnected')}
          </StatusBadge>
        }
        actions={
          status.connected && (
            <ActionButton variant="danger" size="xs" disabled={busy} onClick={() => void handleDisconnect()}>
              <Unplug className="h-3.5 w-3.5" />
              <span>{t('remote.disconnect')}</span>
            </ActionButton>
          )
        }
      >
        <div className="space-y-1 py-3.5 text-xs text-[var(--pc-text-secondary)]">
          {status.endpoint && (
            <div>
              <code className="font-mono text-[var(--pc-text-primary)]">{status.endpoint}</code>
            </div>
          )}
          {status.version && <div>{t('remote.version', { version: status.version })}</div>}
          {status.remoteCwd && (
            <div>{t('remote.remoteCwd', { cwd: status.remoteCwd })}</div>
          )}
          {status.error && <div className="text-[var(--pc-danger)]">{status.error}</div>}
          {!status.connected && !status.error && <div>{t('remote.disconnected')}</div>}
        </div>
      </SectionCard>

      <SectionCard title={t('remote.formCard')}>
        <SettingRow
          label={t('remote.endpoint')}
          description={t('remote.endpointDesc')}
          htmlFor="remote-endpoint"
          error={endpointError ?? undefined}
          vertical
          control={
            <TextInput
              id="remote-endpoint"
              value={endpoint}
              invalid={Boolean(endpointError)}
              placeholder={t('remote.endpointPlaceholder')}
              onChange={(v) => {
                setEndpoint(v);
                if (endpointError) setEndpointError(null);
              }}
              className="font-mono"
            />
          }
        />

        <SettingRow
          label={t('remote.token')}
          description={t('remote.tokenDesc')}
          htmlFor="remote-token"
          vertical
          control={
            <div className="flex items-center gap-2">
              <TextInput
                id="remote-token"
                type="password"
                autoComplete="off"
                value={token}
                placeholder={t('remote.tokenPlaceholder')}
                onChange={setToken}
              />
              <ActionButton
                variant="ghost"
                size="sm"
                title={t('remote.clearToken')}
                onClick={() => void handleClearToken()}
                className="shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t('remote.clearToken')}</span>
              </ActionButton>
            </div>
          }
        />

        <div className="flex justify-end py-3.5">
          <ActionButton variant="primary" size="sm" disabled={busy} onClick={() => void handleConnect()}>
            <Plug className="h-3.5 w-3.5" />
            <span>{t('remote.connect')}</span>
          </ActionButton>
        </div>
      </SectionCard>
    </div>
  );
}
