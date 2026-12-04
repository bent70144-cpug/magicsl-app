'use client';

import { useMemo, useState } from 'react';
import { LayoutGrid, Search, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { TypeIcon } from '@/components/shared/brand';
import { cn } from '@/lib/utils';
import { DocType, TYPE_META, isDocType } from '@/lib/types';
import { DocTemplate, TEMPLATE_CATEGORIES, TEMPLATES, filterTemplates } from '@/lib/templates';

interface TemplatePickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** id of the currently selected template (if any) */
  selectedId?: string | null;
  onSelect: (template: DocTemplate) => void;
}

const ALL_TYPES = ['all', 'slides', 'doc', 'sheet', 'pdf'] as const;
type TypeFilter = (typeof ALL_TYPES)[number];

/**
 * Gallery dialog for the 52 document templates: search, type tabs and
 * category chips over the static registry. Selecting a template pre-fills
 * the composer and injects its structure blueprint into generation.
 */
export function TemplatePicker({ open, onOpenChange, selectedId, onSelect }: TemplatePickerProps) {
  const [q, setQ] = useState('');
  const [type, setType] = useState<TypeFilter>('all');
  const [category, setCategory] = useState<string | null>(null);

  const results = useMemo(
    () => filterTemplates({ type: type === 'all' ? undefined : type as DocType, category: category ?? undefined, q }),
    [q, type, category],
  );

  const pick = (t: DocTemplate) => {
    onSelect(t);
    onOpenChange(false);
  };

  const categoryOptions = useMemo(() => {
    // only categories that exist for the active type filter
    const pool = type === 'all' ? TEMPLATES : TEMPLATES.filter(t => t.type === type);
    return TEMPLATE_CATEGORIES.filter(c => pool.some(t => t.category === c));
  }, [type]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-4xl gap-0 overflow-hidden rounded-[20px] border-2 border-ink bg-raised p-0 hard-shadow-4 sm:max-w-4xl">
        <DialogHeader className="border-b-2 border-line px-5 py-4">
          <DialogTitle className="flex items-center gap-2 font-display text-xl text-ink">
            <LayoutGrid className="size-5" aria-hidden />
            Start from a template
          </DialogTitle>
          <DialogDescription className="text-sm text-ink-muted">
            {TEMPLATES.length} blueprints across slides, docs, sheets and PDFs — each one shapes the outline for you.
          </DialogDescription>
        </DialogHeader>

        {/* Controls: search + type tabs + category chips */}
        <div className="space-y-3 border-b-2 border-line bg-surface px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
              <Input
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Search templates — pitch, budget, retro, onboarding…"
                className="h-10 rounded-[12px] border-2 border-line-strong bg-canvas pl-9 text-sm"
                aria-label="Search templates"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => setQ('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-ink-muted transition-colors hover:text-ink"
                  aria-label="Clear search"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
            <div role="tablist" aria-label="Template document type" className="flex items-center gap-1.5">
              {ALL_TYPES.map(t => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={type === t}
                  onClick={() => { setType(t); setCategory(null); }}
                  className={cn(
                    'inline-flex h-10 items-center gap-1.5 rounded-[12px] border-2 px-3 text-xs font-semibold transition-colors',
                    type === t
                      ? 'border-ink bg-ink text-canvas'
                      : 'border-line-strong bg-canvas text-ink-muted hover:bg-tint/40 hover:text-ink',
                  )}
                >
                  {t !== 'all' && <TypeIcon type={t} className="size-3.5" />}
                  {t === 'all' ? 'All' : TYPE_META[t as DocType].label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Template category">
            <button
              type="button"
              onClick={() => setCategory(null)}
              aria-pressed={category === null}
              className={cn(
                'inline-flex h-7 items-center rounded-pill border-2 px-2.5 text-[11px] font-semibold transition-colors',
                category === null
                  ? 'border-ink bg-accent text-on-accent'
                  : 'border-line-strong bg-canvas text-ink-muted hover:border-ink hover:text-ink',
              )}
            >
              All categories
            </button>
            {categoryOptions.map(c => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(category === c ? null : c)}
                aria-pressed={category === c}
                className={cn(
                  'inline-flex h-7 items-center rounded-pill border-2 px-2.5 text-[11px] font-semibold transition-colors',
                  category === c
                    ? 'border-ink bg-accent text-on-accent'
                    : 'border-line-strong bg-canvas text-ink-muted hover:border-ink hover:text-ink',
                )}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        {/* Results grid */}
        <div className="max-h-[52vh] overflow-y-auto px-5 py-4">
          {results.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-muted">
              No templates match that search — try a different word or clear the filters.
            </p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {results.map(t => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => pick(t)}
                    aria-label={`Use the ${t.name} template`}
                    className={cn(
                      'press-lift h-full w-full rounded-[14px] border-2 bg-canvas p-4 text-left transition-colors',
                      selectedId === t.id
                        ? 'border-ink bg-tint/50 hard-shadow-2'
                        : 'border-line-strong hover:border-ink hover:bg-tint/30',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="flex items-center gap-2 font-semibold text-ink">
                        <TypeIcon type={t.type} className="size-4 shrink-0 text-ink-muted" aria-hidden />
                        <span className="leading-snug">{t.name}</span>
                      </span>
                      {selectedId === t.id && (
                        <span className="shrink-0 rounded-pill border-2 border-ink bg-accent px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide text-on-accent">
                          Selected
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-ink-muted">{t.description}</p>
                    <p className="mt-2 line-clamp-2 whitespace-pre-line border-l-2 border-line pl-2.5 font-mono text-[11px] leading-relaxed text-ink-muted/80">
                      {t.structure.split('\n').slice(0, 2).join('\n')}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-pill border-2 border-line-strong px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                        {t.category}
                      </span>
                      <span className="nums rounded-pill border-2 border-line-strong px-2 py-0.5 font-mono text-[10px] font-bold text-ink-muted">
                        {TYPE_META[t.type].label}
                      </span>
                      {t.tags.slice(0, 2).map(tag => (
                        <span key={tag} className="rounded-pill bg-surface px-2 py-0.5 text-[10px] text-ink-muted">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// Re-export for consumers that only need the registry meta (landing gallery).
export { isDocType };
