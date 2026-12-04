'use client';

import { FileText, Presentation, Table2, FileType, type LucideIcon } from 'lucide-react';
import { DocType } from '@/lib/types';
import { cn } from '@/lib/utils';

export function TypeIcon({ type, className }: { type: DocType; className?: string }) {
  const map: Record<DocType, LucideIcon> = {
    slides: Presentation,
    doc: FileText,
    sheet: Table2,
    pdf: FileType,
  };
  const Icon = map[type];
  return <Icon className={className} aria-hidden="true" />;
}

/**
 * Vellum brand badge: the "V" monogram as an inline SVG path inside a lime
 * plate. No text node inside the badge preserves WCAG 2.5.3 Label in Name -
 * the accessible name comes from the wrapping button's aria-label.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-lime hard-shadow-1',
        className,
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none">
        <path d="M5.5 5.5 L12 19 L18.5 5.5" stroke="#211c18" strokeWidth="3.4" strokeLinecap="square" strokeLinejoin="miter" />
      </svg>
    </span>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <BrandMark />
      <span className="font-display text-xl font-semibold tracking-[-0.01em] text-ink">Vellum</span>
    </span>
  );
}
