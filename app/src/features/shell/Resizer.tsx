import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

/**
 * Vertical splitter. `side` is where the resized panel is: 'left' grows with +dx, 'right' with -dx.
 * Keyboard: ←/→ by 16px, Home/End to the limits; double-click restores the default width.
 */
export function Resizer({
  side,
  width,
  min,
  max,
  defaultWidth,
  onResize,
  label,
}: {
  side: 'left' | 'right';
  width: number;
  min: number;
  max: number;
  defaultWidth: number;
  onResize(width: number): void;
  label: string;
}) {
  const start = useRef<{ x: number; width: number } | null>(null);
  const [active, setActive] = useState(false);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, width };
    setActive(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    const dx = event.clientX - start.current.x;
    onResize(start.current.width + (side === 'left' ? dx : -dx));
  };
  const end = (event: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    start.current = null;
    setActive(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const grow = side === 'left' ? 1 : -1;
    const step = event.shiftKey ? 48 : 16;
    if (event.key === 'ArrowRight') onResize(width + step * grow);
    else if (event.key === 'ArrowLeft') onResize(width - step * grow);
    else if (event.key === 'Home') onResize(min);
    else if (event.key === 'End') onResize(max);
    else return;
    event.preventDefault();
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={Math.round(width)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      data-active={active}
      className="pc-resizer pc-no-drag"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={() => onResize(defaultWidth)}
      onKeyDown={onKeyDown}
    />
  );
}
