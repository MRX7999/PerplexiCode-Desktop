import { randomBytes, timingSafeEqual } from 'node:crypto';
import * as http from 'node:http';
import * as readline from 'node:readline';
import { WebSocketServer } from 'ws';
import type { Connection, RpcServer } from './server';

/**
 * stdio transport: one JSON frame per line. stdout carries frames only; logs go to stderr.
 * The peer is the Tauri shell, so the connection may answer host requests.
 */
export function serveStdio(server: RpcServer, onClose: () => void): void {
  const connection: Connection = {
    isShell: true,
    send(frame) {
      process.stdout.write(JSON.stringify(frame) + '\n');
    },
  };
  server.attach(connection);
  const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  lines.on('line', (line) => {
    const text = line.trim();
    if (!text) return;
    let frame: unknown;
    try {
      frame = JSON.parse(text);
    } catch {
      process.stderr.write('[sidecar] dropped a frame that is not JSON\n');
      return;
    }
    void server.dispatch(connection, frame);
  });
  // The shell closing our stdin means the app is gone: stop instead of lingering as an orphan.
  lines.on('close', onClose);
}

export interface DevWsHandle {
  port: number;
  token: string;
  close(): Promise<void>;
}

/**
 * Development transport for `vite dev` in a normal browser and for UI tests. Loopback only, guarded by
 * a bearer token passed as the `token` query parameter, Origin limited to localhost. Never enabled in
 * the packaged app.
 */
export async function serveDevWebSocket(server: RpcServer, port: number, token = process.env.PCD_DEV_TOKEN || randomBytes(24).toString('hex')): Promise<DevWsHandle> {
  const expected = Buffer.from(token);
  const httpServer = http.createServer((_req, res) => {
    res.writeHead(426, { 'content-type': 'text/plain' });
    res.end('PerplexiCode Desktop sidecar: WebSocket only\n');
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 * 1024 });
  httpServer.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const candidate = Buffer.from(url.searchParams.get('token') || '');
    const origin = req.headers.origin || '';
    const originOk = !origin || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin) || origin === 'tauri://localhost';
    const tokenOk = candidate.length === expected.length && timingSafeEqual(candidate, expected);
    if (!originOk || !tokenOk) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const connection: Connection = {
        isShell: false,
        send(frame) {
          if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(frame));
        },
      };
      const detach = server.attach(connection);
      ws.on('message', (data) => {
        let frame: unknown;
        try {
          frame = JSON.parse(String(data));
        } catch {
          return;
        }
        void server.dispatch(connection, frame);
      });
      ws.on('close', detach);
      ws.on('error', detach);
    });
  });
  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(port, '127.0.0.1', resolve);
  });
  const address = httpServer.address();
  return {
    port: typeof address === 'object' && address ? address.port : port,
    token,
    close: () =>
      new Promise((resolve) => {
        for (const client of wss.clients) client.terminate();
        wss.close(() => httpServer.close(() => resolve()));
      }),
  };
}
