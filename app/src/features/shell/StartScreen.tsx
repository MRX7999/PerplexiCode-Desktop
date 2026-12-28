import type { SessionSnapshot } from '@pcd/protocol';
import { Bug, FileText, FolderTree, GitBranch, Globe, Layers, MessageCircle, ShieldCheck, type LucideIcon } from 'lucide-react';
import { Badge, Button, FeatureBoundary, Kbd, Notice } from '@/components/ui';
import { hasUsableProvider, toast, useCatalog, useProjects, useSettings, useUi, type Tab } from '@/stores';
import { FolderPicker, rememberFolder, useChooseFolder } from './FolderPicker';
import { Composer } from './slots';
import { shellStrings } from './strings';
import { startStrings } from './startStrings';

type StartKey = Parameters<ReturnType<typeof startStrings.useT>>[0];

interface Scenario {
  id: string;
  icon: LucideIcon;
  title: StartKey;
  badge: StartKey;
  desc: StartKey;
  prompt: StartKey;
  mode: string;
  worktree?: boolean;
}

const CODE_SCENARIOS: Scenario[] = [
  { id: 'architect', icon: Layers, title: 'architectTitle', badge: 'architectBadge', desc: 'architectDesc', prompt: 'architectPrompt', mode: 'architect' },
  { id: 'review', icon: ShieldCheck, title: 'reviewTitle', badge: 'reviewBadge', desc: 'reviewDesc', prompt: 'reviewPrompt', mode: 'review' },
  { id: 'debug', icon: Bug, title: 'debugTitle', badge: 'debugBadge', desc: 'debugDesc', prompt: 'debugPrompt', mode: 'debug' },
  {
    id: 'worktree',
    icon: GitBranch,
    title: 'worktreeTitle',
    badge: 'worktreeBadge',
    desc: 'worktreeDesc',
    prompt: 'worktreePrompt',
    mode: 'code',
    worktree: true,
  },
];

const COWORK_SCENARIOS: Scenario[] = [
  { id: 'organise', icon: FolderTree, title: 'organiseTitle', badge: 'organiseBadge', desc: 'organiseDesc', prompt: 'organisePrompt', mode: 'orchestrator' },
  { id: 'report', icon: FileText, title: 'reportTitle', badge: 'reportBadge', desc: 'reportDesc', prompt: 'reportPrompt', mode: 'orchestrator' },
  { id: 'research', icon: Globe, title: 'researchTitle', badge: 'researchBadge', desc: 'researchDesc', prompt: 'researchPrompt', mode: 'orchestrator' },
];

const CHAT_SUGGESTIONS: StartKey[] = ['chatSuggestion1', 'chatSuggestion2', 'chatSuggestion3', 'chatSuggestion4'];

function OpalMark() {
  return (
    <div aria-hidden className="relative mb-5 h-11 w-11 [@media(max-height:760px)]:mb-3 [@media(max-height:640px)]:hidden">
      <div className="absolute inset-0 rounded-full opacity-90 [background:var(--pc-opal-orb)] [box-shadow:var(--pc-opal-glow)]" />
      <div className="absolute inset-[3px] rounded-full bg-[radial-gradient(circle_at_35%_30%,rgba(255,255,255,0.55),transparent_55%)]" />
    </div>
  );
}

