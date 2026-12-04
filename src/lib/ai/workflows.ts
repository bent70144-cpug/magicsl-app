// Mastra workflows — the AI generation pipeline of the app.
//
// The two flows the app exposes become observable, step-tracked Mastra
// workflows. Each step calls the app's own battle-tested primitives
// (chatJSON → jsonAgent via the Vercel AI SDK provider, normalize*, validate,
// persist) so the observable behaviour of the HTTP API is unchanged:
//
//   outlineWorkflow   params ──▶ draft-outline (deg. retry ≤3) ──▶ outline
//   documentWorkflow  params+outline ──▶ generate-content (retry ≤3)
//                                    ──▶ validate-persist ──▶ stored doc
//
// Steps deliberately throw instead of swallowing errors: a failed step fails
// the run, and the wrapper re-throws so the HTTP routes keep their exact
// error semantics (credit refunds, clean 500 messages).

import { createWorkflow, createStep } from '@mastra/core/workflows';
import { z } from 'zod';
import { db } from '../db';
import { chatJSON, extractJSON } from '../llm';
import {
  buildContentPrompt, buildOutlinePrompt, normalizeDocContent, normalizeOutline,
  normalizePdfContent, normalizeSheetContent, normalizeSlidesContent,
} from '../prompts';
import { fillSlideImages, isImageGenAvailable } from '../image-gen';
import { templateTheme } from '../templates';
import { DocContent, DocType, GenParams, Outline, PdfContent, SheetContent, SlidesContent, SlidesOutline, StoredDoc, VisualsLevel } from '../types';
import { validateContent } from '../validate';

// Loose structural schemas: the HTTP routes validate strictly (zod body
// schemas), the app's normalizers/validators do semantic validation — the
// workflow schemas only pin the step-to-step data contract.
const genParamsSchema = z.object({
  type: z.enum(['slides', 'doc', 'sheet', 'pdf']),
  prompt: z.string(),
  audience: z.string().optional(),
  tone: z.string().optional(),
  language: z.string().optional(),
  length: z.number(),
  extra: z.string().optional(),
  sources: z.array(z.object({ name: z.string(), text: z.string() })).optional(),
  visuals: z.enum(['standard', 'rich', 'text']).optional(),
  templateId: z.string().optional(),
});

const outlineSchema = z.any();
const contentSchema = z.any();

/**
 * Reify the error of a failed Mastra run into a real Error. Failed runs carry
 * the step error as a serialized plain object ({ name, message, ... }) after
 * it crossed the engine's pubsub boundary — `instanceof Error` is false, so
 * without this the user only ever sees the generic fallback message instead
 * of the actual cause (rate limit, auth, timeout…).
 */
export function reifyRunError(err: unknown, fallback: string): Error {
  if (err instanceof Error) return err;
  if (err && typeof err === 'object') {
    const message = String((err as { message?: unknown }).message ?? '').trim();
    const name = String((err as { name?: unknown }).name ?? '').trim();
    if (message) return new Error(name ? `${name}: ${message}` : message);
  }
  if (typeof err === 'string' && err.trim()) return new Error(err.trim());
  return new Error(fallback);
}

// ------------------------------------------------------------------
// Visuals level → generation behaviour
// ------------------------------------------------------------------

/** How many AI images to generate for a deck at each visuals level. */
export function imageBudget(visuals: VisualsLevel | undefined): number {
  switch (visuals) {
    case 'rich': return 6;
    case 'text': return 0;
    default: return 3;
  }
}

/**
 * Enforce the visuals level on a finished deck: 'text' decks must not carry
 * image layouts at all — the prompt asks the model not to emit them, but if
 * it does anyway the slides are downgraded to plain bullets so no image
 * placeholders leak into the deck.
 */
export function applyVisualsPolicy(slides: { layout?: string; image?: unknown; imagePrompt?: unknown; bullets?: string[] }[], visuals: VisualsLevel | undefined): void {
  if (visuals !== 'text') return;
  for (const s of slides) {
    if (s.layout === 'image-right' || s.layout === 'image-left') {
      s.layout = 'bullets';
    }
    delete s.image;
    delete s.imagePrompt;
  }
}

// ------------------------------------------------------------------
// Outline workflow (/api/generate/outline)
// ------------------------------------------------------------------

