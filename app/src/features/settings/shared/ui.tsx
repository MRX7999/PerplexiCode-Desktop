import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, Plus, RotateCcw, X, AlertTriangle } from 'lucide-react';
import { common } from '../../../i18n/common';
import type { ToastItem } from '../types';

export function SectionHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-[220px] flex-1">
        <h2 className="text-lg font-semibold tracking-tight text-[var(--pc-text-primary)]">{title}</h2>
        {description && <p className="mt-1 text-sm text-[var(--pc-text-secondary)]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionCard({
  title,
  description,
  badge,
  actions,
  children,
  className = '',
}: {
  title?: string;
  description?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`pc-matte mb-4 overflow-hidden ${className}`}
      style={{ borderRadius: 'var(--pc-radius-card)' }}
    >
      {(title || description || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-[var(--pc-matte-border)] bg-[var(--pc-matte-header)] px-4 py-3">
          <div className="min-w-[200px] flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {title && <h3 className="text-sm font-semibold text-[var(--pc-text-primary)]">{title}</h3>}
              {badge}
            </div>
            {description && <p className="mt-0.5 text-xs text-[var(--pc-text-secondary)]">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className="divide-y divide-[var(--pc-matte-border)] px-4">{children}</div>
    </section>
  );
}

export function SettingRow({
  label,
  description,
  htmlFor,
  control,
  vertical = false,
  error,
}: {
  label: string;
  description?: string;
  htmlFor?: string;
  control: React.ReactNode;
  vertical?: boolean;
  error?: string;
}) {
  return (
    <div className={`py-3.5 ${vertical ? 'flex flex-col gap-2.5' : 'flex flex-wrap items-center justify-between gap-3'}`}>
      <div className={vertical ? 'min-w-0' : 'min-w-[200px] flex-1'}>
        {htmlFor ? (
          <label htmlFor={htmlFor} className="block text-sm font-medium text-[var(--pc-text-primary)]">
            {label}
          </label>
        ) : (
          <div className="text-sm font-medium text-[var(--pc-text-primary)]">{label}</div>
        )}
        {description && <p className="mt-0.5 text-xs leading-relaxed text-[var(--pc-text-secondary)]">{description}</p>}
        {error && (
          <p role="alert" className="mt-1 flex items-center gap-1 text-xs text-[var(--pc-danger)]">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </p>
        )}
      </div>
      <div className={vertical ? 'w-full' : 'shrink-0'}>{control}</div>
    </div>
  );
}

export function ToggleSwitch({
  id,
  checked,
  onChange,
  disabled = false,
  ariaLabel,
}: {
  id?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pc-focus)] disabled:cursor-not-allowed disabled:opacity-50 ${
        checked
          ? 'border-transparent bg-[var(--pc-accent)]'
          : 'border-[var(--pc-glass-border)] bg-[var(--pc-glass-pill)]'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export function ActionButton({
  children,
  onClick,
  variant = 'secondary',
  size = 'sm',
  disabled = false,
  type = 'button',
  title,
  ariaLabel,
  className = '',
  'data-testid': dataTestId,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'xs' | 'sm' | 'md';
  disabled?: boolean;
  type?: 'button' | 'submit';
  title?: string;
  ariaLabel?: string;
  className?: string;
  'data-testid'?: string;
}) {
  const sizeCls =
    size === 'xs'
      ? 'h-7 px-2.5 text-xs gap-1'
      : size === 'md'
        ? 'h-9 px-4 text-sm gap-2'
        : 'h-8 px-3 text-xs gap-1.5';

  const variantCls =
    variant === 'primary'
      ? 'pc-opal font-semibold border border-transparent'
      : variant === 'danger'
        ? 'bg-[var(--pc-danger-soft)] text-[var(--pc-danger)] border border-[var(--pc-danger)]/30 hover:bg-[var(--pc-danger)]/20'
        : variant === 'ghost'
          ? 'bg-transparent text-[var(--pc-text-secondary)] hover:bg-[var(--pc-glass-pill-hover)] hover:text-[var(--pc-text-primary)] border border-transparent'
          : 'bg-[var(--pc-glass-pill)] text-[var(--pc-text-primary)] border border-[var(--pc-glass-border-subtle)] hover:bg-[var(--pc-glass-pill-hover)]';

  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      title={title}
      aria-label={ariaLabel}
      data-testid={dataTestId}
      className={`inline-flex cursor-pointer items-center justify-center rounded-[var(--pc-radius-control)] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pc-focus)] disabled:cursor-not-allowed disabled:opacity-50 ${sizeCls} ${variantCls} ${className}`}
    >
      {children}
    </button>
  );
}

export function StatusBadge({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';
  children: React.ReactNode;
}) {
  const cls =
    tone === 'accent'
      ? 'bg-[var(--pc-accent-soft)] text-[var(--pc-accent)]'
      : tone === 'success'
        ? 'bg-[var(--pc-success-soft)] text-[var(--pc-success)]'
        : tone === 'warning'
          ? 'bg-[var(--pc-warning-soft)] text-[var(--pc-warning)]'
          : tone === 'danger'
            ? 'bg-[var(--pc-danger-soft)] text-[var(--pc-danger)]'
            : tone === 'info'
              ? 'bg-[var(--pc-accent-soft)] text-[var(--pc-info)]'
              : 'bg-[var(--pc-glass-pill)] text-[var(--pc-text-secondary)]';
  return (
    <span className={`inline-flex items-center gap-1 rounded-[var(--pc-radius-chip)] px-2 py-0.5 text-[11px] font-medium ${cls}`}>
      {children}
    </span>
  );
}

export function SelectInput({
  id,
  value,
  options,
  onChange,
  disabled = false,
  ariaLabel,
  className = '',
}: {
  id?: string;
  value: string;
  options: Array<{ value: string; label: string; disabled?: boolean }>;
  onChange: (value: string) => void;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <select
      id={id}
      value={value}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.value)}
      className={`h-8 rounded-[var(--pc-radius-control)] border border-[var(--pc-glass-border-subtle)] bg-[var(--pc-matte-code)] px-2.5 text-xs text-[var(--pc-text-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--pc-focus)] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value} disabled={opt.disabled}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

export function NumberInput({
  id,
  value,
  min,
  max,
  step = 1,
  onCommit,
  disabled = false,
  ariaLabel,
}: {
  id?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onCommit: (next: number) => void;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const [draft, setDraft] = useState(String(value));
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setDraft(String(value));
    setInvalid(false);
  }, [value]);

  const commit = () => {
    const parsed = Number(draft);
    if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (parsed !== value) {
      onCommit(parsed);
    }
  };

  return (
    <div className="flex flex-col items-end">
      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={invalid}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Number(e.target.value);
          setInvalid(!Number.isFinite(n) || n < min || n > max);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit();
            (e.target as HTMLInputElement).blur();
          }
        }}
        className={`h-8 w-28 rounded-[var(--pc-radius-control)] border bg-[var(--pc-matte-code)] px-2.5 text-right font-mono text-xs text-[var(--pc-text-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--pc-focus)] disabled:opacity-50 ${
          invalid ? 'border-[var(--pc-danger)]' : 'border-[var(--pc-glass-border-subtle)]'
        }`}
      />
      {invalid && (
        <span className="mt-0.5 text-[10px] text-[var(--pc-danger)]">
          {min}–{max}
        </span>
      )}
    </div>
  );
}

export function TextInput({
  id,
  value,
  onChange,
  onBlur,
  onKeyDown,
  placeholder,
  type = 'text',
  disabled = false,
  autoComplete,
  ariaLabel,
  invalid = false,
  className = '',
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  placeholder?: string;
  type?: 'text' | 'password' | 'url' | 'search';
  disabled?: boolean;
  autoComplete?: string;
  ariaLabel?: string;
  invalid?: boolean;
  className?: string;
}) {
  return (
    <input
      id={id}
      type={type}
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      autoComplete={autoComplete}
      aria-label={ariaLabel}
      aria-invalid={invalid}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      className={`h-8 w-full rounded-[var(--pc-radius-control)] border bg-[var(--pc-matte-code)] px-3 text-xs text-[var(--pc-text-primary)] placeholder:text-[var(--pc-text-muted)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--pc-focus)] disabled:cursor-not-allowed disabled:opacity-50 ${
        invalid ? 'border-[var(--pc-danger)]' : 'border-[var(--pc-glass-border-subtle)]'
      } ${className}`}
    />
  );
}

export function ChipListEditor({
  items,
  onChange,
  placeholder,
  addLabel,
  emptyLabel,
  validate,
  disabled = false,
  mono = true,
  ariaLabel,
}: {
  items: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  addLabel: string;
  emptyLabel: string;
  validate?: (value: string) => { valid: boolean; error?: string };
  disabled?: boolean;
  mono?: boolean;
  ariaLabel?: string;
}) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();

  const tryAdd = () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      setError(validate ? validate(trimmed).error ?? null : null);
      return;
    }
    if (validate) {
      const res = validate(trimmed);
      if (!res.valid) {
        setError(res.error ?? '');
        return;
      }
    }
    if (items.includes(trimmed)) {
      setDraft('');
      setError(null);
      return;
    }
    onChange([...items, trimmed]);
    setDraft('');
    setError(null);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {items.length === 0 ? (
          <span className="text-xs text-[var(--pc-text-muted)]">{emptyLabel}</span>
        ) : (
          items.map((item) => (
            <span
              key={item}
              className={`inline-flex items-center gap-1 rounded-[var(--pc-radius-chip)] border border-[var(--pc-glass-border-subtle)] bg-[var(--pc-glass-pill)] px-2 py-0.5 text-xs text-[var(--pc-text-primary)] ${
                mono ? 'font-mono' : ''
              }`}
            >
              <span>{item}</span>
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Remove ${item}`}
                  onClick={() => onChange(items.filter((x) => x !== item))}
                  className="ml-0.5 rounded p-0.5 text-[var(--pc-text-muted)] hover:bg-[var(--pc-glass-pill-hover)] hover:text-[var(--pc-text-primary)]"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          ))
        )}
      </div>
      {!disabled && (
        <div className="flex items-center gap-2">
          <TextInput
            id={inputId}
            value={draft}
            placeholder={placeholder}
            ariaLabel={ariaLabel || placeholder}
            invalid={Boolean(error)}
            onChange={(val) => {
              setDraft(val);
              if (error) setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                tryAdd();
              }
            }}
            className={mono ? 'font-mono' : ''}
          />
          <ActionButton variant="secondary" size="sm" onClick={tryAdd} className="shrink-0">
            <Plus className="h-3.5 w-3.5" />
            <span>{addLabel}</span>
          </ActionButton>
        </div>
      )}
      {error && (
        <p role="alert" className="flex items-center gap-1 text-xs text-[var(--pc-danger)]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

export function ModalDialog({
  open,
  title,
  onClose,
  children,
  footer,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={`pc-glass-strong flex max-h-[85vh] w-full flex-col overflow-hidden rounded-[var(--pc-radius-card)] ${maxWidth}`}
      >
        <div className="flex items-center justify-between border-b border-[var(--pc-glass-border-subtle)] px-5 py-3.5">
          <h3 className="text-sm font-semibold text-[var(--pc-text-primary)]">{title}</h3>
          <button
            type="button"
            aria-label={common.t('close')}
            onClick={onClose}
            className="rounded-md p-1 text-[var(--pc-text-secondary)] hover:bg-[var(--pc-glass-pill-hover)] hover:text-[var(--pc-text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-[var(--pc-glass-border-subtle)] px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger = true,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ModalDialog
      open={open}
      title={title}
      onClose={onCancel}
      maxWidth="max-w-md"
      footer={
        <>
          <ActionButton variant="ghost" onClick={onCancel}>
            {cancelLabel}
          </ActionButton>
          <ActionButton variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </ActionButton>
        </>
      }
    >
      <p className="text-sm text-[var(--pc-text-secondary)]">{message}</p>
    </ModalDialog>
  );
}

export function ResetSectionButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <ActionButton variant="ghost" size="xs" onClick={onClick}>
      <RotateCcw className="h-3.5 w-3.5" />
      <span>{label}</span>
    </ActionButton>
  );
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-5 bottom-5 z-50 flex max-w-sm flex-col gap-2"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.tone === 'success'
            ? CheckCircle2
            : toast.tone === 'error'
              ? AlertCircle
              : toast.tone === 'warning'
                ? AlertTriangle
                : Info;
        const accent =
          toast.tone === 'success'
            ? 'text-[var(--pc-success)]'
            : toast.tone === 'error'
              ? 'text-[var(--pc-danger)]'
              : toast.tone === 'warning'
                ? 'text-[var(--pc-warning)]'
                : 'text-[var(--pc-info)]';
        return (
          <div
            key={toast.id}
            role="status"
            className="pc-glass-strong pointer-events-auto flex items-start gap-2.5 rounded-[var(--pc-radius-control)] px-3.5 py-2.5 text-xs text-[var(--pc-text-primary)]"
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${accent}`} />
            <span className="flex-1 leading-relaxed">{toast.message}</span>
            <button
              type="button"
              aria-label={common.t('close')}
              onClick={() => onDismiss(toast.id)}
              className="rounded p-0.5 text-[var(--pc-text-muted)] hover:text-[var(--pc-text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function UnsupportedBanner({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="mb-4 flex items-start gap-2.5 rounded-[var(--pc-radius-control)] border border-[var(--pc-warning)]/30 bg-[var(--pc-warning-soft)] px-3.5 py-2.5 text-xs text-[var(--pc-text-primary)]"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pc-warning)]" />
      <span>{message}</span>
    </div>
  );
}
