// Document ingestion & parsing for source material.
//
// The primary engine is @xberg-io/xberg — an in-process NAPI-RS document
// intelligence library covering 107 formats (PDF, Office, HTML, eBooks,
// archives, images with OCR, ...). Dedicated fallbacks cover the gaps:
//
//   - YouTube URLs  -> yt-dlp captions (xberg does not fetch video subs)
//   - PDF/PPTX/URL  -> Python tools (pypdfium2 / python-pptx / trafilatura)
//                      via scripts/ingest_fallback.py, used when xberg fails
//
// The four editable formats (.pptx/.docx/.xlsx/.pdf) keep their richer path:
// /api/import parses them into fully editable documents. Ingestion instead
// extracts flat text+tables that grounds the generation prompts, and the
// response flags `editable` so the UI can offer the import route too.

import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';

// @xberg-io/xberg is imported LAZILY (see loadXberg below): its NAPI-RS
// native binding must only be required when ingestion actually runs. A
// static import forces every route that transitively reaches this module
// (outline, document generation, ...) to dlopen the .node binding at module
// load — one missing shared library then takes down the whole app.
type XbergModule = typeof import('@xberg-io/xberg');

let xbergPromise: Promise<XbergModule> | null = null;

/** Lazy-load the native ingestion engine — only touched on the ingest path. */
function loadXberg(): Promise<XbergModule> {
  if (!xbergPromise) {
    xbergPromise = import('@xberg-io/xberg').catch((err) => {
      xbergPromise = null; // do not cache the failure — next ingest may retry
      throw err;
    });
  }
  return xbergPromise;
}

export interface IngestedSource {
  /** display name: filename, page title, or "YouTube: <title>" */
  name: string;
  kind: 'file' | 'url' | 'youtube';
  /** extracted text (capped at SOURCE_TEXT_CAP) */
  text: string;
  /** text length before capping */
  chars: number;
  /** number of tables found */
  tables: number;
  metadata?: Record<string, unknown>;
  mimeType?: string;
  /** non-fatal notes: fallback used, truncation, no captions… */
  warning?: string;
  /** true when the file could ALSO be imported as an editable document */
  editable?: boolean;
}

export const SOURCE_TEXT_CAP = 60_000;
/** how much source text is actually folded into the generation prompt */
export const PROMPT_SOURCE_CAP = 24_000;

const MAX_FILE_BYTES = 30 * 1024 * 1024;
const MAX_URL_LENGTH = 2048;

