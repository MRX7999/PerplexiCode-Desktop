import * as SelectPrimitive from '@radix-ui/react-select';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { clsx } from 'clsx';
import { Check, ChevronDown } from 'lucide-react';
import {
  cloneElement,
  forwardRef,
  isValidElement,
  useId,
  useRef,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';

const control =
  'pc-no-drag w-full rounded-control border border-glass-border-subtle bg-[var(--pc-matte-code)] px-3 text-[13px] text-primary placeholder:text-muted transition-[border-color,box-shadow] duration-[var(--pc-duration)] hover:border-glass-border focus:border-[var(--pc-focus)] focus:outline-none disabled:opacity-50 aria-[invalid=true]:border-danger';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  /** Icon inside the left edge. */
  icon?: ReactNode;
  /** Element inside the right edge (button, Kbd). */
  trailing?: ReactNode;
  inputSize?: 'sm' | 'md';
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ icon, trailing, inputSize = 'md', className, ...rest }, ref) {
  const field = (
    <input
      ref={ref}
      className={clsx(control, inputSize === 'sm' ? 'h-7' : 'h-8', icon && 'pl-8', trailing && 'pr-9', !icon && !trailing && className)}
      {...rest}
    />
  );
  if (!icon && !trailing) return field;
  return (
    <div className={clsx('relative flex items-center', className)}>
      {icon && <span className="pointer-events-none absolute left-2.5 flex text-muted">{icon}</span>}
      {field}
      {trailing && <span className="absolute right-1.5 flex items-center">{trailing}</span>}
    </div>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { mono?: boolean }>(function Textarea(
  { className, mono, ...rest },
  ref,
) {
  return <textarea ref={ref} className={clsx(control, 'min-h-[84px] resize-y py-2 leading-relaxed', mono && 'font-mono text-[12.5px]', className)} {...rest} />;
});

export interface SelectOption {
  value: string;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}

export function Select({
  value,
  onValueChange,
  options,
  placeholder,
  disabled,
  className,
  size = 'md',
  id,
  'aria-label': ariaLabel,
}: {
  value: string | undefined;
  onValueChange(value: string): void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  size?: 'sm' | 'md';
  id?: string;
  'aria-label'?: string;
}) {
  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectPrimitive.Trigger
        id={id}
        aria-label={ariaLabel}
        className={clsx(control, 'flex items-center justify-between gap-2 text-left', size === 'sm' ? 'h-7' : 'h-8', className)}
      >
        <span className="min-w-0 truncate">
          <SelectPrimitive.Value placeholder={placeholder} />
        </span>
        <SelectPrimitive.Icon className="text-muted">
          <ChevronDown size={14} />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          collisionPadding={10}
          className="pc-glass-strong pc-pop z-[60] max-h-[min(360px,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-card p-1 text-[13px]"
        >
          <SelectPrimitive.Viewport>
            {options.map((option) => (
              <SelectPrimitive.Item
                key={option.value}
                value={option.value}
                disabled={option.disabled}
                className="relative flex min-h-8 cursor-default select-none items-center gap-2 rounded-chip py-1.5 pl-7 pr-2 text-primary outline-none data-[disabled]:opacity-45 data-[highlighted]:bg-pill-hover"
              >
                <SelectPrimitive.ItemIndicator className="absolute left-2 flex text-accent">
                  <Check size={14} />
                </SelectPrimitive.ItemIndicator>
                <div className="min-w-0">
                  <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                  {option.description && <div className="truncate text-[12px] text-secondary">{option.description}</div>}
                </div>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

export function Switch({
  checked,
  onCheckedChange,
  disabled,
  id,
  'aria-label': ariaLabel,
  size = 'md',
}: {
  checked: boolean;
  onCheckedChange(checked: boolean): void;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  size?: 'sm' | 'md';
}) {
  return (
    <SwitchPrimitive.Root
      id={id}
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      aria-label={ariaLabel}
      className={clsx(
        'pc-no-drag relative inline-flex shrink-0 items-center rounded-pill border border-glass-border-subtle bg-pill-active transition-colors duration-[var(--pc-duration)] disabled:opacity-45 data-[state=checked]:border-transparent data-[state=checked]:bg-accent',
        size === 'sm' ? 'h-4 w-7' : 'h-5 w-9',
      )}
    >
      <SwitchPrimitive.Thumb
        className={clsx(
          'block rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.35)] transition-transform duration-[var(--pc-duration)] translate-x-[2px]',
          size === 'sm' ? 'h-3 w-3 data-[state=checked]:translate-x-[13px]' : 'h-4 w-4 data-[state=checked]:translate-x-[17px]',
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export function Checkbox({
  checked,
  onCheckedChange,
  disabled,
  id,
  label,
  'aria-label': ariaLabel,
}: {
  checked: boolean;
  onCheckedChange(checked: boolean): void;
  disabled?: boolean;
  id?: string;
  label?: ReactNode;
  'aria-label'?: string;
}) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <label
      htmlFor={inputId}
      className={clsx('pc-no-drag inline-flex cursor-pointer items-center gap-2 text-[13px] text-primary', disabled && 'cursor-not-allowed opacity-45')}
    >
      <span className="relative inline-flex h-4 w-4 shrink-0">
        <input
          id={inputId}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(e) => onCheckedChange(e.target.checked)}
          className="peer h-4 w-4 cursor-[inherit] appearance-none rounded-[5px] border border-glass-border bg-[var(--pc-matte-code)] checked:border-transparent checked:bg-accent"
        />
        <Check size={12} strokeWidth={3} className="pointer-events-none absolute left-0.5 top-0.5 hidden text-[var(--pc-canvas)] peer-checked:block" />
      </span>
      {label}
    </label>
  );
}

export function Slider({
  value,
  onValueChange,
  min = 0,
  max = 100,
  step = 1,
  disabled,
  id,
  'aria-label': ariaLabel,
  format,
}: {
  value: number;
  onValueChange(value: number): void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  /** Formats the value shown at the right; omit to hide it. */
  format?: (value: number) => string;
}) {
  const percent = ((value - min) / (max - min || 1)) * 100;
  return (
    <div className="flex items-center gap-3">
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onValueChange(Number(e.target.value))}
        className="pc-range pc-no-drag h-5 min-w-0 flex-1"
        style={{ ['--pc-range-fill' as string]: `${percent}%` }}
      />
      {format && <span className="w-12 shrink-0 text-right text-[12px] tabular-nums text-secondary">{format(value)}</span>}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Tabs and segmented control
// ------------------------------------------------------------------------------------------------

export const Tabs = TabsPrimitive.Root;
export const TabsContent = TabsPrimitive.Content;

export function TabsList({ className, children, ...rest }: TabsPrimitive.TabsListProps) {
  return (
    <TabsPrimitive.List className={clsx('flex items-center gap-1 border-b border-matte', className)} {...rest}>
      {children}
    </TabsPrimitive.List>
  );
}

export function TabsTrigger({ className, children, ...rest }: TabsPrimitive.TabsTriggerProps) {
  return (
    <TabsPrimitive.Trigger
      className={clsx(
        'pc-no-drag relative -mb-px inline-flex h-8 items-center gap-1.5 border-b-2 border-transparent px-2.5 text-[13px] text-secondary hover:text-primary data-[state=active]:border-[var(--pc-accent)] data-[state=active]:text-primary',
        className,
      )}
      {...rest}
    >
      {children}
    </TabsPrimitive.Trigger>
  );
}

export interface SegmentOption<V extends string> {
  value: V;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
  /** data-testid of the segment. */
  testId?: string;
}

/** Pill segmented control (radiogroup with arrow-key navigation). */
export function SegmentedControl<V extends string>({
  value,
  onValueChange,
  options,
  size = 'md',
  className,
  'aria-label': ariaLabel,
}: {
  value: V;
  onValueChange(value: V): void;
  options: SegmentOption<V>[];
  size?: 'sm' | 'md';
  className?: string;
  'aria-label': string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const enabled = options.filter((o) => !o.disabled);
    const index = enabled.findIndex((o) => o.value === value);
    const next = enabled[(index + (event.key === 'ArrowRight' ? 1 : -1) + enabled.length) % enabled.length];
    onValueChange(next.value);
    refs.current[options.indexOf(next)]?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={clsx('pc-no-drag inline-flex items-center gap-0.5 rounded-pill border border-glass-border-subtle bg-pill p-0.5', className)}
    >
      {options.map((option, i) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            disabled={option.disabled}
            data-testid={option.testId}
            onClick={() => onValueChange(option.value)}
            className={clsx(
              'inline-flex items-center justify-center gap-1.5 rounded-pill font-medium transition-[background,color] duration-[var(--pc-duration)] disabled:opacity-45',
              size === 'sm' ? 'h-6 px-2.5 text-[12px]' : 'h-7 px-3.5 text-[13px]',
              selected ? 'bg-[var(--pc-glass-pill-active)] text-primary shadow-[var(--pc-glass-specular)]' : 'text-secondary hover:text-primary',
            )}
          >
            {option.icon}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Layout helpers: Field, Section, Card
// ------------------------------------------------------------------------------------------------

/**
 * Label + control + hint + error. The first child gets `id`, `aria-describedby` and `aria-invalid`.
 * layout="row" puts the control on the right (switches), "stack" below the label (inputs).
 */
export function Field({
  label,
  hint,
  error,
  children,
  layout = 'stack',
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  children: ReactElement;
  layout?: 'stack' | 'row';
  className?: string;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, { id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })
    : children;
  if (layout === 'row') {
    return (
      <div className={clsx('flex items-center justify-between gap-6 py-2.5', className)}>
        <div className="min-w-0">
          <label htmlFor={id} className="block text-[13px] font-medium text-primary">
            {label}
          </label>
          {hint && (
            <p id={hintId} className="mt-0.5 text-[12px] text-secondary">
              {hint}
            </p>
          )}
          {error && (
            <p id={errorId} className="mt-0.5 text-[12px] text-danger">
              {error}
            </p>
          )}
        </div>
        <div className="shrink-0">{control}</div>
      </div>
    );
  }
  return (
    <div className={clsx('flex flex-col gap-1.5 py-2', className)}>
      <label htmlFor={id} className="text-[13px] font-medium text-primary">
        {label}
      </label>
      {control}
      {hint && !error && (
        <p id={hintId} className="text-[12px] text-secondary">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-[12px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function Section({
  title,
  description,
  actions,
  children,
  className,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={clsx('mb-7', className)}>
      {(title || actions) && (
        <header className="mb-2 flex items-end justify-between gap-4">
          <div className="min-w-0">
            {title && <h2 className="text-[14px] font-semibold text-primary">{title}</h2>}
            {description && <p className="mt-0.5 text-[12.5px] text-secondary">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

/** Matte content card (layer 2). `interactive` adds hover and focus styles for clickable cards. */
export const Card = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean; padded?: boolean }>(function Card(
  { interactive, padded = true, className, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      className={clsx(
        'pc-matte',
        padded && 'p-4',
        interactive &&
          'cursor-pointer transition-[background,border-color] duration-[var(--pc-duration)] hover:border-glass-border hover:bg-[var(--pc-matte-header)]',
        className,
      )}
      {...rest}
    />
  );
});

/** Divided list inside a Card: <Card padded={false}><Rows>{...}</Rows></Card>. */
export function Rows({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx('divide-y divide-[var(--pc-matte-border)] [&>*]:px-4', className)}>{children}</div>;
}
