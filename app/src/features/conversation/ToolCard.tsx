import type { ToolInfo, UiMessage } from '@pcd/protocol';
import { clsx } from 'clsx';
import {
  AlertTriangle,
  ArrowRightLeft,
  Ban,
  Check,
  ChevronRight,
  CircleDashed,
  Code2,
  ExternalLink,
  FilePen,
  FilePlus2,
  FileSearch,
  FileText,
  FolderTree,
  Globe,
  ListTodo,
  Plug,
  Puzzle,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import { memo, useMemo, type ReactNode } from 'react';
import { Badge, IconButton, Spinner, Tooltip } from '@/components/ui';
import { workbenchActions } from '@/features/workbench/store';
import { safeExternalUrl } from '@/lib/markdown';
import { openExternal } from '@/lib/shell';
import { useScope } from './context';
import { DiffView, numberDiff } from './DiffView';
import { toolTitle } from './coreText';
import { strings } from './strings';
import { useExpanded } from './uiState';

export type ToolFamily = 'read' | 'search' | 'edit' | 'web' | 'mcp' | 'mode' | 'subtask' | 'todo' | 'skill' | 'other';

const FAMILY: Record<string, ToolFamily> = {
  read_file: 'read',
  lsp: 'read',
  list_files: 'search',
  search_files: 'search',
  glob_files: 'search',
  list_code_definition_names: 'search',
  codebase_search: 'search',
  write_to_file: 'edit',
  apply_diff: 'edit',
  insert_content: 'edit',
  search_and_replace: 'edit',
  edit_file: 'edit',
  web_fetch: 'web',
  web_search: 'web',
  use_mcp_tool: 'mcp',
  access_mcp_resource: 'mcp',
  list_mcp_resources: 'mcp',
  switch_mode: 'mode',
  new_task: 'subtask',
  update_todo_list: 'todo',
  find_skill: 'skill',
  install_skill: 'skill',
  use_skill: 'skill',
};

export function toolFamily(name: string): ToolFamily {
  return FAMILY[name] ?? (name.startsWith('mcp') ? 'mcp' : 'other');
}

function familyIcon(family: ToolFamily, tool: ToolInfo): LucideIcon {
  switch (family) {
    case 'read':
      return tool.name === 'lsp' ? Code2 : FileText;
    case 'search':
      return tool.name === 'list_files' ? FolderTree : FileSearch;
    case 'edit':
      return tool.isNewFile ? FilePlus2 : FilePen;
    case 'web':
      return Globe;
    case 'mcp':
      return Plug;
    case 'mode':
      return ArrowRightLeft;
    case 'subtask':
      return Sparkles;
    case 'todo':
      return ListTodo;
    case 'skill':
      return Puzzle;
    default:
      return Wrench;
  }
}

export type CardStatus = NonNullable<UiMessage['status']>;

/** Effective state of a tool card: blocked tools come as rejected, pending asks as pending. */
export function cardStatus(message: UiMessage): CardStatus {
  if (message.status) return message.status;
  if (message.ask && !message.ask.resolved) return 'pending';
  if (message.ask?.response === 'no') return 'rejected';
  return 'done';
}

export function StatusChip({ status, autoApproved }: { status: CardStatus; autoApproved?: boolean }) {
  const t = strings.useT();
  switch (status) {
    case 'pending':
      return (
        <Badge tone="warning" icon={<CircleDashed size={11} />}>
          {t('statusPending')}
        </Badge>
      );
    case 'running':
      return (
        <Badge tone="info" icon={<Spinner size={11} label={t('statusRunning')} />}>
          {t('statusRunning')}
        </Badge>
      );
    case 'approved':
      return (
        <Badge tone="accent" icon={autoApproved ? <ShieldCheck size={11} /> : <Check size={11} />}>
          {autoApproved ? t('statusAutoApproved') : t('statusApproved')}
        </Badge>
      );
    case 'rejected':
      return (
        <Badge tone="danger" icon={<Ban size={11} />}>
          {t('statusRejected')}
        </Badge>
      );
    case 'error':
      return (
        <Badge tone="danger" icon={<X size={11} />}>
          {t('statusError')}
        </Badge>
      );
    case 'done':
      return autoApproved ? (
        <Tooltip content={t('statusAutoApprovedHint')}>
          <span className="inline-flex text-muted" aria-label={t('statusAutoApproved')}>
            <ShieldCheck size={13} />
          </span>
        </Tooltip>
      ) : null;
  }
}

/** Splits the MCP card content "<args json>\n\n<result>" produced by the core. */
export function splitMcpContent(content: string | undefined): { args?: string; result?: string } {
  if (!content) return {};
  const trimmed = content.trimStart();
  if (!trimmed.startsWith('{')) return { result: content };
  const end = content.indexOf('\n}\n\n');
  if (end >= 0) return { args: content.slice(0, end + 2), result: content.slice(end + 4) };
  if (content.trimEnd().endsWith('}')) return { args: content };
  return { result: content };
}

function Pre({ children, label }: { children: string; label?: string }) {
  return (
    <div className="flex flex-col gap-1">
      {label && <div className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</div>}
      <pre className="max-h-[320px] overflow-auto whitespace-pre-wrap break-words rounded-chip bg-code px-2.5 py-2 font-mono text-[12px] leading-[1.55] text-primary">
        {children}
      </pre>
    </div>
  );
}

function TodoContent({ content }: { content: string }) {
  const t = strings.useT();
  const lines = content
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return (
    <ul className="flex flex-col gap-1 text-[13px]" aria-label={t('todoTitle')}>
      {lines.map((line, i) => {
        const match = /^[-*]?\s*\[( |x|X|-|~)\]\s*(.*)$/.exec(line);
        const mark = match?.[1] ?? ' ';
        const text = match?.[2] ?? line;
        const done = mark === 'x' || mark === 'X';
        const active = mark === '-' || mark === '~';
        return (
          <li key={i} className={clsx('flex items-start gap-2', done ? 'text-muted line-through' : 'text-primary')}>
            <span
              className={clsx(
                'mt-[3px] inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[4px] border',
                done ? 'border-success bg-success-soft text-success' : active ? 'border-accent' : 'border-glass-border',
              )}
              aria-hidden
            >
              {done && <Check size={10} />}
              {active && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}
            </span>
            <span className="min-w-0 break-words">{text}</span>
          </li>
        );
      })}
    </ul>
  );
}

function ToolBody({ message, family }: { message: UiMessage; family: ToolFamily }) {
  const t = strings.useT();
  const tool = message.tool!;
  const diff = useMemo(() => (tool.diff ? numberDiff(tool.diff) : undefined), [tool.diff]);
  const parts: ReactNode[] = [];
  if (family === 'mode' && tool.reason)
    parts.push(
      <p key="reason" className="text-[13px] text-secondary">
        {tool.reason}
      </p>,
    );
  if (family === 'mcp') {
    const { args, result } = splitMcpContent(tool.content);
    if (tool.url && tool.name === 'access_mcp_resource')
      parts.push(
        <Pre key="uri" label={t('mcpResource')}>
          {tool.url}
        </Pre>,
      );
    if (args)
      parts.push(
        <Pre key="args" label={t('mcpArguments')}>
          {args}
        </Pre>,
      );
    if (result)
      parts.push(
        <Pre key="result" label={t('mcpResult')}>
          {result}
        </Pre>,
      );
  } else if (family === 'todo' && tool.content) {
    parts.push(<TodoContent key="todo" content={tool.content} />);
  } else if (diff) {
    parts.push(<DiffView key="diff" numbered={diff} label={tool.path} />);
  } else if (tool.content) {
    parts.push(<Pre key="content">{tool.content}</Pre>);
  }
  if (tool.regex)
    parts.unshift(
      <div key="regex" className="font-mono text-[12px] text-secondary">
        /{tool.regex}/
      </div>,
    );
  if (parts.length === 0) return null;
  return <div className="flex flex-col gap-2 border-t border-matte px-3 py-2.5">{parts}</div>;
}

function hasBody(tool: ToolInfo, family: ToolFamily): boolean {
  return Boolean(tool.diff?.length || tool.content || tool.regex || (family === 'mode' && tool.reason) || (family === 'mcp' && tool.url));
}

export const ToolCard = memo(function ToolCard({ message, children }: { message: UiMessage; children?: ReactNode }) {
  const t = strings.useT();
  const { cwd } = useScope();
  const tool = message.tool ?? { name: 'tool', title: message.text ?? '' };
  const family = toolFamily(tool.name);
  const status = cardStatus(message);
  const Icon = familyIcon(family, tool);
  const expandable = hasBody(tool, family);
  const smallDiff = (tool.diff?.length ?? 0) > 0 && (tool.diff?.length ?? 0) <= 60;
  const [open, toggle] = useExpanded(message.id, status === 'pending' || status === 'error' || (family === 'edit' && smallDiff) || family === 'todo');
  const blocked = status === 'rejected' && /^Blocked:/i.test(tool.title);
  const headerId = `tool-${message.id}`;

  const openTarget = () => {
    const url = safeExternalUrl(tool.url);
    if (family === 'web' && url) void openExternal(url);
    else if (family === 'edit' && tool.diff) workbenchActions.openDiff({ path: tool.path, diff: tool.diff, title: toolTitle(tool, t) });
    else if (tool.path) workbenchActions.openFile(tool.path, { root: cwd });
  };
  const canOpen = (family === 'web' && Boolean(safeExternalUrl(tool.url))) || Boolean(tool.path && family !== 'mcp');

  return (
    <section
      data-testid="tool-card"
      data-tool={tool.name}
      data-status={status}
      aria-labelledby={headerId}
      className={clsx(
        'overflow-hidden rounded-card border bg-card',
        status === 'pending'
          ? 'border-[color-mix(in_srgb,var(--pc-warning)_45%,transparent)]'
          : status === 'error' || blocked
            ? 'border-[color-mix(in_srgb,var(--pc-danger)_35%,transparent)]'
            : 'border-matte',
      )}
    >
      <div className="flex min-h-9 items-center gap-2 px-2.5 py-1.5">
        <button
          type="button"
          onClick={expandable ? toggle : undefined}
          aria-expanded={expandable ? open : undefined}
          disabled={!expandable}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-chip text-left disabled:cursor-default"
        >
          {expandable ? (
            <ChevronRight size={13} className={clsx('shrink-0 text-muted transition-transform', open && 'rotate-90')} />
          ) : (
            <span className="w-[13px] shrink-0" />
          )}
          <Icon size={14} className={clsx('shrink-0', status === 'error' || blocked ? 'text-danger' : 'text-secondary')} />
          <span id={headerId} className="min-w-0 truncate text-[13px] text-primary" title={tool.title}>
            {toolTitle(tool, t)}
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-1.5">
          {family === 'mcp' && tool.server && <Badge tone="neutral">{tool.server}</Badge>}
          {family === 'mode' && tool.mode && <Badge tone="accent">{tool.mode}</Badge>}
          {tool.isNewFile && <Badge tone="success">{t('newFile')}</Badge>}
          {(tool.added !== undefined || tool.removed !== undefined) && (tool.added || tool.removed) ? (
            <span className="font-mono text-[11.5px]" aria-label={t('diffLabel', { added: tool.added ?? 0, removed: tool.removed ?? 0 })}>
              <span className="text-[var(--pc-diff-add-fg)]">+{tool.added ?? 0}</span>{' '}
              <span className="text-[var(--pc-diff-del-fg)]">−{tool.removed ?? 0}</span>
            </span>
          ) : null}
          {tool.outsideWorkspace && (
            <Badge tone="warning" icon={<AlertTriangle size={11} />}>
              {t('outsideWorkspace')}
            </Badge>
          )}
          <StatusChip status={status} autoApproved={message.ask?.autoApproved} />
          {canOpen && (
            <IconButton
              size="xs"
              label={family === 'web' ? t('openLink') : family === 'edit' && tool.diff ? t('openDiff') : t('openFile')}
              icon={<ExternalLink size={12} />}
              onClick={openTarget}
            />
          )}
        </div>
      </div>
      {family === 'web' && tool.url && !open && <div className="truncate px-3 pb-2 pl-[52px] font-mono text-[11.5px] text-muted">{tool.url}</div>}
      {open && expandable && <ToolBody message={message} family={family} />}
      {children && <div className="border-t border-matte px-3 py-2">{children}</div>}
    </section>
  );
});
