import { Archive, BookOpen, Plug, Search, Settings, SquarePen, UserRound, X } from 'lucide-react';
import { useState } from 'react';
import { Badge, IconButton, Kbd } from '@/components/ui';
import { useCatalog, useProjects, useSettings, useUi } from '@/stores';
import { ProjectsSection } from './Projects';
import { SessionList } from './SessionList';
import { sidebarStrings } from './strings';

function FooterButton({
  icon,
  label,
  active,
  onClick,
  testId,
  end,
  title,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  onClick(): void;
  testId: string;
  end?: React.ReactNode;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      data-testid={testId}
      className={`flex h-8 w-full items-center gap-2.5 rounded-control px-2.5 text-[13px] transition-colors duration-[var(--pc-duration)] ${active ? 'bg-pill-active text-primary' : 'text-secondary hover:bg-pill hover:text-primary'}`}
    >
      <span className="shrink-0">{icon}</span>
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      {end}
    </button>
  );
}

function AccountLine() {
  const t = sidebarStrings.useT();
  const accounts = useCatalog((s) => s.accounts);
  const provider = useSettings((s) => s.settings?.provider);
  const openSettings = useUi((s) => s.openSettings);
  const setPage = useUi((s) => s.setPage);
  const enabled = accounts.filter((a) => a.enabled);
  const account = enabled[0];
  const label = provider === 'openai' ? t('openaiEndpoint') : account ? account.displayName || account.email || account.alias : t('noAccount');
  const title = account ? [account.displayName, account.email, account.alias].filter(Boolean).join(' · ') : undefined;
  const hasProblem = provider !== 'openai' && enabled.length > 0 && enabled.every((a) => a.status !== 'active');
  return (
    <FooterButton
      testId="sidebar-account"
      icon={<UserRound size={15} />}
      label={label}
      title={title}
      onClick={() => (provider !== 'openai' && enabled.length === 0 ? setPage({ name: 'onboarding' }) : openSettings('accounts'))}
      end={
        provider !== 'openai' && enabled.length > 1 ? (
          <Badge tone={hasProblem ? 'warning' : 'neutral'}>{t('accounts', { n: enabled.length })}</Badge>
        ) : hasProblem ? (
          <Badge tone="warning">!</Badge>
        ) : undefined
      }
    />
  );
}

export function Sidebar() {
  const t = sidebarStrings.useT();
  const tab = useUi((s) => s.tab);
  const page = useUi((s) => s.page);
  const newSession = useUi((s) => s.newSession);
  const openSettings = useUi((s) => s.openSettings);
  const openLibrary = useUi((s) => s.openLibrary);
  const openConnectors = useUi((s) => s.openConnectors);
  const projectFilter = useUi((s) => s.projectFilter);
  const setProjectFilter = useUi((s) => s.setProjectFilter);
  const filterProject = useProjects((s) => s.projects.find((p) => p.id === projectFilter));
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const newLabel = tab === 'chat' ? t('newChat') : tab === 'cowork' ? t('newTask') : t('newSession');

  return (
    <nav aria-label={t('label')} className="flex min-h-0 flex-1 flex-col pr-1" data-testid="sidebar">
      <div className="flex flex-col gap-1.5 px-1 pb-2 pt-1">
        <button
          type="button"
          onClick={() => newSession(tab)}
          data-testid="sidebar-new"
          className="flex h-9 items-center gap-2.5 rounded-control border border-glass-border-subtle bg-pill px-2.5 text-[13px] font-medium text-primary transition-colors duration-[var(--pc-duration)] hover:bg-pill-hover"
        >
          <SquarePen size={15} />
          <span className="flex-1 text-left">{newLabel}</span>
          <Kbd keys="mod+n" />
        </button>
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && query) {
                e.stopPropagation();
                setQuery('');
              }
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                document.querySelector<HTMLElement>('[data-testid="session-list"] [data-session-row]')?.focus();
              }
            }}
            placeholder={t('search')}
            aria-label={t('search')}
            data-testid="sidebar-search"
            className="h-8 w-full rounded-control border border-transparent bg-transparent pl-8 pr-8 text-[13px] text-primary placeholder:text-muted hover:bg-pill focus:border-glass-border-subtle focus:bg-pill focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query && <IconButton className="absolute right-1 top-1" size="xs" label={t('clearSearch')} icon={<X size={13} />} onClick={() => setQuery('')} />}
        </div>
      </div>

      <ProjectsSection />

      {filterProject && (
        <div className="mx-2 mb-1 flex items-center gap-2 rounded-control bg-accent-soft px-2.5 py-1.5 text-[12px] text-primary">
          <span className="min-w-0 flex-1 truncate">{t('projectFilterHint', { name: filterProject.name })}</span>
          <IconButton size="xs" label={t('clearFilter')} icon={<X size={13} />} onClick={() => setProjectFilter(undefined)} />
        </div>
      )}

      <SessionList tab={tab} query={query} showArchived={showArchived} />

      <div className="flex shrink-0 flex-col gap-0.5 border-t border-glass-border-subtle px-1 pt-2">
        <FooterButton testId="nav-library" icon={<BookOpen size={15} />} label={t('library')} active={page.name === 'library'} onClick={() => openLibrary()} />
        <FooterButton testId="nav-connectors" icon={<Plug size={15} />} label={t('connectors')} active={page.name === 'connectors'} onClick={openConnectors} />
        <FooterButton
          testId="nav-settings"
          icon={<Settings size={15} />}
          label={t('settings')}
          active={page.name === 'settings'}
          onClick={() => openSettings()}
          end={<Kbd keys="mod+," />}
        />
        <div className="flex items-center gap-0.5">
          <div className="min-w-0 flex-1">
            <AccountLine />
          </div>
          <IconButton
            size="sm"
            label={showArchived ? t('hideArchived') : t('showArchived')}
            icon={<Archive size={14} />}
            active={showArchived}
            onClick={() => setShowArchived((v) => !v)}
            data-testid="toggle-archived"
          />
        </div>
      </div>
    </nav>
  );
}
