import type { SessionKind, SessionSummary, ThemePreference, UiLanguage } from '@pcd/protocol';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Command } from 'cmdk';
import {
  BookOpen,
  Briefcase,
  Code2,
  FolderKanban,
  Globe,
  MessageSquare,
  Monitor,
  Moon,
  PanelLeft,
  PanelRight,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Kbd } from '@/components/ui';
import { checkForUpdate, setMenuLanguage, updaterEnabled } from '@/lib/shell';
import { useProjects } from '@/stores/projects';
import { useSessions } from '@/stores/sessions';
import { useSettings } from '@/stores/settings';
import { toast } from '@/stores/toasts';
import { useUi } from '@/stores/ui';
import { paletteStrings } from './strings';

const SESSION_GROUPS: Array<{ kind: SessionKind; titleKey: 'groupChat' | 'groupCowork' | 'groupCode' }> = [
  { kind: 'chat', titleKey: 'groupChat' },
  { kind: 'cowork', titleKey: 'groupCowork' },
  { kind: 'code', titleKey: 'groupCode' },
];

const SETTINGS_ITEMS: Array<{
  id: string;
  labelKey:
    | 'settingsGeneral'
    | 'settingsAppearance'
    | 'settingsAccounts'
    | 'settingsModels'
    | 'settingsPermissions'
    | 'settingsAgent'
    | 'settingsHooks'
    | 'settingsRemote'
    | 'settingsSpace'
    | 'settingsAdvanced'
    | 'settingsAbout';
  keywords: string[];
  shortcut?: string;
}> = [
  { id: 'general', labelKey: 'settingsGeneral', keywords: ['general', 'shortcut', 'tray', 'общие'], shortcut: 'mod+,' },
  { id: 'appearance', labelKey: 'settingsAppearance', keywords: ['appearance', 'theme', 'font', 'внешний вид'] },
  { id: 'accounts', labelKey: 'settingsAccounts', keywords: ['accounts', 'login', 'cookie', 'аккаунты'] },
  { id: 'models', labelKey: 'settingsModels', keywords: ['models', 'routing', 'openai', 'модели'] },
  { id: 'permissions', labelKey: 'settingsPermissions', keywords: ['permissions', 'approve', 'trust', 'разрешения'] },
  { id: 'agent', labelKey: 'settingsAgent', keywords: ['agent', 'context', 'compact', 'агент'] },
  { id: 'hooks', labelKey: 'settingsHooks', keywords: ['hooks', 'хуки'] },
  { id: 'remote', labelKey: 'settingsRemote', keywords: ['remote', 'core', 'удалённое'] },
  { id: 'space', labelKey: 'settingsSpace', keywords: ['space', 'sync', 'пространство'] },
  { id: 'advanced', labelKey: 'settingsAdvanced', keywords: ['advanced', 'doctor', 'дополнительно'] },
  { id: 'about', labelKey: 'settingsAbout', keywords: ['about', 'version', 'о приложении'] },
];

function formatSessionPath(cwd?: string): string | null {
  if (!cwd) return null;
  if (cwd.includes('/.perplexicode') || cwd.includes('\\.perplexicode')) return null;
  const parts = cwd.split(/[\\/]/).filter(Boolean);
  if (parts.length <= 2) return cwd;
  return parts.slice(-2).join('/');
}

function KindIcon({ kind }: { kind: SessionKind }) {
  if (kind === 'cowork') return <Briefcase className="h-3.5 w-3.5 shrink-0 text-secondary" aria-hidden="true" />;
  if (kind === 'code') return <Code2 className="h-3.5 w-3.5 shrink-0 text-secondary" aria-hidden="true" />;
  return <MessageSquare className="h-3.5 w-3.5 shrink-0 text-secondary" aria-hidden="true" />;
}

