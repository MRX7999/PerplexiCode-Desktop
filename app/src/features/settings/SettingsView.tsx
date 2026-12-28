import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DeepPartial, DesktopSettings } from '@pcd/protocol';
import {
  Bot,
  Cpu,
  FolderGit2,
  Info,
  KeyRound,
  Library,
  Palette,
  Plug,
  Search,
  Server,
  Settings,
  Shield,
  SlidersHorizontal,
  Webhook,
} from 'lucide-react';
import { rpc, RpcCallError } from '../../lib/rpc';
import { useLanguage } from '../../i18n';
import { useApp, useCatalog, useProjects, useSettings, useUi, toast } from '../../stores';
import { ConnectorsView } from '../connectors';
import { LibraryView } from '../library';
import { createTranslator } from './shared/i18n';
import { settingsStrings } from './strings';
import type { LogEntry, SettingsSection, SettingsViewProps } from './types';
import { GeneralSection } from './sections/GeneralSection';
import { AppearanceSection } from './sections/AppearanceSection';
import { AccountsSection } from './sections/AccountsSection';
import { ModelsRoutingSection } from './sections/ModelsRoutingSection';
import { PermissionsSection } from './sections/PermissionsSection';
import { AgentSection } from './sections/AgentSection';
import { HooksSection } from './sections/HooksSection';
import { RemoteCoreSection } from './sections/RemoteCoreSection';
import { ProjectSpaceSection } from './sections/ProjectSpaceSection';
import { AdvancedSection } from './sections/AdvancedSection';
import { AboutSection } from './sections/AboutSection';

interface NavItemDef {
  id: SettingsSection;
  icon: typeof Settings;
  keywords: string;
}

const NAV_ITEMS: NavItemDef[] = [
  { id: 'general', icon: Settings, keywords: 'language shortcut tray launch login update general язык горячая клавиша' },
  { id: 'appearance', icon: Palette, keywords: 'theme dark light glass transparency font density motion тема шрифт плотность' },
  { id: 'accounts', icon: KeyRound, keywords: 'perplexity openai login account api key keychain аккаунт вход ключ' },
  { id: 'models', icon: Cpu, keywords: 'model routing matrix fallback compute mode модель маршрутизация' },
  { id: 'permissions', icon: Shield, keywords: 'permission allow ask deny rule security policy разрешения правила' },
  { id: 'agent', icon: Bot, keywords: 'agent steps timeout budget memory prompt compaction агент шаги память' },
  { id: 'connectors', icon: Plug, keywords: 'mcp connector server oauth tool catalog stdio http коннектор сервер' },
  { id: 'library', icon: Library, keywords: 'subagent skill preset registry scan библиотека субагент навык пресет' },
  { id: 'hooks', icon: Webhook, keywords: 'hook lifecycle pretool posttool command event хуки события' },
  { id: 'remote', icon: Server, keywords: 'remote core endpoint wss unix socket token удалённое ядро' },
  { id: 'space', icon: FolderGit2, keywords: 'project space sync trusted workspace проект пространство синхронизация' },
  { id: 'advanced', icon: SlidersHorizontal, keywords: 'advanced log diagnostic export debug расширенные логи диагностика' },
  { id: 'about', icon: Info, keywords: 'about version protocol update license о программе версия обновление' },
];

const VALID_SECTIONS = new Set<SettingsSection>(NAV_ITEMS.map((item) => item.id));

