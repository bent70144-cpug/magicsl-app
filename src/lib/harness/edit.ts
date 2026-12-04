// AI-driven contextual editing. Takes the current document content plus a
// natural-language instruction, asks the model for the full edited document
// in the same JSON schema, then normalizes + validates the result. Targeted
// edits never regenerate the file from unrelated content: the current content
// IS the context.

import { chatJSON, extractJSON } from '../llm';
import { compactImages, restoreImages } from './compact';
import { PPTX_SKILL } from '../skills/pptx-skill';
import { XLSX_SKILL } from '../skills/xlsx-skill';
import { DOCX_SKILL } from '../skills/docx-skill';
import { PDF_SKILL } from '../skills/pdf-skill';
import {
  DocContent, DocType, PdfContent, SheetContent, SlidesContent,
  migrateSheetContent,
} from '../types';
import { normalizeDocContent, normalizePdfContent, normalizeSlidesContent } from '../prompts';
import { ValidationReport, validateContent } from '../validate';

const SCHEMA_HINTS: Record<DocType, string> = {
  slides: `${PPTX_SKILL.editGuidance}\nOutput the ENTIRE edited deck as JSON: {"theme":"<keep>","slides":[...]}`,
  sheet: `${XLSX_SKILL.editGuidance}\nOutput the ENTIRE edited workbook as JSON: {"sheets":[...]}. To create a chart, set the sheet's "chart": {"kind":"bar|line|area|pie|donut|radar","caption":optional,"unit":optional,"data":[{"label":"...","value":123}]}.`,
  doc: `${DOCX_SKILL.editGuidance}\nOutput the ENTIRE edited document as JSON.`,
  pdf: `${PDF_SKILL.editGuidance}\nOutput the ENTIRE edited report as JSON.`,
};

export function buildEditPrompt(type: DocType, title: string, content: unknown, instruction: string, language?: string): string {
  // inline images (base64 data-URLs) are replaced by opaque refs — see compact.ts
  const { compact } = compactImages(content);
  return `You are the editing engine of a document studio. Edit the ${type.toUpperCase()} below by following the user's instruction precisely.

${SCHEMA_HINTS[type]}

DOCUMENT TITLE: ${title}
CURRENT CONTENT (JSON):
${JSON.stringify(compact)}

USER INSTRUCTION: ${instruction}

Rules:
- Apply ONLY the requested change; leave everything else exactly as it is.
- Inline images appear as opaque references like <<IMG_1>>. Copy them back EXACTLY as-is, in the same fields — never drop, edit or expand them.
- Never output commentary, markdown fences or explanations — only the JSON document.
- Never invent precise statistics; use clearly plausible, round indicative numbers.
- Keep the output language of the existing content${language ? ` (${language})` : ''} unless the instruction explicitly changes it.`;
}

// ------------------------------------------------------------------
// Normalization of edit results per type
// ------------------------------------------------------------------

const trimSlides = (content: SlidesContent): SlidesContent => ({
  theme: content.theme,
  slides: content.slides.slice(0, 60),
});

export function normalizeEdited(type: DocType, raw: unknown, previous: unknown): unknown {
  switch (type) {
    case 'slides': {
      const prev = (previous ?? {}) as SlidesContent;
      const edited = normalizeSlidesContent(raw, prev.slides?.[0]?.title ?? 'Untitled deck');
      // keep the previous theme unless the model changed it deliberately
      const rawTheme = raw && typeof raw === 'object' ? String((raw as Record<string, unknown>).theme ?? '') : '';
      edited.theme = rawTheme || prev.theme || 'studioMist';
      return trimSlides(edited);
    }
    case 'doc': {
      const prev = (previous ?? {}) as DocContent;
      const edited = normalizeDocContent(raw, prev.title || 'Untitled document');
      edited.settings = prev.settings; // settings only change through the settings UI
      return edited;
    }
    case 'pdf': {
      const prev = (previous ?? {}) as PdfContent;
      const edited = normalizePdfContent(raw, prev.title || 'Untitled report', prev.subtitle ?? '');
      edited.settings = prev.settings;
      edited.annotations = prev.annotations ?? [];
      // re-attach annotations the model may have dropped
      const rawAnn = (raw as Record<string, unknown>)?.annotations;
      if (Array.isArray(rawAnn) && rawAnn.length > 0) {
        edited.annotations = rawAnn
          .map((a: Record<string, unknown>, i: number) => ({
            id: String(a.id ?? `ann-${i}`),
            text: String(a.text ?? ''),
            author: a.author ? String(a.author) : undefined,
            targetBlock: a.targetBlock ? String(a.targetBlock) : undefined,
          }))
          .filter(a => a.text.trim().length > 0);
      }
      return edited;
    }
    case 'sheet': {
      const migrated = migrateSheetContent(raw);
      const prev = migrateSheetContent(previous);
      const sheets = migrated.sheets.map((sheet, si) => {
        const width = sheet.headers.length;
        const rows = sheet.rows.map(row => {
          const cells = [...row];
          while (cells.length < width) cells.push('');
          return cells.slice(0, width);
        });
        const prevChart = prev.sheets[si]?.chart;
        return { ...sheet, rows, ...(sheet.chart ? { chart: sheet.chart } : prevChart ? { chart: prevChart } : {}) };
      });
      return { sheets } satisfies SheetContent;
    }
  }
}

