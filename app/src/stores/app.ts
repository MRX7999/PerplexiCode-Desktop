import type { AppInfo, DesktopSettings, RpcError } from '@pcd/protocol';
import { PROTOCOL_VERSION } from '@pcd/protocol';
import { create } from 'zustand';
import { rpc } from '@/lib/rpc';
import { onSidecar } from '@/lib/shell';
import { useCatalog } from './catalog';
import { useProjects } from './projects';
import { SESSION_EVENTS, useSessions } from './sessions';
import { useSettings } from './settings';
import { useUi } from './ui';
import { errorCode, errorMessage } from './util';

/**
 * Connection and bootstrap.
 *  - 'connecting'   first bootstrap in flight
 *  - 'ready'        bootstrap done, events flowing
 *  - 'reconnecting' the shell reported the sidecar down (it restarts it); a fresh 'app.ready' re-bootstraps
 *  - 'offline'      no sidecar reachable (plain browser without ?ws=, or the call failed); `error` explains
 */
export type ConnectionState = 'connecting' | 'ready' | 'reconnecting' | 'offline';

interface AppState {
  connection: ConnectionState;
  info?: AppInfo;
  error?: string;
  errorCode?: string;
  /** Problems reported by the bootstrap (e.g. keychain_unavailable). */
  issues: RpcError[];
  /** Number of sidecar restarts seen in this window. */
  restarts: number;
  bootstrap(): Promise<void>;
}

export const useApp = create<AppState>((set, get) => ({
  connection: 'connecting',
  restarts: 0,
  issues: [],
  async bootstrap() {
    if (get().connection !== 'reconnecting') set({ connection: 'connecting' });
    try {
      const data = await rpc.call('app.bootstrap', {});
      if (data.info.protocolVersion !== PROTOCOL_VERSION) {
        console.warn(`protocol mismatch: ui ${PROTOCOL_VERSION}, sidecar ${data.info.protocolVersion}`);
      }
      applySettings(data.settings);
      useCatalog.getState().receive({ accounts: data.accounts, models: data.models, computeModes: data.computeModes, modes: data.modes });
      useProjects.getState().receive(data.projects);
      useSessions.getState().receiveList(data.sessions);
      set({ connection: 'ready', info: data.info, issues: data.issues ?? [], error: undefined, errorCode: undefined });
      // Reload the snapshots of opened sessions: events may have been missed while disconnected.
      for (const id of Object.keys(useSessions.getState().views)) {
        useSessions
          .getState()
          .open(id)
          .catch(() => undefined);
      }
    } catch (error) {
      set({ connection: 'offline', error: errorMessage(error), errorCode: errorCode(error) });
    }
  },
}));

function applySettings(settings: DesktopSettings): void {
  useSettings.getState().receive(settings);
  useUi.getState().applyTheme(settings.ui.theme);
  document.documentElement.dataset.reducedTransparency = String(settings.ui.reducedTransparency);
  document.documentElement.style.setProperty('--pc-font-size', `${settings.ui.fontSize || 14}px`);
}

let started = false;

/** Subscribes the stores to rpc events and runs the first bootstrap. Idempotent. */
export function startStores(): void {
  if (started) return;
  started = true;
  const sessions = useSessions.getState();
  for (const event of SESSION_EVENTS) rpc.on(event, (data) => sessions.reduce(event, data as never));
  rpc.on('settings.changed', ({ settings }) => applySettings(settings));
  rpc.on('accounts.changed', ({ accounts }) => useCatalog.getState().setAccounts(accounts));
  rpc.on('models.changed', ({ models }) => useCatalog.getState().setModels(models));
  rpc.on('projects.changed', ({ projects }) => useProjects.getState().receive(projects));
  rpc.on('app.ready', ({ info }) => {
    const state = useApp.getState();
    useApp.setState({ info });
    if (state.connection === 'reconnecting' || state.connection === 'offline') void state.bootstrap();
  });
  onSidecar((status) => {
    if (status === 'down') useApp.setState((s) => ({ connection: 'reconnecting', restarts: s.restarts + 1 }));
    if (status === 'ready' && useApp.getState().connection !== 'ready') void useApp.getState().bootstrap();
  });
  void useApp.getState().bootstrap();
}
