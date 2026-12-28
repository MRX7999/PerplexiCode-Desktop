import type { DeepPartial, DesktopSettings, ThemePreference } from '@pcd/protocol';
import { Monitor, Moon, Sun } from 'lucide-react';
import type { TranslateFn } from '../shared/i18n';
import { SectionCard, SectionHeader, SettingRow, ToggleSwitch } from '../shared/ui';

export interface AppearanceSectionProps {
  settings: DesktopSettings;
  t: TranslateFn;
  onPatch: (patch: DeepPartial<DesktopSettings>) => Promise<void>;
}

const THEMES: Array<{ id: ThemePreference; icon: typeof Monitor; labelKey: string }> = [
  { id: 'system', icon: Monitor, labelKey: 'appearance.themeSystem' },
  { id: 'dark', icon: Moon, labelKey: 'appearance.themeDark' },
  { id: 'light', icon: Sun, labelKey: 'appearance.themeLight' },
];

export function AppearanceSection({ settings, t, onPatch }: AppearanceSectionProps) {
  return (
    <div>
      <SectionHeader title={t('appearance.title')} description={t('appearance.desc')} />

      <SectionCard title={t('appearance.themeCard')} description={t('appearance.themeDesc')}>
        <div className="grid grid-cols-1 gap-3 py-4 sm:grid-cols-3">
          {THEMES.map(({ id, icon: Icon, labelKey }) => {
            const active = settings.ui.theme === id;
            const previewTheme = id === 'light' ? 'light' : 'dark';
            return (
              <button
                key={id}
                type="button"
                data-testid={`settings-theme-${id}`}
                aria-pressed={active}
                onClick={() => void onPatch({ ui: { theme: id } })}
                className={`group flex cursor-pointer flex-col overflow-hidden rounded-[var(--pc-radius-card)] border text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pc-focus)] ${
                  active
                    ? 'border-[var(--pc-accent)] ring-2 ring-[var(--pc-accent-soft)]'
                    : 'border-[var(--pc-matte-border)] hover:border-[var(--pc-glass-border)]'
                }`}
              >
                {/* Live themed mini-preview */}
                <div
                  data-theme={previewTheme}
                  className="relative flex h-24 w-full flex-col justify-between p-3"
                  style={{
                    background:
                      id === 'system'
                        ? 'linear-gradient(135deg, #090a0f 50%, #f4f5f8 50%)'
                        : 'var(--pc-canvas)',
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[var(--pc-danger)] opacity-80" />
                    <span className="h-2 w-2 rounded-full bg-[var(--pc-warning)] opacity-80" />
                    <span className="h-2 w-2 rounded-full bg-[var(--pc-success)] opacity-80" />
                  </div>
                  <div
                    className="flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-[10px]"
                    style={{
                      background: 'var(--pc-matte-card)',
                      borderColor: 'var(--pc-matte-border)',
                      color: 'var(--pc-text-primary)',
                    }}
                  >
                    <span className="truncate">{t('appearance.previewSample')}</span>
                    <span
                      className="ml-2 shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold"
                      style={{
                        background: 'var(--pc-opal-gradient)',
                        color: 'var(--pc-text-on-accent)',
                      }}
                    >
                      {t('appearance.previewBtn')}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 bg-[var(--pc-matte-card)] px-3 py-2.5 text-xs font-medium text-[var(--pc-text-primary)]">
                  <Icon className="h-3.5 w-3.5 text-[var(--pc-text-secondary)]" />
                  <span>{t(labelKey)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </SectionCard>

      <SectionCard title={t('appearance.typographyCard')}>
        <SettingRow
          label={t('appearance.fontSize')}
          description={t('appearance.fontSizeDesc')}
          htmlFor="settings-font-size"
          control={
            <div className="flex items-center gap-3">
              <input
                id="settings-font-size"
                type="range"
                min={12}
                max={18}
                step={1}
                aria-label={t('appearance.fontSize')}
                value={settings.ui.fontSize}
                onChange={(e) => void onPatch({ ui: { fontSize: Number(e.target.value) } })}
                className="w-28 accent-[var(--pc-accent)]"
              />
              <span className="w-10 text-right font-mono text-xs text-[var(--pc-text-primary)]">
                {settings.ui.fontSize}px
              </span>
            </div>
          }
        />

        <SettingRow
          label={t('appearance.reducedTransparency')}
          description={t('appearance.reducedTransparencyDesc')}
          control={
            <ToggleSwitch
              checked={settings.ui.reducedTransparency}
              ariaLabel={t('appearance.reducedTransparency')}
              onChange={(v) => void onPatch({ ui: { reducedTransparency: v } })}
            />
          }
        />

        <SettingRow
          label={t('appearance.showReasoning')}
          description={t('appearance.showReasoningDesc')}
          control={
            <ToggleSwitch
              checked={settings.ui.showReasoning}
              ariaLabel={t('appearance.showReasoning')}
              onChange={(v) => void onPatch({ ui: { showReasoning: v } })}
            />
          }
        />
      </SectionCard>
    </div>
  );
}
