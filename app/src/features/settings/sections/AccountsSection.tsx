import { useState } from 'react';
import type { AccountSummary, DeepPartial, DesktopSettings, ProviderKind } from '@pcd/protocol';
import {
  Check,
  CheckCircle2,
  Download,
  KeyRound,
  LogIn,
  Pencil,
  PlugZap,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { rpc, RpcCallError } from '../../../lib/rpc';
import { formatCooldown, localizeQuotaLine, type TranslateFn } from '../shared/i18n';
import {
  ActionButton,
  ConfirmDialog,
  ModalDialog,
  NumberInput,
  SectionCard,
  SectionHeader,
  SettingRow,
  StatusBadge,
  TextInput,
  ToggleSwitch,
} from '../shared/ui';
import { isTauriEnv, shellLoginStart } from '../shared/shellBridge';
import { validateHttpUrl } from '../shared/validation';

export interface AccountsSectionProps {
  settings: DesktopSettings;
  accounts: AccountSummary[];
  t: TranslateFn;
  onPatch: (patch: DeepPartial<DesktopSettings>) => Promise<void>;
  onAccountsChange: (accounts: AccountSummary[]) => void;
  onOpenAIChange: (openai: DesktopSettings['openai']) => void;
  onNotify: (tone: 'info' | 'success' | 'warning' | 'error', message: string) => void;
}

const ACCOUNT_COLORS = ['#9ca9ff', '#4ade80', '#facc15', '#f87171', '#7dd3fc', '#c4a7e7', '#f6c177'];

const OPENAI_PRESETS = [
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { id: 'ollama', label: 'Ollama', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5-coder:14b' },
  { id: 'lmstudio', label: 'LM Studio', baseUrl: 'http://localhost:1234/v1', model: 'local-model' },
];

export function AccountsSection({
  settings,
  accounts,
  t,
  onPatch,
  onAccountsChange,
  onOpenAIChange,
  onNotify,
}: AccountsSectionProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [cookieDraft, setCookieDraft] = useState('');
  const [aliasDraft, setAliasDraft] = useState('');
  const [addingCookie, setAddingCookie] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [removingAccount, setRemovingAccount] = useState<AccountSummary | null>(null);

  // OpenAI-compatible state
  const [baseUrlDraft, setBaseUrlDraft] = useState(settings.openai.baseUrl);
  const [baseUrlError, setBaseUrlError] = useState<string | null>(null);
  const [modelDraft, setModelDraft] = useState(settings.openai.model);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [savingKey, setSavingKey] = useState(false);
  const [testingOpenAI, setTestingOpenAI] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; detail: string; models?: string[] } | null>(null);

  const handleError = (err: unknown) => {
    if (err instanceof RpcCallError) {
      if (err.code === 'unsupported') {
        onNotify('warning', err.message || t('settings.unsupported'));
        return;
      }
      if ((err.code as string) === 'keychain_unavailable') {
        onNotify('error', t('settings.keychainUnavailable'));
        return;
      }
    }
    onNotify('error', err instanceof Error ? err.message : String(err));
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const next = await rpc.call('accounts.refresh', {});
      onAccountsChange(next);
    } catch (err) {
      handleError(err);
    } finally {
      setRefreshing(false);
    }
  };

  const handleImportCli = async () => {
    setImporting(true);
    try {
      const res = await rpc.call('accounts.importCli', {});
      onAccountsChange(res.accounts);
      onNotify('success', t('accounts.importedCount', { count: res.imported }));
    } catch (err) {
      handleError(err);
    } finally {
      setImporting(false);
    }
  };

  const handleSignInWindow = async () => {
    const res = await shellLoginStart();
    if (res.unsupported) {
      onNotify('warning', t('accounts.signInDesktopOnly'));
    } else if (res.ok) {
      setAddOpen(false);
    }
  };

  const handleAddCookie = async () => {
    const cookie = cookieDraft.trim();
    if (!cookie) return;
    setAddingCookie(true);
    try {
      const created = await rpc.call('accounts.addCookie', {
        cookie,
        alias: aliasDraft.trim() || undefined,
      });
      setCookieDraft('');
      setAliasDraft('');
      setAddOpen(false);
      onAccountsChange([...accounts.filter((a) => a.id !== created.id), created]);
      onNotify('success', t('accounts.accountAdded', { alias: created.alias }));
    } catch (err) {
      handleError(err);
    } finally {
      setAddingCookie(false);
    }
  };

  const handleUpdateAccount = async (
    id: string,
    patch: { alias?: string; enabled?: boolean; color?: string },
  ) => {
    try {
      const updated = await rpc.call('accounts.update', { id, ...patch });
      onAccountsChange(accounts.map((a) => (a.id === id ? updated : a)));
    } catch (err) {
      handleError(err);
    }
  };

  const handleRemoveAccount = async (account: AccountSummary) => {
    setRemovingAccount(null);
    try {
      const next = await rpc.call('accounts.remove', { id: account.id });
      onAccountsChange(next);
    } catch (err) {
      handleError(err);
    }
  };

  const commitBaseUrl = async (url: string) => {
    const check = validateHttpUrl(url);
    if (!check.valid) {
      setBaseUrlError(t(check.errorKey ?? 'validation.urlInvalid'));
      return;
    }
    setBaseUrlError(null);
    if (url.trim() !== settings.openai.baseUrl) {
      await onPatch({ openai: { baseUrl: url.trim() } });
    }
  };

  const applyOpenAIPreset = async (preset: (typeof OPENAI_PRESETS)[number]) => {
    setBaseUrlDraft(preset.baseUrl);
    setModelDraft(preset.model);
    setBaseUrlError(null);
    await onPatch({ openai: { baseUrl: preset.baseUrl, model: preset.model } });
  };

  const handleSaveApiKey = async (key: string) => {
    setSavingKey(true);
    try {
      const updated = await rpc.call('settings.setOpenAIKey', { apiKey: key });
      setApiKeyDraft('');
      onOpenAIChange(updated);
      onNotify('success', key ? t('accounts.openaiKeySaved') : t('accounts.openaiKeyCleared'));
    } catch (err) {
      handleError(err);
    } finally {
      setSavingKey(false);
    }
  };

  const handleTestOpenAI = async () => {
    setTestingOpenAI(true);
    setTestResult(null);
    try {
      const res = await rpc.call('settings.testOpenAI', {});
      setTestResult(res);
      onNotify(
        res.ok ? 'success' : 'error',
        res.ok
          ? t('accounts.openaiTestOk', { detail: res.detail })
          : t('accounts.openaiTestFail', { detail: res.detail }),
      );
    } catch (err) {
      handleError(err);
    } finally {
      setTestingOpenAI(false);
    }
  };

  const statusTone = (status: string): 'success' | 'warning' | 'danger' | 'neutral' => {
    if (status === 'active' || status === 'ready' || status === 'ok') return 'success';
    if (status === 'cooldown' || status === 'rate_limited') return 'warning';
    if (status === 'error' || status === 'expired' || status === 'invalid') return 'danger';
    return 'neutral';
  };

  const statusLabel = (status: string): string => {
    const key = `accounts.status.${status}`;
    const translated = t(key);
    return translated === key ? status : translated;
  };

  return (
    <div>
      <SectionHeader title={t('accounts.title')} description={t('accounts.desc')} />

      <SectionCard title={t('accounts.providerCard')}>
        <SettingRow
          label={t('accounts.provider')}
          description={t('accounts.providerDesc')}
          control={
            <div className="inline-flex rounded-[var(--pc-radius-control)] border border-[var(--pc-glass-border-subtle)] bg-[var(--pc-matte-code)] p-0.5">
              {(['perplexity', 'openai'] as ProviderKind[]).map((kind) => {
                const active = settings.provider === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={active}
                    onClick={() => void onPatch({ provider: kind })}
                    className={`cursor-pointer rounded-[8px] px-3 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[var(--pc-accent-soft)] text-[var(--pc-accent)]'
                        : 'text-[var(--pc-text-secondary)] hover:text-[var(--pc-text-primary)]'
                    }`}
                  >
                    {kind === 'perplexity' ? t('accounts.providerPerplexity') : t('accounts.providerOpenAI')}
                  </button>
                );
              })}
            </div>
          }
        />
      </SectionCard>

      {settings.provider === 'perplexity' ? (
        <>
          <SectionCard
            title={t('accounts.perplexityCard')}
            description={t('accounts.perplexityDesc')}
            actions={
              <>
                <ActionButton variant="ghost" size="xs" disabled={importing} onClick={() => void handleImportCli()}>
                  <Download className="h-3.5 w-3.5" />
                  <span>{t('accounts.importCli')}</span>
                </ActionButton>
                <ActionButton variant="secondary" size="xs" disabled={refreshing} onClick={() => void handleRefresh()}>
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  <span>{t('settings.refresh')}</span>
                </ActionButton>
                <ActionButton variant="primary" size="xs" onClick={() => setAddOpen(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t('accounts.addAccount')}</span>
                </ActionButton>
              </>
            }
          >
            {accounts.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--pc-text-muted)]">{t('accounts.noAccounts')}</div>
            ) : (
              accounts.map((acc) => (
                <div key={acc.id} className="space-y-2.5 py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="h-3 w-3 shrink-0 rounded-full"
                        style={{ backgroundColor: acc.color || ACCOUNT_COLORS[0] }}
                      />
                      {renamingId === acc.id ? (
                        <div className="flex items-center gap-1.5">
                          <TextInput
                            value={renameDraft}
                            onChange={setRenameDraft}
                            className="w-40"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && renameDraft.trim()) {
                                setRenamingId(null);
                                void handleUpdateAccount(acc.id, { alias: renameDraft.trim() });
                              } else if (e.key === 'Escape') {
                                setRenamingId(null);
                              }
                            }}
                          />
                          <ActionButton
                            variant="secondary"
                            size="xs"
                            ariaLabel={t('settings.save')}
                            onClick={() => {
                              if (!renameDraft.trim()) return;
                              setRenamingId(null);
                              void handleUpdateAccount(acc.id, { alias: renameDraft.trim() });
                            }}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </ActionButton>
                          <ActionButton
                            variant="ghost"
                            size="xs"
                            ariaLabel={t('settings.cancel')}
                            onClick={() => setRenamingId(null)}
                          >
                            <X className="h-3.5 w-3.5" />
                          </ActionButton>
                        </div>
                      ) : (
                        <span className="truncate text-sm font-medium text-[var(--pc-text-primary)]">{acc.alias}</span>
                      )}
                      {acc.plan && <StatusBadge tone="accent">{acc.plan.toUpperCase()}</StatusBadge>}
                      <StatusBadge tone={statusTone(acc.status)}>{statusLabel(acc.status)}</StatusBadge>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1" aria-label={t('accounts.color')}>
                        {ACCOUNT_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            aria-label={`${t('accounts.color')} ${c}`}
                            onClick={() => void handleUpdateAccount(acc.id, { color: c })}
                            className={`h-3.5 w-3.5 cursor-pointer rounded-full border transition-transform hover:scale-110 ${
                              acc.color === c ? 'border-white ring-1 ring-[var(--pc-focus)]' : 'border-transparent'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                      <ToggleSwitch
                        checked={acc.enabled}
                        ariaLabel={t('accounts.toggleEnabled', { alias: acc.alias })}
                        onChange={(enabled) => void handleUpdateAccount(acc.id, { enabled })}
                      />
                      <ActionButton
                        variant="ghost"
                        size="xs"
                        ariaLabel={t('accounts.rename')}
                        onClick={() => {
                          setRenamingId(acc.id);
                          setRenameDraft(acc.alias);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </ActionButton>
                      <ActionButton
                        variant="ghost"
                        size="xs"
                        ariaLabel={t('settings.remove')}
                        onClick={() => setRemovingAccount(acc)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-[var(--pc-danger)]" />
                      </ActionButton>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--pc-text-secondary)]">
                    {acc.email && <span>{acc.email}</span>}
                    <span>{t('accounts.queriesToday', { count: acc.queriesToday })}</span>
                    {acc.errorCount > 0 && (
                      <span className="text-[var(--pc-danger)]">
                        {t('accounts.errorsCount', { count: acc.errorCount })}
                      </span>
                    )}
                    {acc.cooldownUntil && (
                      <span className="text-[var(--pc-warning)]">
                        {formatCooldown(acc.cooldownUntil, settings.ui.language, t)}
                      </span>
                    )}
                  </div>

                  {acc.quotaLines.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {acc.quotaLines.map((line) => (
                        <span
                          key={line}
                          className="rounded-[var(--pc-radius-chip)] bg-[var(--pc-matte-code)] px-2 py-0.5 font-mono text-[11px] text-[var(--pc-text-secondary)]"
                        >
                          {localizeQuotaLine(line, settings.ui.language)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </SectionCard>

          <SectionCard title={t('accounts.rotationCard')}>
            <SettingRow
              label={t('accounts.rotationEnabled')}
              description={t('accounts.rotationEnabledDesc')}
              control={
                <ToggleSwitch
                  checked={settings.rotation.enabled}
                  ariaLabel={t('accounts.rotationEnabled')}
                  onChange={(enabled) => void onPatch({ rotation: { enabled } })}
                />
              }
            />
            <SettingRow
              label={t('accounts.maxRpm')}
              description={t('accounts.maxRpmDesc')}
              htmlFor="settings-max-rpm"
              control={
                <NumberInput
                  id="settings-max-rpm"
                  ariaLabel={t('accounts.maxRpm')}
                  value={settings.rotation.maxRequestsPerMinute ?? 12}
                  min={1}
                  max={120}
                  onCommit={(maxRequestsPerMinute) => void onPatch({ rotation: { maxRequestsPerMinute } })}
                />
              }
            />
          </SectionCard>
        </>
      ) : (
        <SectionCard
          title={t('accounts.openaiCard')}
          description={t('accounts.openaiDesc')}
          actions={
            <ActionButton
              variant="secondary"
              size="xs"
              disabled={testingOpenAI}
              onClick={() => void handleTestOpenAI()}
            >
              <PlugZap className="h-3.5 w-3.5" />
              <span>{testingOpenAI ? t('accounts.openaiTesting') : t('accounts.openaiTest')}</span>
            </ActionButton>
          }
        >
          <SettingRow
            label={t('accounts.openaiPresets')}
            control={
              <div className="flex flex-wrap gap-1.5">
                {OPENAI_PRESETS.map((preset) => (
                  <ActionButton
                    key={preset.id}
                    variant="secondary"
                    size="xs"
                    onClick={() => void applyOpenAIPreset(preset)}
                  >
                    {preset.label}
                  </ActionButton>
                ))}
              </div>
            }
          />

          <SettingRow
            label={t('accounts.openaiBaseUrl')}
            htmlFor="settings-openai-url"
            error={baseUrlError ?? undefined}
            vertical
            control={
              <TextInput
                id="settings-openai-url"
                type="url"
                value={baseUrlDraft}
                invalid={Boolean(baseUrlError)}
                placeholder="https://api.openai.com/v1"
                onChange={(v) => {
                  setBaseUrlDraft(v);
                  if (baseUrlError) setBaseUrlError(null);
                }}
                onBlur={() => void commitBaseUrl(baseUrlDraft)}
              />
            }
          />

          <SettingRow
            label={t('accounts.openaiModel')}
            htmlFor="settings-openai-model"
            vertical
            control={
              <TextInput
                id="settings-openai-model"
                value={modelDraft}
                placeholder="gpt-4o-mini"
                onChange={setModelDraft}
                onBlur={() => {
                  if (modelDraft.trim() && modelDraft.trim() !== settings.openai.model) {
                    void onPatch({ openai: { model: modelDraft.trim() } });
                  }
                }}
              />
            }
          />

          <SettingRow
            label={t('accounts.openaiApiKey')}
            description={t('accounts.openaiApiKeyDesc')}
            htmlFor="settings-openai-key"
            vertical
            control={
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <StatusBadge tone={settings.openai.hasApiKey ? 'success' : 'neutral'}>
                    <KeyRound className="h-3 w-3" />
                    <span>
                      {settings.openai.hasApiKey ? t('accounts.openaiKeyStored') : t('accounts.openaiKeyNotSet')}
                    </span>
                  </StatusBadge>
                  {settings.openai.hasApiKey && (
                    <ActionButton
                      variant="ghost"
                      size="xs"
                      disabled={savingKey}
                      onClick={() => void handleSaveApiKey('')}
                    >
                      {t('accounts.openaiClearKey')}
                    </ActionButton>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <TextInput
                    id="settings-openai-key"
                    type="password"
                    autoComplete="off"
                    value={apiKeyDraft}
                    placeholder={t('accounts.openaiKeyPlaceholder')}
                    onChange={setApiKeyDraft}
                  />
                  <ActionButton
                    variant="secondary"
                    size="sm"
                    disabled={savingKey || !apiKeyDraft.trim()}
                    onClick={() => void handleSaveApiKey(apiKeyDraft.trim())}
                    className="shrink-0"
                  >
                    {t('accounts.openaiSaveKey')}
                  </ActionButton>
                </div>
              </div>
            }
          />

          {testResult && (
            <div className="py-3">
              <div
                className={`flex items-start gap-2 rounded-[var(--pc-radius-control)] px-3 py-2 text-xs ${
                  testResult.ok
                    ? 'bg-[var(--pc-success-soft)] text-[var(--pc-success)]'
                    : 'bg-[var(--pc-danger-soft)] text-[var(--pc-danger)]'
                }`}
              >
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <div>
                  <div>{testResult.detail}</div>
                  {testResult.models && testResult.models.length > 0 && (
                    <div className="mt-1 font-mono text-[11px] opacity-85">
                      {testResult.models.slice(0, 6).join(', ')}
                      {testResult.models.length > 6 ? ` (+${testResult.models.length - 6})` : ''}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </SectionCard>
      )}

      {/* Add Account Modal */}
      <ModalDialog
        open={addOpen}
        title={t('accounts.addModalTitle')}
        onClose={() => {
          setAddOpen(false);
          setCookieDraft('');
        }}
      >
        <div className="space-y-4">
          <div className="rounded-[var(--pc-radius-control)] border border-[var(--pc-glass-border-subtle)] bg-[var(--pc-matte-code)] p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-[var(--pc-text-primary)]">{t('accounts.signInWindow')}</div>
                <p className="mt-0.5 text-xs text-[var(--pc-text-secondary)]">
                  {isTauriEnv() ? t('accounts.signInWindowDesc') : t('accounts.signInDesktopOnly')}
                </p>
              </div>
              <ActionButton variant="primary" size="sm" onClick={() => void handleSignInWindow()}>
                <LogIn className="h-3.5 w-3.5" />
                <span>{t('accounts.signInWindow')}</span>
              </ActionButton>
            </div>
          </div>

          <div className="space-y-3 border-t border-[var(--pc-matte-border)] pt-3">
            <div className="text-xs font-medium text-[var(--pc-text-secondary)]">{t('accounts.orPasteCookie')}</div>
            <div className="space-y-1">
              <label htmlFor="add-account-alias" className="text-xs text-[var(--pc-text-secondary)]">
                {t('accounts.aliasLabel')}
              </label>
              <TextInput
                id="add-account-alias"
                value={aliasDraft}
                placeholder={t('accounts.aliasPlaceholder')}
                onChange={setAliasDraft}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="add-account-cookie" className="text-xs text-[var(--pc-text-secondary)]">
                {t('accounts.cookieLabel')}
              </label>
              <TextInput
                id="add-account-cookie"
                type="password"
                autoComplete="off"
                value={cookieDraft}
                placeholder={t('accounts.cookiePlaceholder')}
                onChange={setCookieDraft}
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <ActionButton variant="ghost" onClick={() => setAddOpen(false)}>
                {t('settings.cancel')}
              </ActionButton>
              <ActionButton
                variant="primary"
                disabled={addingCookie || !cookieDraft.trim()}
                onClick={() => void handleAddCookie()}
              >
                {t('accounts.addCookieBtn')}
              </ActionButton>
            </div>
          </div>
        </div>
      </ModalDialog>

      {/* Remove Account Confirm */}
      <ConfirmDialog
        open={Boolean(removingAccount)}
        title={t('accounts.removeTitle')}
        message={t('accounts.removeBody', { alias: removingAccount?.alias || '' })}
        confirmLabel={t('settings.remove')}
        cancelLabel={t('settings.cancel')}
        danger
        onCancel={() => setRemovingAccount(null)}
        onConfirm={() => removingAccount && void handleRemoveAccount(removingAccount)}
      />
    </div>
  );
}
