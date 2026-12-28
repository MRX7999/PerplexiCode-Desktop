import { clsx } from 'clsx';
import { useEffect, useRef, type ReactNode } from 'react';

export interface Suggestion {
  id: string;
  label: string;
  description?: string;
  group?: string;
  icon?: ReactNode;
}

/**
 * Suggestion list above the textarea (slash commands, @mentions). The textarea keeps the focus and
 * drives the active item (aria-activedescendant), as in a combobox.
 */
export function SuggestPopup({
  id,
  items,
  active,
  onPick,
  onHover,
  label,
  empty,
}: {
  id: string;
  items: Suggestion[];
  active: number;
  onPick(index: number): void;
  onHover(index: number): void;
  label: string;
  empty?: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  let lastGroup: string | undefined;
  return (
    <div
      className="pc-glass-strong absolute inset-x-0 bottom-full z-30 mb-2 overflow-hidden rounded-card p-1.5 shadow-[var(--pc-glass-shadow)]"
      data-testid="composer-popup"
    >
      <div ref={listRef} id={id} role="listbox" aria-label={label} className="max-h-[300px] overflow-y-auto">
        {items.length === 0 && empty && <div className="px-2.5 py-2 text-[12.5px] text-muted">{empty}</div>}
        {items.map((item, index) => {
          const heading = item.group && item.group !== lastGroup ? item.group : undefined;
          lastGroup = item.group;
          return (
            <div key={item.id}>
              {heading && <div className="px-2 pb-0.5 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">{heading}</div>}
              <div
                id={`${id}-${index}`}
                data-index={index}
                role="option"
                aria-selected={index === active}
                // Keyboard selection lives on the textarea (combobox pattern); the pointer picks on press.
                onMouseDown={(event) => {
                  event.preventDefault();
                  if (event.button === 0) onPick(index);
                }}
                onMouseEnter={() => onHover(index)}
                className={clsx('flex cursor-default items-center gap-2 rounded-control px-2 py-1.5 text-[13px]', index === active && 'bg-pill-hover')}
              >
                {item.icon && <span className="flex w-4 shrink-0 justify-center text-secondary">{item.icon}</span>}
                <span className="shrink-0 font-medium text-primary">{item.label}</span>
                {item.description && <span className="min-w-0 truncate text-[12px] text-secondary">{item.description}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
