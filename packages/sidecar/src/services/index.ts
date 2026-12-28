import type { ServiceContext } from '../context';
import type { SessionManager } from '../session/manager';
import type { ProjectStore } from '../stores/projects';
import type { SettingsStore } from '../stores/settings';
import { type AccountsBackend, registerAccounts } from './accounts';
import { registerApp } from './app';
import { registerContext } from './context';
import { registerFs } from './fs';
import { registerGit } from './git';
import { registerHooks } from './hooks';
import { registerLibrary } from './library';
import { registerMcp } from './mcp';
import { type ModelsService, registerModels } from './models';
import { registerPermissions } from './permissions';
import { registerRemote } from './remote';
import { registerProjects, registerSessions } from './sessions';
import { registerSettings } from './settings';
import { registerSkills } from './skills';
import { registerSpace } from './space';

/** Backends main.ts builds before any registration (the session layer's stores and managers). */
export interface Backends {
  settings: SettingsStore;
  accounts: AccountsBackend;
  models: ModelsService;
  projects: ProjectStore;
  sessions: SessionManager;
}

/**
 * Every service registers its RPC methods here. Keep one register<Area>() per file so the two
 * sidecar owners (session layer, service layer) never edit the same file except this list.
 */
export function registerAllServices(ctx: ServiceContext, backends: Backends): void {
  // Session layer
  registerApp(ctx, backends);
  registerSettings(ctx, backends.settings);
  registerAccounts(ctx, backends.accounts);
  registerModels(ctx, backends.models, backends.accounts, backends.settings);
  registerSessions(ctx, backends.sessions);
  registerProjects(ctx, backends.projects, backends.sessions);
  // Service layer
  registerMcp(ctx);
  registerLibrary(ctx);
  registerSkills(ctx);
  registerPermissions(ctx);
  registerHooks(ctx);
  registerContext(ctx);
  registerRemote(ctx);
  registerSpace(ctx);
  registerFs(ctx);
  registerGit(ctx);
}
