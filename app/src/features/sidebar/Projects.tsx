import type { Project } from '@pcd/protocol';
import { ChevronRight, Folder, FolderOpen, FolderPlus, MoreHorizontal, NotebookPen, Pencil, ShieldCheck, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  Button,
  Checkbox,
  ConfirmDialog,
  Dialog,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Field,
  IconButton,
  Input,
  Textarea,
  Tooltip,
} from '@/components/ui';
import { common } from '@/i18n/common';
import { isTauri, revealInFolder } from '@/lib/shell';
import { folderName, toast, useProjects, useUi } from '@/stores';
import { useChooseFolder } from '@/features/shell/FolderPicker';
import { sidebarStrings } from './strings';

type ProjectDialog = { kind: 'rename' | 'instructions' | 'delete'; project: Project } | null;

function TextDialog({ project, kind, onClose }: { project: Project; kind: 'rename' | 'instructions'; onClose(): void }) {
  const t = sidebarStrings.useT();
  const tc = common.useT();
  const update = useProjects((s) => s.update);
  const [value, setValue] = useState(kind === 'rename' ? project.name : project.instructions);
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    const next = kind === 'rename' ? value.trim() : value;
    if (kind === 'rename' && !next) return;
    setSaving(true);
    try {
      await update(project.id, kind === 'rename' ? { name: next } : { instructions: next });
      onClose();
    } catch (error) {
      toast.error(error, t('projectFailed'));
      setSaving(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      size={kind === 'rename' ? 'sm' : 'md'}
      title={kind === 'rename' ? t('projectRename') : t('instructionsTitle', { name: project.name })}
      description={kind === 'instructions' ? t('instructionsHint') : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tc('cancel')}
          </Button>
          <Button
            variant="primary"
            loading={saving}
            disabled={kind === 'rename' && !value.trim()}
            onClick={() => void submit()}
            data-testid="project-dialog-submit"
          >
            {tc('save')}
          </Button>
        </>
      }
    >
      {kind === 'rename' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Field label={t('nameLabel')}>
            <Input autoFocus value={value} onChange={(e) => setValue(e.target.value)} maxLength={120} />
          </Field>
        </form>
      ) : (
        <Textarea
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          rows={10}
          placeholder={t('instructionsPlaceholder')}
          aria-label={t('instructionsTitle', { name: project.name })}
          className="font-mono text-[12.5px]"
          data-testid="project-instructions"
        />
      )}
    </Dialog>
  );
}

function DeleteProject({ project, onClose }: { project: Project; onClose(): void }) {
  const t = sidebarStrings.useT();
  const tc = common.useT();
  const [withSessions, setWithSessions] = useState(false);
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('projectDeleteTitle', { name: project.name })}
      description={t('projectDeleteBody')}
      confirmLabel={t('projectDelete')}
      cancelLabel={tc('cancel')}
      destructive
      onConfirm={async () => {
        try {
          await useProjects.getState().remove(project.id, withSessions);
          const ui = useUi.getState();
          if (ui.projectFilter === project.id) ui.setProjectFilter(undefined);
        } catch (error) {
          toast.error(error, t('projectFailed'));
        }
      }}
    >
      <div className="mt-1 text-[13px] text-secondary">
        <Checkbox checked={withSessions} onCheckedChange={setWithSessions} label={t('projectDeleteSessions')} />
      </div>
    </ConfirmDialog>
  );
}

