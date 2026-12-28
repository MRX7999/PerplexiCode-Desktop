import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Project } from '@pcd/protocol';
import { RpcFailure } from '../rpc/server';
import { atomicWriteJson, readJson } from './files';

type ProjectPatch = Partial<Pick<Project, 'name' | 'path' | 'instructions' | 'icon' | 'color' | 'pinned'>>;

const MAX_INSTRUCTIONS = 20_000;

function cleanName(name: unknown): string {
  const value = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  if (!value) throw new RpcFailure('bad_request', 'A project needs a name.');
  return value;
}

/** Absolute, existing directory, resolved through symlinks. */
function cleanPath(input: unknown): string {
  if (typeof input !== 'string' || !path.isAbsolute(input)) {
    throw new RpcFailure('bad_request', 'The project folder must be an absolute path.');
  }
  let real: string;
  try {
    real = fs.realpathSync(input);
  } catch {
    throw new RpcFailure('not_found', `Folder not found: ${input}`);
  }
  if (!fs.statSync(real).isDirectory()) throw new RpcFailure('bad_request', `Not a folder: ${input}`);
  return real;
}

function optionalString(value: unknown, max: number): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;
}

/**
 * Projects (<desktopDir>/projects.json): a folder plus custom instructions shared by its sessions.
 * `trusted` is not stored: it is read live from folder trust (trust.set, <dataDir>/trusted.json).
 */
export class ProjectStore {
  private projects: Project[];
  private readonly listeners = new Set<(projects: Project[]) => void>();

  constructor(
    private readonly file: string,
    private readonly isTrusted: (folder: string) => boolean,
  ) {
    const raw = readJson<unknown>(file) ?? [];
    this.projects = Array.isArray(raw) ? (raw.filter((entry) => entry && typeof entry === 'object' && typeof entry.id === 'string') as Project[]) : [];
  }

  private view(project: Project): Project {
    return { ...structuredClone(project), trusted: project.path ? this.isTrusted(project.path) : false };
  }

  list(): Project[] {
    return this.projects.map((project) => this.view(project)).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  }

  get(id: string | undefined): Project | undefined {
    const found = id ? this.projects.find((project) => project.id === id) : undefined;
    return found ? this.view(found) : undefined;
  }

  require(id: string): Project {
    const found = this.get(id);
    if (!found) throw new RpcFailure('not_found', `Project ${id} not found.`);
    return found;
  }

  paths(): string[] {
    return this.projects.map((project) => project.path).filter((entry): entry is string => Boolean(entry));
  }

  onDidChange(listener: (projects: Project[]) => void): void {
    this.listeners.add(listener);
  }

  create(params: { name: string; path?: string; instructions?: string; icon?: string; color?: string }): Project {
    const now = Date.now();
    const project: Project = {
      id: randomUUID(),
      name: cleanName(params.name),
      path: params.path ? cleanPath(params.path) : undefined,
      instructions: typeof params.instructions === 'string' ? params.instructions.slice(0, MAX_INSTRUCTIONS) : '',
      icon: optionalString(params.icon, 16),
      color: optionalString(params.color, 32),
      pinned: false,
      trusted: false,
      createdAt: now,
      updatedAt: now,
    };
    this.projects.push(project);
    this.save();
    return this.view(project);
  }

  update(id: string, patch: ProjectPatch): Project {
    const project = this.projects.find((entry) => entry.id === id);
    if (!project) throw new RpcFailure('not_found', `Project ${id} not found.`);
    if (patch.name !== undefined) project.name = cleanName(patch.name);
    if (patch.path !== undefined) project.path = patch.path ? cleanPath(patch.path) : undefined;
    if (typeof patch.instructions === 'string') project.instructions = patch.instructions.slice(0, MAX_INSTRUCTIONS);
    if (patch.icon !== undefined) project.icon = optionalString(patch.icon, 16);
    if (patch.color !== undefined) project.color = optionalString(patch.color, 32);
    if (typeof patch.pinned === 'boolean') project.pinned = patch.pinned;
    project.updatedAt = Date.now();
    this.save();
    return this.view(project);
  }

  delete(id: string): void {
    const before = this.projects.length;
    this.projects = this.projects.filter((project) => project.id !== id);
    if (this.projects.length === before) throw new RpcFailure('not_found', `Project ${id} not found.`);
    this.save();
  }

  private save(): void {
    atomicWriteJson(this.file, this.projects, 0o600);
    const copy = this.list();
    for (const listener of this.listeners) listener(copy);
  }
}