export function CommandPalette() {
  const t = paletteStrings.useT();
  const open = useUi((s) => s.paletteOpen);
  const setOpen = useUi((s) => s.setPaletteOpen);
  const summaries = useSessions((s) => s.summaries);
  const projects = useProjects((s) => s.projects);

  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const groupedSessions = useMemo(() => {
    const all = Object.values(summaries)
      .filter((s) => !s.archived)
      .sort((a, b) => b.updatedAt - a.updatedAt);

    const byKind: Record<SessionKind, SessionSummary[]> = { chat: [], cowork: [], code: [] };
    for (const session of all) {
      byKind[session.kind].push(session);
    }
    return byKind;
  }, [summaries]);

  const runAndClose = (fn: () => void | Promise<void>) => {
    setOpen(false);
    void fn();
  };

  const switchTheme = (preference: ThemePreference) => {
    useUi.getState().applyTheme(preference);
    void useSettings
      .getState()
      .update({ ui: { theme: preference } })
      .catch(() => undefined);
  };

  const switchLanguage = (language: UiLanguage) => {
    void setMenuLanguage(language);
    void useSettings
      .getState()
      .update({ ui: { language } })
      .catch(() => undefined);
  };

  const handleCheckUpdates = async () => {
    try {
      const enabled = await updaterEnabled();
      if (!enabled) {
        toast.info(t('updateUnavailable'));
        return;
      }
      const update = await checkForUpdate();
      if (update) {
        toast.success(t('updateAvailable', { version: update.version }));
      } else {
        toast.info(t('updateUpToDate'));
      }
    } catch (error) {
      toast.error(error, t('updateFailed'));
    }
  };

  const itemClass =
    'flex cursor-pointer items-center justify-between gap-2 rounded-control px-2.5 py-2 text-[13px] text-primary outline-none transition-colors motion-reduce:transition-none select-none';

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          data-testid="command-palette"
          aria-describedby="palette-desc"
          className="pc-glass-strong fixed left-1/2 top-[14vh] z-50 w-[min(580px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-panel border border-glass-border-subtle shadow-[var(--pc-shadow-lg)] outline-none"
        >
          <DialogPrimitive.Title className="sr-only">{t('dialogTitle')}</DialogPrimitive.Title>
          <DialogPrimitive.Description id="palette-desc" className="sr-only">
            {t('dialogDescription')}
          </DialogPrimitive.Description>

          <Command label={t('dialogTitle')} shouldFilter loop className="flex flex-col">
            <div className="flex items-center gap-2 border-b border-matte px-3.5 py-2.5">
              <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
              <Command.Input
                data-testid="palette-input"
                value={query}
                onValueChange={setQuery}
                placeholder={t('placeholder')}
                className="w-full bg-transparent text-[14px] text-primary placeholder:text-muted outline-none focus:outline-none focus-visible:outline-none !outline-none"
              />
              <Kbd keys="Escape" />
            </div>

            <Command.List className="max-h-[min(420px,60vh)] overflow-y-auto p-1.5">
              <Command.Empty className="py-10 text-center text-xs text-muted">{t('empty')}</Command.Empty>

              {/* Sessions grouped by tab, recent first */}
              {SESSION_GROUPS.map(({ kind, titleKey }) => {
                const list = groupedSessions[kind];
                if (list.length === 0) return null;
                return (
                  <Command.Group key={kind} heading={t(titleKey)}>
                    {list.map((session) => {
                      const title = session.title.trim() || t('untitledSession');
                      return (
                        <Command.Item
                          key={session.id}
                          value={`session-${session.id}-${title}`}
                          keywords={[title, session.kind, session.cwd ?? '']}
                          onSelect={() => runAndClose(() => useUi.getState().openSession(session.kind, session.id))}
                          className={itemClass}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <KindIcon kind={session.kind} />
                            <span className="truncate">{title}</span>
                          </span>
                          {formatSessionPath(session.cwd) && (
                            <span className="max-w-[160px] shrink-0 truncate font-mono text-[11px] text-muted">{formatSessionPath(session.cwd)}</span>
                          )}
                        </Command.Item>
                      );
                    })}
                  </Command.Group>
                );
              })}

              {/* Projects */}
              {projects.length > 0 && (
                <Command.Group heading={t('groupProjects')}>
                  {projects.map((project) => (
                    <Command.Item
                      key={project.id}
                      value={`project-${project.id}-${project.name}`}
                      keywords={[project.name, project.path ?? '', 'project', 'проект']}
                      onSelect={() =>
                        runAndClose(() => {
                          const ui = useUi.getState();
                          ui.setProjectFilter(project.id);
                          if (project.path) {
                            const targetTab = ui.tab === 'chat' ? 'code' : ui.tab;
                            ui.setFolder(targetTab, { cwd: project.path, projectId: project.id });
                            ui.setTab(targetTab);
                          } else {
                            ui.closePage();
                          }
                        })
                      }
                      className={itemClass}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <FolderKanban className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                        <span className="truncate">{project.name}</span>
                      </span>
                      {project.path && <span className="max-w-[200px] shrink-0 truncate font-mono text-[11px] text-muted">{project.path}</span>}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              {/* Actions */}
              <Command.Group heading={t('groupActions')}>
                <Command.Item
                  value="action-new-chat"
                  keywords={[t('actionNewChat'), 'new chat', 'новый чат']}
                  onSelect={() => runAndClose(() => useUi.getState().newSession('chat'))}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2">
                    <Plus className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                    <span>{t('actionNewChat')}</span>
                  </span>
                  <Kbd keys="mod+n" />
                </Command.Item>

                <Command.Item
                  value="action-new-cowork"
                  keywords={[t('actionNewCowork'), 'new cowork', 'task', 'задача']}
                  onSelect={() => runAndClose(() => useUi.getState().newSession('cowork'))}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2">
                    <Briefcase className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                    <span>{t('actionNewCowork')}</span>
                  </span>
                </Command.Item>

                <Command.Item
                  value="action-new-code"
                  keywords={[t('actionNewCode'), 'new code', 'coding', 'код']}
                  onSelect={() => runAndClose(() => useUi.getState().newSession('code'))}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2">
                    <Code2 className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                    <span>{t('actionNewCode')}</span>
                  </span>
                </Command.Item>

                <Command.Item
                  value="action-connectors"
                  keywords={[t('actionConnectors'), 'mcp', 'connectors', 'коннекторы']}
                  onSelect={() => runAndClose(() => useUi.getState().openConnectors())}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2">
                    <Plug className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                    <span>{t('actionConnectors')}</span>
                  </span>
                </Command.Item>

                <Command.Item
                  value="action-library"
                  keywords={[t('actionLibrary'), 'library', 'skills', 'agents', 'presets', 'библиотека']}
                  onSelect={() => runAndClose(() => useUi.getState().openLibrary())}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2">
                    <BookOpen className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                    <span>{t('actionLibrary')}</span>
                  </span>
                </Command.Item>

                <Command.Item
                  value="action-toggle-sidebar"
                  keywords={[t('actionToggleSidebar'), 'sidebar', 'боковая панель']}
                  onSelect={() => runAndClose(() => useUi.getState().toggleSidebar())}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2">
                    <PanelLeft className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                    <span>{t('actionToggleSidebar')}</span>
                  </span>
                  <Kbd keys="mod+b" />
                </Command.Item>

                <Command.Item
                  value="action-toggle-right-panel"
                  keywords={[t('actionToggleRightPanel'), 'right panel', 'workbench', 'artifacts', 'правая панель']}
                  onSelect={() => runAndClose(() => useUi.getState().toggleRightPanel())}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2">
                    <PanelRight className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                    <span>{t('actionToggleRightPanel')}</span>
                  </span>
                  <Kbd keys="mod+\\" />
                </Command.Item>

                <Command.Item
                  value="action-theme-dark"
                  keywords={[t('actionThemeDark'), 'dark theme', 'тёмная тема']}
                  onSelect={() => runAndClose(() => switchTheme('dark'))}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2">
                    <Moon className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                    <span>{t('actionThemeDark')}</span>
                  </span>
                </Command.Item>

                <Command.Item
                  value="action-theme-light"
                  keywords={[t('actionThemeLight'), 'light theme', 'светлая тема']}
                  onSelect={() => runAndClose(() => switchTheme('light'))}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2">
                    <Sun className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                    <span>{t('actionThemeLight')}</span>
                  </span>
                </Command.Item>

                <Command.Item
                  value="action-theme-system"
                  keywords={[t('actionThemeSystem'), 'system theme', 'системная тема']}
                  onSelect={() => runAndClose(() => switchTheme('system'))}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2">
                    <Monitor className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                    <span>{t('actionThemeSystem')}</span>
                  </span>
                </Command.Item>

                <Command.Item
                  value="action-lang-en"
                  keywords={[t('actionLangEn'), 'english', 'language', 'язык']}
                  onSelect={() => runAndClose(() => switchLanguage('en'))}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2">
                    <Globe className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                    <span>{t('actionLangEn')}</span>
                  </span>
                </Command.Item>

                <Command.Item
                  value="action-lang-ru"
                  keywords={[t('actionLangRu'), 'russian', 'русский', 'language', 'язык']}
                  onSelect={() => runAndClose(() => switchLanguage('ru'))}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2">
                    <Globe className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                    <span>{t('actionLangRu')}</span>
                  </span>
                </Command.Item>

                <Command.Item
                  value="action-check-updates"
                  keywords={[t('actionCheckUpdates'), 'update', 'version', 'обновления']}
                  onSelect={() => runAndClose(handleCheckUpdates)}
                  className={itemClass}
                >
                  <span className="flex items-center gap-2">
                    <RefreshCw className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                    <span>{t('actionCheckUpdates')}</span>
                  </span>
                </Command.Item>
              </Command.Group>

              {/* Settings sections */}
              <Command.Group heading={t('groupSettings')}>
                {SETTINGS_ITEMS.map((item) => (
                  <Command.Item
                    key={item.id}
                    value={`settings-${item.id}`}
                    keywords={[t(item.labelKey), 'settings', 'настройки', ...item.keywords]}
                    onSelect={() => runAndClose(() => useUi.getState().openSettings(item.id))}
                    className={itemClass}
                  >
                    <span className="flex items-center gap-2">
                      <Settings className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                      <span>{t(item.labelKey)}</span>
                    </span>
                    {item.shortcut && <Kbd keys={item.shortcut} />}
                  </Command.Item>
                ))}
              </Command.Group>
            </Command.List>

            <div className="flex items-center justify-between border-t border-matte bg-header px-3.5 py-1.5 text-[11px] text-muted">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <Kbd keys="↑" />
                  <Kbd keys="↓" />
                  <span>{t('footerNavigate')}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Kbd keys="Enter" />
                  <span>{t('footerSelect')}</span>
                </span>
              </div>
              <span className="inline-flex items-center gap-1">
                <Kbd keys="Escape" />
                <span>{t('footerClose')}</span>
              </span>
            </div>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
