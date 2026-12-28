import type { SessionKind, SessionSnapshot } from '@pcd/protocol';
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/**
 * Layout slot contract. Each feature exports its root component BY NAME from
 * app/src/features/<feature>/index.ts; the shell mounts it lazily inside <FeatureBoundary>.
 *
 * Navigation is done through the ui store (`useUi` from '@/stores'): openSession, newSession,
 * openSettings(section), openLibrary(section), openConnectors(), closePage(), setRightPanel(open, view),
 * focusComposer(). Features never need callbacks from the shell for that.
 */

export interface ConversationViewProps {
  sessionId: string;
}

export interface ComposerProps {
  /** Existing session; absent on the start screen of a tab (the composer creates the session). */
  sessionId?: string;
  kind: SessionKind;
  /** Working folder for a new cowork/code session (chosen on the start screen). */
  cwd?: string;
  projectId?: string;
  /** Called after sessions.create + sessions.send of a new session; the shell opens it. */
  onSessionCreated?(snapshot: SessionSnapshot): void;
  autoFocus?: boolean;
  /** hero = large centred composer of the start screen; docked = bottom of a conversation. */
  variant?: 'docked' | 'hero';
}

export interface SessionPanelProps {
  sessionId: string;
}

export interface SettingsViewProps {
  /** Section id chosen by the user or a deep link (e.g. 'accounts', 'models'). */
  section?: string;
  onSectionChange(section: string): void;
  /** cwd of the active session, for project-scoped settings. */
  cwd?: string;
}

export interface ConnectorsViewProps {
  cwd?: string;
}

export interface LibraryViewProps {
  cwd?: string;
  section?: string;
}

type Loader = () => Promise<Record<string, unknown>>;

const modules = import.meta.glob<Record<string, unknown>>([
  '../conversation/index.ts',
  '../composer/index.ts',
  '../workbench/index.ts',
  '../artifacts/index.ts',
  '../cowork/index.ts',
  '../settings/index.ts',
  '../connectors/index.ts',
  '../library/index.ts',
]);

/** true when the feature module exists in this build. */
export function hasFeature(feature: string): boolean {
  return `../${feature}/index.ts` in modules;
}

function slot<P>(feature: string, exportName: string): LazyExoticComponent<ComponentType<P>> {
  const load: Loader | undefined = modules[`../${feature}/index.ts`];
  return lazy(async () => {
    if (!load) throw new Error(`Feature "${feature}" is not part of this build`);
    const mod = await load();
    const component = mod[exportName] as ComponentType<P> | undefined;
    if (!component) throw new Error(`features/${feature}/index.ts does not export ${exportName}`);
    return { default: component };
  });
}

export const ConversationView = slot<ConversationViewProps>('conversation', 'ConversationView');
export const Composer = slot<ComposerProps>('composer', 'Composer');
export const WorkbenchPanel = slot<SessionPanelProps>('workbench', 'WorkbenchPanel');
export const ArtifactsPanel = slot<SessionPanelProps>('artifacts', 'ArtifactsPanel');
export const CoworkPanel = slot<SessionPanelProps>('cowork', 'CoworkPanel');
export const SettingsView = slot<SettingsViewProps>('settings', 'SettingsView');
export const ConnectorsView = slot<ConnectorsViewProps>('connectors', 'ConnectorsView');
export const LibraryView = slot<LibraryViewProps>('library', 'LibraryView');
