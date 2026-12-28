import { lazy, useEffect, useState, type ComponentType } from 'react';
import { FeatureBoundary, IconButton, SegmentedControl } from '@/components/ui';
import { X } from 'lucide-react';
import { Sidebar } from '@/features/sidebar/Sidebar';
import { RIGHT_MAX, RIGHT_MIN, SIDEBAR_MAX, SIDEBAR_MIN, rightPanelFor, useApp, useSessionSummary, useUi, type RightPanelView, type Tab } from '@/stores';
import { KeychainBanner, OfflineScreen, UpdateBanner } from './Banners';
import { useFirstReady, useGlobalShortcuts, useHashRoute, useNativeEvents, useSessionNotifications } from './hooks';
import { Resizer } from './Resizer';
import { ArtifactsPanel, ConnectorsView, CoworkPanel, LibraryView, SettingsView, WorkbenchPanel, hasFeature } from './slots';
import { shellStrings } from './strings';
import { TitleBar } from './TitleBar';
import { Workspace } from './Workspace';

const shellModules = import.meta.glob<Record<string, unknown>>(['../onboarding/Onboarding.tsx', '../palette/CommandPalette.tsx']);

function local(path: string, name: string): ComponentType | null {
  const load = shellModules[path];
  if (!load) return null;
  return lazy(async () => ({ default: (await load())[name] as ComponentType }));
}

const Onboarding = local('../onboarding/Onboarding.tsx', 'Onboarding');
const CommandPalette = local('../palette/CommandPalette.tsx', 'CommandPalette');

function onboardedFlag(): boolean {
  try {
    return localStorage.getItem('pcd.onboarded.v1') === '1';
  } catch {
    return false;
  }
}

const PANEL_FEATURE: Record<RightPanelView, string> = { workbench: 'workbench', artifacts: 'artifacts', cowork: 'cowork' };

function panelViews(tab: Tab): RightPanelView[] {
  const views: RightPanelView[] = tab === 'code' ? ['workbench', 'artifacts'] : tab === 'cowork' ? ['cowork', 'artifacts'] : ['artifacts'];
  return views.filter((view) => hasFeature(PANEL_FEATURE[view]));
}

function RightPanel({ tab, sessionId }: { tab: Tab; sessionId: string }) {
  const t = shellStrings.useT();
  const chosen = useUi((s) => s.rightPanelView[tab]);
  const setRightPanel = useUi((s) => s.setRightPanel);
  const views = panelViews(tab);
  const view = views.includes(rightPanelFor(tab, chosen)) ? rightPanelFor(tab, chosen) : views[0];
  if (!view) return null;
  const labels: Record<RightPanelView, string> = { workbench: t('panelWorkbench'), artifacts: t('panelArtifacts'), cowork: t('panelCowork') };
  return (
    <aside className="flex min-h-0 flex-1 flex-col" aria-label={labels[view]} data-testid="right-panel" data-view={view}>
      <div className="flex h-10 shrink-0 items-center gap-2 px-2.5">
        {views.length > 1 ? (
          <SegmentedControl<RightPanelView>
            size="sm"
            aria-label={t('view')}
            value={view}
            onValueChange={(next) => setRightPanel(true, next)}
            options={views.map((v) => ({ value: v, label: labels[v], testId: `panel-${v}` }))}
          />
        ) : (
          <span className="px-1 text-[12.5px] font-medium text-secondary">{labels[view]}</span>
        )}
        <IconButton className="ml-auto" size="xs" label={t('closePage')} icon={<X size={14} />} onClick={() => setRightPanel(false)} />
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <FeatureBoundary name={view}>
          {view === 'workbench' ? (
            <WorkbenchPanel sessionId={sessionId} />
          ) : view === 'cowork' ? (
            <CoworkPanel sessionId={sessionId} />
          ) : (
            <ArtifactsPanel sessionId={sessionId} />
          )}
        </FeatureBoundary>
      </div>
    </aside>
  );
}

function PageView() {
  const page = useUi((s) => s.page);
  const tab = useUi((s) => s.tab);
  const activeId = useUi((s) => s.activeSession[s.tab]);
  const active = useSessionSummary(activeId);
  const setPage = useUi((s) => s.setPage);
  const cwd = tab !== 'chat' ? active?.cwd : undefined;
  switch (page.name) {
    case 'settings':
      return (
        <FeatureBoundary name="settings">
          <SettingsView section={page.section} onSectionChange={(section) => setPage({ name: 'settings', section })} cwd={cwd} />
        </FeatureBoundary>
      );
    case 'connectors':
      return (
        <FeatureBoundary name="connectors">
          <ConnectorsView cwd={cwd} />
        </FeatureBoundary>
      );
    case 'library':
      return (
        <FeatureBoundary name="library">
          <LibraryView cwd={cwd} section={page.section} />
        </FeatureBoundary>
      );
    default:
      return null;
  }
}

function useWindowWidth(): number {
  const [width, setWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setWidth(window.innerWidth));
    };
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', update);
    };
  }, []);
  return width;
}

/** Main column never gets narrower than this; panels yield first. */
const MAIN_MIN = 420;
/** Outer padding + gaps between the three columns. */
const CHROME = 28;