const draftOutlineStep = createStep({
  id: 'draft-outline',
  inputSchema: z.object({ params: genParamsSchema }),
  outputSchema: z.object({ outline: outlineSchema }),
  execute: async ({ inputData }) => {
    const params = inputData.params as GenParams;

    const degenerate = (o: Outline): boolean => {
      if (params.type === 'slides') return (o as SlidesOutline).slides.length < 2;
      if (params.type === 'sheet') return ((o as { headers?: string[] }).headers ?? []).length < 2;
      return ((o as { sections?: unknown[] }).sections ?? []).length < 2;
    };

    let outline: Outline | undefined;
    for (let attempt = 0; attempt < 3; attempt++) {
      const raw = await chatJSON(buildOutlinePrompt(params), 2);
      outline = normalizeOutline(params, extractJSON(raw));
      if (!degenerate(outline)) break;
      console.error(`[workflow/outline] attempt ${attempt + 1}: degenerate outline (${JSON.stringify(outline).slice(0, 200)}), retrying. raw head: ${raw.slice(0, 300).replace(/\s+/g, ' ')}`);
    }
    return { outline };
  },
});

export const outlineWorkflow = createWorkflow({
  id: 'outline-generation',
  inputSchema: z.object({ params: genParamsSchema }),
  outputSchema: z.object({ outline: outlineSchema }),
})
  .then(draftOutlineStep)
  .commit();

export async function runOutlineWorkflow(params: GenParams): Promise<Outline> {
  const run = await outlineWorkflow.createRun();
  const result = await run.start({ inputData: { params } });
  if (result.status === 'success') {
    return result.result.outline as Outline;
  }
  // 'failed' carries the step error (serialized); suspended/tripwire/paused do not
  const err = (result as { error?: unknown }).error;
  throw reifyRunError(err, 'Outline generation failed — please try again.');
}

// ------------------------------------------------------------------
// Document workflow (/api/generate/document)
// ------------------------------------------------------------------

const generateContentStep = createStep({
  id: 'generate-content',
  inputSchema: z.object({ params: genParamsSchema, outline: outlineSchema }),
  // params is echoed through so the next step (validate-persist) receives it:
  // Mastra chains steps by passing the previous step's output verbatim.
  outputSchema: z.object({ params: genParamsSchema, content: contentSchema, title: z.string() }),
  execute: async ({ inputData }) => {
    const params = inputData.params as GenParams;
    const outline = normalizeOutline(params, inputData.outline) as Outline;
    let content: unknown;

    if (params.type === 'slides') {
      // Decks are the richest output — retry if the model returns a
      // degenerate (too short) slide array before giving up.
      const outlineSlides = (outline as SlidesOutline).slides?.length ?? 0;
      const minExpected = Math.max(2, Math.min(outlineSlides, 2));
      let slidesContent: SlidesContent | undefined;
      for (let attempt = 0; attempt < 3 && !slidesContent; attempt++) {
        try {
          const attemptRaw = await chatJSON(buildContentPrompt(params, outline), 2);
          const normalized = normalizeSlidesContent(extractJSON(attemptRaw), outline.title);
          if (normalized.slides.length >= minExpected) {
            slidesContent = normalized;
          } else {
            console.error(`[workflow/document] slides attempt ${attempt + 1}: got ${normalized.slides.length}/${outlineSlides} slides`);
          }
        } catch (err) {
          console.error(`[workflow/document] slides attempt ${attempt + 1} failed`, err);
        }
      }
      const slides = slidesContent ?? normalizeSlidesContent({ slides: [] }, outline.title);
      // A selected template can pin the deck's starting design system.
      const tplTheme = templateTheme(params.templateId);
      if (tplTheme) slides.theme = tplTheme;
      // Enforce the user's visuals level, then auto-generate AI images for
      // the first image slides (best effort, budget scales with the level).
      // Deployments without image generation (no sandbox gateway config)
      // automatically fall back to the text-visuals policy so no image
      // placeholders leak into the deck.
      const imageGen = await isImageGenAvailable();
      applyVisualsPolicy(slides.slides, imageGen ? params.visuals : 'text');
      if (imageGen) {
        await fillSlideImages(slides.slides, imageBudget(params.visuals));
      }
      content = slides;
    } else {
      const degenerate = (c: unknown): boolean => {
        if (params.type === 'doc') return ((c as DocContent)?.blocks?.length ?? 0) === 0;
        if (params.type === 'pdf') return ((c as PdfContent)?.blocks?.length ?? 0) === 0;
        if (params.type === 'sheet') {
          const sheets = (c as SheetContent)?.sheets;
          return !sheets?.length || sheets.every(s => !s.rows.length && !s.headers.length);
        }
        return false;
      };

      for (let attempt = 0; attempt < 3 && (content === undefined || degenerate(content)); attempt++) {
        try {
          const raw = await chatJSON(buildContentPrompt(params, outline), 2);
          const data = extractJSON(raw);
          switch (params.type) {
            case 'sheet':
              content = normalizeSheetContent(data, (outline as { headers?: string[] }).headers ?? [], (outline as { rowCount?: number }).rowCount ?? 8);
              break;
            case 'doc':
              content = normalizeDocContent({ ...((data ?? {}) as object), title: (outline as { title: string }).title }, outline.title);
              break;
            case 'pdf':
              content = normalizePdfContent({ ...((data ?? {}) as object), title: (outline as { title: string }).title, subtitle: (outline as { subtitle?: string }).subtitle }, outline.title, (outline as { subtitle?: string }).subtitle ?? '');
              break;
          }
          if (degenerate(content)) {
            console.error(`[workflow/document] ${params.type} attempt ${attempt + 1}: degenerate content (empty blocks/rows), retrying`);
            console.error(`[workflow/document] raw head (${raw.length} chars): ${raw.slice(0, 400).replace(/\s+/g, ' ')}`);
          }
        } catch (err) {
          console.error(`[workflow/document] ${params.type} attempt ${attempt + 1} failed`, err);
        }
      }
      // loop exit leaves the last (possibly still degenerate) content —
      // validation in the next step surfaces the issue to the caller
    }

    // every LLM attempt failed (e.g. rate-limited) — fail cleanly instead of
    // writing undefined content into the database
    if (content === undefined) {
      throw new Error('AI generation failed after retries — the model service may be busy. Please try again.');
    }

    const title = (outline as { title?: string }).title || params.prompt.slice(0, 80);
    return { params, content, title };
  },
});