/** Start screen of a tab: heading, folder (cowork/code), scenario cards, the hero composer. */
export function StartScreen({ tab }: { tab: Tab }) {
  const t = startStrings.useT();
  const ts = shellStrings.useT();
  const openSession = useUi((s) => s.openSession);
  const setDraft = useUi((s) => s.setDraft);
  const setFolder = useUi((s) => s.setFolder);
  const openOnboarding = useUi((s) => s.setPage);
  const folder = useUi((s) => s.folder[tab]);
  const projectFilter = useUi((s) => s.projectFilter);
  const projects = useProjects((s) => s.projects);
  const accounts = useCatalog((s) => s.accounts);
  const provider = useSettings((s) => s.settings?.provider);
  const openaiModel = useSettings((s) => s.settings?.openai.model);
  const { choose, dialog } = useChooseFolder();
  const usable = hasUsableProvider(accounts, provider, openaiModel);

  const needsFolder = tab !== 'chat';
  const scenarios = tab === 'code' ? CODE_SCENARIOS : tab === 'cowork' ? COWORK_SCENARIOS : [];
  const chatProject = tab === 'chat' && projectFilter ? projects.find((p) => p.id === projectFilter) : undefined;

  const runScenario = async (scenario: Scenario) => {
    if (needsFolder && !folder) {
      const path = await choose();
      if (!path) {
        toast.info(t('folderRequired'));
        return;
      }
      setFolder(tab, { cwd: path, projectId: projects.find((p) => p.path === path)?.id });
      rememberFolder(path);
    }
    setDraft(tab, t(scenario.prompt), { mode: scenario.mode, worktree: scenario.worktree });
  };

  const onCreated = (snapshot: SessionSnapshot) => openSession(tab, snapshot.summary.id);
  const title = tab === 'chat' ? t('chatTitle') : tab === 'cowork' ? t('coworkTitle') : t('codeTitle');
  const subtitle =
    tab === 'chat' ? t(provider === 'openai' ? 'chatSubtitleLocal' : 'chatSubtitle') : tab === 'cowork' ? t('coworkSubtitle') : t('codeSubtitle');

  return (
    // my-auto (not justify-center) keeps the top reachable when the content is taller than the pane.
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto" data-testid={`start-${tab}`}>
      <div className="mx-auto my-auto flex w-full max-w-[var(--pc-content-max)] shrink-0 flex-col px-6 pb-10 pt-8 [@media(max-height:760px)]:pb-6 [@media(max-height:760px)]:pt-5">
        <div className="flex flex-col items-center text-center">
          <OpalMark />
          <h1 className="text-[26px] [@media(max-height:760px)]:text-[22px] font-semibold tracking-[-0.01em] text-primary">{title}</h1>
          <p className="mt-2 max-w-[560px] text-[14px] text-secondary [@media(max-height:620px)]:hidden">{subtitle}</p>
          {chatProject && (
            <Badge tone="accent" className="mt-3">
              {t('inProject', { name: chatProject.name })}
            </Badge>
          )}
        </div>

        {!usable && (
          <Notice
            tone="warning"
            className="mt-6"
            title={ts('noAccountTitle')}
            action={
              <Button size="sm" onClick={() => openOnboarding({ name: 'onboarding' })} data-testid="no-account-setup">
                {ts('noAccountAction')}
              </Button>
            }
          >
            {ts('noAccountBody')}
          </Notice>
        )}

        {needsFolder && (
          <div className="mt-6 flex items-center justify-center gap-2 text-[13px] text-secondary">
            <span>{t('folderLabel')}</span>
            <FolderPicker tab={tab} />
          </div>
        )}

        {scenarios.length > 0 && (
          <div className="@container mt-6 [@media(max-height:760px)]:mt-4">
            <div className={`grid gap-3 [@media(max-height:760px)]:gap-2 ${scenarios.length === 3 ? '@[600px]:grid-cols-3' : '@[440px]:grid-cols-2'}`}>
              {scenarios.map((scenario) => {
                const Icon = scenario.icon;
                return (
                  <button
                    key={scenario.id}
                    type="button"
                    data-testid={`scenario-${scenario.id}`}
                    onClick={() => void runScenario(scenario)}
                    title={t(scenario.desc)}
                    className="pc-matte group flex flex-col gap-1.5 p-4 text-left [@media(max-height:760px)]:px-3 [@media(max-height:760px)]:py-2.5 transition-[background,border-color] duration-[var(--pc-duration)] hover:border-glass-border hover:bg-[var(--pc-matte-header)]"
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-chip border border-glass-border-subtle bg-pill text-secondary group-hover:text-primary">
                        <Icon size={15} />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-primary">{t(scenario.title)}</span>
                      <span className={scenarios.length === 3 ? 'hidden @[760px]:inline-flex' : 'hidden @[620px]:inline-flex'}>
                        <Badge>{t(scenario.badge)}</Badge>
                      </span>
                    </span>
                    <span className="text-[12.5px] leading-snug text-secondary [@media(max-height:760px)]:sr-only">{t(scenario.desc)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'chat' && (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            {CHAT_SUGGESTIONS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setDraft('chat', t(key), { mode: 'ask' })}
                className="inline-flex h-8 items-center gap-1.5 rounded-pill border border-glass-border-subtle bg-pill px-3 text-[12.5px] text-secondary hover:bg-pill-hover hover:text-primary"
              >
                <MessageCircle size={13} />
                {t(key)}
              </button>
            ))}
          </div>
        )}

        <div className="mt-8 [@media(max-height:760px)]:mt-5">
          <FeatureBoundary name="composer">
            <Composer
              key={`${tab}:${folder?.cwd ?? ''}`}
              kind={tab}
              cwd={needsFolder ? folder?.cwd : undefined}
              projectId={needsFolder ? folder?.projectId : projectFilter}
              variant="hero"
              autoFocus
              onSessionCreated={onCreated}
            />
          </FeatureBoundary>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-[12px] text-muted [@media(max-height:640px)]:hidden">
          {tab !== 'chat' && (
            <span className="inline-flex items-center gap-1.5">
              <span className="rounded-chip border border-glass-border-subtle bg-pill px-1.5 py-0.5 font-mono text-[11px] text-secondary">
                {t('hintMention')}
              </span>
              {t('hintMentionLabel')}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="rounded-chip border border-glass-border-subtle bg-pill px-1.5 py-0.5 font-mono text-[11px] text-secondary">{t('hintSlash')}</span>
            {t('hintSlashLabel')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Kbd keys="mod+k" />
            {t('hintPalette')}
          </span>
        </div>
      </div>
      {dialog}
    </div>
  );
}
