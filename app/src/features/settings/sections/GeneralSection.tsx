import { useEffect, useState } from 'react';
import type {
  AppInfo,
  ComputeMode,
  ComputeModeOption,
  DeepPartial,
  DesktopSettings,
  ModeInfo,
  ModelInfo,
  PermissionMode,
  SessionKind,
  UiLanguage,
} from '@pcd/protocol';
import { Keyboard, X } from 'lucide-react';
import type { TranslateFn } from '../shared/i18n';
import {
  ActionButton,
  ConfirmDialog,
  ResetSectionButton,
  SectionCard,
  SectionHeader,
  SelectInput,
  SettingRow,
  ToggleSwitch,
} from '../shared/ui';
import {
  formatShortcutForPlatform,
  keyboardEventToAccelerator,
  validateShortcut,
} from '../shared/validation';
import {
  isTauriEnv,
  shellSetCloseToTray,
  shellSetLaunchAtLogin,
  shellSetMenuLanguage,
  shellSetQuickEntryShortcut,
} from '../shared/shellBridge';

export interface GeneralSectionProps {
  settings: DesktopSettings;
  info?: AppInfo;
  models: ModelInfo[];
  computeModes: ComputeModeOption[];
  modes: ModeInfo[];
  t: TranslateFn;
  onPatch: (patch: DeepPartial<DesktopSettings>) => Promise<void>;
  onResetSection: (section: 'ui' | 'defaults') => Promise<void>;
  onNotify: (tone: 'info' | 'success' | 'warning' | 'error', message: string) => void;
}

