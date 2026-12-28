import { clsx } from 'clsx';
import { Loader2 } from 'lucide-react';
import type { HTMLAttributes, ReactNode } from 'react';
import { common } from '@/i18n/common';

export function Spinner({ size = 14, className, label }: { size?: number; className?: string; label?: string }) {
  const t = common.useT();
  return <Loader2 size={size} className={clsx('pc-spin shrink-0', className)} role="status" aria-label={label ?? t('loading')} />;
}

export function Skeleton({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden className={clsx('pc-skeleton rounded-chip', className)} {...rest} />;
}

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-pill text-secondary border-glass-border-subtle',
  accent: 'bg-accent-soft text-accent border-transparent',
  success: 'bg-success-soft text-success border-transparent',
  warning: 'bg-warning-soft text-warning border-transparent',
  danger: 'bg-danger-soft text-danger border-transparent',
  info: 'bg-[color-mix(in_srgb,var(--pc-info)_14%,transparent)] text-info border-transparent',
};

export function Badge({ tone = 'neutral', icon, className, children }: { tone?: BadgeTone; icon?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <span
      className={clsx(
        'inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-pill border px-2 text-[11px] font-medium leading-none',
        tones[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

/** Small status dot (running, error, ...). `pulse` animates unless reduced motion is on. */
export function StatusDot({ tone = 'neutral', pulse, className, label }: { tone?: BadgeTone; pulse?: boolean; className?: string; label?: string }) {
  const color = {
    neutral: 'bg-[var(--pc-text-muted)]',
    accent: 'bg-accent',
    success: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-danger',
    info: 'bg-info',
  }[tone];
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      className={clsx('inline-block h-2 w-2 shrink-0 rounded-full', color, pulse && 'pc-pulse', className)}
    />
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx('flex flex-col items-center justify-center gap-2 px-6 py-10 text-center', className)}>
      {icon && <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-card bg-pill text-secondary">{icon}</div>}
      <p className="text-[14px] font-medium text-primary">{title}</p>
      {description && <p className="max-w-sm text-[13px] text-secondary">{description}</p>}
      {action && <div className="mt-2 flex items-center gap-2">{action}</div>}
    </div>
  );
}

/** Inline notice row (warnings, errors, hints) on matte content. */
export function Notice({
  tone = 'info',
  icon,
  title,
  children,
  action,
  className,
}: {
  tone?: BadgeTone;
  icon?: ReactNode;
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const border = {
    neutral: 'border-matte',
    accent: 'border-[color-mix(in_srgb,var(--pc-accent)_35%,transparent)]',
    success: 'border-[color-mix(in_srgb,var(--pc-success)_35%,transparent)]',
    warning: 'border-[color-mix(in_srgb,var(--pc-warning)_35%,transparent)]',
    danger: 'border-[color-mix(in_srgb,var(--pc-danger)_35%,transparent)]',
    info: 'border-[color-mix(in_srgb,var(--pc-info)_35%,transparent)]',
  }[tone];
  const text = { neutral: 'text-secondary', accent: 'text-accent', success: 'text-success', warning: 'text-warning', danger: 'text-danger', info: 'text-info' }[
    tone
  ];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={clsx('flex items-start gap-2.5 rounded-control border bg-card px-3 py-2.5 text-[13px]', border, className)}
    >
      {icon && <span className={clsx('mt-0.5 shrink-0', text)}>{icon}</span>}
      <div className="min-w-0 flex-1">
        {title && <p className="font-medium text-primary">{title}</p>}
        {children && <div className="text-secondary">{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