const EDITABLE_EXTENSIONS = new Set(['pptx', 'docx', 'xlsx', 'pdf']);
const YT_RE = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?[^#]*v=|shorts\/|live\/)|youtu\.be\/)([\w-]{6,})/i;

const PYTHON = process.env.PYTHON || 'python3';
const YT_DLP = process.env.YT_DLP || 'yt-dlp';

function cap(text: string): { text: string; chars: number; truncated: boolean } {
  const clean = text.replace(/\u0000/g, '').trim();
  if (clean.length <= SOURCE_TEXT_CAP) return { text: clean, chars: clean.length, truncated: false };
  return { text: clean.slice(0, SOURCE_TEXT_CAP), chars: clean.length, truncated: true };
}

function extensionOf(name: string): string {
  const m = name.match(/\.(\w{2,8})$/);
  return m ? m[1].toLowerCase() : '';
}

// ------------------------------------------------------------------
// Python fallback runner (pypdfium2 / python-pptx / trafilatura)
// ------------------------------------------------------------------

function runPython(mode: 'pdf' | 'pptx', bytes: Uint8Array): Promise<{ text: string }>;
function runPython(mode: 'url', url: string): Promise<{ text: string }>;
function runPython(mode: string, arg: Uint8Array | string): Promise<{ text: string }> {
  return new Promise((resolve, reject) => {
    const script = path.join(process.cwd(), 'scripts', 'ingest_fallback.py');
    const args = mode === 'url' ? [script, mode, String(arg)] : [script, mode];
    const child = spawn(PYTHON, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    child.on('error', err => reject(err));
    child.on('close', code => {
      if (code !== 0) {
        reject(new Error(stderr.trim() || `python fallback exited with ${code}`));
        return;
      }
      try {
        const parsed = JSON.parse(stdout) as { text?: string; warning?: string };
        resolve({ text: parsed.text ?? '' });
      } catch {
        reject(new Error('python fallback produced invalid output'));
      }
    });
    if (mode !== 'url' && arg instanceof Uint8Array) {
      child.stdin.write(Buffer.from(arg).toString('base64'));
    }
    child.stdin.end();
  });
}

// ------------------------------------------------------------------
// YouTube captions via yt-dlp
// ------------------------------------------------------------------

/** Parse VTT/SRT captions into plain text, deduping rolling auto-subs. */
function parseCaptions(vtt: string): string {
  const lines: string[] = [];
  let prev = '';
  for (const raw of vtt.split(/\r?\n/)) {
    const line = raw.replace(/<[^>]+>/g, '').trim();
    if (!line) { prev = ''; continue; }
    if (/^(WEBVTT|Kind:|Language:|NOTE)/i.test(line)) continue;
    if (/-->/.test(line)) continue;
    if (/^\d+$/.test(line)) continue;
    if (line !== prev) lines.push(line);
    prev = line;
  }
  return lines.join(' ').replace(/\s+/g, ' ').trim();
}

async function ingestYouTube(url: string, videoId: string): Promise<IngestedSource> {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ytdlp-'));
  try {
    const outBase = path.join(tmp, 'caps');
    const args = [
      '--skip-download',
      '--write-subs', '--write-auto-subs',
      '--sub-langs', 'en.*,en-orig,en',
      '--sub-format', 'vtt/srt/best',
      '--no-playlist',
      '--print', '%(title)s',
      '-o', outBase,
      url,
    ];
    const title = await new Promise<string>((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      const child = spawn(YT_DLP, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error('Fetching the video captions timed out (60s).'));
      }, 60_000);
      (timer as { unref?: () => void }).unref?.();
      child.stdout.on('data', d => { stdout += d; });
      child.stderr.on('data', d => { stderr += d; });
      child.on('error', err => { clearTimeout(timer); reject(new Error(`yt-dlp is not available (${err.message})`)); });
      child.on('close', code => {
        clearTimeout(timer);
        if (code === 0) resolve(stdout.trim().split('\n').pop() ?? `video ${videoId}`);
        else reject(new Error(stderr.trim().slice(0, 200) || 'yt-dlp failed'));
      });
    });

    const files = await fs.readdir(tmp);
    const subFile = files.find(f => f.startsWith('caps.') && /\.(vtt|srt)$/i.test(f));
    if (!subFile) {
      throw new Error('This video has no captions — paste a transcript or use a different source.');
    }
    const vtt = await fs.readFile(path.join(tmp, subFile), 'utf-8');
    const text = parseCaptions(vtt);
    if (!text) throw new Error('Captions were found but contained no usable text.');
    const capped = cap(text);
    return {
      name: `YouTube: ${title}`,
      kind: 'youtube',
      text: capped.text,
      chars: capped.chars,
      tables: 0,
      warning: capped.truncated ? `Captions truncated at ${SOURCE_TEXT_CAP} characters.` : undefined,
    };
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}

// ------------------------------------------------------------------
// Public API
// ------------------------------------------------------------------

export async function ingestFile(buffer: Buffer, filename: string): Promise<IngestedSource> {
  if (buffer.byteLength > MAX_FILE_BYTES) {
    throw new Error('File is larger than 30 MB — extract or split it first.');
  }
  const safeName = filename.replace(/[\\/\0]/g, '_').slice(0, 120) || 'source';
  const ext = extensionOf(safeName);

  // ---- primary: xberg in-process extraction ----
  try {
    const { extract, ExtractInputKind } = await loadXberg();
    const out = await extract({
      kind: ExtractInputKind.Bytes,
      bytes: new Uint8Array(buffer),
      filename: safeName,
    });
    const r = out.results?.[0];
    const rawText = r?.content ?? '';
    if (rawText.trim().length > 0) {
      const capped = cap(rawText);
      return {
        name: safeName,
        kind: 'file',
        text: capped.text,
        chars: capped.chars,
        tables: r?.tables?.length ?? 0,
        metadata: r?.metadata as Record<string, unknown> | undefined,
        mimeType: r?.mimeType,
        editable: EDITABLE_EXTENSIONS.has(ext),
        warning: capped.truncated ? `Text truncated at ${SOURCE_TEXT_CAP} characters (original ${capped.chars}).` : undefined,
      };
    }
    throw new Error('xberg extracted no text');
  } catch (xbergErr) {
    // ---- fallback: python tools for the formats they cover ----
    try {
      if (ext === 'pdf' || ext === 'pptx') {
        const { text } = await runPython(ext, new Uint8Array(buffer));
        if (text.trim().length === 0) throw new Error('no text in fallback extraction');
        const capped = cap(text);
        return {
          name: safeName,
          kind: 'file',
          text: capped.text,
          chars: capped.chars,
          tables: 0,
          editable: EDITABLE_EXTENSIONS.has(ext),
          warning: `Extracted with the Python fallback (${ext === 'pdf' ? 'pypdfium2' : 'python-pptx'}).` +
            (capped.truncated ? ` Truncated at ${SOURCE_TEXT_CAP} characters.` : ''),
        };
      }
      // images and other exotic formats: surface a helpful message instead of
      // a raw engine error
      const msg = xbergErr instanceof Error ? xbergErr.message : String(xbergErr);
      throw new Error(`Could not extract text from ".${ext}" files${msg ? ` (${msg.slice(0, 120)})` : ''}. Supported: documents, spreadsheets, presentations, PDFs, HTML, eBooks and text files.`);
    } catch (fallbackErr) {
      if (fallbackErr instanceof Error && /Could not extract text from/.test(fallbackErr.message)) throw fallbackErr;
      const msg = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
      throw new Error(`Extraction failed for "${safeName}": ${msg.slice(0, 200)}`);
    }
  }
}

export async function ingestUrl(url: string): Promise<IngestedSource> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('That does not look like a valid URL.');
  }
  if (url.length > MAX_URL_LENGTH) throw new Error('URL is too long.');
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http(s) URLs can be ingested.');
  }

  // YouTube → captions via yt-dlp
  const yt = url.match(YT_RE);
  if (yt) {
    return ingestYouTube(url, yt[1]);
  }

  // ---- primary: xberg URL extraction (handles HTML + redirects) ----
  try {
    const { extract, ExtractInputKind } = await loadXberg();
    const out = await extract({ kind: ExtractInputKind.Uri, uri: url });
    const r = out.results?.[0];
    const rawText = r?.content ?? '';
    if (rawText.trim().length === 0) throw new Error('no text extracted');
    const capped = cap(rawText);
    const meta = r?.metadata as Record<string, unknown> | undefined;
    const pageTitle = typeof meta?.title === 'string' && meta.title.trim() ? meta.title.trim() : parsed.hostname;
    return {
      name: pageTitle.slice(0, 120),
      kind: 'url',
      text: capped.text,
      chars: capped.chars,
      tables: r?.tables?.length ?? 0,
      metadata: meta,
      warning: capped.truncated ? `Text truncated at ${SOURCE_TEXT_CAP} characters (original ${capped.chars}).` : undefined,
    };
  } catch {
    // ---- fallback: trafilatura ----
    const { text } = await runPython('url', url);
    if (text.trim().length === 0) {
      throw new Error('No readable content found at that URL — the page may need JavaScript or block robots.');
    }
    const capped = cap(text);
    return {
      name: parsed.hostname,
      kind: 'url',
      text: capped.text,
      chars: capped.chars,
      tables: 0,
      warning: 'Extracted with the trafilatura fallback.' + (capped.truncated ? ` Truncated at ${SOURCE_TEXT_CAP} characters.` : ''),
    };
  }
}

/** Flatten sources into the prompt fragment injected into generation. */
export function sourcesPromptFragment(sources: { name: string; text: string }[] | undefined): string {
  if (!sources?.length) return '';
  const parts: string[] = [];
  let budget = PROMPT_SOURCE_CAP;
  for (const s of sources.slice(0, 8)) {
    if (budget <= 200) break;
    const chunk = s.text.slice(0, budget);
    budget -= chunk.length;
    parts.push(`--- SOURCE: ${s.name} (use as ground truth; prefer its facts, numbers and wording over your own)\n${chunk}`);
  }
  return `SOURCE MATERIAL (${sources.length} source(s)):\n${parts.join('\n\n')}`;
}
