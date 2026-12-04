'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FileUp, Loader2, Plus, Upload } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import { api } from '@/lib/client';
import { DocType, StoredDoc, TYPE_META } from '@/lib/types';
import { useApp } from '@/store/app-store';
import { TypeIcon } from '@/components/shared/brand';
import { Chip, VButton } from '@/components/vellum/ui';
import { EmptyState, PageHeader } from '@/components/app/app-primitives';
import { cn } from '@/lib/utils';

interface DocListItem {
  id: string;
  type: DocType;
  title: string;
  prompt: string;
  updatedAt: string;
}

const FILTERS: { value: string; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'slides', label: 'Slides' },
  { value: 'doc', label: 'Docs' },
  { value: 'sheet', label: 'Sheets' },
  { value: 'pdf', label: 'PDFs' },
];

export function Library() {
  const [docs, setDocs] = useState<DocListItem[] | null>(null);
  const [filter, setFilter] = useState('all');
  const [importing, setImporting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const openDocument = useApp(s => s.openDocument);
  const reset = useApp(s => s.reset);

  const load = useCallback(async () => {
    try {
      const res = await api<{ documents: DocListItem[] }>('/api/documents');
      setDocs(res.documents);
    } catch {
      setDocs([]);
      toast.error('Could not load your documents');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const del = async (id: string) => {
    const previous = docs ?? [];
    setDocs(previous.filter(d => d.id !== id));
    try {
      await api(`/api/documents/${id}`, { method: 'DELETE' });
      toast.success('Document deleted');
    } catch {
      setDocs(previous);
      toast.error('Delete failed');
    }
  };

  // ---- file import ----
  const importFile = async (file: File) => {
    setImporting(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch('/api/import', { method: 'POST', body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Import failed (${res.status})`);
      }
      await load();
      openDocument(data);
      toast.success(`Imported "${file.name}"`, {
        description: data?.importIssues?.[0],
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImporting(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const filtered = (docs ?? []).filter(d => filter === 'all' || d.type === filter);

  return (
    <div className="flex-1">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <PageHeader
          title="Library"
          description="Every deck, doc, sheet and PDF you generate or import lives here — autosaved and ready to edit."
          actions={
            <>
              <input
                ref={fileInput}
                type="file"
                accept=".pptx,.docx,.xlsx,.xlsm,.pdf"
                className="hidden"
                onChange={e => {
                  const f = e.target.files?.[0];
                  if (f) void importFile(f);
                }}
                aria-label="Import a document file"
              />
              <VButton
                variant="secondary"
                size="sm"
                onClick={() => fileInput.current?.click()}
                disabled={importing}
              >
                {importing ? <Loader2 className="size-4 animate-spin" /> : <FileUp className="size-4" />}
                Import file
              </VButton>
              <VButton variant="primary" size="sm" onClick={() => reset()}>
                <Plus className="size-4" /> New document
              </VButton>
            </>
          }
        />

        <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-muted">
          <Upload className="size-3.5" aria-hidden="true" />
          Import .pptx, .docx, .xlsx or .pdf — the matching skill parses it and you can edit, restyle or convert it here.
        </p>

        {/* Filter pills */}
        <div className="mt-6 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter documents">
          {FILTERS.map(f => (
            <button
              key={f.value}
              type="button"
              onClick={() => setFilter(f.value)}
              aria-pressed={filter === f.value}
              className={cn(
                'inline-flex h-9 items-center rounded-pill border-2 px-4 text-sm font-semibold transition-colors',
                filter === f.value
                  ? 'border-ink bg-ink text-canvas'
                  : 'border-line-strong bg-canvas text-ink-muted hover:bg-tint/40 hover:text-ink',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        {docs === null ? (
          <div className="mt-10 flex justify-center" aria-label="Loading documents">
            <Loader2 className="size-6 animate-spin text-ink-muted" />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No documents yet"
            body="Generate your first slide deck, document, spreadsheet or PDF — it takes one prompt."
            action={
              <VButton variant="primary" onClick={() => reset()}>
                <Plus className="size-4" /> Create a document
              </VButton>
            }
          />
        ) : (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map(doc => (
              <div
                key={doc.id}
                className="press-lift hard-shadow-2 group cursor-pointer rounded-[16px] border-2 border-ink bg-raised p-5"
                onClick={() => void open(doc)}
                role="button"
                tabIndex={0}
                onKeyDown={e => {
                  if (e.key === 'Enter') void open(doc);
                }}
                aria-label={`Open ${doc.title}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] border-2 border-ink bg-tint text-ink-absolute">
                    <TypeIcon type={doc.type} className="size-5" />
                  </span>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <button
                        type="button"
                        className="flex size-8 items-center justify-center rounded-[8px] text-ink-muted transition-colors hover:bg-signal/10 hover:text-signal-text"
                        onClick={e => e.stopPropagation()}
                        aria-label={`Delete ${doc.title}`}
                      >
                        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </button>
                    </AlertDialogTrigger>
                    <AlertDialogContent onClick={e => e.stopPropagation()} className="border-2 border-ink bg-raised sm:max-w-md">
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete “{doc.title}”?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This removes the document from your library. It cannot be undone.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel className="border-2 border-ink bg-raised">Cancel</AlertDialogCancel>
                        <AlertDialogAction className="border-2 border-ink bg-signal text-[#000001] hover:bg-signal/90">
                          Delete
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
                <h3 className="mt-3 line-clamp-2 font-semibold leading-snug text-ink">{doc.title}</h3>
                <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-ink-muted">
                  {doc.prompt || 'No prompt recorded'}
                </p>
                <div className="mt-4 flex items-center justify-between">
                  <Chip tone="line">
                    <TypeIcon type={doc.type} className="size-3" />
                    {TYPE_META[doc.type].label}
                  </Chip>
                  <span className="nums text-xs text-ink-muted">
                    {formatDistanceToNow(new Date(doc.updatedAt), { addSuffix: true })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  async function open(doc: DocListItem) {
    try {
      const full = await api<StoredDoc>(`/api/documents/${doc.id}`);
      openDocument(full);
    } catch {
      toast.error('Could not open this document');
    }
  }
}
