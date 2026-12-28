import type { RpcClient, RpcError, RpcEventName, RpcEvents, RpcMethod, RpcParams, RpcResult } from '@pcd/protocol';

/**
 * RPC client of the UI. Two transports speak the same frames:
 *  - Tauri: `invoke('rpc_call', { frame })` resolves with the response frame, events arrive on the
 *    `pcd://frame` Tauri event. Used in the packaged app and under `tauri dev`.
 *  - Dev WebSocket: `vite dev` in a normal browser against `npm run dev:sidecar`
 *    (ws://127.0.0.1:47821/?token=...). Configure with VITE_PCD_WS_URL or ?ws=<url> in the page URL.
 *
 * Use the `rpc` singleton; never call the transports directly from components.
 */

export class RpcCallError extends Error {
  constructor(
    readonly code: RpcError['code'],
    message: string,
    readonly data?: unknown,
  ) {
    super(message);
    this.name = 'RpcCallError';
  }
}

type Listener = (data: unknown) => void;

export interface Transport {
  /** Sends a request frame; resolves with the raw response frame. */
  request(frame: { id: string; method: string; params: unknown }): Promise<{ id: string; result?: unknown; error?: RpcError }>;
  /** Subscribes to every event frame. */
  subscribe(onEvent: (event: string, data: unknown) => void): void;
  readonly kind: 'tauri' | 'ws' | 'none' | 'mock';
}

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function tauriTransport(): Transport {
  const core = import('@tauri-apps/api/core');
  const events = import('@tauri-apps/api/event');
  return {
    kind: 'tauri',
    async request(frame) {
      const { invoke } = await core;
      return invoke('rpc_call', { frame });
    },
    subscribe(onEvent) {
      void events.then(({ listen }) =>
        listen<{ event: string; data: unknown }>('pcd://frame', (message) => onEvent(message.payload.event, message.payload.data)),
      );
    },
  };
}

function wsTransport(url: string): Transport {
  let socket: WebSocket | undefined;
  let opening: Promise<WebSocket> | undefined;
  const pending = new Map<string, (frame: { id: string; result?: unknown; error?: RpcError }) => void>();
  let onEvent: (event: string, data: unknown) => void = () => undefined;

  const open = (): Promise<WebSocket> => {
    if (socket && socket.readyState === WebSocket.OPEN) return Promise.resolve(socket);
    if (opening) return opening;
    opening = new Promise<WebSocket>((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.onopen = () => {
        socket = ws;
        opening = undefined;
        resolve(ws);
      };
      ws.onerror = () => {
        opening = undefined;
        reject(new RpcCallError('internal', `Cannot reach the sidecar at ${url.replace(/token=[^&]+/, 'token=…')}`));
      };
      ws.onclose = () => {
        socket = undefined;
        for (const [id, settle] of pending) {
          settle({ id, error: { code: 'internal', message: 'The sidecar connection closed' } });
        }
        pending.clear();
      };
      ws.onmessage = (message) => {
        let frame: Record<string, unknown>;
        try {
          frame = JSON.parse(String(message.data));
        } catch {
          return;
        }
        if (typeof frame.event === 'string') {
          onEvent(frame.event, frame.data);
        } else if (typeof frame.id === 'string') {
          const settle = pending.get(frame.id);
          pending.delete(frame.id);
          settle?.(frame as never);
        }
      };
    });
    return opening;
  };

  return {
    kind: 'ws',
    async request(frame) {
      const ws = await open();
      return new Promise((resolve) => {
        pending.set(frame.id, resolve);
        ws.send(JSON.stringify(frame));
      });
    },
    subscribe(listener) {
      onEvent = listener;
      void open().catch(() => undefined);
    },
  };
}

function noTransport(): Transport {
  return {
    kind: 'none',
    async request(frame) {
      return {
        id: frame.id,
        error: { code: 'unsupported', message: 'No sidecar: run inside the app, or start `npm run dev:sidecar` and set VITE_PCD_WS_URL.' },
      };
    },
    subscribe() {
      /* nothing to listen to */
    },
  };
}

function pickTransport(): Transport {
  // Dev mock transport (app/src/lib/rpc.mock.ts), installed by main.tsx before this module loads.
  const injected = (globalThis as { __PCD_TRANSPORT__?: Transport }).__PCD_TRANSPORT__;
  if (injected) return injected;
  if (isTauri()) return tauriTransport();
  const fromQuery = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('ws') : null;
  const url = fromQuery || (import.meta.env.VITE_PCD_WS_URL as string | undefined);
  return url ? wsTransport(url) : noTransport();
}

class Client implements RpcClient {
  private readonly listeners = new Map<string, Set<Listener>>();
  private seq = 0;
  private subscribed = false;

  constructor(private readonly transport: Transport) {}

  get transportKind(): Transport['kind'] {
    return this.transport.kind;
  }

  async call<M extends RpcMethod>(method: M, params: RpcParams<M>): Promise<RpcResult<M>> {
    this.ensureSubscribed();
    const id = `c${Date.now().toString(36)}-${(this.seq += 1)}`;
    const frame = await this.transport.request({ id, method, params });
    if (frame.error) {
      throw new RpcCallError(frame.error.code, frame.error.message, frame.error.data);
    }
    return frame.result as RpcResult<M>;
  }

  on<E extends RpcEventName>(event: E, listener: (data: RpcEvents[E]) => void): () => void {
    this.ensureSubscribed();
    const set = this.listeners.get(event) || new Set<Listener>();
    set.add(listener as Listener);
    this.listeners.set(event, set);
    return () => set.delete(listener as Listener);
  }

  private ensureSubscribed(): void {
    if (this.subscribed) return;
    this.subscribed = true;
    this.transport.subscribe((event, data) => {
      for (const listener of this.listeners.get(event) || []) {
        try {
          listener(data);
        } catch (error) {
          console.error(`listener of ${event} failed`, error);
        }
      }
    });
  }
}

export const rpc = new Client(pickTransport());
