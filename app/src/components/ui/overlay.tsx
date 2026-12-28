import * as ContextMenuPrimitive from '@radix-ui/react-context-menu';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as DropdownPrimitive from '@radix-ui/react-dropdown-menu';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { clsx } from 'clsx';
import { Check, ChevronRight, X } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { common } from '@/i18n/common';
import { Button } from './button';
import { Kbd } from './kbd';

// ------------------------------------------------------------------------------------------------
// Tooltip
// ------------------------------------------------------------------------------------------------

export const TooltipProvider = TooltipPrimitive.Provider;

export function Tooltip({
  content,
  shortcut,
  side = 'bottom',
  children,
  delay,
}: {
  content: ReactNode;
  shortcut?: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
  children: ReactElement;
  delay?: number;
}) {
  return (
    <TooltipPrimitive.Root delayDuration={delay}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={6}
          collisionPadding={8}
          className="pc-pop z-[70] flex max-w-xs items-center gap-2 rounded-chip border border-glass-border-subtle bg-[var(--pc-glass-solid)] px-2 py-1 text-[12px] text-primary shadow-[var(--pc-shadow-sm)]"
        >
          {content}
          {shortcut && <Kbd keys={shortcut} />}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

// ------------------------------------------------------------------------------------------------
// Popover
// ------------------------------------------------------------------------------------------------

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;
export const PopoverClose = PopoverPrimitive.Close;

export function PopoverContent({ className, children, align = 'start', side = 'bottom', sideOffset = 6, ...rest }: PopoverPrimitive.PopoverContentProps) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        side={side}
        sideOffset={sideOffset}
        collisionPadding={10}
        className={clsx('pc-glass-strong pc-pop z-[60] rounded-card p-1.5 text-[13px] outline-none', className)}
        {...rest}
      >
        {children}
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  );
}

// ------------------------------------------------------------------------------------------------
// Dialog
// ------------------------------------------------------------------------------------------------

export interface DialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Footer buttons; rendered right-aligned. */
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Hide the close (X) button. */
  hideClose?: boolean;
  className?: string;
}

const dialogSizes = { sm: 'max-w-[400px]', md: 'max-w-[520px]', lg: 'max-w-[720px]', xl: 'max-w-[960px]' };

export function Dialog({ open, onOpenChange, title, description, children, footer, size = 'md', hideClose, className }: DialogProps) {
  const t = common.useT();
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="pc-fade fixed inset-0 z-[50] bg-black/45" />
        <DialogPrimitive.Content
          aria-describedby={description ? undefined : undefined}
          className={clsx(
            'pc-glass-strong pc-pop fixed left-1/2 top-[12vh] z-[51] flex max-h-[76vh] w-[calc(100vw-32px)] -translate-x-1/2 flex-col rounded-[18px] outline-none',
            dialogSizes[size],
            className,
          )}
        >
          <div className="flex items-start gap-3 px-5 pb-2 pt-4">
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="text-[15px] font-semibold text-primary">{title}</DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-1 text-[13px] text-secondary">{description}</DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">{typeof title === 'string' ? title : ''}</DialogPrimitive.Description>
              )}
            </div>
            {!hideClose && (
              <DialogPrimitive.Close
                className="-mr-1.5 flex h-7 w-7 items-center justify-center rounded-chip text-secondary hover:bg-pill hover:text-primary"
                aria-label={t('close')}
              >
                <X size={16} />
              </DialogPrimitive.Close>
            )}
          </div>
          {children && <div className="min-h-0 flex-1 overflow-y-auto px-5 py-2">{children}</div>}
          {footer && <div className="flex items-center justify-end gap-2 px-5 pb-4 pt-3">{footer}</div>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button for destructive actions. */
  destructive?: boolean;
  /** May be async; the dialog shows a spinner and closes when it resolves (stays open if it throws). */
  onConfirm(): void | Promise<void>;
  children?: ReactNode;
}

export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel, cancelLabel, destructive, onConfirm, children }: ConfirmDialogProps) {
  const t = common.useT();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onOpenChange(false);
    } catch {
      /* the caller reports the error (toast); keep the dialog open */
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !busy && onOpenChange(next)}
      title={title}
      description={description}
      size="sm"
      hideClose
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            {cancelLabel ?? t('cancel')}
          </Button>
          <Button variant={destructive ? 'danger' : 'primary'} loading={busy} onClick={() => void run()}>
            {confirmLabel ?? t('confirm')}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}

// ------------------------------------------------------------------------------------------------
// Menus (DropdownMenu and ContextMenu share the item styles)
// ------------------------------------------------------------------------------------------------

const menuContent = 'pc-glass-strong pc-pop z-[60] min-w-[200px] rounded-card p-1 text-[13px] outline-none';
const menuItem =
  'relative flex min-h-8 cursor-default select-none items-center gap-2 rounded-chip px-2 py-1 text-primary outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-45 data-[highlighted]:bg-pill-hover';

