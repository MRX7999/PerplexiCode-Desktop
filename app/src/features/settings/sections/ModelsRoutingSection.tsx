import { useEffect, useMemo, useState } from 'react';
import type {
  ComputeMode,
  ComputeModeOption,
  DeepPartial,
  DesktopSettings,
  ModelActionRole,
  ModelInfo,
  ModelRouteRule,
  ModelRoutingConfig,
  RoutingPreset,
  RoutingRoleInfo,
} from '@pcd/protocol';
import { RefreshCw, RotateCcw, Search, Sparkles } from 'lucide-react';
import { rpc, RpcCallError } from '../../../lib/rpc';
import type { TranslateFn } from '../shared/i18n';
import {
  ActionButton,
  SectionCard,
  SectionHeader,
  SelectInput,
  SettingRow,
  StatusBadge,
  TextInput,
  ToggleSwitch,
} from '../shared/ui';

export interface ModelsRoutingSectionProps {
  settings: DesktopSettings;
  models: ModelInfo[];
  computeModes: ComputeModeOption[];
  t: TranslateFn;
  onPatch: (patch: DeepPartial<DesktopSettings>) => Promise<void>;
  onModelsChange: (models: ModelInfo[], computeModes: ComputeModeOption[]) => void;
  onNotify: (tone: 'info' | 'success' | 'warning' | 'error', message: string) => void;
}

