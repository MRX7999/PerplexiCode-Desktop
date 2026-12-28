import type { Project } from '@pcd/protocol';
import { create } from 'zustand';
import { rpc } from '@/lib/rpc';

type ProjectPatch = Partial<Pick<Project, 'name' | 'path' | 'instructions' | 'icon' | 'color' | 'pinned' | 'trusted'>>;

interface ProjectsState {
  projects: Project[];
  receive(projects: Project[]): void;
  create(input: { name: string; path?: string; instructions?: string }): Promise<Project>;
  update(id: string, patch: ProjectPatch): Promise<Project>;
  remove(id: string, deleteSessions?: boolean): Promise<void>;
}

function upsert(projects: Project[], project: Project): Project[] {
  const index = projects.findIndex((p) => p.id === project.id);
  if (index < 0) return [...projects, project];
  const next = projects.slice();
  next[index] = project;
  return next;
}

export const useProjects = create<ProjectsState>((set, get) => ({
  projects: [],
  receive: (projects) => set({ projects }),
  async create(input) {
    const project = await rpc.call('projects.create', input);
    set({ projects: upsert(get().projects, project) });
    return project;
  },
  async update(id, patch) {
    const before = get().projects;
    const current = before.find((p) => p.id === id);
    if (current) set({ projects: upsert(before, { ...current, ...patch }) });
    try {
      const project = await rpc.call('projects.update', { id, patch });
      set({ projects: upsert(get().projects, project) });
      return project;
    } catch (error) {
      set({ projects: before });
      throw error;
    }
  },
  async remove(id, deleteSessions) {
    await rpc.call('projects.delete', { id, deleteSessions });
    set({ projects: get().projects.filter((p) => p.id !== id) });
  },
}));

export function folderName(path: string): string {
  const parts = path.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}
