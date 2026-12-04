'use client';

// StatusBadge (DESIGN.md). Contrast-correct from the start:
// - "generating" uses text-ink-absolute (#211C18 on lilac tint = 11.77:1,
//   unchanged in dark mode - fixes Known Deviation 1)
// - "failed" uses #000001 on coral (5.51:1 - fixes Known Deviation 2)

import { cn } from '@/lib/utils';

export type Status = 'ready' | 'generating' | 'draft' | 'failed';

const STATUS_STYLES: Record<Status, string> = {
  ready: 'border-ink bg-lime text-ink-absolute',
  generating: 'border-ink bg-tint text-ink-absolute',
  draft: 'border-line-strong bg-raised text-ink-muted',
  failed: 'border-ink bg-signal text-[#000001]',
};

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-pill border-2 px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wide',
        STATUS_STYLES[status],
        className,
      )}
    >
      {status === 'generating' && (
        <span aria-hidden="true" className="h-1.5 w-1.5 animate-breathe rounded-full bg-ink-absolute" />
      )}
      {status}
    </span>
  );
}
