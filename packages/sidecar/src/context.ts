import * as os from 'node:os';
import * as path from 'node:path';
import type { AppInfo } from '@pcd/protocol';
import { PROTOCOL_VERSION } from '@pcd/protocol';
import type { RpcServer } from './rpc/server';

/**
 * What every service gets. Services live in src/services/<area>.ts and export
 * `register<Area>(ctx: ServiceContext): void`, which calls ctx.rpc.register(...) for its methods.
 */
export interface ServiceContext {
  rpc: RpcServer;
  info: AppInfo;
  /** ~/.perplexicode — shared with the extension and the pcode CLI (skills, agents, sessions, trust). */
  dataDir: string;
  /** ~/.perplexicode/desktop — state owned by the desktop app only. */
  desktopDir: string;
  log(level: 'debug' | 'info' | 'warn' | 'error', line: string): void;
}

export function resolveDataDir(): string {
  return process.env.PERPLEXICODE_HOME || path.join(os.homedir(), '.perplexicode');
}

export function buildAppInfo(dataDir: string): AppInfo {
  return {
    appVersion: __PCD_APP_VERSION__,
    coreVersion: __PCD_CORE_VERSION__,
    coreCommit: __PCD_CORE_COMMIT__,
    protocolVersion: PROTOCOL_VERSION,
    platform: process.platform as AppInfo['platform'],
    arch: process.arch,
    home: os.homedir(),
    dataDir,
    nodeVersion: process.versions.node,
  };
}
