import { useEffect, useState } from 'react';
import type {
  AutoApproveSettings,
  DeepPartial,
  DesktopSettings,
  PermissionMode,
  PermissionRuleLayer,
  Project,
} from '@pcd/protocol';
import { Lock, ShieldAlert, ShieldCheck, ShieldOff } from 'lucide-react';
import { rpc, RpcCallError } from '../../../lib/rpc';
import type { TranslateFn } from '../shared/i18n';
import {
  ActionButton,
  ChipListEditor,
  SectionCard,
  SectionHeader,
  SelectInput,
  SettingRow,
  StatusBadge,
  ToggleSwitch,
} from '../shared/ui';
import { validateCommandPrefix, validatePermissionRule } from '../shared/validation';

export interface PermissionsSectionProps {
  settings: DesktopSettings;
  projects: Project[];
  activeCwd?: string;
  t: TranslateFn;
  onPatch: (patch: DeepPartial<DesktopSettings>) => Promise<void>;
  onNotify: (tone: 'info' | 'success' | 'warning' | 'error', message: string) => void;
}

const AUTO_APPROVE_KEYS: Array<keyof Omit<AutoApproveSettings, 'enabled'>> = [
  'read',
  'readOutsideWorkspace',
  'write',
  'execute',
  'modeSwitch',
  'subtasks',
  'todo',
  'retry',
  'mcp',
  'web',
];

const RULE_EXAMPLES = [
  'Bash(npm test:*)',
  'Read(**/.env)',
  'Edit(src/**)',
  'WebFetch(domain:docs.example.com)',
  'mcp__github__*',
];

