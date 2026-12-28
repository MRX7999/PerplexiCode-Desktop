import { useEffect, useState } from 'react';
import type { AppInfo } from '@pcd/protocol';
import { PROTOCOL_VERSION } from '@pcd/protocol';
import { rpc } from './lib/rpc';

/** Placeholder shell: proves the UI ↔ sidecar round trip. The UI shell owner replaces this file. */
export function App() {
  const [info, setInfo] = useState<AppInfo>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    rpc
      .call('app.hello', { clientVersion: '0.1.0', protocolVersion: PROTOCOL_VERSION })
      .then(setInfo)
      .catch((reason: Error) => setError(reason.message));
  }, []);

  return (
    <main className="flex h-full flex-col items-center justify-center gap-3">
      <h1 className="text-2xl font-semibold">PerplexiCode Desktop</h1>
      {info && (
        <p className="text-[var(--pc-text-secondary)]">
          core {info.coreVersion} ({info.coreCommit.slice(0, 7)}) · {info.platform}/{info.arch} · transport {rpc.transportKind}
        </p>
      )}
      {error && <p className="text-[var(--pc-danger)]">{error}</p>}
    </main>
  );
}
