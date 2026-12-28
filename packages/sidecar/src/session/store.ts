import * as fs from 'node:fs';
import * as path from 'node:path';
import type { PersistedTask } from '@core/agent/types';
import type { SessionSummary } from '@pcd/protocol';
import { atomicWriteJson, readJson } from '../stores/files';

/** Summary as stored on disk (`live` is a runtime flag). */
export type StoredSummary = Omit<SessionSummary, 'live'>;

/** <desktopDir>/sessions/<id>.json: everything needed to show and resume a session. */
export interface SessionFile {
  version: 1;
  summary: StoredSummary;
  /** true when the session runs on the remote core (its cwd is a path on the remote machine). */
  remote?: boolean;
  /** Subagent the root task runs as. */
  agent?: string;
  /** Allow rules the user remembered for this session only. */
  extraAllow: string[];
  root?: PersistedTask;
  subtasks: PersistedTask[];
  /** Parent 'subtask' card message id -> child task id. */
  subtaskLinks: Record<string, string>;
  /** true once the title was set explicitly or the automatic title was attempted. */
  titled?: boolean;
}

const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

export function isSessionId(id: unknown): id is string {
  return typeof id === 'string' && ID_RE.test(id);
}

/**
 * Session files plus index.json (all summaries) so sessions.list never parses transcripts.
 * Writes are atomic; a missing or broken index is rebuilt from the session files.
 */
export class SessionStore {
  readonly dir: string;
  private readonly indexFile: string;
  private index = new Map<string, StoredSummary>();

  constructor(desktopDir: string) {
    this.dir = path.join(desktopDir, 'sessions');
    this.indexFile = path.join(this.dir, 'index.json');
    this.loadIndex();
  }

  private loadIndex(): void {
    const raw = readJson<unknown>(this.indexFile);
    if (Array.isArray(raw)) {
      for (const entry of raw as StoredSummary[]) {
        if (entry && isSessionId(entry.id)) this.index.set(entry.id, entry);
      }
      return;
    }
    if (!fs.existsSync(this.dir)) return;
    for (const name of fs.readdirSync(this.dir)) {
      const id = name.endsWith('.json') ? name.slice(0, -5) : '';
      if (!isSessionId(id)) continue;
      const file = this.read(id);
      if (file) this.index.set(id, file.summary);
    }
    if (this.index.size > 0) this.writeIndex();
  }

  private file(id: string): string {
    return path.join(this.dir, `${id}.json`);
  }

  summaries(): StoredSummary[] {
    return [...this.index.values()];
  }

  summary(id: string): StoredSummary | undefined {
    return this.index.get(id);
  }

  read(id: string): SessionFile | undefined {
    if (!isSessionId(id)) return undefined;
    const raw = readJson<SessionFile>(this.file(id));
    if (!raw || raw.version !== 1 || !raw.summary || raw.summary.id !== id) return undefined;
    return { ...raw, extraAllow: Array.isArray(raw.extraAllow) ? raw.extraAllow : [], subtasks: raw.subtasks || [], subtaskLinks: raw.subtaskLinks || {} };
  }

  write(file: SessionFile): void {
    atomicWriteJson(this.file(file.summary.id), file, 0o600);
    this.index.set(file.summary.id, file.summary);
    this.writeIndex();
  }

  delete(id: string): void {
    fs.rmSync(this.file(id), { force: true });
    this.index.delete(id);
    this.writeIndex();
  }

  private writeIndex(): void {
    atomicWriteJson(this.indexFile, [...this.index.values()], 0o600);
  }
}
