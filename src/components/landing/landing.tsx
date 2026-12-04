'use client';

import {
  ArrowRight, BarChart3, Check, Download, FileDown, FileType, FileText, ImagePlus, Languages,
  LayoutGrid, MonitorPlay, Palette, Pencil, Presentation, Save, Table2,
} from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Composer } from './composer';
import { TypeIcon } from '@/components/shared/brand';
import { Chip, CoralDot, Reveal, SectionHead, Sparkle, Squiggle, VButton } from '@/components/vellum/ui';
import { useApp } from '@/store/app-store';
import { TEMPLATES, templateById } from '@/lib/templates';

const FORMATS = [
  {
    type: 'slides' as const,
    title: 'Slides',
    desc: 'Full presentation decks — title, section and closing slides, bullets, charts, diagrams, big-number stats, quotes, AI-generated images and speaker notes across six design systems.',
    points: ['Charts: bar, line, pie, donut, radar', 'Diagrams: flow, timeline, pyramid, funnel, cycle', 'AI-generated images & stat callouts', 'Export to PowerPoint (.pptx)'],
  },
  {
    type: 'doc' as const,
    title: 'Docs',
    desc: 'Structured documents with headings, paragraphs, bullet groups, quotes and highlighted callouts.',
    points: ['Six content block types', 'Reorder & restyle blocks', 'Autosave while you edit', 'Export to Word (.docx) or PDF'],
  },
  {
    type: 'sheet' as const,
    title: 'Sheets',
    desc: 'Data spreadsheets with realistic values, numeric columns, a real formula engine and a clean zebra-striped layout.',
    points: ['Edit any cell inline', 'Formulas compute live', 'Automatic column sums', 'Export to Excel (.xlsx)'],
  },
  {
    type: 'pdf' as const,
    title: 'PDFs',
    desc: 'Formatted reports on a real paper layout — title block, styled sections and paginated output.',
    points: ['Paper-style preview', 'Quotes, callouts & bullet blocks', 'Automatic pagination', 'Export to PDF (.pdf)'],
  },
];

const FEATURES = [
  { icon: LayoutGrid, title: '52 templates', desc: 'Start from a proven blueprint — pitch decks, QBRs, postmortems, budget trackers and more — or write from scratch.' },
  { icon: Pencil, title: 'Fully editable', desc: 'Every generated word lives in an editor. Change titles, swap bullets, edit chart data — then download.' },
  { icon: Download, title: 'Native file exports', desc: 'Real PPTX, DOCX, XLSX and PDF files — open them straight into PowerPoint, Word, Excel or any reader.' },
  { icon: BarChart3, title: 'Data visuals', desc: 'Decks come alive with native charts, six diagram types, big-number stat rows and pull quotes.' },
  { icon: ImagePlus, title: 'AI images', desc: 'Image slides get a generated picture from your prompt — regenerate or restyle any of them with one click.' },
  { icon: MonitorPlay, title: 'Present mode', desc: 'Rehearse right in the browser — fullscreen presenting with arrow-key navigation.' },
  { icon: Palette, title: 'Six design systems', desc: 'Studio Mist to Ink Night, applied to previews, present mode and the exported files alike.' },
  { icon: Languages, title: '8+ languages', desc: 'Write your prompt in the language you need the document in. The output follows.' },
  { icon: Save, title: 'Autosave library', desc: 'Documents land in your library and stay in sync while you edit.' },
];

const STEPS = [
  { n: '01', title: 'Pick a format or template', desc: 'Choose slides, doc, sheet or PDF — or start from one of 52 templates that pre-sets tone, length and structure.' },
  { n: '02', title: 'Review the outline', desc: 'The AI proposes a structure first. Read it, tweak headings, or regenerate until the skeleton feels right.' },
  { n: '03', title: 'Edit & download', desc: 'A complete document opens in the editor. Polish anything, then export a real PPTX, DOCX, XLSX or PDF file.' },
];

const FAQS = [
  { q: 'What exactly do I get to download?', a: 'A real file generated from your edited document: .pptx for slides, .docx for docs, .xlsx for sheets and .pdf for reports. Docs can also be exported as PDF. All files open directly in PowerPoint, Word, Excel or any PDF reader.' },
  { q: 'What is a template?', a: 'A template is a proven blueprint for a document type — a pitch deck, a postmortem, a budget tracker and 49 more. Picking one pre-sets the tone, audience and length, drops a starter prompt into the box, and guides the AI to follow that structure. Everything stays fully editable.' },
  { q: 'Can I edit the content after it is generated?', a: 'Yes — that is the point. Every title, bullet, paragraph, callout, block and spreadsheet cell is editable in the studio. Changes autosave to your library, and downloads always reflect your latest edits.' },
  { q: 'How does the two-step generation work?', a: 'First the AI drafts an outline — slide titles, document sections or column headers — so you can check the structure before the full content is written. Edit the outline, regenerate it, or approve it to continue.' },
  { q: 'Which languages can I generate in?', a: 'The composer supports English, Chinese, Spanish, French, German, Japanese, Portuguese and Korean. Whatever you select is the language the entire document is written in.' },
  { q: 'What happens if generation fails?', a: 'Nothing is charged for a failed run — the reserved credit is auto-refunded to your ledger, and you can retry immediately.' },
  { q: 'Are my documents stored anywhere?', a: 'Generated documents are saved in your private library on this instance so you can return and keep editing them. Nothing is shared publicly.' },
];

