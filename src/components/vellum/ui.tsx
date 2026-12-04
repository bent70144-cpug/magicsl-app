'use client';

// Vellum branded primitives (DESIGN.md "Components").
// Reach for these FIRST - not the stock shadcn button/card - for anything
// user-visible in the product UI.

import * as React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Branded buttons
// ---------------------------------------------------------------------------

export type VVariant = 'primary' | 'secondary' | 'ghost';
export type VSize = 'sm' | 'md' | 'lg';

const buttonBase =
  'inline-flex select-none items-center justify-center whitespace-nowrap border-2 font-medium press-lift disabled:pointer-events-none disabled:border-line disabled:bg-surface disabled:text-ink-muted disabled:shadow-none';

const buttonVariants: Record<VVariant, string> = {
  primary: 'border-ink bg-accent text-on-accent hard-shadow-2 hover:bg-lime',
  secondary: 'border-ink bg-raised text-ink hard-shadow-2',
  ghost: 'border-transparent bg-transparent text-ink shadow-none hover:bg-tint/40',
};

const buttonSizes: Record<VSize, string> = {
  sm: 'h-9 gap-1.5 rounded-[10px] px-3 text-[13px]',
  md: 'h-11 gap-2 rounded-[12px] px-5 text-sm',
  lg: 'h-14 gap-2.5 rounded-[12px] px-7 text-base',
};

export interface VButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: VVariant;
  size?: VSize;
}

export function VButton({ variant = 'primary', size = 'md', type, className, ...props }: VButtonProps) {
  return (
    <button
      type={type ?? 'button'}
      className={cn(buttonBase, buttonVariants[variant], buttonSizes[size], className)}
      {...props}
    />
  );
}

export interface VLinkButtonProps extends React.ComponentProps<typeof Link> {
  variant?: VVariant;
  size?: VSize;
}

export function VLinkButton({ variant = 'primary', size = 'md', className, ...props }: VLinkButtonProps) {
  return <Link className={cn(buttonBase, buttonVariants[variant], buttonSizes[size], className)} {...props} />;
}

export interface VAnchorButtonProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  variant?: VVariant;
  size?: VSize;
}

export function VAnchorButton({ variant = 'primary', size = 'md', className, ...props }: VAnchorButtonProps) {
  return <a className={cn(buttonBase, buttonVariants[variant], buttonSizes[size], className)} {...props} />;
}

// ---------------------------------------------------------------------------
// Chip - mono uppercase label pill
// ---------------------------------------------------------------------------

export type ChipTone = 'line' | 'tint' | 'ink';

const chipTones: Record<ChipTone, string> = {
  line: 'border-line-strong bg-raised text-ink-muted',
  tint: 'border-ink bg-tint text-ink-absolute',
  ink: 'border-ink bg-ink text-canvas',
};

export function Chip({
  tone = 'line',
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: ChipTone }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-pill border-2 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.08em]',
        chipTones[tone],
        className,
      )}
      {...props}
    />
  );
}

// ---------------------------------------------------------------------------
// Sparkle - the AI generation motif
// ---------------------------------------------------------------------------

export function Sparkle({ animated = false, className }: { animated?: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      className={cn('inline-block shrink-0', animated && 'animate-sparkle', className)}
      fill="currentColor"
    >
      <path
        d="M24 3c1.7 11.9 8.4 18.6 20 20-11.6 1.7-18.3 8.4-20 20-1.7-11.6-8.4-18.3-20-20 11.6-1.4 18.3-8.1 20-20z"
        stroke="var(--sparkle-stroke, #211c18)"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// CoralDot - one-per-scene micro-signal
// ---------------------------------------------------------------------------

export function CoralDot({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('inline-block h-2 w-2 rounded-full bg-coral ring-2 ring-coral/30', className)} />;
}

// ---------------------------------------------------------------------------
// SectionHead - kicker + display heading + lede
// ---------------------------------------------------------------------------

export function SectionHead({
  kicker,
  title,
  lede,
  align = 'center',
  headingLevel = 'h2',
  className,
}: {
  kicker?: string;
  title: string;
  lede?: string;
  align?: 'center' | 'left';
  headingLevel?: 'h1' | 'h2';
  className?: string;
}) {
  const H = headingLevel;
  return (
    <div className={cn('max-w-2xl', align === 'center' ? 'mx-auto text-center' : 'text-left', className)}>
      {kicker && (
        <p className="font-mono text-xs font-bold uppercase tracking-[0.18em] text-ink-muted">{kicker}</p>
      )}
      <H className="mt-3 font-display text-4xl leading-[1.04] tracking-[-0.02em] text-ink sm:text-5xl">
        {title}
      </H>
      {lede && <p className="mt-4 text-lg leading-relaxed text-ink-muted">{lede}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Reveal - scroll-triggered entrance (respects reduced motion)
// ---------------------------------------------------------------------------

export function Reveal({
  children,
  className,
  delay = 0,
  variant = 'rise',
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  variant?: 'rise' | 'pop';
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [shown, setShown] = React.useState(false);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduced =
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.getAttribute('data-motion') === 'reduced';
    if (reduced) {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={cn(shown ? (variant === 'pop' ? 'pop-card' : 'rise-in') : 'opacity-0', className)}
      style={delay ? { animationDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// DottedPath / Squiggle - decorative line motifs
// ---------------------------------------------------------------------------

export function DottedPath({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 240 8"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={cn('h-2 w-full text-ink-muted/50', className)}
      fill="none"
    >
      <line
        x1="1"
        y1="4"
        x2="239"
        y2="4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="0.5 9"
      />
    </svg>
  );
}

export function Squiggle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 12" aria-hidden="true" className={cn('h-3 w-28', className)} fill="none">
      <path
        d="M2 8 Q 11 2, 21 8 T 41 8 T 61 8 T 81 8 T 101 8 T 118 8"
        stroke="var(--accent)"
        strokeWidth="3"
        strokeLinecap="round"
        pathLength={1}
        strokeDasharray="1"
        className="draw-path"
      />
    </svg>
  );
}
