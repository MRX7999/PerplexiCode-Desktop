import type { TaskStatus, TodoItem } from '@pcd/protocol';
import { clsx } from 'clsx';
import { AlertOctagon, Check, ChevronDown, Hand, ListTodo, RefreshCw, ShieldQuestion } from 'lucide-react';
import { memo, useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger, Tooltip } from '@/components/ui';
import { useUi } from '@/stores';
import { bannerLabel, bannerReason, ruleInfo } from './coreText';
import { strings } from './strings';

const BANNER_ICON = {
  waiting_approval: Hand,
  retrying: RefreshCw,
  verifying: ShieldQuestion,
  needs_attention: AlertOctagon,
} as const;

const BANNER_TONE = {
  waiting_approval: 'var(--pc-warning)',
  retrying: 'var(--pc-info)',
  verifying: 'var(--pc-accent)',
  needs_attention: 'var(--pc-danger)',
} as const;

/** Task state banner (waiting for approval / retrying / verifying / needs attention). */
export const StatusBanner = memo(function StatusBanner({ status }: { status: TaskStatus | undefined }) {
  const t = strings.useT();
  const banner = status?.banner;
  if (!banner) return null;
  const Icon = BANNER_ICON[banner.phase];
  const color = BANNER_TONE[banner.phase];
  return (
    <div
      data-testid="status-banner"
      data-phase={banner.phase}
      role="status"
      className="flex items-start gap-2 rounded-control border px-3 py-2 text-[12.5px]"
      style={{ borderColor: `color-mix(in srgb, ${color} 35%, transparent)`, background: `color-mix(in srgb, ${color} 9%, var(--pc-matte-card))` }}
    >
      <Icon size={14} className={clsx('mt-[2px] shrink-0', banner.phase === 'retrying' && 'pc-spin')} style={{ color }} />
      <div className="min-w-0 flex-1">
        <div className="font-medium text-primary">{bannerLabel(banner, t)}</div>
        {banner.reason && <div className="break-words text-secondary">{bannerReason(banner.reason, t)}</div>}
        {banner.rule && <RuleChip rule={banner.rule} />}
      </div>
    </div>
  );
});

function RuleChip({ rule }: { rule: string }) {
  const t = strings.useT();
  const openSettings = useUi((s) => s.openSettings);
  const info = ruleInfo(rule, t);
  const chip = 'mt-1 inline-block max-w-full break-words rounded-chip bg-pill px-1.5 py-0.5 text-left text-[11px] text-secondary';
  return (
    <Tooltip content={t('ruleTechnical', { rule })}>
      {info.settings ? (
        <button
          type="button"
          data-testid="banner-rule"
          className={clsx(chip, 'hover:text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent')}
          onClick={() => openSettings(info.settings)}
        >
          {info.label}
          <span className="sr-only">. {t('ruleOpenSettings')}</span>
        </button>
      ) : (
        <span data-testid="banner-rule" className={chip}>
          {info.label}
        </span>
      )}
    </Tooltip>
  );
}

export function todoProgress(todos: TodoItem[]): { done: number; total: number; current?: TodoItem } {
  const done = todos.filter((todo) => todo.status === 'completed').length;
  const current = todos.find((todo) => todo.status === 'in_progress') ?? todos.find((todo) => todo.status === 'pending');
  return { done, total: todos.length, current };
}

export function TodoList({ todos }: { todos: TodoItem[] }) {
  const t = strings.useT();
  return (
    <ul className="flex flex-col gap-1.5 text-[13px]" aria-label={t('todoTitle')}>
      {todos.map((todo, i) => (
        <li key={i} className={clsx('flex items-start gap-2', todo.status === 'completed' ? 'text-muted line-through' : 'text-primary')}>
          <span
            aria-label={t(`todo_${todo.status}`)}
            className={clsx(
              'mt-[3px] inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border',
              todo.status === 'completed'
                ? 'border-success bg-success-soft text-success'
                : todo.status === 'in_progress'
                  ? 'border-accent'
                  : 'border-glass-border',
            )}
          >
            {todo.status === 'completed' && <Check size={9} />}
            {todo.status === 'in_progress' && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}
          </span>
          <span className="min-w-0 break-words">{todo.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** Sticky progress pill of the todo list; opens the whole list. */
export const TodoProgress = memo(function TodoProgress({ todos }: { todos: TodoItem[] }) {
  const t = strings.useT();
  const [open, setOpen] = useState(false);
  if (todos.length === 0) return null;
  const { done, total, current } = todoProgress(todos);
  const ratio = total ? done / total : 0;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid="todo-progress"
          className="pc-glass flex h-8 max-w-[min(520px,100%)] items-center gap-2 rounded-pill px-3 text-[12.5px] text-primary shadow-[var(--pc-shadow-sm)]"
        >
          <ListTodo size={14} className="shrink-0 text-accent" aria-hidden="true" />
          <span className="shrink-0 font-medium tabular-nums">
            {done}/{total}
          </span>
          <span className="relative h-1 w-14 shrink-0 overflow-hidden rounded-full bg-pill-active" aria-hidden>
            <span className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${ratio * 100}%` }} />
          </span>
          {current && <span className="min-w-0 truncate text-secondary">{current.text}</span>}
          {/* The accessible name starts with the visible text (WCAG 2.5.3), then the context. */}
          <span className="sr-only">{t('todoProgress', { done, total })}</span>
          <ChevronDown size={13} className="shrink-0 text-muted" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="center" className="w-[min(420px,90vw)] p-3">
        <div className="mb-2 text-[12px] font-medium text-secondary">{t('todoTitle')}</div>
        <div className="max-h-[50vh] overflow-auto">
          <TodoList todos={todos} />
        </div>
      </PopoverContent>
    </Popover>
  );
});
