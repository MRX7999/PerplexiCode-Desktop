import { Slot } from '@radix-ui/react-slot';
import { clsx } from 'clsx';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Spinner } from './feedback';
import { Tooltip } from './overlay';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary = opal: only the single main action of a view (Send, Approve). */
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  /** Icon before the label (a lucide icon element). */
  icon?: ReactNode;
  /** Icon after the label. */
  iconEnd?: ReactNode;
  /** Render the child element (e.g. <a>) with button styles. */
  asChild?: boolean;
}

const base =
  'pc-no-drag inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap font-medium transition-[background,color,box-shadow,opacity] duration-[var(--pc-duration)] ease-[var(--pc-ease)] disabled:pointer-events-none disabled:opacity-45';

const variants: Record<ButtonVariant, string> = {
  primary: 'pc-opal',
  secondary: 'bg-pill text-primary hover:bg-pill-hover active:bg-pill-active border border-glass-border-subtle',
  outline: 'bg-transparent text-primary hover:bg-hover border border-glass-border',
  ghost: 'bg-transparent text-secondary hover:bg-pill hover:text-primary',
  danger:
    'bg-danger-soft text-danger hover:bg-[color-mix(in_srgb,var(--pc-danger)_22%,transparent)] border border-[color-mix(in_srgb,var(--pc-danger)_30%,transparent)]',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-7 rounded-chip px-2.5 text-[12.5px]',
  md: 'h-8 rounded-control px-3 text-[13px]',
  lg: 'h-10 rounded-pill px-5 text-[14px]',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading, icon, iconEnd, asChild, className, children, disabled, type, ...rest },
  ref,
) {
  const Component = asChild ? Slot : 'button';
  return (
    <Component
      ref={ref}
      type={asChild ? undefined : (type ?? 'button')}
      className={clsx(base, variants[variant], sizes[size], className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {asChild ? (
        children
      ) : (
        <>
          {loading ? <Spinner size={size === 'lg' ? 16 : 14} /> : icon}
          {children}
          {iconEnd}
        </>
      )}
    </Component>
  );
});

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** Accessible name; also the tooltip text. Required. */
  label: string;
  icon: ReactNode;
  size?: 'xs' | 'sm' | 'md';
  variant?: 'ghost' | 'secondary' | 'primary';
  /** Shortcut shown in the tooltip, e.g. "mod+B". */
  shortcut?: string;
  active?: boolean;
  /** Set false to skip the tooltip (when it would duplicate a visible label). */
  tooltip?: boolean;
  tooltipSide?: 'top' | 'bottom' | 'left' | 'right';
}

const iconSizes = { xs: 'h-6 w-6 rounded-chip', sm: 'h-7 w-7 rounded-chip', md: 'h-8 w-8 rounded-control' };

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, size = 'sm', variant = 'ghost', shortcut, active, tooltip = true, tooltipSide, className, type, ...rest },
  ref,
) {
  const button = (
    <button
      ref={ref}
      type={type ?? 'button'}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      className={clsx(
        base,
        iconSizes[size],
        variant === 'primary' ? 'pc-opal' : variant === 'secondary' ? variants.secondary : 'text-secondary hover:bg-pill hover:text-primary',
        active && 'bg-pill-active text-primary',
        className,
      )}
      {...rest}
    >
      {icon}
    </button>
  );
  if (!tooltip) return button;
  return (
    <Tooltip content={label} shortcut={shortcut} side={tooltipSide}>
      {button}
    </Tooltip>
  );
});
