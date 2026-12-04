'use client';

// Vellum app-shell primitives: PageHeader, EmptyState, OfflineBanner.

import * as React from 'react';
import { Sparkle } from '@/components/vellum/ui';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// PageHeader - one h1 per app page
// ---------------------------------------------------------------------------

export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="min-w-0">
        <h1 className="font-display text-3xl leading-[1.08] tracking-[-0.01em] text-ink sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// EmptyState - dashed container with a raised illustration plate
// ---------------------------------------------------------------------------

export function EmptyState({
  title,
  body,
  action,
  className,
}: {
  title: string;
  body: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'mt-10 flex flex-col items-center rounded-[20px] border-2 border-dashed border-line-strong/60 px-6 py-16 text-center',
        className,
      )}
    >
      <div className="hard-shadow-2 rounded-[20px] border-2 border-ink bg-mist p-4">
        <Sparkle className="h-8 w-8 text-ink-absolute" />
      </div>
      <h3 className="mt-5 text-2xl font-semibold tracking-tight text-ink">{title}</h3>
      <p className="mt-2 max-w-sm text-base leading-relaxed text-ink-muted">{body}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// OfflineBanner - honest-state alert fixed to the viewport bottom
// ---------------------------------------------------------------------------

export function OfflineBanner() {
  const [offline, setOffline] = React.useState(false);

  React.useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed inset-x-0 bottom-0 z-[70] border-t-2 border-ink bg-lilac"
    >
      <p className="mx-auto max-w-7xl px-4 py-2.5 text-sm font-medium text-ink sm:px-6 lg:px-8">
        You&apos;re offline — saves and generation will fail until the connection returns.
      </p>
    </div>
  );
}