export interface MenuItemProps {
  icon?: ReactNode;
  shortcut?: string;
  destructive?: boolean;
  disabled?: boolean;
  onSelect?(event: Event): void;
  children: ReactNode;
}

function itemBody(icon: ReactNode, children: ReactNode, shortcut?: string) {
  return (
    <>
      <span className="flex w-4 shrink-0 items-center justify-center text-secondary">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {shortcut && <Kbd keys={shortcut} className="ml-4" />}
    </>
  );
}

export const DropdownMenu = DropdownPrimitive.Root;
export const DropdownMenuTrigger = DropdownPrimitive.Trigger;

export function DropdownMenuContent({ className, align = 'start', sideOffset = 6, ...rest }: DropdownPrimitive.DropdownMenuContentProps) {
  return (
    <DropdownPrimitive.Portal>
      <DropdownPrimitive.Content align={align} sideOffset={sideOffset} collisionPadding={10} className={clsx(menuContent, className)} {...rest} />
    </DropdownPrimitive.Portal>
  );
}

export function DropdownMenuItem({ icon, shortcut, destructive, disabled, onSelect, children }: MenuItemProps) {
  return (
    <DropdownPrimitive.Item disabled={disabled} onSelect={onSelect} className={clsx(menuItem, destructive && 'text-danger [&>span:first-child]:text-danger')}>
      {itemBody(icon, children, shortcut)}
    </DropdownPrimitive.Item>
  );
}

export function DropdownMenuCheckboxItem({
  checked,
  onCheckedChange,
  children,
  disabled,
}: {
  checked: boolean;
  onCheckedChange(checked: boolean): void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <DropdownPrimitive.CheckboxItem
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      onSelect={(e) => e.preventDefault()}
      className={menuItem}
    >
      {itemBody(checked ? <Check size={14} /> : null, children)}
    </DropdownPrimitive.CheckboxItem>
  );
}

export const DropdownMenuRadioGroup = DropdownPrimitive.RadioGroup;

export function DropdownMenuRadioItem({
  value,
  children,
  description,
  disabled,
}: {
  value: string;
  children: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <DropdownPrimitive.RadioItem value={value} disabled={disabled} className={clsx(menuItem, description && 'h-auto py-1.5')}>
      <span className="flex w-4 shrink-0 items-center justify-center text-accent">
        <DropdownPrimitive.ItemIndicator>
          <Check size={14} />
        </DropdownPrimitive.ItemIndicator>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{children}</span>
        {description && <span className="block truncate text-[12px] text-secondary">{description}</span>}
      </span>
    </DropdownPrimitive.RadioItem>
  );
}

export function DropdownMenuLabel({ children }: { children: ReactNode }) {
  return <DropdownPrimitive.Label className="px-2 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">{children}</DropdownPrimitive.Label>;
}

export function DropdownMenuSeparator() {
  return <DropdownPrimitive.Separator className="mx-1 my-1 h-px bg-[var(--pc-glass-border-subtle)]" />;
}

export function DropdownMenuSub({ label, icon, children }: { label: ReactNode; icon?: ReactNode; children: ReactNode }) {
  return (
    <DropdownPrimitive.Sub>
      <DropdownPrimitive.SubTrigger className={clsx(menuItem, 'data-[state=open]:bg-pill-hover')}>
        {itemBody(icon, label)}
        <ChevronRight size={14} className="text-secondary" />
      </DropdownPrimitive.SubTrigger>
      <DropdownPrimitive.Portal>
        <DropdownPrimitive.SubContent sideOffset={4} collisionPadding={10} className={menuContent}>
          {children}
        </DropdownPrimitive.SubContent>
      </DropdownPrimitive.Portal>
    </DropdownPrimitive.Sub>
  );
}

export const ContextMenu = ContextMenuPrimitive.Root;
export const ContextMenuTrigger = ContextMenuPrimitive.Trigger;

export function ContextMenuContent({ className, ...rest }: ContextMenuPrimitive.ContextMenuContentProps) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.Content collisionPadding={10} className={clsx(menuContent, className)} {...rest} />
    </ContextMenuPrimitive.Portal>
  );
}

export function ContextMenuItem({ icon, shortcut, destructive, disabled, onSelect, children }: MenuItemProps) {
  return (
    <ContextMenuPrimitive.Item
      disabled={disabled}
      onSelect={onSelect}
      className={clsx(menuItem, destructive && 'text-danger [&>span:first-child]:text-danger')}
    >
      {itemBody(icon, children, shortcut)}
    </ContextMenuPrimitive.Item>
  );
}

export function ContextMenuSeparator() {
  return <ContextMenuPrimitive.Separator className="mx-1 my-1 h-px bg-[var(--pc-glass-border-subtle)]" />;
}
