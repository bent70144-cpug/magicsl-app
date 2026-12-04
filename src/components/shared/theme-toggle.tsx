'use client';

import * as React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';

/**
 * ThemeToggle - hard-shadow-1 icon button. When the browser supports view
 * transitions and motion is not reduced, the theme flip renders as a circular
 * clip-path reveal expanding from the button's center (--reveal-x/--reveal-y).
 */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => setMounted(true), []);

  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const next = resolvedTheme === 'dark' ? 'light' : 'dark';
    const reduced =
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.getAttribute('data-motion') === 'reduced';
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { finished: Promise<void> };
    };

    if (!reduced && typeof doc.startViewTransition === 'function') {
      const r = e.currentTarget.getBoundingClientRect();
      const root = document.documentElement;
      root.style.setProperty('--reveal-x', `${Math.round(r.left + r.width / 2)}px`);
      root.style.setProperty('--reveal-y', `${Math.round(r.top + r.height / 2)}px`);
      doc.startViewTransition(() => {
        setTheme(next);
      });
    } else {
      setTheme(next);
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Toggle dark mode"
      className="press-lift hard-shadow-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border-2 border-ink bg-raised text-ink"
    >
      {mounted && resolvedTheme === 'dark' ? <Sun className="h-5 w-5" aria-hidden="true" /> : <Moon className="h-5 w-5" aria-hidden="true" />}
    </button>
  );
}