export function PermissionsSection({
  settings,
  projects,
  activeCwd,
  t,
  onPatch,
  onNotify,
}: PermissionsSectionProps) {
  const [layers, setLayers] = useState<PermissionRuleLayer[]>([]);
  const [activeScope, setActiveScope] = useState<'user' | 'project' | 'local'>('user');
  const [trustMap, setTrustMap] = useState<Record<string, { trusted: boolean; definesHooks: boolean; definesMcp: boolean }>>({});

  useEffect(() => {
    let mounted = true;
    rpc
      .call('permissions.get', { cwd: activeCwd })
      .then((res) => {
        if (mounted) setLayers(res.layers);
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        if (err instanceof RpcCallError && err.code === 'unsupported') {
          onNotify('warning', err.message || t('settings.unsupported'));
        }
      });
    return () => {
      mounted = false;
    };
  }, [activeCwd]);

  // Collect unique project folders (including activeCwd)
  const folders = Array.from(
    new Set([
      ...projects.map((p) => p.path).filter((p): p is string => Boolean(p)),
      ...(activeCwd ? [activeCwd] : []),
    ]),
  );

  useEffect(() => {
    let mounted = true;
    for (const folder of folders) {
      rpc
        .call('trust.get', { cwd: folder })
        .then((res) => {
          if (mounted) {
            setTrustMap((prev) => ({ ...prev, [folder]: res }));
          }
        })
        .catch(() => undefined);
    }
    return () => {
      mounted = false;
    };
  }, [folders.join('|')]);

  const handleError = (err: unknown) => {
    if (err instanceof RpcCallError && err.code === 'unsupported') {
      onNotify('warning', err.message || t('settings.unsupported'));
      return;
    }
    onNotify('error', err instanceof Error ? err.message : String(err));
  };

  const activeLayer = layers.find((l) => l.scope === activeScope);

  const updateLayerRules = async (
    scope: 'user' | 'project' | 'local',
    patch: Partial<Pick<PermissionRuleLayer, 'allow' | 'ask' | 'deny' | 'defaultMode'>>,
  ) => {
    const existing = layers.find((l) => l.scope === scope);
    if (existing && !existing.editable) return;
    const nextAllow = patch.allow ?? existing?.allow ?? [];
    const nextAsk = patch.ask ?? existing?.ask ?? [];
    const nextDeny = patch.deny ?? existing?.deny ?? [];
    const nextMode = patch.defaultMode ?? existing?.defaultMode;

    try {
      const res = await rpc.call('permissions.setRules', {
        scope,
        cwd: activeCwd,
        allow: nextAllow,
        ask: nextAsk,
        deny: nextDeny,
        defaultMode: nextMode,
      });
      setLayers(res.layers);
    } catch (err) {
      handleError(err);
    }
  };

  const toggleTrust = async (cwd: string, nextTrusted: boolean) => {
    try {
      const res = await rpc.call('trust.set', { cwd, trusted: nextTrusted });
      setTrustMap((prev) => ({
        ...prev,
        [cwd]: {
          trusted: res.trusted,
          definesHooks: prev[cwd]?.definesHooks ?? false,
          definesMcp: prev[cwd]?.definesMcp ?? false,
        },
      }));
    } catch (err) {
      handleError(err);
    }
  };

  const allowAllCommands = settings.agent.allowedCommands.includes('*');

  const toggleAllowAllCommands = (enabled: boolean) => {
    const current = settings.agent.allowedCommands;
    const next = enabled
      ? current.includes('*')
        ? current
        : ['*', ...current]
      : current.filter((c) => c !== '*');
    void onPatch({ agent: { allowedCommands: next } });
  };

  const validatePrefix = (v: string) => {
    const res = validateCommandPrefix(v);
    return { valid: res.valid, error: res.errorKey ? t(res.errorKey) : undefined };
  };

  const validateRule = (v: string) => {
    const res = validatePermissionRule(v);
    return { valid: res.valid, error: res.errorKey ? t(res.errorKey) : undefined };
  };

  return (
    <div>
      <SectionHeader title={t('permissions.title')} description={t('permissions.desc')} />

      {/* Full Auto */}
      <SectionCard title={t('permissions.fullAutoCard')}>
        <SettingRow
          label={t('permissions.fullAuto')}
          description={t('permissions.fullAutoDesc')}
          control={
            <ToggleSwitch
              checked={Boolean(settings.agent.fullAuto)}
              ariaLabel={t('permissions.fullAuto')}
              onChange={(fullAuto) => void onPatch({ agent: { fullAuto } })}
            />
          }
        />
        <div className="py-3.5">
          <div className="flex items-start gap-2.5 rounded-[var(--pc-radius-control)] border border-[var(--pc-warning)]/30 bg-[var(--pc-warning-soft)] p-3 text-xs">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pc-warning)]" />
            <div>
              <div className="font-semibold text-[var(--pc-text-primary)]">{t('permissions.fullAutoRefusalsTitle')}</div>
              <p className="mt-0.5 leading-relaxed text-[var(--pc-text-secondary)]">
                {t('permissions.fullAutoRefusalsBody')}
              </p>
            </div>
          </div>
        </div>
      </SectionCard>

      {/* Default Permission Mode */}
      <SectionCard title={t('permissions.modeCard')}>
        <SettingRow
          label={t('permissions.defaultMode')}
          description={t('permissions.defaultModeDesc')}
          htmlFor="permissions-default-mode"
          control={
            <SelectInput
              id="permissions-default-mode"
              ariaLabel={t('permissions.defaultMode')}
              value={settings.defaults.permissionMode}
              options={[
                { value: 'default', label: t('permissions.mode.default') },
                { value: 'acceptEdits', label: t('permissions.mode.acceptEdits') },
                { value: 'plan', label: t('permissions.mode.plan') },
                { value: 'bypassPermissions', label: t('permissions.mode.bypassPermissions') },
              ]}
              onChange={(val) => void onPatch({ defaults: { permissionMode: val as PermissionMode } })}
            />
          }
        />
      </SectionCard>

      {/* Auto-approve matrix */}
      <SectionCard title={t('permissions.autoApproveCard')}>
        <SettingRow
          label={t('permissions.autoApproveMaster')}
          description={t('permissions.autoApproveMasterDesc')}
          control={
            <ToggleSwitch
              checked={settings.agent.autoApprove.enabled}
              ariaLabel={t('permissions.autoApproveMaster')}
              onChange={(enabled) => void onPatch({ agent: { autoApprove: { enabled } } })}
            />
          }
        />
        {AUTO_APPROVE_KEYS.map((key) => (
          <SettingRow
            key={key}
            label={t(`permissions.aa.${key}`)}
            description={t(`permissions.aa.${key}Desc`)}
            control={
              <ToggleSwitch
                checked={settings.agent.autoApprove[key]}
                disabled={!settings.agent.autoApprove.enabled}
                ariaLabel={t(`permissions.aa.${key}`)}
                onChange={(v) => void onPatch({ agent: { autoApprove: { [key]: v } } })}
              />
            }
          />
        ))}
      </SectionCard>

      {/* Command Prefixes */}
      <SectionCard title={t('permissions.commandsCard')}>
        <SettingRow
          label={t('permissions.allowAllCommands')}
          description={t('permissions.allowAllCommandsDesc')}
          control={
            <ToggleSwitch
              checked={allowAllCommands}
              ariaLabel={t('permissions.allowAllCommands')}
              onChange={toggleAllowAllCommands}
            />
          }
        />
        <SettingRow
          label={t('permissions.allowedCommands')}
          description={t('permissions.allowedCommandsDesc')}
          vertical
          control={
            <ChipListEditor
              items={settings.agent.allowedCommands}
              placeholder={t('permissions.allowedPlaceholder')}
              addLabel={t('settings.add')}
              emptyLabel={t('permissions.emptyList')}
              ariaLabel={t('permissions.allowedCommands')}
              validate={validatePrefix}
              onChange={(allowedCommands) => void onPatch({ agent: { allowedCommands } })}
            />
          }
        />
        <SettingRow
          label={t('permissions.deniedCommands')}
          description={t('permissions.deniedCommandsDesc')}
          vertical
          control={
            <ChipListEditor
              items={settings.agent.deniedCommands}
              placeholder={t('permissions.deniedPlaceholder')}
              addLabel={t('settings.add')}
              emptyLabel={t('permissions.emptyList')}
              ariaLabel={t('permissions.deniedCommands')}
              validate={validatePrefix}
              onChange={(deniedCommands) => void onPatch({ agent: { deniedCommands } })}
            />
          }
        />
      </SectionCard>

      {/* Claude-Code-style Permission Rule Layers */}
      <SectionCard title={t('permissions.rulesCard')} description={t('permissions.rulesDesc')}>
        <div className="space-y-4 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-[var(--pc-radius-control)] border border-[var(--pc-glass-border-subtle)] bg-[var(--pc-matte-code)] p-0.5">
              {(['user', 'project', 'local'] as const).map((scope) => {
                const active = activeScope === scope;
                return (
                  <button
                    key={scope}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setActiveScope(scope)}
                    className={`cursor-pointer rounded-[8px] px-3 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[var(--pc-accent-soft)] text-[var(--pc-accent)]'
                        : 'text-[var(--pc-text-secondary)] hover:text-[var(--pc-text-primary)]'
                    }`}
                  >
                    {scope === 'user'
                      ? t('permissions.scopeUser')
                      : scope === 'project'
                        ? t('permissions.scopeProject')
                        : t('permissions.scopeLocal')}
                  </button>
                );
              })}
            </div>
            {activeLayer?.path && (
              <code className="truncate font-mono text-[11px] text-[var(--pc-text-muted)]">
                {activeLayer.path}
              </code>
            )}
          </div>

          {activeLayer && !activeLayer.editable && (
            <div className="flex items-center gap-2 rounded-[var(--pc-radius-control)] bg-[var(--pc-glass-pill)] px-3 py-2 text-xs text-[var(--pc-text-secondary)]">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>{t('permissions.readOnlyLayer')}</span>
            </div>
          )}

          {/* Syntax helper with clickable examples */}
          <div className="rounded-[var(--pc-radius-control)] border border-[var(--pc-matte-border)] bg-[var(--pc-matte-code)] p-3">
            <div className="text-xs font-medium text-[var(--pc-text-primary)]">
              {t('permissions.syntaxHelpTitle')}
            </div>
            <p className="mt-0.5 text-[11px] text-[var(--pc-text-secondary)]">{t('permissions.syntaxHelpDesc')}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {RULE_EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  disabled={Boolean(activeLayer && !activeLayer.editable)}
                  onClick={() => {
                    const existing = activeLayer?.allow ?? [];
                    if (!existing.includes(example)) {
                      void updateLayerRules(activeScope, { allow: [...existing, example] });
                    }
                  }}
                  className="cursor-pointer rounded-[var(--pc-radius-chip)] border border-[var(--pc-glass-border-subtle)] bg-[var(--pc-glass-pill)] px-2 py-0.5 font-mono text-[11px] text-[var(--pc-text-secondary)] hover:bg-[var(--pc-glass-pill-hover)] hover:text-[var(--pc-text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  + {example}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <div className="mb-1.5 text-xs font-semibold text-[var(--pc-success)]">
                {t('permissions.rulesAllow')}
              </div>
              <ChipListEditor
                items={activeLayer?.allow ?? []}
                disabled={Boolean(activeLayer && !activeLayer.editable)}
                placeholder={t('permissions.rulePlaceholder')}
                addLabel={t('settings.add')}
                emptyLabel={t('permissions.emptyList')}
                ariaLabel={t('permissions.rulesAllow')}
                validate={validateRule}
                onChange={(allow) => void updateLayerRules(activeScope, { allow })}
              />
            </div>

            <div>
              <div className="mb-1.5 text-xs font-semibold text-[var(--pc-warning)]">
                {t('permissions.rulesAsk')}
              </div>
              <ChipListEditor
                items={activeLayer?.ask ?? []}
                disabled={Boolean(activeLayer && !activeLayer.editable)}
                placeholder={t('permissions.rulePlaceholder')}
                addLabel={t('settings.add')}
                emptyLabel={t('permissions.emptyList')}
                ariaLabel={t('permissions.rulesAsk')}
                validate={validateRule}
                onChange={(ask) => void updateLayerRules(activeScope, { ask })}
              />
            </div>

            <div>
              <div className="mb-1.5 text-xs font-semibold text-[var(--pc-danger)]">
                {t('permissions.rulesDeny')}
              </div>
              <ChipListEditor
                items={activeLayer?.deny ?? []}
                disabled={Boolean(activeLayer && !activeLayer.editable)}
                placeholder={t('permissions.rulePlaceholder')}
                addLabel={t('settings.add')}
                emptyLabel={t('permissions.emptyList')}
                ariaLabel={t('permissions.rulesDeny')}
                validate={validateRule}
                onChange={(deny) => void updateLayerRules(activeScope, { deny })}
              />
            </div>
          </div>
        </div>
      </SectionCard>

      {/* Trusted folders */}
      <SectionCard title={t('permissions.trustedCard')} description={t('permissions.trustedDesc')}>
        {folders.length === 0 ? (
          <div className="py-6 text-center text-xs text-[var(--pc-text-muted)]">{t('permissions.noFolders')}</div>
        ) : (
          folders.map((folder) => {
            const info = trustMap[folder];
            const trusted = info?.trusted ?? false;
            return (
              <div key={folder} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <code className="truncate font-mono text-xs text-[var(--pc-text-primary)]">{folder}</code>
                    <StatusBadge tone={trusted ? 'success' : 'warning'}>
                      {trusted ? (
                        <>
                          <ShieldCheck className="h-3 w-3" />
                          <span>{t('permissions.trusted')}</span>
                        </>
                      ) : (
                        <>
                          <ShieldOff className="h-3 w-3" />
                          <span>{t('permissions.untrusted')}</span>
                        </>
                      )}
                    </StatusBadge>
                  </div>
                </div>
                <ActionButton
                  variant={trusted ? 'ghost' : 'secondary'}
                  size="xs"
                  onClick={() => void toggleTrust(folder, !trusted)}
                >
                  {trusted ? t('permissions.untrustFolder') : t('permissions.trustFolder')}
                </ActionButton>
              </div>
            );
          })
        )}
      </SectionCard>
    </div>
  );
}