// curated ids for the landing gallery — one flagship per kind plus popular picks
const GALLERY_TEMPLATE_IDS = [
  'startup-pitch-deck', 'quarterly-business-review', 'classroom-lesson-deck', 'incident-postmortem',
  'marketing-budget-sheet', 'personal-budget-sheet', 'market-research-report', 'sales-quote-pdf',
];

export function Landing() {
  const reset = useApp(s => s.reset);
  const requestTemplate = useApp(s => s.requestTemplate);

  const scrollToCreate = () => {
    reset();
    requestAnimationFrame(() => {
      document.getElementById('create')?.scrollIntoView({ behavior: 'smooth' });
    });
  };

  // Apply a template from the gallery and jump to the composer
  const applyGalleryTemplate = (id: string) => {
    const tpl = templateById(id);
    if (!tpl) return;
    requestTemplate(id);
    requestAnimationFrame(() => {
      document.getElementById('create')?.scrollIntoView({ behavior: 'smooth' });
    });
  };

  return (
    <div className="flex-1">
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="bg-dots bg-dots-fade pointer-events-none absolute inset-0 -z-10" aria-hidden="true" />
        <div className="mx-auto max-w-7xl px-4 pb-20 pt-14 sm:px-6 sm:pt-20 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <Reveal>
              <Chip tone="tint">
                <Sparkle className="h-3 w-3 text-ink-absolute" aria-hidden="true" />
                AI presentation studio
              </Chip>
            </Reveal>
            <Reveal delay={60}>
              <h1 className="mt-6 font-display text-[clamp(2.9rem,8vw,5.4rem)] leading-[1.02] tracking-[-0.02em] text-ink">
                Type the topic.
                <br />
                Keep the craft<CoralDot className="mb-2 ml-1 inline-block align-baseline" />
              </h1>
            </Reveal>
            <Reveal delay={120}>
              <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-ink-muted">
                Vellum turns one prompt into an editable{' '}
                <strong className="font-semibold text-ink">deck</strong>, <strong className="font-semibold text-ink">doc</strong>,{' '}
                <strong className="font-semibold text-ink">sheet</strong> or <strong className="font-semibold text-ink">PDF</strong> —
                and exports it as a real PPTX, DOCX, XLSX or PDF file. What you see is what they get.
              </p>
            </Reveal>
            <Reveal delay={160}>
              <div className="mt-6 flex justify-center">
                <Squiggle aria-hidden="true" />
              </div>
            </Reveal>
          </div>
          <Reveal delay={200} variant="pop" className="mx-auto mt-10 max-w-3xl">
            <Composer />
          </Reveal>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="scroll-mt-24 border-t-2 border-ink bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <SectionHead kicker="How it works" title="From one line to a finished file" lede="Three steps, no sign-up, no credit card." />
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <Reveal key={step.n} delay={i * 80} className="h-full">
                <div className="press-lift hard-shadow-2 h-full rounded-[16px] border-2 border-ink bg-raised p-6">
                  <span className="inline-flex h-9 items-center rounded-pill border-2 border-ink bg-ink px-3 font-mono text-[11px] font-bold text-canvas">
                    {step.n}
                  </span>
                  <h3 className="mt-4 font-display text-xl text-ink">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-muted">{step.desc}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Four formats */}
      <section id="formats" className="scroll-mt-24">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <SectionHead kicker="Formats" title="One prompt. Four documents." lede="Each format gets a purpose-built editor and a native file export." />
          <div className="mt-12 grid gap-6 sm:grid-cols-2">
            {FORMATS.map((f, i) => (
              <Reveal key={f.type} delay={i * 60} className="h-full">
                <div className="press-lift hard-shadow-2 h-full rounded-[20px] border-2 border-ink bg-raised p-6">
                  <div className="flex items-center gap-3">
                    <span className="flex size-11 items-center justify-center rounded-[12px] border-2 border-ink bg-tint text-ink-absolute">
                      <TypeIcon type={f.type} className="size-5" />
                    </span>
                    <h3 className="font-display text-2xl text-ink">{f.title}</h3>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-ink-muted">{f.desc}</p>
                  <ul className="mt-5 space-y-2.5">
                    {f.points.map(p => (
                      <li key={p} className="flex items-start gap-2.5 text-sm">
                        <span className="mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-[6px] border-2 border-ink bg-lime">
                          <Check className="size-3 text-ink-absolute" strokeWidth={3.5} aria-hidden="true" />
                        </span>
                        <span className="text-ink-muted">{p}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Template gallery */}
      <section id="templates" className="scroll-mt-24 border-t-2 border-ink bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <SectionHead
            kicker="Templates"
            title={`Start from one of ${TEMPLATES.length} templates`}
            lede="Pitch decks, postmortems, budget trackers, research reports — proven structures that shape the outline for you. Everything stays fully editable."
          />
          <div className="mt-12 grid gap-6 sm:grid-cols-2">
            {GALLERY_TEMPLATE_IDS.map((id, i) => {
              const t = templateById(id);
              if (!t) return null;
              return (
                <Reveal key={t.id} delay={(i % 2) * 60} className="h-full">
                  <button
                    type="button"
                    onClick={() => applyGalleryTemplate(t.id)}
                    className="press-lift hard-shadow-2 h-full w-full rounded-[20px] border-2 border-ink bg-raised p-6 text-left transition-colors hover:bg-tint/30"
                    aria-label={`Use the ${t.name} template`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-3">
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-[12px] border-2 border-ink bg-tint text-ink-absolute">
                          <TypeIcon type={t.type} className="size-5" />
                        </span>
                        <span className="font-display text-xl text-ink">{t.name}</span>
                      </span>
                      <span className="shrink-0 rounded-pill border-2 border-line-strong px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                        {t.category}
                      </span>
                    </div>
                    <p className="mt-3 text-sm leading-relaxed text-ink-muted">{t.description}</p>
                    <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
                      Use this template
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </span>
                  </button>
                </Reveal>
              );
            })}
          </div>
          <div className="mt-8 text-center">
            <VButton variant="secondary" onClick={scrollToCreate}>
              Browse all {TEMPLATES.length} in the composer
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </VButton>
          </div>
        </div>
      </section>

      {/* Feature grid */}
      <section className="border-t-2 border-ink bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <SectionHead kicker="Studio" title="Built for real work" lede="The polish of a design tool with the speed of a prompt box." />
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f, i) => (
              <Reveal key={f.title} delay={(i % 4) * 60} className="h-full">
                <div className="h-full rounded-[16px] border-2 border-line-strong bg-raised p-5 transition-colors hover:border-ink">
                  <span className="flex size-9 items-center justify-center rounded-[10px] border-2 border-ink bg-canvas text-ink">
                    <f.icon className="size-4" aria-hidden="true" />
                  </span>
                  <h3 className="mt-3 font-semibold text-ink">{f.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{f.desc}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Export strip */}
      <section className="border-t-2 border-ink">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-3 px-4 py-10 sm:px-6 lg:px-8">
          <span className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-ink-muted">
            <FileDown className="size-4" aria-hidden="true" />
            What you see is what they get
          </span>
          <Chip><Presentation className="size-3.5" aria-hidden="true" /> .pptx</Chip>
          <Chip><FileText className="size-3.5" aria-hidden="true" /> .docx</Chip>
          <Chip><Table2 className="size-3.5" aria-hidden="true" /> .xlsx</Chip>
          <Chip><FileType className="size-3.5" aria-hidden="true" /> .pdf</Chip>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-24 border-t-2 border-ink bg-surface">
        <div className="mx-auto max-w-3xl px-4 py-20 sm:px-6">
          <SectionHead kicker="FAQ" title="Frequently asked questions" />
          <Accordion type="single" collapsible className="mt-10">
            {FAQS.map((f, i) => (
              <AccordionItem key={i} value={`q-${i}`} className="border-b-2 border-line">
                <AccordionTrigger className="text-left text-base font-semibold text-ink hover:no-underline">
                  {f.q}
                </AccordionTrigger>
                <AccordionContent className="text-sm leading-relaxed text-ink-muted">{f.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t-2 border-ink bg-ink">
        <div className="bg-dots pointer-events-none absolute inset-0 opacity-[0.15]" aria-hidden="true" />
        <div className="relative mx-auto max-w-7xl px-4 py-20 text-center sm:px-6 lg:px-8">
          <h2 className="font-display text-4xl leading-[1.04] tracking-[-0.02em] text-mist sm:text-5xl">
            Ready to make your next deck?
          </h2>
          <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed text-mist/70">
            One prompt is all it takes. Every generation is 1 credit — auto-refunded if it fails.
          </p>
          <div className="mt-8">
            <VButton variant="primary" size="lg" onClick={scrollToCreate} className="hard-shadow-lilac">
              Create your first deck
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </VButton>
          </div>
        </div>
      </section>
    </div>
  );
}
