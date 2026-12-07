import { Component, Suspense, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { recoverStalePagesRelease } from '@/lib/pagesReleaseRecovery';

class PageErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { failed: boolean; resetKey: string }> {
  state = { failed: false, resetKey: this.props.resetKey };
  private cancelRecovery?: () => void;

  static getDerivedStateFromProps(props: { resetKey: string }, state: { resetKey: string }) {
    return props.resetKey !== state.resetKey ? { failed: false, resetKey: props.resetKey } : null;
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    this.cancelRecovery?.();
    this.cancelRecovery = recoverStalePagesRelease(error);
  }

  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && !this.state.failed) this.cancelRecovery?.();
  }

  componentWillUnmount() {
    this.cancelRecovery?.();
  }

  render() {
    if (this.state.failed) {
      return (
        <section role="alert" className="mx-auto flex min-h-[40vh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
          <h1 className="text-xl font-semibold">This page couldn't open</h1>
          <p className="text-sm text-muted-foreground">Reload to get the latest version and try again. You can also return to your dashboard.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => window.location.reload()}><RefreshCw className="mr-2 h-4 w-4" />Reload page</Button>
            <Button variant="outline" asChild><Link to="/dashboard">Go to dashboard</Link></Button>
          </div>
        </section>
      );
    }
    return this.props.children;
  }
}

export default function RouteBoundary({ children }: { children: ReactNode }) {
  const location = useLocation();

  return (
    <PageErrorBoundary resetKey={location.pathname + location.search}>
      <Suspense fallback={
        <div role="status" aria-live="polite" className="flex min-h-[40vh] items-center justify-center gap-3 text-sm text-muted-foreground">
          <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin motion-reduce:animate-none" />
          Loading page…
        </div>
      }>
        {children}
      </Suspense>
    </PageErrorBoundary>
  );
}