const validatePersistStep = createStep({
  id: 'validate-persist',
  inputSchema: z.object({ params: genParamsSchema, content: contentSchema, title: z.string() }),
  outputSchema: z.object({ doc: z.any() }),
  execute: async ({ inputData }) => {
    const params = inputData.params as GenParams;
    const content = inputData.content;

    const report = validateContent(params.type, content);
    report.issues.filter(i => i.level === 'error').forEach(i => console.error(`[workflow/document] validation: ${i.message}`));

    const saved = await db.document.create({
      data: {
        type: params.type,
        title: inputData.title.slice(0, 120),
        prompt: params.prompt,
        audience: params.audience ?? 'General',
        tone: params.tone ?? 'Professional',
        language: params.language ?? 'English',
        content: JSON.stringify(content),
      },
    });

    return {
      doc: {
        id: saved.id,
        type: saved.type as DocType,
        title: saved.title,
        prompt: saved.prompt,
        audience: saved.audience,
        tone: saved.tone,
        language: saved.language,
        content,
        createdAt: saved.createdAt?.toISOString?.(),
        updatedAt: saved.updatedAt?.toISOString?.(),
      } satisfies StoredDoc,
    };
  },
});

export const documentWorkflow = createWorkflow({
  id: 'document-generation',
  inputSchema: z.object({ params: genParamsSchema, outline: outlineSchema }),
  outputSchema: z.object({ doc: z.any() }),
})
  .then(generateContentStep)
  .then(validatePersistStep)
  .commit();

export async function runDocumentWorkflow(params: GenParams, outlineInput: unknown): Promise<StoredDoc> {
  const run = await documentWorkflow.createRun();
  const result = await run.start({ inputData: { params, outline: outlineInput } });
  if (result.status === 'success') {
    return result.result.doc as StoredDoc;
  }
  // 'failed' carries the step error (serialized); suspended/tripwire/paused do not
  const err = (result as { error?: unknown }).error;
  throw reifyRunError(err, 'Document generation failed — please try again.');
}
