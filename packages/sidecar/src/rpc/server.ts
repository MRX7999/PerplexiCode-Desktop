import { randomUUID } from 'node:crypto';
import type {
  HostMethod,
  HostMethods,
  HostRequest,
  RpcError,
  RpcErrorCode,
  RpcEventName,
  RpcEvents,
  RpcMethod,
  RpcParams,
  RpcResult,
  ShellNotifications,
} from '@pcd/protocol';

/** Thrown by handlers to return a typed error to the UI. Anything else becomes `internal`. */
export class RpcFailure extends Error {
  constructor(
    readonly code: RpcErrorCode,
    message: string,
    readonly data?: unknown,
  ) {
    super(message);
  }
}

export type Handler<M extends RpcMethod> = (params: RpcParams<M>) => Promise<RpcResult<M>> | RpcResult<M>;
export type ShellListener<N extends keyof ShellNotifications> = (data: ShellNotifications[N]) => void | Promise<void>;

/** One connected peer: the Tauri shell over stdio, or a browser tab over the development WebSocket. */
export interface Connection {
  /** Writes one serialized frame (no trailing newline). */
  send(line: string): void;
  /** true for the Tauri shell: it answers host requests (keychain, notifications). */
  readonly isShell: boolean;
}

/**
 * Method registry and frame router. Services register handlers; transports feed frames in.
 * Events are broadcast to every connection; responses go back to the caller.
 */
export class RpcServer {
  private readonly handlers = new Map<string, Handler<RpcMethod>>();
  private readonly shellListeners = new Map<string, Array<(data: unknown) => void | Promise<void>>>();
  private readonly connections = new Set<Connection>();
  private frameGuard: (line: string) => string = (line) => line;
  private readonly pendingHost = new Map<string, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }>();

  constructor(private readonly log: (level: 'debug' | 'info' | 'warn' | 'error', line: string) => void = () => undefined) {}

  register<M extends RpcMethod>(method: M, handler: Handler<M>): void {
    if (this.handlers.has(method)) {
      throw new Error(`RPC method registered twice: ${method}`);
    }
    this.handlers.set(method, handler as unknown as Handler<RpcMethod>);
  }

  onShell<N extends keyof ShellNotifications>(name: N, listener: ShellListener<N>): void {
    const list = this.shellListeners.get(name) || [];
    list.push(listener as (data: unknown) => void);
    this.shellListeners.set(name, list);
  }

  /**
   * Installs the outbound redaction guard: every response and event frame passes through it before it
   * is written. Host requests to the shell are exempt (secrets.set must carry the value to the keychain).
   */
  setFrameGuard(guard: (line: string) => string): void {
    this.frameGuard = guard;
  }

  private sendGuarded(connection: Connection, frame: unknown): void {
    connection.send(this.frameGuard(JSON.stringify(frame)));
  }

  methods(): string[] {
    return [...this.handlers.keys()].sort();
  }

  attach(connection: Connection): () => void {
    this.connections.add(connection);
    return () => this.connections.delete(connection);
  }

  emit<E extends RpcEventName>(event: E, data: RpcEvents[E]): void {
    const line = this.frameGuard(JSON.stringify({ event, data }));
    for (const connection of this.connections) {
      try {
        connection.send(line);
      } catch (error) {
        this.log('warn', `event ${event} not delivered: ${(error as Error).message}`);
      }
    }
  }

  /** true when a shell (keychain, notifications) is attached. */
  hasShell(): boolean {
    for (const connection of this.connections) {
      if (connection.isShell) return true;
    }
    return false;
  }

  /** Asks the Tauri shell to do something only it can do. Rejects when no shell is attached. */
  host<M extends HostMethod>(method: M, params: HostMethods[M]['params'], timeoutMs = 15000): Promise<HostMethods[M]['result']> {
    const shell = [...this.connections].find((connection) => connection.isShell);
    if (!shell) {
      return Promise.reject(new RpcFailure('unsupported', `host request ${method} needs the desktop shell`));
    }
    const hostId = `h-${randomUUID()}`;
    const request: HostRequest<M> = { hostId, host: method, params };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingHost.delete(hostId);
        reject(new RpcFailure('internal', `host request ${method} timed out`));
      }, timeoutMs);
      this.pendingHost.set(hostId, { resolve: resolve as (value: unknown) => void, reject, timer });
      shell.send(JSON.stringify(request));
    });
  }

  /** Entry point for every inbound frame of a connection. Never throws. */
  async dispatch(connection: Connection, raw: unknown): Promise<void> {
    if (!raw || typeof raw !== 'object') {
      return;
    }
    const frame = raw as Record<string, unknown>;
    if (typeof frame.hostId === 'string') {
      if (!connection.isShell) return;
      const pending = this.pendingHost.get(frame.hostId);
      if (!pending) return;
      this.pendingHost.delete(frame.hostId);
      clearTimeout(pending.timer);
      if (frame.error) {
        const error = frame.error as RpcError;
        pending.reject(new RpcFailure(error.code || 'internal', error.message || 'host request failed'));
      } else {
        pending.resolve(frame.result);
      }
      return;
    }
    if (typeof frame.shell === 'string') {
      if (!connection.isShell) return;
      for (const listener of this.shellListeners.get(frame.shell) || []) {
        try {
          await listener(frame.data);
        } catch (error) {
          this.log('error', `shell notification ${frame.shell} failed: ${(error as Error).message}`);
        }
      }
      return;
    }
    if (typeof frame.id !== 'string' || typeof frame.method !== 'string') {
      return;
    }
    const id = frame.id;
    const handler = this.handlers.get(frame.method);
    if (!handler) {
      this.sendGuarded(connection, { id, error: { code: 'unsupported', message: `Unknown method ${frame.method}` } satisfies RpcError });
      return;
    }
    try {
      const result = await handler((frame.params ?? {}) as never);
      this.sendGuarded(connection, { id, result: result ?? null });
    } catch (error) {
      if (error instanceof RpcFailure) {
        this.sendGuarded(connection, { id, error: { code: error.code, message: error.message, data: error.data } satisfies RpcError });
      } else {
        const message = error instanceof Error ? error.message : String(error);
        this.log('error', `${frame.method} failed: ${error instanceof Error && error.stack ? error.stack : message}`);
        this.sendGuarded(connection, { id, error: { code: 'internal', message } satisfies RpcError });
      }
    }
  }
}
