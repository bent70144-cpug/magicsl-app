'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, FileText, LayoutGrid, Link2, Loader2, Paperclip, Wand2, X, Zap } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Sparkle, VButton } from '@/components/vellum/ui';
import { useApp } from '@/store/app-store';
import { api } from '@/lib/client';
import { DocType, LENGTH_RANGES, TYPE_META, SourceDoc, VisualsLevel, VISUALS_LEVELS, VISUALS_META } from '@/lib/types';
import { DocTemplate, TEMPLATES, lengthIndexFor, templateById } from '@/lib/templates';
import { TemplatePicker } from './template-picker';
import { TypeIcon } from '@/components/shared/brand';
import { cn } from '@/lib/utils';

const AUDIENCES = ['General', 'Business', 'Investors', 'Students', 'Executives', 'Engineers'];
const TONES = ['Professional', 'Friendly', 'Academic', 'Persuasive', 'Casual', 'Bold'];
const LANGUAGES = ['English', '中文', 'Español', 'Français', 'Deutsch', '日本語', 'Português', '한국어'];

const EXAMPLES: Record<DocType, string[]> = {
  slides: [
    'Q3 business review for a SaaS startup',
    'Intro to renewable energy for high-school students',
    'Startup pitch: an AI note-taking app',
  ],
  doc: [
    'Product launch announcement for a smartwatch',
    'Remote work policy for a distributed team',
    'Meeting notes: website redesign kickoff',
  ],
  sheet: [
    'Marketing budget tracker for a small agency',
    'Personal monthly expense planner',
    'Sales pipeline for a B2B team',
  ],
  pdf: [
    'Market research summary: electric vehicles in Europe',
    'Onboarding guide for new employees',
    'Quarterly investor report for a fintech startup',
  ],
};

const LENGTH_LABEL: Record<DocType, string[]> = {
  slides: ['5', '8', '12', '16'],
  doc: ['600', '1,200', '2,000', '3,000'],
  sheet: ['8', '15', '25', '40'],
  pdf: ['4', '6', '8', '12'],
};

const VISUALS_LABEL: Record<VisualsLevel, string> = {
  standard: 'Balanced',
  rich: 'Rich visuals',
  text: 'Text first',
};

interface CreditsInfo { plan: string; limit: number; used: number; remaining: number; resetsAt: string }
interface IngestResponse { source: { name: string; kind: string; text: string; chars: number; tables: number; editable?: boolean; warning?: string } }

const MAX_SOURCES = 8;

