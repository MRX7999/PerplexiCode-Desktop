import { lazy, useEffect, useSyncExternalStore, type ComponentType } from 'react';
import { FeatureBoundary, ToastViewport, TooltipProvider } from '@/components/ui';
import { Shell } from '@/features/shell/Shell';
import { startStores, useUi } from '@/stores';

const quickModules = import.meta.glob<Record<string, unknown>>('./features/quick-entry/QuickEntry.tsx');
const quickLoader = quickModules['./features/quick-entry/QuickEntry.tsx'];
const QuickEntry: ComponentType | null = quickLoader ? lazy(async () => ({ default: (await quickLoader()).QuickEntry as ComponentType })) : null;

function subscribeHash(cb: () => void): () => void {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

/** '#/quick' is the separate Quick Entry window (label quick-entry); everything else is the main window. */
function useIsQuickEntry(): boolean {
  return useSyncExternalStore(subscribeHash, () => /^#\/quick(\/|$|\?)/.test(window.location.hash));
}

export function App() {
  const quick = useIsQuickEntry();
  const overlayOpen = useUi((s) => s.paletteOpen || s.page.name === 'onboarding');
  useEffect(() => {
    startStores();
  }, []);

  useEffect(() => {
    document.documentElement.dataset.window = quick ? 'quick-entry' : 'main';
  }, [quick]);

  return (
    <TooltipProvider>
      {quick ? (
        // The quick window never mounts the main shell (it must not call main-window IPC).
        QuickEntry && (
          <FeatureBoundary name="quick-entry">
            <QuickEntry />
          </FeatureBoundary>
        )
      ) : (
        <Shell />
      )}
      <ToastViewport suspended={overlayOpen} />
    </TooltipProvider>
  );
}