// ------------------------------------------------------------------
// Edit execution with validation + retries on hard failures
// ------------------------------------------------------------------

export interface EditResult {
  content: unknown;
  report: ValidationReport;
  attempts: number;
}

const WORD_NUM: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};

const parseCount = (m: string): number => {
  const n = Number(m);
  if (Number.isFinite(n)) return n;
  return WORD_NUM[m.toLowerCase()] ?? NaN;
};

/**
 * Destructive-edit guard for decks. Models occasionally answer an "add
 * slides" instruction with ONLY the new slides (or a lone title slide); the
 * normalized result validates fine (a single title slide is legal) but it
 * silently destroys the user's deck. Compare the edited slide count against
 * what the instruction plausibly asks for and flag dramatic regressions as
 * hard errors, so the retry loop re-prompts with corrective feedback.
 */
export function deckCountGuard(
  instruction: string,
  previous: unknown,
  edited: unknown,
  report: ValidationReport,
): void {
  const prev = Array.isArray((previous as SlidesContent)?.slides) ? (previous as SlidesContent).slides.length : 0;
  const next = Array.isArray((edited as SlidesContent)?.slides) ? (edited as SlidesContent).slides.length : 0;
  if (prev < 3 || next >= prev) return; // tiny decks or growth can never trip this

  const text = instruction.toLowerCase();
  const removing = /\b(remove|delete|drop|cut|shorten|trim|shrink|condense|reduce|fewer|less|merge|consolidate)\b/.test(text);
  if (removing) return;

  // "add N (more) slides" / "append N slides" — the result must keep at least the previous count
  const addMatch = text.match(/\b(add|append|insert|include)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:more\s*)?slides?\b/);
  if (addMatch) {
    const addN = parseCount(addMatch[2]);
    if (Number.isFinite(addN) && next < prev) {
      report.ok = false;
      report.issues.push({
        level: 'error',
        message: `The instruction asked to ADD ${addMatch[2]} slides, but the edited deck has ${next} slides while the original has ${prev}. Output the COMPLETE deck: all ${prev} original slides plus the ${addMatch[2]} new ones.`,
      });
    }
    return;
  }

  // explicit target count ("make it 5 slides") — the result should reach it
  const targetMatch = text.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+slides\b/);
  if (targetMatch) {
    const target = parseCount(targetMatch[1]);
    if (Number.isFinite(target) && next < Math.min(target, prev)) {
      report.ok = false;
      report.issues.push({
        level: 'error',
        message: `The instruction targets ${targetMatch[1]} slides, but the edited deck has only ${next}. Output the full ${target}-slide deck.`,
      });
    }
    return;
  }

  // generic edit — a deck collapsing to under 60% of its size was never asked for
  if (next < Math.ceil(prev * 0.6)) {
    report.ok = false;
    report.issues.push({
      level: 'error',
      message: `The edited deck dropped from ${prev} to ${next} slides, which the instruction never requested. Output the COMPLETE ${prev}-slide deck with only the requested change applied.`,
    });
  }
}

export async function runEditWithRetry(
  type: DocType,
  title: string,
  content: unknown,
  instruction: string,
  language?: string,
): Promise<EditResult> {
  let lastRaw: string | null = null;
  let lastError = '';

  // keep base64 images out of the prompt; restore them into the result below
  const { compact, refs } = compactImages(content);

  for (let attempt = 0; attempt < 3; attempt++) {
    const feedback = attempt === 0
      ? ''
      : `\nCORRECTION FEEDBACK from the previous attempt (fix these and output the full corrected JSON): ${lastError}`;
    const prompt = buildEditPrompt(type, title, compact, instruction + feedback, language);
    lastRaw = await chatJSON(prompt, 2);
    const parsed = extractJSON(lastRaw);
    const edited = restoreImages(normalizeEdited(type, parsed, content), refs);
    const report = validateContent(type, edited);
    if (type === 'slides') deckCountGuard(instruction, content, edited, report);
    if (report.ok) return { content: edited, report, attempts: attempt + 1 };
    lastError = report.issues.filter(i => i.level === 'error').map(i => i.message).join('; ');
    console.error(`[harness/edit] attempt ${attempt + 1} invalid: ${lastError}`);
  }

  // All attempts failed validation. NEVER apply the broken result — that is
  // how an entire deck gets silently destroyed by one bad model response.
  // Return the untouched previous content plus the issues; the caller shows
  // the user a clear failure and their document stays intact.
  const parsed = lastRaw ? extractJSON(lastRaw) : null;
  const edited = parsed ? restoreImages(normalizeEdited(type, parsed, content), refs) : content;
  const report = validateContent(type, edited);
  if (type === 'slides') deckCountGuard(instruction, content, edited, report);
  if (!report.ok) {
    return { content, report, attempts: 3 };
  }
  return { content: edited, report, attempts: 3 };
}
