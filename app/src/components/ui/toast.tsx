import { clsx } from 'clsx';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { common } from '@/i18n/common';
import { useToasts, type Toast } from '@/stores/toasts';

const icons = {
  info: <Info size={16} className="text-info" />,
  success: <CheckCircle2 size={16} className="text-success" />,
  warning: <AlertTriangle size={16} className="text-warning" />,
  error: <XCircle size={16} className="text-danger" />,
};

function ToastItem({ toast }: { toast: Toast }) {
  const t = common.useT();
  const dismiss = useToasts((s) => s.dismiss);
  const [hover, setHover] = useState(false);
  useEffect(() => {
    if (!toast.duration || hover) return;
    const timer = setTimeout(() => dismiss(toast.id), toast.duration);
    return () => clearTimeout(timer);
  }, [toast.id, toast.duration, hover, dismiss]);
  return (
    <div
      role={toast.kind === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className="pc-glass-strong pc-pop pointer-events-auto flex w-[360px] max-w-[calc(100vw-32px)] items-start gap-2.5 rounded-card px-3.5 py-3"
    >
      <span className="mt-0.5 shrink-0">{icons[toast.kind]}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-primary">{toast.title}</p>
        {toast.description && <p className="mt-0.5 break-words text-[12.5px] text-secondary">{toast.description}</p>}
        {toast.action && (
          <button
            type="button"
            className="mt-1.5 text-[12.5px] font-medium text-link hover:underline"
            onClick={() => {
              toast.action?.run();
              dismiss(toast.id);
            }}
          >
            {toast.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => dismiss(toast.id)}
        aria-label={t('dismiss')}
        className="-mr-1 -mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-chip text-muted hover:bg-pill hover:text-primary"
      >
        <X size={14} />
      </button>
    </div>
  );
}

const MAX_VISIBLE = 3;

/**
 * Mount once at the root. Push toasts with `toast.success(...)` from '@/stores'.
 * The stack sits top-right below the title bar and session header, so it never covers
 * the docked composer or its send button.
 * `suspended` hides the stack while a full-window flow (onboarding, command palette)
 * is open so toasts never cover its controls; toasts still alive show again after.
 * At most three toasts are visible; older ones wait until the visible ones close.
 */
export function ToastViewport({ className, suspended = false }: { className?: string; suspended?: boolean }) {
  const toasts = useToasts((s) => s.toasts).slice(-MAX_VISIBLE);
  return (
    <div
      aria-live="polite"
      aria-hidden={suspended || undefined}
      className={clsx('pointer-events-none fixed right-4 top-[96px] z-[80] flex flex-col items-end gap-2', suspended && 'invisible', className)}
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
