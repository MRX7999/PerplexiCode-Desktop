import * as ScrollAreaPrimitive from '@radix-ui/react-scroll-area';
import { clsx } from 'clsx';
import { forwardRef, type ReactNode } from 'react';

/** Overlay scrollbars that match the theme. `viewportRef` gives access to the scrolling element. */
export const ScrollArea = forwardRef<HTMLDivElement, { children: ReactNode; className?: string; viewportClassName?: string; orientation?: 'vertical' | 'horizontal' | 'both' }>(
  function ScrollArea({ children, className, viewportClassName, orientation = 'vertical' }, viewportRef) {
    return (
      <ScrollAreaPrimitive.Root type="hover" className={clsx('relative overflow-hidden', className)}>
        <ScrollAreaPrimitive.Viewport ref={viewportRef} className={clsx('h-full w-full [&>div]:!block', viewportClassName)}>
          {children}
        </ScrollAreaPrimitive.Viewport>
        {(orientation === 'vertical' || orientation === 'both') && <Bar orientation="vertical" />}
        {(orientation === 'horizontal' || orientation === 'both') && <Bar orientation="horizontal" />}
        <ScrollAreaPrimitive.Corner />
      </ScrollAreaPrimitive.Root>
    );
  }
);

function Bar({ orientation }: { orientation: 'vertical' | 'horizontal' }) {
  return (
    <ScrollAreaPrimitive.Scrollbar orientation={orientation} className={clsx('flex touch-none select-none p-0.5', orientation === 'vertical' ? 'w-2.5' : 'h-2.5 flex-col')}>
      <ScrollAreaPrimitive.Thumb className="relative flex-1 rounded-full bg-[var(--pc-glass-pill-active)] hover:bg-[var(--pc-glass-border)]" />
    </ScrollAreaPrimitive.Scrollbar>
  );
}
