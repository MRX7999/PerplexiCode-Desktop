import type { ServiceContext } from '../context';
import { registerApp } from './app';

/**
 * Every service registers its RPC methods here. Keep one register<Area>() per file so the two
 * sidecar owners (session layer, service layer) never edit the same file except this list.
 */
export function registerAllServices(ctx: ServiceContext): void {
  registerApp(ctx);
}