export function ModelsRoutingSection({
  settings,
  models,
  computeModes,
  t,
  onPatch,
  onModelsChange,
  onNotify,
}: ModelsRoutingSectionProps) {
  const [routingConfig, setRoutingConfig] = useState<ModelRoutingConfig>(
    settings.agent.modelRouting ?? { enabled: false, roles: {} },
  );
  const [presets, setPresets] = useState<RoutingPreset[]>([]);
  const [roles, setRoles] = useState<RoutingRoleInfo[]>([]);
  const [loadingRouting, setLoadingRouting] = useState(true);
  const [refreshingModels, setRefreshingModels] = useState(false);

  // Model catalog filters
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');

  useEffect(() => {
    let active = true;
    setLoadingRouting(true);
    rpc
      .call('routing.get', {})
      .then((res) => {
        if (!active) return;
        setRoutingConfig(res.config);
        setPresets(res.presets);
        setRoles(res.roles);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof RpcCallError && err.code === 'unsupported') {
          onNotify('warning', err.message || t('settings.unsupported'));
        }
      })
      .finally(() => {
        if (active) setLoadingRouting(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleError = (err: unknown) => {
    if (err instanceof RpcCallError && err.code === 'unsupported') {
      onNotify('warning', err.message || t('settings.unsupported'));
      return;
    }
    onNotify('error', err instanceof Error ? err.message : String(err));
  };

  const commitRouting = async (next: ModelRoutingConfig) => {
    const prev = routingConfig;
    setRoutingConfig(next);
    try {
      const saved = await rpc.call('routing.set', { config: next });
      setRoutingConfig(saved);
    } catch (err) {
      setRoutingConfig(prev);
      handleError(err);
    }
  };

  const handleRoleChange = (role: ModelActionRole, patch: Partial<ModelRouteRule>) => {
    const current = routingConfig.roles[role] ?? {};
    const merged: ModelRouteRule = { ...current, ...patch };
    if (!merged.modelId) delete merged.modelId;
    if (merged.thinking === undefined) delete merged.thinking;
    if (!merged.computeMode) delete merged.computeMode;

    const nextRoles: ModelRoutingConfig['roles'] = { ...routingConfig.roles };
    if (Object.keys(merged).length === 0) {
      delete nextRoles[role];
    } else {
      nextRoles[role] = merged;
    }
    void commitRouting({ ...routingConfig, roles: nextRoles });
  };

  const handleApplyPreset = async (presetId: string) => {
    try {
      const saved = await rpc.call('routing.applyPreset', { presetId });
      setRoutingConfig(saved);
    } catch (err) {
      handleError(err);
    }
  };

  const handleResetRouting = async () => {
    try {
      const saved = await rpc.call('routing.reset', {});
      setRoutingConfig(saved);
    } catch (err) {
      handleError(err);
    }
  };

  const handleRefreshModels = async () => {
    setRefreshingModels(true);
    try {
      const res = await rpc.call('models.list', { refresh: true });
      onModelsChange(res.models, res.computeModes);
    } catch (err) {
      handleError(err);
    } finally {
      setRefreshingModels(false);
    }
  };

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const m of models) {
      if (m.category) set.add(m.category);
    }
    return Array.from(set);
  }, [models]);

  const filteredModels = useMemo(() => {
    const q = query.trim().toLowerCase();
    return models.filter((m) => {
      if (category !== 'all' && m.category !== category) return false;
      if (!q) return true;
      return (
        m.label.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        (m.provider || '').toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q)
      );
    });
  }, [models, query, category]);

  const modelOptions = useMemo(
    () => [
      { value: '', label: t('models.inheritDefault') },
      ...models.map((m) => ({
        value: m.id,
        label: `${m.label}${m.requiredPlan === 'max' ? ' (Max)' : ''}${!m.available ? ` (${t('models.unavailableBadge')})` : ''}`,
      })),
    ],
    [models, t],
  );

  const computeOptions = useMemo(
    () => [
      { value: '', label: t('models.computeInherit') },
      ...computeModes.map((cm) => ({ value: cm.id, label: cm.label })),
    ],
    [computeModes, t],
  );

  return (
    <div>
      <SectionHeader title={t('models.title')} description={t('models.desc')} />

      {/* Multi-model routing matrix */}
      <SectionCard
        title={t('models.routingCard')}
        description={t('models.routingDesc')}
        actions={
          <ActionButton variant="ghost" size="xs" onClick={() => void handleResetRouting()}>
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t('models.routingReset')}</span>
          </ActionButton>
        }
      >
        <SettingRow
          label={t('models.routingEnabled')}
          description={t('models.routingEnabledDesc')}
          control={
            <ToggleSwitch
              checked={routingConfig.enabled}
              ariaLabel={t('models.routingEnabled')}
              onChange={(enabled) => void commitRouting({ ...routingConfig, enabled })}
            />
          }
        />

        {presets.length > 0 && (
          <SettingRow
            label={t('models.routingPresets')}
            control={
              <div className="flex flex-wrap gap-1.5">
                {presets.map((preset) => (
                  <ActionButton
                    key={preset.id}
                    variant="secondary"
                    size="xs"
                    title={preset.description}
                    onClick={() => void handleApplyPreset(preset.id)}
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>{preset.label}</span>
                  </ActionButton>
                ))}
              </div>
            }
          />
        )}

        <div className={`py-3 ${routingConfig.enabled ? '' : 'opacity-60'}`}>
          {loadingRouting ? (
            <div className="py-4 text-center text-xs text-[var(--pc-text-muted)]">{t('settings.loading')}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--pc-matte-border)] text-[11px] text-[var(--pc-text-muted)]">
                    <th className="py-2 pr-3 font-medium">{t('models.routingRole')}</th>
                    <th className="px-2 py-2 font-medium">{t('models.routingModel')}</th>
                    <th className="px-2 py-2 font-medium">{t('models.routingThinking')}</th>
                    <th className="py-2 pl-2 font-medium">{t('models.routingCompute')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--pc-matte-border)]">
                  {roles.map((r) => {
                    const rule = routingConfig.roles[r.role];
                    const thinkingVal =
                      rule?.thinking === true ? 'on' : rule?.thinking === false ? 'off' : '';
                    return (
                      <tr key={r.role} data-testid={`routing-row-${r.role}`}>
                        <td className="py-2.5 pr-3 align-top">
                          <div className="font-medium text-[var(--pc-text-primary)]">{r.label}</div>
                          <div className="text-[11px] text-[var(--pc-text-muted)]">{r.description}</div>
                        </td>
                        <td className="px-2 py-2.5 align-top">
                          <SelectInput
                            ariaLabel={`${r.label} ${t('models.routingModel')}`}
                            value={rule?.modelId || ''}
                            options={modelOptions}
                            onChange={(val) => handleRoleChange(r.role, { modelId: val || undefined })}
                            className="w-44"
                          />
                        </td>
                        <td className="px-2 py-2.5 align-top">
                          <SelectInput
                            ariaLabel={`${r.label} ${t('models.routingThinking')}`}
                            value={thinkingVal}
                            options={[
                              { value: '', label: t('models.thinkingInherit') },
                              { value: 'on', label: t('models.thinkingOn') },
                              { value: 'off', label: t('models.thinkingOff') },
                            ]}
                            onChange={(val) =>
                              handleRoleChange(r.role, {
                                thinking: val === 'on' ? true : val === 'off' ? false : undefined,
                              })
                            }
                            className="w-28"
                          />
                        </td>
                        <td className="py-2.5 pl-2 align-top">
                          <SelectInput
                            ariaLabel={`${r.label} ${t('models.routingCompute')}`}
                            value={rule?.computeMode || ''}
                            options={computeOptions}
                            onChange={(val) =>
                              handleRoleChange(r.role, {
                                computeMode: (val || undefined) as ComputeMode | undefined,
                              })
                            }
                            className="w-36"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </SectionCard>

      {/* Cross-model review & fallback */}
      <SectionCard title={t('models.reviewCard')}>
        <SettingRow
          label={t('models.crossModelReview')}
          description={t('models.crossModelReviewDesc')}
          control={
            <ToggleSwitch
              checked={Boolean(settings.agent.crossModelReview)}
              ariaLabel={t('models.crossModelReview')}
              onChange={(crossModelReview) => void onPatch({ agent: { crossModelReview } })}
            />
          }
        />
        <SettingRow
          label={t('models.crossModelReviewModel')}
          description={t('models.crossModelReviewModelDesc')}
          htmlFor="settings-cross-review-model"
          control={
            <SelectInput
              id="settings-cross-review-model"
              ariaLabel={t('models.crossModelReviewModel')}
              value={settings.agent.crossModelReviewModel || ''}
              options={[
                { value: '', label: t('models.autoOtherFamily') },
                ...models.map((m) => ({ value: m.id, label: `${m.label} (${m.id})` })),
              ]}
              onChange={(crossModelReviewModel) => void onPatch({ agent: { crossModelReviewModel } })}
            />
          }
        />
        <SettingRow
          label={t('models.stopOnFallback')}
          description={t('models.stopOnFallbackDesc')}
          control={
            <ToggleSwitch
              checked={Boolean(settings.agent.stopOnFallback)}
              ariaLabel={t('models.stopOnFallback')}
              onChange={(stopOnFallback) => void onPatch({ agent: { stopOnFallback } })}
            />
          }
        />
      </SectionCard>

      {/* Compute modes reference */}
      {computeModes.length > 0 && (
        <SectionCard title={t('models.computeCard')} description={t('models.computeDesc')}>
          <div className="grid grid-cols-1 gap-2.5 py-3.5 sm:grid-cols-2">
            {computeModes.map((cm) => (
              <div
                key={cm.id}
                className="rounded-[var(--pc-radius-control)] border border-[var(--pc-matte-border)] bg-[var(--pc-matte-code)] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--pc-text-primary)]">{cm.label}</span>
                  {cm.requiredPlan && <StatusBadge tone="accent">{cm.requiredPlan.toUpperCase()}</StatusBadge>}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--pc-text-secondary)]">
                  {cm.description}
                </p>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {/* Model catalog browser */}
      <SectionCard
        title={`${t('models.catalogCard')} (${filteredModels.length})`}
        actions={
          <ActionButton
            variant="secondary"
            size="xs"
            disabled={refreshingModels}
            onClick={() => void handleRefreshModels()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingModels ? 'animate-spin' : ''}`} />
            <span>{t('settings.refresh')}</span>
          </ActionButton>
        }
      >
        <div className="flex flex-wrap items-center gap-2 py-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[var(--pc-text-muted)]" />
            <TextInput
              type="search"
              value={query}
              placeholder={t('models.catalogSearch')}
              onChange={setQuery}
              className="pl-8"
            />
          </div>
          <SelectInput
            ariaLabel={t('models.catalogAllCategories')}
            value={category}
            options={[
              { value: 'all', label: t('models.catalogAllCategories') },
              ...categories.map((c) => ({ value: c, label: c })),
            ]}
            onChange={setCategory}
          />
        </div>

        <div className="max-h-80 divide-y divide-[var(--pc-matte-border)] overflow-y-auto">
          {filteredModels.length === 0 ? (
            <div className="py-6 text-center text-xs text-[var(--pc-text-muted)]">{t('models.noModels')}</div>
          ) : (
            filteredModels.map((m) => (
              <div
                key={m.id}
                className={`flex flex-wrap items-center justify-between gap-2 py-2.5 ${m.available ? '' : 'opacity-60'}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium text-[var(--pc-text-primary)]">{m.label}</span>
                    {m.requiredPlan && m.requiredPlan !== 'free' && (
                      <StatusBadge tone={m.requiredPlan === 'max' ? 'accent' : 'neutral'}>
                        {m.requiredPlan.toUpperCase()}
                      </StatusBadge>
                    )}
                    {m.supportsThinking && <StatusBadge tone="info">{t('models.thinkingBadge')}</StatusBadge>}
                    {m.isNew && <StatusBadge tone="success">{t('models.newBadge')}</StatusBadge>}
                    {!m.available && <StatusBadge tone="warning">{t('models.unavailableBadge')}</StatusBadge>}
                  </div>
                  {m.description && (
                    <p className="mt-0.5 text-[11px] text-[var(--pc-text-secondary)]">{m.description}</p>
                  )}
                </div>
                <code className="shrink-0 font-mono text-[11px] text-[var(--pc-text-muted)]">{m.id}</code>
              </div>
            ))
          )}
        </div>
      </SectionCard>
    </div>
  );
}
