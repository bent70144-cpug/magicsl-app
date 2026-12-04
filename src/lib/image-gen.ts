import ZAI from 'z-ai-web-dev-sdk';
import sharp from 'sharp';

// Server-side slide image generation via z-ai-web-dev-sdk.
// Images are converted to compressed JPEG data-urls so decks stay lightweight
// and export cleanly to PPTX.
//
// The image service applies a content filter that occasionally rejects
// otherwise harmless slide prompts (false positives). generateSlideImage
// therefore climbs a prompt ladder: the full prompt first, then a shortened
// variant, then a fully generic abstract visual — so decks always end up
// with an image on the slide instead of a placeholder.

const STYLE_SUFFIX =
  'professional presentation visual, clean modern composition, cinematic lighting, no text, high quality, detailed';

/** Generic visual that passes the content filter in practice. */
const SAFE_FALLBACK_PROMPT =
  'abstract modern gradient background with soft geometric shapes, professional presentation visual, clean minimal composition, no text, high quality, detailed';

/** Errors that mean "the prompt was rejected", not "the service is down". */
function isContentFilterRejection(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /contentFilter|1301|sensitive|unsafe/i.test(msg);
}

async function createImage(prompt: string): Promise<string> {
  const zai = await ZAI.create();
  const res = await zai.images.generations.create({
    prompt,
    size: '1152x864',
  });

  const b64 = res.data?.[0]?.base64;
  if (!b64) throw new Error('Image generation returned no data');

  const png = Buffer.from(b64, 'base64');
  const jpg = await sharp(png).jpeg({ quality: 82 }).toBuffer();
  return `data:image/jpeg;base64,${jpg.toString('base64')}`;
}

/**
 * Ordered prompt variants for one image. Rung 2 keeps the subject but drops
 * decorations the filter sometimes objects to; rung 3 abandons the subject
 * entirely so the slide still gets a real visual.
 */
function promptLadder(prompt: string): string[] {
  const trimmed = prompt.trim();
  const firstClause = (trimmed.split(/[.,;:!?\u2014\u2013-]/)[0] ?? trimmed).trim().slice(0, 120);
  const ladder = [
    `${trimmed}, ${STYLE_SUFFIX}`,
    firstClause.length >= 8 ? `${firstClause}, clean modern illustration, professional style` : '',
    SAFE_FALLBACK_PROMPT,
  ].filter(p => p.length > 0);
  return [...new Set(ladder)];
}

export async function generateSlideImage(prompt: string): Promise<string> {
  const ladder = promptLadder(prompt);
  let lastError: unknown;
  for (let attempt = 0; attempt < ladder.length; attempt++) {
    try {
      return await createImage(ladder[attempt]);
    } catch (err) {
      lastError = err;
      console.error(
        `[generateSlideImage] attempt ${attempt + 1}/${ladder.length} failed (prompt: ${ladder[attempt].slice(0, 80)}…):`,
        err instanceof Error ? err.message.slice(0, 200) : err,
      );
      // Only content-filter rejections climb down the ladder — a quota or
      // network error fails fast so the caller can skip the slide.
      if (!isContentFilterRejection(err)) break;
    }
  }
  // Generation is unavailable (service down or persistent filter rejections):
  // fall back to real web images so the slide still gets a visual instead of
  // a placeholder.
  try {
    return await searchSlideImage(prompt);
  } catch (err) {
    console.error('[generateSlideImage] web-image fallback failed:', err instanceof Error ? err.message.slice(0, 160) : err);
  }
  throw lastError instanceof Error ? lastError : new Error('Image generation failed after retries');
}

// ------------------------------------------------------------------
// Web-image fallback (z-ai image search)
// ------------------------------------------------------------------

/** Search query: the subject clause, without style decorations. */
function searchQueryFor(prompt: string): string {
  const clause = (prompt.trim().split(/[.,;:!?\u2014\u2013-]/)[0] ?? prompt).trim();
  return (clause.length >= 12 ? clause : prompt.trim()).slice(0, 100);
}

interface SearchItem {
  original_url?: string;
  caption?: string;
  source?: string;
  original_width?: string;
  original_height?: string;
}

const DOWNLOAD_TIMEOUT_MS = 15_000;
const MIN_WIDTH = 500;

/** Pick a usable web image for the prompt and normalize it to a data-url. */
async function searchSlideImage(prompt: string): Promise<string> {
  const zai = await ZAI.create();
  const res = await zai.images.search.create({ query: searchQueryFor(prompt), count: 8 });

  const items = (res.results ?? []).filter(it => typeof it.original_url === 'string' && /^https?:\/\//.test(it.original_url));
  // larger images first (they survive the 1152x864 cover crop), keep rank order within tiers
  const width = (it: SearchItem) => parseInt(String(it.original_width ?? '0'), 10) || 0;
  const ranked = [...items].sort((a, b) => width(b) - width(a));

  for (const it of ranked.slice(0, 5)) {
    if (width(it) > 0 && width(it) < MIN_WIDTH) continue; // too small, would upscale badly
    try {
      const r = await fetch(it.original_url as string, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
      if (!r.ok) continue;
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 4096) continue; // not a real image
      const jpg = await sharp(buf).resize(1152, 864, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer();
      console.log(`[generateSlideImage] web-image fallback used (source: ${it.source ?? 'unknown'}) for prompt "${prompt.slice(0, 60)}"`);
      return `data:image/jpeg;base64,${jpg.toString('base64')}`;
    } catch {
      // hotlink-blocked or slow host — try the next candidate
    }
  }
  throw new Error('Web-image fallback found no usable image');
}

/**
 * Whether image generation (and the web-image search fallback) can run in
 * this deployment. Both go through the z-ai SDK, which needs a .z-ai-config
 * file that only the sandbox provides — dedicated deployments without the
 * file gracefully skip AI images and lean on the SVG visuals instead.
 */
export async function isImageGenAvailable(): Promise<boolean> {
  try {
    await ZAI.create();
    return true;
  } catch {
    return false;
  }
}

/** Auto-generate images for the first N image slides of a deck (failures skipped). */
export async function fillSlideImages(
  slides: { image?: { prompt: string; dataUrl?: string } }[],
  limit = 3,
): Promise<void> {
  const targets = slides
    .map((s, i) => ({ i, prompt: s.image?.prompt ?? '' }))
    .filter(t => t.prompt.trim().length >= 3 && !slides[t.i].image?.dataUrl)
    .slice(0, limit);

  await Promise.all(targets.map(async t => {
    try {
      const dataUrl = await generateSlideImage(t.prompt);
      slides[t.i].image = { prompt: t.prompt, dataUrl };
    } catch (err) {
      console.error('[fillSlideImages] failed for slide', t.i, err);
    }
  }));
}