function normalizeSection(section?: string): SettingsSection {
  if (!section) return 'general';
  const cleaned = section.replace(/^settings\//, '').toLowerCase();
  if (cleaned === 'project') return 'space';
  return VALID_SECTIONS.has(cleaned as SettingsSection) ? (cleaned as SettingsSection) : 'general';
}

function applyAppearanceSideEffects(settings: DesktopSettings): void {
  useUi.getState().applyTheme(settings.ui.theme);
  document.documentElement.dataset.reducedTransparency = String(settings.ui.reducedTransparency);
  document.documentElement.style.setProperty('--pc-font-size', `${settings.ui.fontSize || 14}px`);
}

let logSeq = 0;

export function SettingsView({
  section,
  initialSection,
  onSectionChange,
  cwd,
  activeCwd: activeCwdProp,
  language: languageOverride,
  initialSettings,
  initialInfo,
  initialAccounts,
  initialModels,
  initialComputeModes,
  initialModes,
  initialProjects,
}: SettingsViewProps) {
  const [internalSection, setInternalSection] = useState<SettingsSection>(() =>
    normalizeSection(section ?? initialSection),
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [bootstrapping, setBootstrapping] = useState(false);

  const storeSettings = useSettings((s) => s.settings);
  const updateSettingsStore = useSettings((s) => s.update);
  const storeInfo = useApp((s) => s.info);
  const storeAccounts = useCatalog((s) => s.accounts);
  const storeModels = useCatalog((s) => s.models);
  const storeComputeModes = useCatalog((s) => s.computeModes);
  const storeModes = useCatalog((s) => s.modes);
  const storeProjects = useProjects((s) => s.projects);
  const appLanguage = useLanguage();

  const settings = storeSettings ?? initialSettings ?? null;
  const info = storeInfo ?? initialInfo;
  const accounts = storeAccounts.length > 0 ? storeAccounts : (initialAccounts ?? []);
  const models = storeModels.length > 0 ? storeModels : (initialModels ?? []);
  const computeModes = storeComputeModes.length > 0 ? storeComputeModes : (initialComputeModes ?? []);
  const modes = storeModes.length > 0 ? storeModes : (initialModes ?? []);
  const projects = storeProjects.length > 0 ? storeProjects : (initialProjects ?? []);

  const effectiveLang = languageOverride ?? settings?.ui.language ?? appLanguage;
  const t = useMemo(() => createTranslator(settingsStrings, effectiveLang), [effectiveLang]);

  const navButtonRefs = useRef<Partial<Record<SettingsSection, HTMLButtonElement | null>>>({});

  const activeSection = section ? normalizeSection(section) : internalSection;
  const activeCwd = cwd ?? activeCwdProp ?? projects.find((p) => p.path)?.path;

  useEffect(() => {
    if (section) {
      setInternalSection(normalizeSection(section));
    }
  }, [section]);

  // Seed store from initial props if provided (useful in standalone tests)
  useEffect(() => {
    if (initialSettings && !useSettings.getState().settings) {
      useSettings.getState().receive(initialSettings);
    }
  }, [initialSettings]);

  // Fallback bootstrap if SettingsView is rendered standalone without store bootstrap
  useEffect(() => {
    if (storeSettings || initialSettings) return;
    let cancelled = false;
    setBootstrapping(true);
    void (async () => {
      try {
        const data = await rpc.call('app.bootstrap', {});
        if (cancelled) return;
        useSettings.getState().receive(data.settings);
        applyAppearanceSideEffects(data.settings);
        useCatalog.getState().receive({
          accounts: data.accounts,
          models: data.models,
          computeModes: data.computeModes,
          modes: data.modes,
        });
        useProjects.getState().receive(data.projects);
        useApp.setState({ connection: 'ready', info: data.info, issues: data.issues ?? [] });
      } catch {
        try {
          const fallback = await rpc.call('settings.get', {});
          if (!cancelled) {
            useSettings.getState().receive(fallback);
            applyAppearanceSideEffects(fallback);
          }
        } catch {
          // Leave loading/error state
        }
      } finally {
        if (!cancelled) setBootstrapping(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [storeSettings, initialSettings]);

  // Subscribe to app.log and accounts.loginResult events
  useEffect(() => {
    const offLog = rpc.on('app.log', (entry) => {
      logSeq += 1;
      setLogs((prev) => [...prev.slice(-199), { id: logSeq, ...entry }]);
    });
    const offLogin = rpc.on('accounts.loginResult', (ev) => {
      if (ev.ok) {
        toast.success(t('accounts.loginSuccess', { label: ev.account.alias }));
        void useCatalog.getState().refreshAccounts();
      } else {
        toast.error(ev.message, t('accounts.loginFailed'));
      }
    });
    return () => {
      offLog();
      offLogin();
    };
  }, [t]);

  const selectSection = useCallback(
    (id: SettingsSection) => {
      setInternalSection(id);
      onSectionChange?.(id);
    },
    [onSectionChange],
  );

  const handleError = useCallback(
    (err: unknown) => {
      if (err instanceof RpcCallError) {
        if (err.code === 'unsupported') {
          toast.warning(err.message || t('settings.unsupported'));
          return;
        }
        if (err.code === 'keychain_unavailable') {
          toast.error(err, t('settings.keychainUnavailable'));
          return;
        }
      }
      toast.error(err, t('settings.saveFailed', { error: err instanceof Error ? err.message : String(err) }));
    },
    [t],
  );

  const patchSettings = useCallback(
    async (patch: DeepPartial<DesktopSettings>) => {
      try {
        const saved = await updateSettingsStore(patch);
        applyAppearanceSideEffects(saved);
      } catch (err) {
        const current = useSettings.getState().settings;
        if (current) applyAppearanceSideEffects(current);
        handleError(err);
      }
    },
    [updateSettingsStore, handleError],
  );

  const resetSection = useCallback(
    async (sec: 'ui' | 'defaults' | 'agent') => {
      try {
        const saved = await rpc.call('settings.reset', { section: sec });
        useSettings.getState().receive(saved);
        applyAppearanceSideEffects(saved);
        toast.success(t('settings.resetDone'));
      } catch (err) {
        handleError(err);
      }
    },
    [handleError, t],
  );

  const notify = useCallback(
    (tone: 'info' | 'success' | 'warning' | 'error', message: string) => {
      if (tone === 'success') toast.success(message);
      else if (tone === 'warning') toast.warning(message);
      else if (tone === 'error') toast.error(message, t('settings.title'));
      else toast.info(message);
    },
    [t],
  );

  const filteredNavItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return NAV_ITEMS;
    return NAV_ITEMS.filter((item) => {
      const label = t(`nav.${item.id}`).toLowerCase();
      return label.includes(q) || item.keywords.toLowerCase().includes(q);
    });
  }, [searchQuery, t]);

  const handleNavKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (filteredNavItems.length === 0) return;
    let nextIdx: number | null = null;
    if (e.key === 'ArrowDown') nextIdx = (idx + 1) % filteredNavItems.length;
    else if (e.key === 'ArrowUp') nextIdx = (idx - 1 + filteredNavItems.length) % filteredNavItems.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = filteredNavItems.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      const target = filteredNavItems[nextIdx];
      selectSection(target.id);
      navButtonRefs.current[target.id]?.focus();
    }
  };

  const renderSection = () => {
    if (activeSection === 'connectors') {
      return <ConnectorsView cwd={activeCwd} />;
    }
    if (activeSection === 'library') {
      return <LibraryView cwd={activeCwd} />;
    }

    if (!settings) {
      return (
        <div className="flex h-full items-center justify-center p-8 text-xs text-[var(--pc-text-muted)]">
          {bootstrapping ? t('common.loading') : t('common.loadFailed')}
        </div>
      );
    }

    return (
      <div className="h-full overflow-y-auto px-6 py-5">
        <div className="mx-auto max-w-3xl">
          {activeSection === 'general' && (
            <GeneralSection
              settings={settings}
              info={info}
              models={models}
              computeModes={computeModes}
              modes={modes}
              t={t}
              onPatch={patchSettings}
              onResetSection={(sec) => resetSection(sec)}
              onNotify={notify}
            />
          )}
          {activeSection === 'appearance' && (
            <AppearanceSection settings={settings} t={t} onPatch={patchSettings} />
          )}
          {activeSection === 'accounts' && (
            <AccountsSection
              settings={settings}
              accounts={accounts}
              t={t}
              onPatch={patchSettings}
              onAccountsChange={(next) => useCatalog.getState().setAccounts(next)}
              onOpenAIChange={(openai) => {
                const cur = useSettings.getState().settings;
                if (cur) useSettings.getState().receive({ ...cur, openai });
              }}
              onNotify={notify}
            />
          )}
          {activeSection === 'models' && (
            <ModelsRoutingSection
              settings={settings}
              models={models}
              computeModes={computeModes}
              t={t}
              onPatch={patchSettings}
              onModelsChange={(nextModels, nextCompute) =>
                useCatalog.getState().receive({ models: nextModels, computeModes: nextCompute })
              }
              onNotify={notify}
            />
          )}
          {activeSection === 'permissions' && (
            <PermissionsSection
              settings={settings}
              projects={projects}
              activeCwd={activeCwd}
              t={t}
              onPatch={patchSettings}
              onNotify={notify}
            />
          )}
          {activeSection === 'agent' && (
            <AgentSection
              settings={settings}
              info={info}
              modes={modes}
              t={t}
              onPatch={patchSettings}
              onResetAgent={() => resetSection('agent')}
            />
          )}
          {activeSection === 'hooks' && (
            <HooksSection activeCwd={activeCwd} t={t} onNotify={notify} />
          )}
          {activeSection === 'remote' && (
            <RemoteCoreSection t={t} onNotify={notify} />
          )}
          {activeSection === 'space' && (
            <ProjectSpaceSection
              settings={settings}
              projects={projects}
              activeCwd={activeCwd}
              t={t}
              onPatch={patchSettings}
              onNotify={notify}
            />
          )}
          {activeSection === 'advanced' && (
            <AdvancedSection
              settings={settings}
              info={info}
              logs={logs}
              onClearLogs={() => setLogs([])}
              t={t}
              onPatch={patchSettings}
              onNotify={notify}
            />
          )}
          {activeSection === 'about' && (
            <AboutSection info={info} t={t} onNotify={notify} />
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      data-testid="settings-view"
      className="flex h-full w-full overflow-hidden bg-[var(--pc-matte-bg)] text-[var(--pc-text-primary)]"
    >
      {/* Left Navigation Sidebar */}
      <aside
        aria-label={t('settings.title')}
        className="flex w-60 shrink-0 flex-col border-r border-[var(--pc-matte-border)] bg-[var(--pc-matte-surface)]"
      >
        <div className="border-b border-[var(--pc-matte-border)] p-3">
          <h1 className="mb-2.5 px-1 text-sm font-semibold text-[var(--pc-text-primary)]">
            {t('settings.title')}
          </h1>
          <div className="relative">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[var(--pc-text-muted)]" />
            <input
              type="search"
              data-testid="settings-search"
              aria-label={t('settings.searchPlaceholder')}
              value={searchQuery}
              placeholder={t('settings.searchPlaceholder')}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-[var(--pc-radius-control)] border border-[var(--pc-glass-border-subtle)] bg-[var(--pc-matte-code)] py-1.5 pr-2.5 pl-8 text-xs text-[var(--pc-text-primary)] placeholder:text-[var(--pc-text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--pc-focus)]"
            />
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-2" role="tablist" aria-orientation="vertical">
          {filteredNavItems.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-[var(--pc-text-muted)]">
              {t('settings.noSearchMatches')}
            </div>
          ) : (
            <ul className="space-y-0.5">
              {filteredNavItems.map((item, idx) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <li key={item.id}>
                    <button
                      ref={(el) => {
                        navButtonRefs.current[item.id] = el;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={`settings-nav-${item.id}`}
                      onClick={() => selectSection(item.id)}
                      onKeyDown={(e) => handleNavKeyDown(e, idx)}
                      className={`flex w-full cursor-pointer items-center gap-2.5 rounded-[var(--pc-radius-control)] px-2.5 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[var(--pc-focus)] ${
                        active
                          ? 'bg-[var(--pc-accent-soft)] text-[var(--pc-accent)]'
                          : 'text-[var(--pc-text-secondary)] hover:bg-[var(--pc-glass-hover)] hover:text-[var(--pc-text-primary)]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{t(`nav.${item.id}`)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </nav>
      </aside>

      {/* Main Content Area */}
      <main className="min-w-0 flex-1 overflow-hidden">
        {renderSection()}
      </main>
    </div>
  );
}
