import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';

/**
 * Entry point. The dev mock transport must be installed before '@/lib/rpc' is first evaluated, so
 * the app is imported dynamically after it. The mock module is only reachable in dev builds or when
 * the build sets VITE_PCD_MOCK=1 (docs screenshots, e2e); release builds tree-shake it away.
 */
async function start(): Promise<void> {
  const mockAllowed = import.meta.env.DEV || import.meta.env.VITE_PCD_MOCK === '1';
  const params = new URLSearchParams(location.search);
  if (mockAllowed && params.has('mock') && !('__TAURI_INTERNALS__' in window)) {
    const { installMockTransport } = await import('./lib/rpc.mock');
    installMockTransport(location.search);
  }
  const { App } = await import('./App');
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start();