export function Composer() {
  const [type, setType] = useState<DocType>('slides');
  const [prompt, setPrompt] = useState('');
  const [lengthIdx, setLengthIdx] = useState(1);
  const [audience, setAudience] = useState('General');
  const [tone, setTone] = useState('Professional');
  const [language, setLanguage] = useState('English');
  const [extra, setExtra] = useState('');
  const [visuals, setVisuals] = useState<VisualsLevel>('rich');
  const [advanced, setAdvanced] = useState(false);
  const [error, setError] = useState('');
  const [credits, setCredits] = useState<CreditsInfo | null>(null);

  // chosen template blueprint (see lib/templates) — shapes the AI outline
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [templateOpen, setTemplateOpen] = useState(false);
  /** true while the prompt textarea still holds a template starter prompt */
  const promptFromTemplate = useRef(false);

  // ingested source material (files / URLs / YouTube) — grounds generation
  const [sources, setSources] = useState<SourceDoc[]>([]);
  const [urlInput, setUrlInput] = useState('');
  const [ingesting, setIngesting] = useState(false);
  const [sourceNote, setSourceNote] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  // monthly presentation credits (Free plan ledger)
  useEffect(() => {
    api<CreditsInfo>('/api/credits')
      .then(setCredits)
      .catch(() => setCredits(null));
  }, []);

  // templates requested from outside the composer (landing gallery cards)
  const templateRequest = useApp(s => s.templateRequest);
  const clearTemplateRequest = useApp(s => s.clearTemplateRequest);
  useEffect(() => {
    if (!templateRequest) return;
    const t = templateById(templateRequest);
    if (t) applyTemplate(t);
    clearTemplateRequest();
  }, [templateRequest]);

  const startGeneration = useApp(s => s.startGeneration);
  const lengths = LENGTH_RANGES[type];
  const length = lengths[lengthIdx];
  const selectedTemplate = templateId ? templateById(templateId) : undefined;
  const quickTemplates = useMemo(() => {
    const pool = TEMPLATES.filter(t => t.type === type);
    // surface the selected template first, then fill up with registry order
    const rest = pool.filter(t => t.id !== templateId);
    const lead = selectedTemplate ? [selectedTemplate] : [];
    return [...lead, ...rest].slice(0, 4);
  }, [type, templateId, selectedTemplate]);

  const applyTemplate = (t: DocTemplate) => {
    setType(t.type);
    setTone(t.tone);
    setAudience(t.audience);
    setLengthIdx(lengthIndexFor(t));
    if (t.visuals) setVisuals(t.visuals);
    // replace the prompt only when it is empty or still a template starter —
    // never clobber something the user wrote themselves
    if (promptFromTemplate.current || !prompt.trim()) {
      setPrompt(t.prompt);
      promptFromTemplate.current = true;
    }
    setTemplateId(t.id);
  };

  const clearTemplate = () => {
    setTemplateId(null);
    if (promptFromTemplate.current) {
      setPrompt('');
      promptFromTemplate.current = false;
    }
  };

  const addSource = (s: IngestResponse['source']) => {
    setSources(prev => [...prev, { name: s.name, text: s.text }].slice(0, MAX_SOURCES));
    setSourceNote(s.warning || '');
  };

  const addUrl = async () => {
    const url = urlInput.trim();
    if (!url) return;
    setIngesting(true);
    setError('');
    try {
      const res = await api<IngestResponse>('/api/ingest', {
        method: 'POST',
        body: JSON.stringify({ url }),
      });
      addSource(res.source);
      setUrlInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that URL');
    } finally {
      setIngesting(false);
    }
  };

  const addFile = async (file: File) => {
    setIngesting(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/ingest', { method: 'POST', body: fd });
      const data = await res.json() as IngestResponse & { error?: string };
      if (!res.ok) throw new Error(data?.error || `Extraction failed (${res.status})`);
      addSource(data.source);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that file');
    } finally {
      setIngesting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const submit = () => {
    const value = prompt.trim();
    if (value.length < 3) {
      setError('Tell us what to create — at least a few words.');
      return;
    }
    setError('');
    startGeneration({
      type,
      prompt: value,
      audience,
      tone,
      language,
      length,
      extra: extra.trim() || undefined,
      visuals: type === 'slides' ? visuals : undefined,
      sources: sources.length > 0 ? sources : undefined,
      templateId: templateId ?? undefined,
    });
  };

  return (
    <section id="create" className="scroll-mt-24" aria-label="Document generator">
      <div className="hard-shadow-4 rounded-[24px] border-2 border-ink bg-raised p-4 sm:p-6">
        {/* Document type - segmented control */}
        <div role="tablist" aria-label="Document type" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(['slides', 'doc', 'sheet', 'pdf'] as DocType[]).map(t => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={type === t}
              onClick={() => setType(t)}
              className={cn(
                'press-lift flex h-11 items-center justify-center gap-2 rounded-[12px] border-2 text-sm font-semibold',
                type === t
                  ? 'border-ink bg-accent text-on-accent hard-shadow-1'
                  : 'border-line-strong bg-canvas text-ink-muted hover:bg-tint/40 hover:text-ink',
              )}
            >
              <TypeIcon type={t} className="size-4" />
              {TYPE_META[t].label}
            </button>
          ))}
        </div>

        {/* Template blueprint — optional starting point that shapes the outline */}
        <div className="mt-3 rounded-[12px] border-2 border-line bg-surface p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-ink-muted">
              <LayoutGrid className="size-3.5" aria-hidden />
              Template
            </span>
            {selectedTemplate ? (
              <span
                className="inline-flex max-w-full items-center gap-1.5 rounded-pill border-2 border-ink bg-accent px-2.5 py-1 text-xs font-semibold text-on-accent"
                title={selectedTemplate.description}
              >
                <TypeIcon type={selectedTemplate.type} className="size-3 shrink-0" aria-hidden />
                <span className="truncate">{selectedTemplate.name}</span>
                <button
                  type="button"
                  onClick={clearTemplate}
                  className="shrink-0 rounded-full p-0.5 transition-colors hover:bg-ink/10"
                  aria-label={`Remove ${selectedTemplate.name} template`}
                >
                  <X className="size-3" />
                </button>
              </span>
            ) : (
              <span className="text-xs text-ink-muted">Optional — start from a proven structure</span>
            )}
            <button
              type="button"
              onClick={() => setTemplateOpen(true)}
              className="press-lift ml-auto inline-flex h-7 items-center gap-1.5 rounded-pill border-2 border-ink bg-raised px-3 text-xs font-semibold text-ink hard-shadow-1"
            >
              <Wand2 className="size-3" aria-hidden />
              Browse all {TEMPLATES.length}
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5" aria-label="Quick templates">
            {quickTemplates.map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => (t.id === templateId ? setTemplateOpen(true) : applyTemplate(t))}
                aria-pressed={t.id === templateId}
                title={t.description}
                className={cn(
                  'inline-flex h-7 max-w-full items-center gap-1.5 rounded-pill border-2 px-2.5 text-xs font-semibold transition-colors',
                  t.id === templateId
                    ? 'border-ink bg-accent text-on-accent'
                    : 'border-line-strong bg-canvas text-ink-muted hover:border-ink hover:text-ink',
                )}
              >
                <TypeIcon type={t.type} className="size-3 shrink-0" aria-hidden />
                <span className="truncate">{t.name}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setTemplateOpen(true)}
              className="inline-flex h-7 items-center rounded-pill border-2 border-dashed border-line-strong px-2.5 text-xs font-semibold text-ink-muted transition-colors hover:border-ink hover:text-ink"
            >
              More…
            </button>
          </div>
          {selectedTemplate && (
            <p className="mt-2 whitespace-pre-line border-l-2 border-line pl-2.5 font-mono text-[11px] leading-relaxed text-ink-muted">
              {selectedTemplate.structure.split('\n').slice(0, 3).join('\n')}
              {selectedTemplate.structure.split('\n').length > 3 && ' …'}
            </p>
          )}
        </div>

        <div className="mt-4">
          <Label htmlFor="prompt" className="sr-only">
            What should we create?
          </Label>
          <Textarea
            id="prompt"
            value={prompt}
            onChange={e => {
              setPrompt(e.target.value);
              promptFromTemplate.current = promptFromTemplate.current && e.target.value === prompt;
              if (error) setError('');
            }}
            placeholder={`Describe your ${TYPE_META[type].plural}… ${TYPE_META[type].hint}`}
            className="min-h-[96px] resize-none rounded-[12px] border-2 border-line-strong bg-canvas p-4 text-[15px] leading-relaxed placeholder:text-ink-muted/70"
            onKeyDown={e => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
            }}
          />
        </div>

        {/* Sources: ingested files / URLs / YouTube captions ground the generation */}
        <div className="mt-3 rounded-[12px] border-2 border-line bg-surface p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-ink-muted">
              <Paperclip className="size-3.5" aria-hidden />
              Sources
            </span>
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              accept=".pdf,.docx,.doc,.pptx,.ppt,.xlsx,.xls,.csv,.txt,.md,.html,.htm,.epub,.odt,.ods,.odp,.rtf,.json"
              onChange={e => {
                const f = e.target.files?.[0];
                if (f) void addFile(f);
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={ingesting || sources.length >= MAX_SOURCES}
              className="press-lift inline-flex h-7 items-center gap-1.5 rounded-pill border-2 border-ink bg-raised px-2.5 text-xs font-semibold text-ink hard-shadow-1 disabled:pointer-events-none disabled:border-line disabled:bg-surface disabled:text-ink-muted disabled:shadow-none"
            >
              <Paperclip className="size-3" aria-hidden />
              Attach file
            </button>
            <div className="flex min-w-[200px] flex-1 items-center gap-1.5">
              <div className="relative flex-1">
                <Link2 className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-muted" aria-hidden />
                <Input
                  value={urlInput}
                  onChange={e => setUrlInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void addUrl();
                    }
                  }}
                  placeholder="Paste a web page or YouTube link…"
                  className="h-7 rounded-pill border-2 border-line-strong bg-canvas pl-8 text-xs"
                  aria-label="Source URL"
                  disabled={ingesting || sources.length >= MAX_SOURCES}
                />
              </div>
              <button
                type="button"
                onClick={() => void addUrl()}
                disabled={ingesting || !urlInput.trim() || sources.length >= MAX_SOURCES}
                className="press-lift inline-flex h-7 items-center rounded-pill border-2 border-ink bg-raised px-3 text-xs font-semibold text-ink hard-shadow-1 disabled:pointer-events-none disabled:border-line disabled:bg-surface disabled:text-ink-muted disabled:shadow-none"
              >
                {ingesting ? <Loader2 className="size-3 animate-spin" /> : 'Add'}
              </button>
            </div>
          </div>
          {sources.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Attached sources">
              {sources.map((s, i) => (
                <li
                  key={`${s.name}-${i}`}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-pill border-2 border-line-strong bg-canvas px-2.5 py-1 text-xs text-ink"
                  title={`${s.name} — ${s.text.length.toLocaleString()} characters of extracted text`}
                >
                  <FileText className="size-3 shrink-0" aria-hidden />
                  <span className="truncate">{s.name}</span>
                  <span className="nums shrink-0 text-ink-muted">{(s.text.length / 1000).toFixed(1)}k</span>
                  <button
                    type="button"
                    onClick={() => setSources(prev => prev.filter((_, idx) => idx !== i))}
                    className="shrink-0 rounded-full p-0.5 text-ink-muted transition-colors hover:text-ink"
                    aria-label={`Remove source ${s.name}`}
                  >
                    <X className="size-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {sourceNote && sources.length > 0 && (
            <p className="mt-1.5 text-[11px] text-ink-muted">{sourceNote}</p>
          )}
          <p className="mt-1.5 text-[11px] text-ink-muted">
            Text, tables and captions are extracted (107+ formats) and used as ground truth for your prompt.
          </p>
        </div>

        {error && <p className="mt-2 text-sm font-medium text-signal-text">{error}</p>}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-ink-muted">Length</span>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Target length">
            {LENGTH_LABEL[type].map((label, i) => (
              <button
                key={label}
                type="button"
                onClick={() => setLengthIdx(i)}
                aria-pressed={lengthIdx === i}
                className={cn(
                  'nums inline-flex h-8 items-center rounded-pill border-2 px-3 font-mono text-[11px] font-bold transition-colors',
                  lengthIdx === i
                    ? 'border-ink bg-ink text-canvas'
                    : 'border-line-strong bg-canvas text-ink-muted hover:bg-tint/40 hover:text-ink',
                )}
              >
                {label}
              </button>
            ))}
            <span className="text-xs text-ink-muted">{TYPE_META[type].lengthLabel}</span>
          </div>
        </div>

        {/* Visuals level — how hard the deck leans on images / SVG icons /
            charts. Only for presentations. */}
        {type === 'slides' && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-ink-muted">Visuals</span>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Visual density">
              {VISUALS_LEVELS.map(v => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setVisuals(v)}
                  aria-pressed={visuals === v}
                  title={VISUALS_META[v].hint}
                  className={cn(
                    'inline-flex h-8 items-center rounded-pill border-2 px-3 text-xs font-semibold transition-colors',
                    visuals === v
                      ? 'border-ink bg-accent text-on-accent'
                      : 'border-line-strong bg-canvas text-ink-muted hover:bg-tint/40 hover:text-ink',
                  )}
                >
                  {VISUALS_LABEL[v]}
                </button>
              ))}
            </div>
            <span className="hidden text-xs text-ink-muted sm:inline">{VISUALS_META[visuals].hint}</span>
          </div>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="audience" className="mb-1.5 text-xs font-semibold text-ink-muted">Audience</Label>
            <Select value={audience} onValueChange={setAudience}>
              <SelectTrigger id="audience" className="h-11 rounded-[12px] border-2 border-line-strong bg-canvas text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {AUDIENCES.map(a => <SelectItem key={a} value={a}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="tone" className="mb-1.5 text-xs font-semibold text-ink-muted">Tone</Label>
            <Select value={tone} onValueChange={setTone}>
              <SelectTrigger id="tone" className="h-11 rounded-[12px] border-2 border-line-strong bg-canvas text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TONES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="language" className="mb-1.5 text-xs font-semibold text-ink-muted">Language</Label>
            <Select value={language} onValueChange={setLanguage}>
              <SelectTrigger id="language" className="h-11 rounded-[12px] border-2 border-line-strong bg-canvas text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LANGUAGES.map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setAdvanced(v => !v)}
          className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-ink-muted transition-colors hover:text-ink"
          aria-expanded={advanced}
        >
          <ChevronDown className={cn('size-3.5 transition-transform', advanced && 'rotate-180')} />
          Additional instructions
        </button>
        {advanced && (
          <div className="mt-2">
            <Input
              value={extra}
              onChange={e => setExtra(e.target.value)}
              placeholder="e.g. Include a competitor table, mention Q3 numbers, use simple English…"
              className="h-11 rounded-[12px] border-2 border-line-strong bg-canvas text-sm"
              aria-label="Additional instructions"
            />
          </div>
        )}

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <kbd className="rounded-[6px] border-2 border-line-strong bg-canvas px-1.5 py-0.5 font-mono text-[10px]">⌘</kbd>
              <span className="mx-0.5">+</span>
              <kbd className="rounded-[6px] border-2 border-line-strong bg-canvas px-1.5 py-0.5 font-mono text-[10px]">Enter</kbd>
              <span className="ml-1.5">to generate</span>
            </span>
            {credits && (
              <span
                className="nums inline-flex items-center gap-1.5 rounded-pill border-2 border-ink bg-canvas px-2.5 py-1 font-mono text-[11px] font-bold text-ink"
                title={`Resets ${new Date(credits.resetsAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`}
              >
                <Zap className="size-3" aria-hidden />
                {credits.remaining} of {credits.limit} credits left
              </span>
            )}
          </p>
          <VButton size="lg" onClick={submit} disabled={credits !== null && credits.remaining <= 0} className="w-full sm:w-auto">
            <Sparkle className="h-4 w-4 text-ink-absolute" />
            Generate {TYPE_META[type].label}
          </VButton>
        </div>
        {credits !== null && credits.remaining <= 0 && (
          <p className="mt-2 text-sm font-medium text-signal-text">
            This month&apos;s {credits.limit} free presentations are used up — generation resumes {new Date(credits.resetsAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}.
          </p>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2" aria-label="Example prompts">
        <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-ink-muted">
          <Wand2 className="size-3.5" /> Try:
        </span>
        {EXAMPLES[type].map(ex => (
          <button
            key={ex}
            type="button"
            onClick={() => {
              setPrompt(ex);
              promptFromTemplate.current = false;
            }}
            className="rounded-pill border-2 border-line-strong bg-canvas px-3 py-1.5 text-xs text-ink-muted transition-colors hover:border-ink hover:text-ink"
          >
            {ex}
          </button>
        ))}
      </div>

      <TemplatePicker
        open={templateOpen}
        onOpenChange={setTemplateOpen}
        selectedId={templateId}
        onSelect={applyTemplate}
      />
    </section>
  );
}
