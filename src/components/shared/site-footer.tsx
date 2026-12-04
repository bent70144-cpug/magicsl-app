'use client';

import { Wordmark } from './brand';
import { CoralDot } from '@/components/vellum/ui';

export function SiteFooter() {
  return (
    <footer className="border-t-2 border-ink bg-surface">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-10 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-sm">
            <Wordmark />
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              Type the topic. Keep the craft. Vellum writes and formats slides, docs, sheets and PDFs — editable
              in your browser, exported as real files.
            </p>
          </div>
          <nav className="grid grid-cols-2 gap-x-12 gap-y-2.5 text-sm sm:grid-cols-2" aria-label="Footer">
            <a href="#formats" className="font-medium text-ink-muted transition-colors hover:text-ink">Slides</a>
            <a href="#formats" className="font-medium text-ink-muted transition-colors hover:text-ink">Docs</a>
            <a href="#formats" className="font-medium text-ink-muted transition-colors hover:text-ink">Sheets</a>
            <a href="#formats" className="font-medium text-ink-muted transition-colors hover:text-ink">PDFs</a>
            <a href="#how" className="font-medium text-ink-muted transition-colors hover:text-ink">How it works</a>
            <a href="#faq" className="font-medium text-ink-muted transition-colors hover:text-ink">FAQ</a>
          </nav>
        </div>
        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t-2 border-line pt-6">
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
            © 2026 Vellum · Exports to PPTX, DOCX, XLSX and PDF
          </p>
          <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
            <CoralDot />
            1 deck = 1 credit — auto-refunded if generation fails
          </p>
        </div>
      </div>
    </footer>
  );
}
