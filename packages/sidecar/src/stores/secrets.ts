import * as path from 'node:path';
import type { SecretStore } from '../context';
import type { RpcServer } from '../rpc/server';
import { atomicWriteJson, readJsonObject } from './files';

/** Secret values shorter than this are not used for value redaction (too many false positives). */
const MIN_REDACT_LENGTH = 8;

/**
 * Remembers every secret value the sidecar has seen (keychain reads/writes, account tokens) so the
 * outbound frame guard can strip them. Values live only in this process's memory.
 */
export class SecretRegistry {
  private readonly values = new Set<string>();

  add(value: string | undefined): void {
    if (value && value.length >= MIN_REDACT_LENGTH) this.values.add(value);
  }

  remove(value: string | undefined): void {
    if (value) this.values.delete(value);
  }

  /** Every remembered value, longest first, so a value never leaves a recognisable prefix behind. */
  list(): string[] {
    return [...this.values].sort((a, b) => b.length - a.length);
  }
}

/** Perplexity session cookies (same names as core/remoteCore.ts FORBIDDEN_SECRET_VALUE_RE). */
const COOKIE_VALUE_RE = /((?:__Secure-)?next-auth\.session-token|(?:__Host-)?next-auth\.csrf-token|pplx\.visitor-id)(\s*=\s*)[^;\s"\\]+/gi;
const BEARER_RE = /(\bBearer\s+)[A-Za-z0-9._~+/=-]{12,}/g;

/**
 * Outbound redaction guard (the desktop twin of core/remoteCore.ts assertNoSessionSecretsOnWire):
 * known secret values and cookie/bearer material are replaced by "[redacted]" before a frame leaves
 * the sidecar. Redacting instead of dropping keeps the UI consistent when, for example, a tool output
 * happens to contain a cookie.
 */
export function createFrameGuard(registry: SecretRegistry, onRedacted: (count: number) => void): (line: string) => string {
  return (line) => {
    let out = line;
    let count = 0;
    for (const value of registry.list()) {
      // Raw (plain log lines), JSON-escaped (a frame) and doubly escaped (JSON text inside a frame string).
      const escaped = JSON.stringify(value).slice(1, -1);
      for (const form of new Set([JSON.stringify(escaped).slice(1, -1), escaped, value])) {
        if (out.includes(form)) {
          out = out.split(form).join('[redacted]');
          count += 1;
        }
      }
    }
    out = out.replace(COOKIE_VALUE_RE, (_m, name: string, eq: string) => {
      count += 1;
      return `${name}${eq}[redacted]`;
    });
    out = out.replace(BEARER_RE, (_m, prefix: string) => {
      count += 1;
      return `${prefix}[redacted]`;
    });
    if (count > 0) onRedacted(count);
    return out;
  };
}

/** 0600 JSON file (mode 0700 directory) used when no shell keychain is reachable. */
class FileSecrets {
  constructor(private readonly file: string) {}

  get(key: string): string | undefined {
    const value = readJsonObject(this.file)[key];
    return typeof value === 'string' ? value : undefined;
  }

  set(key: string, value: string): void {
    const data = readJsonObject(this.file);
    data[key] = value;
    atomicWriteJson(this.file, data, 0o600);
  }

  delete(key: string): void {
    const data = readJsonObject(this.file);
    if (!(key in data)) return;
    delete data[key];
    atomicWriteJson(this.file, data, 0o600);
  }
}

/**
 * Keychain through the Tauri shell (`secrets.*` host requests) whenever a shell is attached, otherwise
 * the 0600 file `<desktopDir>/secrets.json`. `PCD_SECRET_BACKEND=file` forces the file (tests that
 * drive the sidecar over stdio without answering host requests).
 */
export class HostSecretStore implements SecretStore {
  private readonly file: FileSecrets;
  private readonly forceFile: boolean;

  constructor(
    private readonly rpc: RpcServer,
    desktopDir: string,
    private readonly registry: SecretRegistry,
  ) {
    this.file = new FileSecrets(path.join(desktopDir, 'secrets.json'));
    this.forceFile = process.env.PCD_SECRET_BACKEND === 'file';
  }

  backend(): 'keychain' | 'file' {
    return !this.forceFile && this.rpc.hasShell() ? 'keychain' : 'file';
  }

  async get(key: string): Promise<string | undefined> {
    const value = this.backend() === 'keychain' ? ((await this.rpc.host('secrets.get', { key })).value ?? undefined) : this.file.get(key);
    this.registry.add(value);
    return value;
  }

  async set(key: string, value: string): Promise<void> {
    this.registry.add(value);
    if (this.backend() === 'keychain') {
      await this.rpc.host('secrets.set', { key, value });
    } else {
      this.file.set(key, value);
    }
  }

  async delete(key: string): Promise<void> {
    if (this.backend() === 'keychain') {
      await this.rpc.host('secrets.delete', { key });
    } else {
      this.file.delete(key);
    }
  }
}

/** true when the keychain answers a read (used by app.doctor). */
export async function probeKeychain(store: SecretStore): Promise<{ ok: boolean; detail: string }> {
  if (store.backend() === 'file') {
    return { ok: true, detail: 'No desktop shell attached: secrets use a 0600 file in the desktop folder.' };
  }
  try {
    await store.get('pcd.doctor.probe');
    return { ok: true, detail: 'OS keychain reachable through the desktop shell.' };
  } catch (error) {
    return { ok: false, detail: `Keychain not reachable: ${(error as Error).message}` };
  }
}