function ProjectRow({ project, active, onSelect, onDialog }: { project: Project; active: boolean; onSelect(): void; onDialog(d: ProjectDialog): void }) {
  const t = sidebarStrings.useT();
  const [open, setOpen] = useState(false);
  const setTrusted = useProjects((s) => s.setTrusted);
  return (
    <div className="group relative mx-1">
      <button
        type="button"
        aria-pressed={active}
        onClick={onSelect}
        data-testid="project-row"
        data-project-id={project.id}
        className={`flex h-8 w-full items-center gap-2 rounded-control pl-2.5 pr-8 text-left text-[13px] transition-colors duration-[var(--pc-duration)] ${active ? 'bg-pill-active text-primary' : 'text-secondary hover:bg-pill hover:text-primary'}`}
      >
        {active ? <FolderOpen size={14} className="shrink-0 text-accent" /> : <Folder size={14} className="shrink-0" />}
        <span className="min-w-0 flex-1 truncate" title={project.path ?? project.name}>
          {project.name}
        </span>
        {project.trusted && (
          <Tooltip content={t('projectTrusted')}>
            <ShieldCheck size={12} className="shrink-0 text-success" aria-label={t('projectTrusted')} />
          </Tooltip>
        )}
      </button>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`${t('moreActions')}: ${project.name}`}
            className={`absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-chip text-muted hover:bg-pill-hover hover:text-primary focus-visible:opacity-100 ${open ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
          >
            <MoreHorizontal size={14} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-[260px]">
          <DropdownMenuItem icon={<Pencil size={14} />} onSelect={() => onDialog({ kind: 'rename', project })}>
            {t('projectRename')}
          </DropdownMenuItem>
          <DropdownMenuItem icon={<NotebookPen size={14} />} onSelect={() => onDialog({ kind: 'instructions', project })}>
            {t('projectInstructions')}
          </DropdownMenuItem>
          {project.path && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuCheckboxItem
                checked={project.trusted}
                onCheckedChange={(checked) => void setTrusted(project.id, checked === true).catch((error: unknown) => toast.error(error, t('projectFailed')))}
              >
                <span className="block">{t('projectTrust')}</span>
                <span className="block text-[11.5px] text-muted">{t('projectTrustHint')}</span>
              </DropdownMenuCheckboxItem>
              {isTauri() && (
                <DropdownMenuItem icon={<FolderOpen size={14} />} onSelect={() => void revealInFolder(project.path!).catch(() => undefined)}>
                  {t('projectReveal')}
                </DropdownMenuItem>
              )}
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem icon={<Trash2 size={14} />} destructive onSelect={() => onDialog({ kind: 'delete', project })}>
            {t('projectDelete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** Projects of the sidebar: selecting one filters the sessions and (cowork/code) sets the start folder. */
export function ProjectsSection() {
  const t = sidebarStrings.useT();
  const projects = useProjects((s) => s.projects);
  const create = useProjects((s) => s.create);
  const projectFilter = useUi((s) => s.projectFilter);
  const setProjectFilter = useUi((s) => s.setProjectFilter);
  const [expanded, setExpanded] = useState(true);
  const [dialog, setDialog] = useState<ProjectDialog>(null);
  const { choose, dialog: folderDialog } = useChooseFolder();
  const sorted = [...projects].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name));

  const select = (project: Project) => {
    const ui = useUi.getState();
    if (ui.projectFilter === project.id) {
      ui.setProjectFilter(undefined);
      return;
    }
    ui.setProjectFilter(project.id);
    if (project.path && ui.tab !== 'chat') ui.setFolder(ui.tab, { cwd: project.path, projectId: project.id });
  };

  const createFromFolder = async () => {
    const path = await choose();
    if (!path) return;
    const existing = projects.find((p) => p.path === path);
    if (existing) {
      toast.info(t('projectExists'));
      setProjectFilter(existing.id);
      return;
    }
    try {
      const project = await create({ name: folderName(path), path });
      toast.success(t('projectCreated', { name: project.name }));
      select(project);
    } catch (error) {
      toast.error(error, t('projectFailed'));
    }
  };

  return (
    <section aria-label={t('projects')} className="shrink-0 pb-1">
      <div className="flex h-7 items-center pl-2 pr-1">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="flex h-6 flex-1 items-center gap-1 rounded-chip px-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted hover:text-secondary"
        >
          <ChevronRight size={12} className={`transition-transform duration-[var(--pc-duration)] ${expanded ? 'rotate-90' : ''}`} />
          {t('projects')}
        </button>
        <IconButton size="xs" label={t('newProject')} icon={<FolderPlus size={14} />} onClick={() => void createFromFolder()} data-testid="new-project" />
      </div>
      {expanded && (
        <div className="max-h-[30vh] overflow-y-auto">
          {sorted.map((project) => (
            <ProjectRow key={project.id} project={project} active={projectFilter === project.id} onSelect={() => select(project)} onDialog={setDialog} />
          ))}
        </div>
      )}
      {dialog && dialog.kind !== 'delete' && <TextDialog project={dialog.project} kind={dialog.kind} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'delete' && <DeleteProject project={dialog.project} onClose={() => setDialog(null)} />}
      {folderDialog}
    </section>
  );
}