/**
 * Fits sidebar + main + right panel into the window: the right panel shrinks down to RIGHT_MIN,
 * then the sidebar hides (only visually; the preference is kept), then the panel hides.
 */
export function fitLayout(window: number, sidebar: number | null, panel: number | null): { sidebar: number | null; panel: number | null } {
  if (panel === null) return { sidebar: sidebar !== null && window - sidebar - CHROME >= MAIN_MIN ? sidebar : null, panel: null };
  const room = (withSidebar: boolean) => window - CHROME - MAIN_MIN - (withSidebar && sidebar !== null ? sidebar : 0);
  if (sidebar !== null && room(true) >= RIGHT_MIN) return { sidebar, panel: Math.min(panel, room(true)) };
  if (room(false) >= RIGHT_MIN) return { sidebar: null, panel: Math.min(panel, room(false)) };
  return { sidebar: sidebar !== null && window - sidebar - CHROME >= MAIN_MIN ? sidebar : null, panel: null };
}

export function Shell() {
  const t = shellStrings.useT();
  useHashRoute();
  useGlobalShortcuts();
  useNativeEvents();
  useSessionNotifications();
  useFirstReady(() => Onboarding !== null && !onboardedFlag());

  const connection = useApp((s) => s.connection);
  const everReady = useApp((s) => s.info !== undefined);
  const tab = useUi((s) => s.tab);
  const page = useUi((s) => s.page);
  const activeId = useUi((s) => s.activeSession[s.tab]);
  const paletteOpen = useUi((s) => s.paletteOpen);
  const sidebarCollapsed = useUi((s) => s.sidebarCollapsed);
  const sidebarWidth = useUi((s) => s.sidebarWidth);
  const setSidebarWidth = useUi((s) => s.setSidebarWidth);
  const rightPanelOpen = useUi((s) => s.rightPanelOpen);
  const rightPanelWidth = useUi((s) => s.rightPanelWidth);
  const setRightPanelWidth = useUi((s) => s.setRightPanelWidth);
  const windowWidth = useWindowWidth();

  const offline = connection === 'offline' && !everReady;
  const onWorkspace = page.name === 'workspace';
  const panelAvailable = Boolean(activeId) && onWorkspace && panelViews(tab).length > 0;
  const layout = fitLayout(windowWidth, !sidebarCollapsed && !offline ? sidebarWidth : null, panelAvailable && rightPanelOpen ? rightPanelWidth : null);
  const showPanel = layout.panel !== null;
  const showSidebar = layout.sidebar !== null;
  const panelFits = fitLayout(windowWidth, null, RIGHT_MIN).panel !== null;

  if (page.name === 'onboarding' && !offline && Onboarding) {
    return (
      <div className="pc-canvas flex h-full flex-col">
        <div data-tauri-drag-region className="pc-drag h-[var(--pc-titlebar-height)] shrink-0" />
        {Onboarding && (
          <FeatureBoundary name="onboarding">
            <Onboarding />
          </FeatureBoundary>
        )}
      </div>
    );
  }

  return (
    <div className="pc-canvas flex h-full flex-col" data-testid="shell" data-tab={tab}>
      <TitleBar rightPanelAvailable={panelAvailable && panelFits} />
      <UpdateBanner />
      <KeychainBanner />
      <div className="flex min-h-0 flex-1 px-2 pb-2">
        {showSidebar && (
          <>
            <div className="flex min-h-0 shrink-0 flex-col" style={{ width: sidebarWidth }}>
              <Sidebar />
            </div>
            <Resizer
              side="left"
              label={t('resizeSidebar')}
              width={sidebarWidth}
              min={SIDEBAR_MIN}
              max={Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, windowWidth - CHROME - MAIN_MIN - (layout.panel ?? 0)))}
              defaultWidth={272}
              onResize={setSidebarWidth}
            />
          </>
        )}
        <main className="pc-matte ml-1 flex min-h-0 min-w-[420px] flex-1 flex-col overflow-hidden" data-testid="main">
          {offline ? <OfflineScreen /> : onWorkspace ? <Workspace key={tab} tab={tab} /> : <PageView />}
        </main>
        {showPanel && activeId && (
          <>
            <Resizer
              side="right"
              label={t('resizePanel')}
              width={layout.panel ?? rightPanelWidth}
              min={RIGHT_MIN}
              max={Math.max(RIGHT_MIN, Math.min(RIGHT_MAX, windowWidth - CHROME - MAIN_MIN - (layout.sidebar ?? 0)))}
              defaultWidth={460}
              onResize={setRightPanelWidth}
            />
            <div className="pc-matte ml-1 flex min-h-0 shrink-0 flex-col overflow-hidden" style={{ width: layout.panel ?? rightPanelWidth }}>
              <RightPanel tab={tab} sessionId={activeId} />
            </div>
          </>
        )}
      </div>
      {/* Mounted only while open so its chunk stays off the first paint. */}
      {paletteOpen && CommandPalette && (
        <FeatureBoundary name="palette" fallback={null}>
          <CommandPalette />
        </FeatureBoundary>
      )}
    </div>
  );
}
