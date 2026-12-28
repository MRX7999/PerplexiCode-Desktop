import { AlertTriangle } from 'lucide-react';
import { Component, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { common } from '@/i18n/common';
import { Button } from './button';
import { EmptyState, Spinner } from './feedback';

interface BoundaryState {
  error?: Error;
}

class Boundary extends Component<{ name: string; children: ReactNode; fallback(error: Error, reset: () => void): ReactNode }, BoundaryState> {
  state: BoundaryState = {};

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[feature ${this.props.name}] render failed`, error, info.componentStack);
  }

  render() {
    if (this.state.error) return this.props.fallback(this.state.error, () => this.setState({ error: undefined }));
    return this.props.children;
  }
}

function Crashed({ error, reset }: { error: Error; reset(): void }) {
  const t = common.useT();
  return (
    <EmptyState
      className="h-full"
      icon={<AlertTriangle size={18} className="text-warning" />}
      title={t('featureCrashed')}
      description={
        <>
          {t('featureCrashedHint')}
          <code className="mt-2 block max-w-md truncate rounded-chip bg-code px-2 py-1 font-mono text-[11.5px] text-muted">{error.message}</code>
        </>
      }
      action={<Button onClick={reset}>{t('reload')}</Button>}
    />
  );
}

function Loading() {
  return (
    <div className="flex h-full min-h-24 items-center justify-center text-muted">
      <Spinner size={18} />
    </div>
  );
}

/** Error boundary + Suspense around a lazily mounted feature: one broken feature cannot blank the app. */
export function FeatureBoundary({ name, children, fallback }: { name: string; children: ReactNode; fallback?: ReactNode }) {
  return (
    <Boundary name={name} fallback={(error, reset) => <Crashed error={error} reset={reset} />}>
      <Suspense fallback={fallback ?? <Loading />}>{children}</Suspense>
    </Boundary>
  );
}
