import { clsx } from 'clsx';
import { Check, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { fuzzyFilter } from './fuzzy';

export interface Option {
  id: string;
  label: string;
  description?: string;
  /** Group heading (items of one group must be adjacent). */
  group?: string;
  icon?: ReactNode;
  /** Trailing content (badges). */
  trailing?: ReactNode;
  disabled?: boolean;
  /** Shown instead of the description when disabled. */
  disabledReason?: string;
  /** Extra text matched by the search. */
  keywords?: string;
}

interface OptionListProps {
  options: Option[];
  selected?: string;
  onSelect(id: string): void;
  /** Accessible name of the listbox. */
  label: string;
  searchPlaceholder?: string;
  emptyText: string;
  /** Show a search field (pickers with many options). */
  searchable?: boolean;
  footer?: ReactNode;
  className?: string;
}

/**
 * Keyboard-first option list used by the composer pickers: ↑/↓ move, Enter selects, typing filters
 * (searchable lists). Disabled options stay visible with their reason.
 */
export function OptionList({ options, selected, onSelect, label, searchPlaceholder, emptyText, searchable, footer, className }: OptionListProps) {
  const [query, setQuery] = useState('');
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const filtered = useMemo(
    () => (query ? fuzzyFilter(options, query, (o) => `${o.label} ${o.group ?? ''} ${o.keywords ?? ''}`, 200) : options),
    [options, query],
  );
  const enabled = filtered.filter((o) => !o.disabled);
  const [active, setActive] = useState<string | undefined>(() => selected ?? enabled[0]?.id);

  useEffect(() => {
    if (!filtered.some((o) => o.id === active && !o.disabled)) setActive(enabled[0]?.id);
  }, [filtered]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (searchable) inputRef.current?.focus();
    else listRef.current?.focus();
  }, [searchable]);

  useEffect(() => {
    if (!active) return;
    listRef.current?.querySelector(`[data-option-id="${CSS.escape(active)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const move = (delta: number) => {
    if (enabled.length === 0) return;
    const index = enabled.findIndex((o) => o.id === active);
    const next = enabled[(index + delta + enabled.length) % enabled.length];
    setActive(next?.id);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      move(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      move(-1);
    } else if (event.key === 'Home' && !searchable) {
      event.preventDefault();
      setActive(enabled[0]?.id);
    } else if (event.key === 'End' && !searchable) {
      event.preventDefault();
      setActive(enabled[enabled.length - 1]?.id);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (active) onSelect(active);
    }
  };

  let lastGroup: string | undefined;
  return (
    <div className={clsx('flex max-h-[min(440px,60vh)] flex-col', className)} onKeyDown={onKeyDown}>
      {searchable && (
        <div className="relative mb-1 flex items-center px-1 pt-0.5">
          <Search size={13} className="pointer-events-none absolute left-3 text-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={searchPlaceholder}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={active ? `${listId}-${active}` : undefined}
            aria-label={searchPlaceholder ?? label}
            className="h-8 w-full rounded-control border border-glass-border-subtle bg-card pl-7 pr-2 text-[13px] text-primary outline-none placeholder:text-muted focus:border-[var(--pc-focus)]"
          />
        </div>
      )}
      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label={label}
        tabIndex={searchable ? -1 : 0}
        aria-activedescendant={!searchable && active ? `${listId}-${active}` : undefined}
        className="min-h-0 flex-1 overflow-y-auto outline-none"
      >
        {filtered.length === 0 && <div className="px-2.5 py-3 text-center text-[12.5px] text-muted">{emptyText}</div>}
        {filtered.map((option) => {
          const heading = option.group && option.group !== lastGroup && !query ? option.group : undefined;
          lastGroup = option.group;
          const isActive = option.id === active;
          return (
            <div key={option.id}>
              {heading && <div className="px-2 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-muted first:pt-1">{heading}</div>}
              <div
                id={`${listId}-${option.id}`}
                data-option-id={option.id}
                role="option"
                aria-selected={option.id === selected}
                aria-disabled={option.disabled || undefined}
                onMouseEnter={() => !option.disabled && setActive(option.id)}
                // Keyboard selection lives on the search input (combobox pattern); the pointer picks on press.
                onMouseDown={(event) => {
                  event.preventDefault();
                  if (event.button === 0 && !option.disabled) onSelect(option.id);
                }}
                className={clsx(
                  'flex cursor-default items-start gap-2 rounded-control px-2 py-1.5',
                  isActive && !option.disabled && 'bg-pill-hover',
                  option.disabled && 'opacity-55',
                )}
              >
                <span className="mt-[2px] flex w-4 shrink-0 justify-center text-accent">{option.id === selected ? <Check size={14} /> : option.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] text-primary">{option.label}</span>
                  {(option.disabled ? option.disabledReason : option.description) && (
                    <span className="block text-[12px] leading-snug text-secondary">{option.disabled ? option.disabledReason : option.description}</span>
                  )}
                </span>
                {option.trailing && <span className="mt-[1px] flex shrink-0 items-center gap-1">{option.trailing}</span>}
              </div>
            </div>
          );
        })}
      </div>
      {footer && <div className="mt-1 border-t border-glass-border-subtle px-1 pt-1.5">{footer}</div>}
    </div>
  );
}
