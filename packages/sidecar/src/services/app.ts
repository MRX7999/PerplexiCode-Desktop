import { PROTOCOL_VERSION } from '@pcd/protocol';
import type { ServiceContext } from '../context';
import { RpcFailure } from '../rpc/server';

/** app.hello — handshake. The rest of the app.* methods live with the session layer. */
export function registerApp(ctx: ServiceContext): void {
  ctx.rpc.register('app.hello', (params) => {
    if (params.protocolVersion !== PROTOCOL_VERSION) {
      throw new RpcFailure('unsupported', `UI speaks protocol ${params.protocolVersion}, sidecar speaks ${PROTOCOL_VERSION}`);
    }
    return ctx.info;
  });
}
