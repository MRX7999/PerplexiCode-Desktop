import { Code2, MessageSquare, PanelLeft, PanelRight, Search, SquarePen, Users } from 'lucide-react';
import { IconButton, SegmentedControl, StatusDot, Tooltip, usePlatform } from '@/components/ui';
import { isTauri } from '@/lib/shell';
import { useApp, useUi, type Tab } from '@/stores';
import { shellStrings } from './strings';

/** Width reserved for the macOS traffic lights (overlay title bar). */
const MAC_INSET = 78;

function ConnectionPill() {
  const t = shellStrings.useT();
  const connection = useApp((s) => s.connection);
  const info = useApp((s) => s.info);
  const tone = connection === 'ready' ? 'success' : connection === 'offline' ? 'danger' : 'warning';
  const label =
    connection === 'ready'
      ? t('statusReady')
      : connection === 'offline'
        ? t('statusOffline')
        : connection === 'reconnecting'
          ? t('statusReconnecting')
          : t('statusConnecting');
  const detail = info ? `${label} · v${info.appVersion}` : label;
  return (
    <Tooltip content={detail} side="bottom">
      <span
        role="status"
        aria-label={label}
        data-testid="connection-status"
        data-state={connection}
        className="pc-no-drag inline-flex h-7 items-center gap-1.5 rounded-pill px-2 text-[12px] text-secondary"
      >
        <StatusDot tone={tone} pulse={connection === 'connecting' || connection === 'reconnecting'} />
        {connection !== 'ready' && <span className="hidden lg:inline">{label}</span>}
      </span>
    </Tooltip>
  );
}

export function TitleBar({ rightPanelAvailable }: { rightPanelAvailable: boolean }) {
  const t = shellStrings.useT();
  const platform = usePlatform();
  const tab = useUi((s) => s.tab);
  const page = useUi((s) => s.page);
  const setTab = useUi((s) => s.setTab);
  const newSession = useUi((s) => s.newSession);
  const toggleSidebar = useUi((s) => s.toggleSidebar);
  const sidebarCollapsed = useUi((s) => s.sidebarCollapsed);
  const toggleRightPanel = useUi((s) => s.toggleRightPanel);
  const rightPanelOpen = useUi((s) => s.rightPanelOpen);
  const setPaletteOpen = useUi((s) => s.setPaletteOpen);
  // Overlay title bar only on macOS inside the app; Windows/Linux keep native decorations.
  const inset = isTauri() && platform === 'darwin' ? MAC_INSET : 0;
  const newLabel = tab === 'chat' ? t('newChat') : tab === 'cowork' ? t('newTask') : t('newSession');

  return (
    <header
      data-tauri-drag-region
      className="pc-drag relative z-20 flex h-[var(--pc-titlebar-height)] shrink-0 select-none items-center gap-1 pr-2"
      style={{ paddingLeft: inset + 8 }}
    >
      <div className="pc-no-drag flex items-center gap-0.5">
        <IconButton
          label={t('toggleSidebar')}
          shortcut="mod+b"
          icon={<PanelLeft size={16} />}
          onClick={toggleSidebar}
          active={!sidebarCollapsed}
          tooltipSide="bottom"
          data-testid="toggle-sidebar"
        />
        <IconButton
          label={newLabel}
          shortcut="mod+n"
          icon={<SquarePen size={16} />}
          onClick={() => newSession()}
          tooltipSide="bottom"
          data-testid="new-session"
        />
      </div>

      <div data-tauri-drag-region className="flex flex-1 items-center justify-center">
        <SegmentedControl<Tab>
          aria-label={t('tabs')}
          value={tab}
          onValueChange={(next) => (next === tab && page.name !== 'workspace' ? useUi.getState().closePage() : setTab(next))}
          options={[
            { value: 'chat', label: t('tabChat'), icon: <MessageSquare size={14} />, testId: 'tab-chat' },
            { value: 'cowork', label: t('tabCowork'), icon: <Users size={14} />, testId: 'tab-cowork' },
            { value: 'code', label: t('tabCode'), icon: <Code2 size={14} />, testId: 'tab-code' },
          ]}
        />
      </div>

      <div className="pc-no-drag flex items-center gap-0.5">
        <ConnectionPill />
        <IconButton
          label={t('commandPalette')}
          shortcut="mod+k"
          icon={<Search size={15} />}
          onClick={() => setPaletteOpen(true)}
          tooltipSide="bottom"
          data-testid="open-palette"
        />
        {rightPanelAvailable && (
          <IconButton
            label={t('toggleRightPanel')}
            shortcut="mod+\"
            icon={<PanelRight size={16} />}
            onClick={() => toggleRightPanel()}
            active={rightPanelOpen}
            tooltipSide="bottom"
            data-testid="toggle-right-panel"
          />
        )}
      </div>
    </header>
  );
}
