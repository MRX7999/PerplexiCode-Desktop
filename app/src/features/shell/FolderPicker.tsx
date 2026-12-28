import { Check, ChevronDown, Folder, FolderOpen, FolderPlus } from 'lucide-react';
import { useState } from 'react';
import {
  Button,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Field,
  Input,
  usePlatform,
} from '@/components/ui';
import { common } from '@/i18n/common';
import { isTauri, pickFolder } from '@/lib/shell';
import { folderName, useProjects, useUi, type Tab } from '@/stores';
import { startStrings } from './startStrings';

const PATH_EXAMPLE = { darwin: '/Users/me/projects/app', win32: 'C:\\Users\\me\\projects\\app', linux: '/home/me/projects/app' } as const;

const RECENT_KEY = 'pcd.recentFolders.v1';

function readRecent(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function rememberFolder(path: string): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([path, ...readRecent().filter((p) => p !== path)].slice(0, 6)));
  } catch {
    /* not remembered */
  }
}

/** Asks for a folder: native dialog in the app, a path field in a plain browser. */
export function useChooseFolder(): { choose(): Promise<string | null>; dialog: React.ReactNode } {
  const platform = usePlatform();
  const t = startStrings.useT();
  const tc = common.useT();
  const [resolver, setResolver] = useState<((path: string | null) => void) | null>(null);
  const [value, setValue] = useState('');
  const close = (path: string | null) => {
    resolver?.(path);
    setResolver(null);
    setValue('');
  };
  const choose = async (): Promise<string | null> => {
    if (isTauri()) return pickFolder();
    return new Promise((resolve) => setResolver(() => resolve));
  };
  const valid = /^(\/|[A-Za-z]:[\\/]|~\/)/.test(value.trim());
  const dialog = (
    <Dialog
      open={resolver !== null}
      onOpenChange={(open) => !open && close(null)}
      title={t('chooseFolder')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={() => close(null)}>
            {tc('cancel')}
          </Button>
          <Button variant="primary" disabled={!valid} onClick={() => close(value.trim())} data-testid="folder-path-submit">
            {t('useFolder')}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) close(value.trim());
        }}
      >
        <Field label={t('enterPath')} hint={t('enterPathHint')}>
          <Input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={PATH_EXAMPLE[platform]}
            autoComplete="off"
            spellCheck={false}
            data-testid="folder-path-input"
          />
        </Field>
      </form>
    </Dialog>
  );
  return { choose, dialog };
}

/** Folder selector of the cowork / code start screen. */
export function FolderPicker({ tab }: { tab: Tab }) {
  const t = startStrings.useT();
  const projects = useProjects((s) => s.projects);
  const folder = useUi((s) => s.folder[tab]);
  const setFolder = useUi((s) => s.setFolder);
  const { choose, dialog } = useChooseFolder();
  const recent = readRecent().filter((path) => !projects.some((p) => p.path === path));
  const withPath = projects.filter((p) => p.path);
  const current = folder ? (projects.find((p) => p.id === folder.projectId)?.name ?? folderName(folder.cwd)) : undefined;

  const select = (cwd: string) => {
    const project = projects.find((p) => p.path === cwd);
    setFolder(tab, { cwd, projectId: project?.id });
    rememberFolder(cwd);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-testid="folder-picker"
            className="pc-no-drag inline-flex h-8 max-w-[360px] items-center gap-2 rounded-pill border border-glass-border-subtle bg-pill px-3 text-[13px] text-primary hover:bg-pill-hover"
          >
            {folder ? <FolderOpen size={14} className="text-accent" /> : <Folder size={14} className="text-secondary" />}
            <span className="truncate">{current ?? t('chooseFolder')}</span>
            {folder && <span className="hidden truncate text-[12px] text-muted md:inline">{folder.cwd}</span>}
            <ChevronDown size={13} className="shrink-0 text-muted" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-[340px]">
          {withPath.length > 0 && (
            <>
              <DropdownMenuLabel>{t('projects')}</DropdownMenuLabel>
              {withPath.map((project) => (
                <DropdownMenuItem
                  key={project.id}
                  icon={folder?.projectId === project.id ? <Check size={14} /> : <Folder size={14} />}
                  onSelect={() => select(project.path!)}
                >
                  <span className="block truncate">{project.name}</span>
                  <span className="block truncate text-[11.5px] text-muted">{project.path}</span>
                </DropdownMenuItem>
              ))}
            </>
          )}
          {recent.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>{t('recentFolders')}</DropdownMenuLabel>
              {recent.map((path) => (
                <DropdownMenuItem key={path} icon={folder?.cwd === path ? <Check size={14} /> : <Folder size={14} />} onSelect={() => select(path)}>
                  <span className="block truncate">{folderName(path)}</span>
                  <span className="block truncate text-[11.5px] text-muted">{path}</span>
                </DropdownMenuItem>
              ))}
            </>
          )}
          {(withPath.length > 0 || recent.length > 0) && <DropdownMenuSeparator />}
          <DropdownMenuItem
            icon={<FolderPlus size={14} />}
            onSelect={() => {
              void choose().then((path) => path && select(path));
            }}
          >
            {t('chooseFolder')}
          </DropdownMenuItem>
          {folder && <DropdownMenuItem onSelect={() => setFolder(tab, undefined)}>{t('clearFolder')}</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog}
    </>
  );
}
