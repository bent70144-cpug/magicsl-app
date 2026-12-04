'use client';

import * as React from 'react';
import { FileText } from 'lucide-react';
import { useApp } from '@/store/app-store';
import { Wordmark } from './brand';
import { ThemeToggle } from './theme-toggle';
import { VButton, Sparkle } from '@/components/vellum/ui';
import { cn } from '@/lib/utils';

const NAV = [
  { href: '#how', label: 'How it works' },
  { href: '#formats', label: 'Formats' },
  { href: '#templates', label: 'Templates' },
  { href: '#faq', label: 'FAQ' },
];

/** Fixed 72px marketing header. Borders appear once the page scrolls. */
export function SiteHeader() {
  const view = useApp(s => s.view);
  const setView = useApp(s => s.setView);
  const reset = useApp(s => s.reset);
  const dirty = useApp(s => s.dirty);
  const [scrolled, setScrolled] = React.useState(false);

  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const goHome = () => {
    if (dirty && view !== 'home' && !window.confirm('You have unsaved changes. Leave the editor?')) return;
    reset();
  };

  const openLibrary = () => {
    if (dirty && view !== 'library' && !window.confirm('You have unsaved changes. Leave the editor?')) return;
    setView('library');
  };

  const startCreating = () => {
    if (dirty && view !== 'home' && !window.confirm('You have unsaved changes. Leave the editor?')) return;
    reset();
    requestAnimationFrame(() => {
      document.getElementById('create')?.scrollIntoView({ behavior: 'smooth' });
    });
  };

  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-50 h-[72px] border-b-2 transition-[border-color,background-color] duration-200',
        scrolled || view !== 'home' ? 'border-ink bg-canvas/95' : 'border-transparent bg-canvas/60',
      )}
    >
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <div className="mx-auto flex h-full max-w-7xl items-center gap-4 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={goHome}
          aria-label="Vellum home"
          className="press-lift -m-1 rounded-[12px] p-1 shadow-none"
        >
          <Wordmark />
        </button>

        {view === 'home' && (
          <nav className="ml-4 hidden items-center gap-1 md:flex" aria-label="Primary">
            {NAV.map(item => (
              <a
                key={item.href}
                href={item.href}
                className="flex h-11 items-center rounded-pill px-4 text-sm font-medium text-ink-muted transition-colors hover:bg-tint/40 hover:text-ink"
              >
                {item.label}
              </a>
            ))}
          </nav>
        )}

        <div className="ml-auto flex items-center gap-2.5">
          <ThemeToggle />
          <VButton variant="secondary" size="sm" className="hidden sm:inline-flex" onClick={openLibrary}>
            <FileText className="h-4 w-4" aria-hidden="true" />
            Library
          </VButton>
          <VButton variant="primary" size="sm" onClick={startCreating}>
            Start creating
            <Sparkle className="h-3.5 w-3.5 text-ink-absolute" />
          </VButton>
        </div>
      </div>
    </header>
  );
}