export function GeneralSection({
  settings,
  info,
  models,
  computeModes,
  modes,
  t,
  onPatch,
  onResetSection,
  onNotify,
}: GeneralSectionProps) {
  const [recording, setRecording] = useState(false);
  const [shortcutError, setShortcutError] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);

  useEffect(() => {
    if (!recording) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecording(false);
        setShortcutError(null);
        return;
      }
      const acc = keyboardEventToAccelerator(e);
      if (!acc) return;
      const check = validateShortcut(acc);
      if (!check.valid) {
        setShortcutError(t(check.errorKey ?? 'settings.invalidValue'));
        return;
      }
      setRecording(false);
      setShortcutError(null);
      void applyShortcut(acc);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recording]);

  const applyShortcut = async (accelerator: string) => {
    const check = validateShortcut(accelerator);
    if (!check.valid) {
      setShortcutError(t(check.errorKey ?? 'settings.invalidValue'));
      return;
    }
    setShortcutError(null);
    await onPatch({ ui: { quickEntryShortcut: accelerator } });
    const shellRes = await shellSetQuickEntryShortcut(accelerator);
    if (shellRes.unsupported) {
      onNotify('info', t('general.shortcutDesktopOnly'));
    } else if (!shellRes.ok && shellRes.error) {
      setShortcutError(shellRes.error);
      onNotify('error', shellRes.error);
    }
  };

  const handleLanguage = async (lang: UiLanguage) => {
    await onPatch({ ui: { language: lang } });
    await shellSetMenuLanguage(lang);
  };

  const handleLaunchAtLogin = async (enabled: boolean) => {
    await onPatch({ ui: { launchAtLogin: enabled } });
    await shellSetLaunchAtLogin(enabled);
  };

  const handleCloseToTray = async (enabled: boolean) => {
    await onPatch({ ui: { closeToTray: enabled } });
    await shellSetCloseToTray(enabled);
  };

  const modelOptions =
    models.length > 0
      ? models.map((m) => ({
          value: m.id,
          label: `${m.label}${m.requiredPlan === 'max' ? ' (Max)' : ''}`,
        }))
      : [{ value: settings.defaults.selection.baseModelId, label: settings.defaults.selection.baseModelId }];

  const computeOptions =
    computeModes.length > 0
      ? computeModes.map((cm) => ({ value: cm.id, label: cm.label }))
      : [
          { value: 'search', label: 'Search' },
          { value: 'light', label: 'Light' },
          { value: 'standard', label: 'Standard' },
          { value: 'high', label: 'High' },
          { value: 'ultra', label: 'Ultra' },
          { value: 'research', label: 'Deep Research' },
          { value: 'agentic_research', label: 'Agentic Research' },
          { value: 'labs', label: 'Labs' },
        ];

  const modesForKind = (kind: SessionKind) => {
    const filtered = modes.filter((m) => m.kinds.includes(kind));
    if (filtered.length > 0) return filtered.map((m) => ({ value: m.slug, label: m.name }));
    const fallback: Array<{ value: string; label: string }> = [
      { value: 'ask', label: 'Ask' },
      { value: 'code', label: 'Code' },
      { value: 'architect', label: 'Architect' },
      { value: 'debug', label: 'Debug' },
      { value: 'orchestrator', label: 'Orchestrator' },
      { value: 'review', label: 'Review' },
    ];
    return fallback;
  };

  const formattedShortcut = settings.ui.quickEntryShortcut
    ? formatShortcutForPlatform(settings.ui.quickEntryShortcut, info?.platform)
    : t('general.shortcutDisabled');

  return (
    <div>
      <SectionHeader
        title={t('general.title')}
        description={t('general.desc')}
        actions={<ResetSectionButton label={t('settings.resetSection')} onClick={() => setResetOpen(true)} />}
      />

      <SectionCard title={t('general.appCard')}>
        <SettingRow
          label={t('general.language')}
          description={t('general.languageDesc')}
          htmlFor="settings-language"
          control={
            <select
              id="settings-language"
              data-testid="settings-language-select"
              aria-label={t('general.language')}
              value={settings.ui.language}
              onChange={(e) => void handleLanguage(e.target.value as UiLanguage)}
              className="h-8 rounded-[var(--pc-radius-control)] border border-[var(--pc-glass-border-subtle)] bg-[var(--pc-matte-code)] px-2.5 text-xs text-[var(--pc-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--pc-focus)]"
            >
              <option value="en">English</option>
              <option value="ru">Русский</option>
            </select>
          }
        />

        <SettingRow
          label={t('general.launchAtLogin')}
          description={t('general.launchAtLoginDesc')}
          control={
            <ToggleSwitch
              checked={settings.ui.launchAtLogin}
              ariaLabel={t('general.launchAtLogin')}
              onChange={(v) => void handleLaunchAtLogin(v)}
            />
          }
        />

        <SettingRow
          label={t('general.closeToTray')}
          description={t('general.closeToTrayDesc')}
          control={
            <ToggleSwitch
              checked={settings.ui.closeToTray}
              ariaLabel={t('general.closeToTray')}
              onChange={(v) => void handleCloseToTray(v)}
            />
          }
        />

        <SettingRow
          label={t('general.notifications')}
          description={t('general.notificationsDesc')}
          control={
            <ToggleSwitch
              checked={settings.ui.notifications}
              ariaLabel={t('general.notifications')}
              onChange={(v) => void onPatch({ ui: { notifications: v } })}
            />
          }
        />

        <SettingRow
          label={t('general.sendOnEnter')}
          description={t('general.sendOnEnterDesc')}
          control={
            <ToggleSwitch
              checked={settings.ui.sendOnEnter}
              ariaLabel={t('general.sendOnEnter')}
              onChange={(v) => void onPatch({ ui: { sendOnEnter: v } })}
            />
          }
        />

        <SettingRow
          label={t('general.autoTitle')}
          description={t('general.autoTitleDesc')}
          control={
            <ToggleSwitch
              checked={settings.ui.autoTitle}
              ariaLabel={t('general.autoTitle')}
              onChange={(v) => void onPatch({ ui: { autoTitle: v } })}
            />
          }
        />

        <SettingRow
          label={t('general.quickEntry')}
          description={
            isTauriEnv()
              ? t('general.quickEntryDesc')
              : `${t('general.quickEntryDesc')} ${t('general.shortcutDesktopOnly')}`
          }
          error={shortcutError ?? undefined}
          control={
            <div className="flex items-center gap-2">
              <kbd className="inline-flex h-8 min-w-[100px] items-center justify-center rounded-[var(--pc-radius-control)] border border-[var(--pc-glass-border-subtle)] bg-[var(--pc-matte-code)] px-2.5 font-mono text-xs text-[var(--pc-text-primary)]">
                {recording ? t('general.recordingShortcut') : formattedShortcut}
              </kbd>
              <ActionButton
                variant={recording ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setRecording((r) => !r)}
              >
                <Keyboard className="h-3.5 w-3.5" />
                <span>{recording ? t('settings.cancel') : t('general.recordShortcut')}</span>
              </ActionButton>
              {settings.ui.quickEntryShortcut && (
                <ActionButton
                  variant="ghost"
                  size="sm"
                  ariaLabel={t('general.clearShortcut')}
                  onClick={() => void applyShortcut('')}
                >
                  <X className="h-3.5 w-3.5" />
                </ActionButton>
              )}
            </div>
          }
        />
      </SectionCard>

      <SectionCard title={t('general.defaultsCard')} description={t('general.defaultsDesc')}>
        <SettingRow
          label={t('general.defaultModel')}
          description={t('general.defaultModelDesc')}
          htmlFor="settings-default-model"
          control={
            <SelectInput
              id="settings-default-model"
              ariaLabel={t('general.defaultModel')}
              value={settings.defaults.selection.baseModelId}
              options={modelOptions}
              onChange={(baseModelId) => void onPatch({ defaults: { selection: { baseModelId } } })}
            />
          }
        />

        <SettingRow
          label={t('general.defaultThinking')}
          description={t('general.defaultThinkingDesc')}
          control={
            <ToggleSwitch
              checked={settings.defaults.selection.thinking}
              ariaLabel={t('general.defaultThinking')}
              onChange={(thinking) => void onPatch({ defaults: { selection: { thinking } } })}
            />
          }
        />

        <SettingRow
          label={t('general.defaultCompute')}
          description={t('general.defaultComputeDesc')}
          htmlFor="settings-default-compute"
          control={
            <SelectInput
              id="settings-default-compute"
              ariaLabel={t('general.defaultCompute')}
              value={settings.defaults.selection.computeMode || 'search'}
              options={computeOptions}
              onChange={(val) => void onPatch({ defaults: { selection: { computeMode: val as ComputeMode } } })}
            />
          }
        />

        <SettingRow
          label={t('general.defaultPermissionMode')}
          description={t('general.defaultPermissionModeDesc')}
          htmlFor="settings-default-permission"
          control={
            <SelectInput
              id="settings-default-permission"
              ariaLabel={t('general.defaultPermissionMode')}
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

        <SettingRow
          label={t('general.modeChat')}
          htmlFor="settings-mode-chat"
          control={
            <SelectInput
              id="settings-mode-chat"
              ariaLabel={t('general.modeChat')}
              value={settings.defaults.modeByKind.chat}
              options={modesForKind('chat')}
              onChange={(val) => void onPatch({ defaults: { modeByKind: { chat: val } } })}
            />
          }
        />

        <SettingRow
          label={t('general.modeCowork')}
          htmlFor="settings-mode-cowork"
          control={
            <SelectInput
              id="settings-mode-cowork"
              ariaLabel={t('general.modeCowork')}
              value={settings.defaults.modeByKind.cowork}
              options={modesForKind('cowork')}
              onChange={(val) => void onPatch({ defaults: { modeByKind: { cowork: val } } })}
            />
          }
        />

        <SettingRow
          label={t('general.modeCode')}
          htmlFor="settings-mode-code"
          control={
            <SelectInput
              id="settings-mode-code"
              ariaLabel={t('general.modeCode')}
              value={settings.defaults.modeByKind.code}
              options={modesForKind('code')}
              onChange={(val) => void onPatch({ defaults: { modeByKind: { code: val } } })}
            />
          }
        />
      </SectionCard>

      <ConfirmDialog
        open={resetOpen}
        title={t('settings.resetConfirmTitle')}
        message={t('settings.resetConfirmBody')}
        confirmLabel={t('settings.confirm')}
        cancelLabel={t('settings.cancel')}
        danger={false}
        onCancel={() => setResetOpen(false)}
        onConfirm={() => {
          setResetOpen(false);
          void onResetSection('ui').then(() => onResetSection('defaults'));
        }}
      />
    </div>
  );
}
