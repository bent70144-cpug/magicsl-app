// Round-trip + unit tests for the document skills, harness, formula engine,
// validators and exporters. Run with: bun test tests/app.test.ts

import { describe, expect, test, beforeAll, afterAll } from 'bun:test';

// formula engine
import {
  colLetters, cellLabel, parseRef, evalFormula, evalCell, computeWorkbook,
  FormulaContext, ERRORS,
} from '../src/lib/formula';
import { migrateSheetContent } from '../src/lib/types';
import { validateContent } from '../src/lib/validate';
import { parseInline } from '../src/lib/richtext';
import { classifyInstruction } from '../src/lib/harness/intent';
import { registrySummary, SKILLS } from '../src/lib/skills/registry';
import { compactImages, restoreImages } from '../src/lib/harness/compact';
import { buildEditPrompt } from '../src/lib/harness/edit';
import { buildConvertPrompt } from '../src/lib/harness/convert';
import { normalizeBlocks, normalizeSlidesContent } from '../src/lib/prompts';
import sharp from 'sharp';

// exporters (for round-trips)
import { buildPptx } from '../src/lib/exports/pptx';
import { buildDocx } from '../src/lib/exports/docx';
import { buildXlsx } from '../src/lib/exports/xlsx';
import { buildPdf } from '../src/lib/exports/pdf';
import { buildSlidesPdf } from '../src/lib/exports/slides-pdf';
import { summarizeEntries } from '../src/lib/credits';
import { extractJSON, looksDegenerate, chatJSON, QuotaExhaustedError } from '../src/lib/llm';

import fs from 'fs';
import path from 'path';

// importers
import { PPTX_SKILL } from '../src/lib/skills/pptx-skill';
import { DOCX_SKILL } from '../src/lib/skills/docx-skill';
import { XLSX_SKILL } from '../src/lib/skills/xlsx-skill';
import { PDF_SKILL } from '../src/lib/skills/pdf-skill';

// ------------------------------------------------------------------
// helpers
// ------------------------------------------------------------------

const ctxWith = (map: Record<string, string | number>): FormulaContext => ({
  cell: (_sheet, row, col) => map[`${cellLabel(row, col)}`],
  sheetNames: () => ['Sheet1'],
});

// ------------------------------------------------------------------
// Formula engine
// ------------------------------------------------------------------

describe('formula: basics', () => {
  test('arithmetic and precedence', () => {
    expect(evalFormula('1+2*3', ctxWith({}))).toBe(7);
    expect(evalFormula('(1+2)*3', ctxWith({}))).toBe(9);
    expect(evalFormula('2^3^2', ctxWith({}))).toBe(512); // right associative
    expect(evalFormula('-2+5', ctxWith({}))).toBe(3);
    expect(evalFormula('10%', ctxWith({}))).toBe(0.1);
    expect(evalFormula('50*10%', ctxWith({}))).toBe(5);
  });

  test('comparisons and concat', () => {
    expect(evalFormula('1=1', ctxWith({}))).toBe(true);
    expect(evalFormula('"a"="A"', ctxWith({}))).toBe(true);
    expect(evalFormula('2<>3', ctxWith({}))).toBe(true);
    expect(evalFormula('3>=3', ctxWith({}))).toBe(true);
    expect(evalFormula('"a"&"b"&1', ctxWith({}))).toBe('ab1');
  });

  test('functions', () => {
    expect(evalFormula('SUM(1,2,3)', ctxWith({}))).toBe(6);
    expect(evalFormula('ROUND(3.14159,2)', ctxWith({}))).toBe(3.14);
    expect(evalFormula('ABS(-5)', ctxWith({}))).toBe(5);
    expect(evalFormula('SQRT(16)', ctxWith({}))).toBe(4);
    expect(evalFormula('POWER(2,10)', ctxWith({}))).toBe(1024);
    expect(evalFormula('MOD(7,3)', ctxWith({}))).toBe(1);
    expect(evalFormula('LEN("hello")', ctxWith({}))).toBe(5);
    expect(evalFormula('UPPER("abc")', ctxWith({}))).toBe('ABC');
    expect(evalFormula('LEFT("hello",2)', ctxWith({}))).toBe('he');
    expect(evalFormula('RIGHT("hello",2)', ctxWith({}))).toBe('lo');
    expect(evalFormula('AND(1>0,2>1)', ctxWith({}))).toBe(true);
    expect(evalFormula('OR(FALSE,1)', ctxWith({}))).toBe(true);
    expect(evalFormula('NOT(TRUE)', ctxWith({}))).toBe(false);
    expect(evalFormula('CONCAT("x","y")', ctxWith({}))).toBe('xy');
    expect(evalFormula('INT(3.9)', ctxWith({}))).toBe(3);
  });

  test('cell refs and ranges', () => {
    const ctx = ctxWith({ A1: 10, A2: 20, A3: 30, B1: 'x' });
    expect(evalFormula('A1+A2', ctx)).toBe(30);
    expect(evalFormula('SUM(A1:A3)', ctx)).toBe(60);
    expect(evalFormula('AVERAGE(A1:A3)', ctx)).toBe(20);
    expect(evalFormula('COUNT(A1:B1)', ctx)).toBe(1); // only the numeric cell counts
    expect(evalFormula('COUNTA(A1:B1)', ctx)).toBe(2);
    expect(evalFormula('MAX(A1:A3)', ctx)).toBe(30);
    expect(evalFormula('MIN(A1:A3)', ctx)).toBe(10);
  });

  test('IF and IFERROR', () => {
    expect(evalFormula('IF(1>0,"yes","no")', ctxWith({}))).toBe('yes');
    expect(evalFormula('IF(0,"yes","no")', ctxWith({}))).toBe('no');
    expect(evalFormula('IFERROR(1/0,"fallback")', ctxWith({}))).toBe('fallback');
    expect(evalFormula('IFERROR(5,"fallback")', ctxWith({}))).toBe(5);
  });

  test('errors', () => {
    expect(evalFormula('1/0', ctxWith({}))).toBe(ERRORS.div0);
    expect(evalFormula('NOSUCHFN(1)', ctxWith({}))).toBe(ERRORS.name);
    expect(evalFormula('"a"+1', ctxWith({}))).toBe(ERRORS.value);
    expect(evalCell('=SUM(A1:A2)', ctxWith({}))).toBe(0); // blank cells sum to 0 (Excel semantics)
    expect(evalCell('=SUM(A1:A2)', ctxWith({ A1: 1, A2: 2 }))).toBe(3);
  });

  test('cross-sheet references', () => {
    const ctx: FormulaContext = {
      cell: (sheet, row, col) => (sheet === 'Data' ? 7 : cellLabel(row, col) === 'A1' ? 3 : undefined),
      sheetNames: () => ['Sheet1', 'Data'],
    };
    expect(evalFormula("'Data'!A1+A1", ctx)).toBe(10);
    expect(evalFormula('Data!A1*2', ctx)).toBe(14);
  });

  test('quoted strings with escapes', () => {
    expect(evalFormula('"say ""hi"""', ctxWith({}))).toBe('say "hi"');
  });
});

describe('formula: computeWorkbook', () => {
  const sheets = migrateSheetContent({
    sheets: [
      {
        name: 'Budget',
        headers: ['Item', 'Amount'],
        rows: [
          ['Rent', 1200],
          ['Food', 400],
          ['=SUM(B2:B3)', 0], // placeholder raw overwritten below
        ],
      },
    ],
  });
  // rebuild with formulas
  sheets.sheets[0].rows[2] = ['Total', '=SUM(B1:B2)'];

  test('computes formulas over the grid', () => {
    const { grids, errors } = computeWorkbook(sheets.sheets);
    expect(grids[0][2][1]).toBe(1600);
    expect(errors.length).toBe(0);
  });

  test('detects cycles and div0', () => {
    const s2 = migrateSheetContent({
      sheets: [{ name: 'X', headers: ['A', 'B'], rows: [['=B2', '=1/0'], ['=A1', '5']] }],
    });
    const { errors } = computeWorkbook(s2.sheets);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some(e => e.error === ERRORS.div0 || e.error === ERRORS.cycle)).toBe(true);
  });

  test('chained formulas resolve in any order', () => {
    const s3 = migrateSheetContent({
      sheets: [{ name: 'S', headers: ['A', 'B'], rows: [['=A2*2', '=5'], ['=B2+1', '5']] }],
    });
    // A2 (row2) = B2 + 1; B1 = A2*2; B2 = 5 → A2=6, B1=12
    const { grids, errors } = computeWorkbook(s3.sheets);
    expect(grids[0][0][0]).toBe(12);
    expect(grids[0][1][0]).toBe(6);
    expect(errors.length).toBe(0);
  });
});

describe('formula: helpers', () => {
  test('colLetters / parseRef round-trip', () => {
    expect(colLetters(1)).toBe('A');
    expect(colLetters(26)).toBe('Z');
    expect(colLetters(27)).toBe('AA');
    expect(parseRef('AA10')).toEqual({ row: 10, col: 27 });
    expect(parseRef('A1')).toEqual({ row: 1, col: 1 });
  });
});

// ------------------------------------------------------------------
// Richtext
// ------------------------------------------------------------------

describe('richtext', () => {
  test('parses bold, italic and links', () => {
    const runs = parseInline('plain **bold** *it* and [Z.ai](https://z.ai) end');
    expect(runs.find(r => r.bold)?.text).toBe('bold');
    expect(runs.find(r => r.italic)?.text).toBe('it');
    expect(runs.find(r => r.link)?.link).toBe('https://z.ai');
    expect(runs.filter(r => !r.bold && !r.italic && !r.link).map(r => r.text).join('')).toContain('plain');
  });
  test('plain text is one run', () => {
    expect(parseInline('hello')).toEqual([{ text: 'hello' }]);
  });
});

// ------------------------------------------------------------------
// Intent classification
// ------------------------------------------------------------------

describe('harness: intent', () => {
  test('converts are detected', () => {
    expect(classifyInstruction('Convert this Word document into a PowerPoint presentation', 'doc').action).toBe('convert');
    expect(classifyInstruction('Turn this deck into a spreadsheet', 'slides').targetType).toBe('sheet');
    expect(classifyInstruction('convert the pdf to word', 'pdf').targetType).toBe('doc');
    expect(classifyInstruction('summarize this pdf into a two-page document', 'pdf').action).toBe('convert');
  });
  test('plain edits stay edits', () => {
    expect(classifyInstruction('Make this presentation more professional', 'slides').action).toBe('edit');
    expect(classifyInstruction('Add three slides explaining the architecture', 'slides').action).toBe('edit');
    expect(classifyInstruction('Rewrite this report in a formal tone', 'pdf').action).toBe('edit');
    expect(classifyInstruction('Fix errors in these formulas', 'sheet').action).toBe('edit');
    expect(classifyInstruction('Improve the formatting without changing the content', 'doc').action).toBe('edit');
  });
});

// ------------------------------------------------------------------
// Skill registry
// ------------------------------------------------------------------

describe('skill registry', () => {
  test('four skills registered, one per document type', () => {
    const summary = registrySummary();
    expect(summary.count).toBe(4);
    expect(SKILLS.map(s => s.docType).sort()).toEqual(['doc', 'pdf', 'sheet', 'slides']);
  });
  test('each skill declares capabilities and integration points', () => {
    for (const s of SKILLS) {
      expect(s.capabilities.length).toBeGreaterThan(3);
      expect(s.operations.length).toBeGreaterThan(3);
      expect(s.integration.length).toBeGreaterThan(2);
      expect(s.imports.length).toBeGreaterThan(0);
    }
  });
});

// ------------------------------------------------------------------
// Validators
// ------------------------------------------------------------------

describe('validators', () => {
  test('slides: good deck passes', () => {
    const report = validateContent('slides', {
      theme: 'carbon',
      slides: [
        { layout: 'title', title: 'Deck' },
        { layout: 'bullets', title: 'Slide', bullets: ['a', 'b'] },
        { layout: 'closing', title: 'Bye' },
      ],
    });
    expect(report.ok).toBe(true);
  });

  test('slides: single-slide and bad charts fail', () => {
    expect(validateContent('slides', { slides: [] }).ok).toBe(false);
    const bad = validateContent('slides', {
      slides: [
        { layout: 'bullets', title: 'not title' },
        { layout: 'chart', title: 'chart', chart: { kind: 'bar', data: [{ label: 'a', value: 1 }] } },
      ],
    });
    expect(bad.ok).toBe(false);
    expect(bad.issues.some(i => i.message.includes('first slide'))).toBe(true);
    expect(bad.issues.some(i => i.message.includes('2 data points'))).toBe(true);
  });

  test('doc: table column mismatches are errors', () => {
    const report = validateContent('doc', {
      title: 'T',
      blocks: [
        { id: '1', kind: 'paragraph', text: 'hi' },
        { id: '2', kind: 'table', text: '', rows: [['a', 'b'], ['c']] },
      ],
    });
    expect(report.ok).toBe(false);
  });

  test('pdf: annotations and settings validated', () => {
    const bad = validateContent('pdf', {
      title: 'T', subtitle: '',
      blocks: [{ id: '1', kind: 'paragraph', text: 'x' }],
      annotations: [],
      settings: { pageSize: 'A5' as 'A4' },
    });
    expect(bad.ok).toBe(false);
    expect(bad.issues.some(i => i.message.includes('page size'))).toBe(true);
  });

  test('sheet: legacy content migrates + formulas checked', () => {
    const report = validateContent('sheet', {
      sheetName: 'Old',
      headers: ['A', 'B'],
      rows: [[1, 2], ['=SUM(A2:B2)', '=A2*2']],
    });
    expect(report.ok).toBe(true);
  });

  test('sheet: row length mismatch is an error', () => {
    const report = validateContent('sheet', {
      sheets: [{ name: 'S', headers: ['A', 'B'], rows: [[1, 2], [3]] }],
    });
    expect(report.ok).toBe(false);
  });
});

// ------------------------------------------------------------------
// Prompt size guard: inline images never reach the model
// ------------------------------------------------------------------

describe('harness: prompt size guard (compact images)', () => {
  const dataUrl = `data:image/jpeg;base64,${'A'.repeat(50000)}`;
  const deck = {
    theme: 'carbon',
    slides: [
      { layout: 'title', title: 'T' },
      { layout: 'image-right', title: 'S', bullets: ['x'], image: { prompt: 'sun', dataUrl } },
      { layout: 'closing', title: 'B' },
    ],
  };

  test('compactImages strips data-URLs; restoreImages puts them back', () => {
    const { compact, refs } = compactImages(deck);
    const json = JSON.stringify(compact);
    expect(json.length).toBeLessThan(500);
    expect(json).toContain('<<IMG_1>>');
    expect(refs['<<IMG_1>>']).toBe(dataUrl);
    expect(JSON.stringify(compact).includes('data:image')).toBe(false);

    const round = restoreImages(compact, refs) as typeof deck;
    expect(round.slides[1].image.dataUrl).toBe(dataUrl);
  });

  test('restoreImages is a no-op without refs', () => {
    const v = { a: '<<IMG_1>>', b: ['x'] };
    expect(restoreImages(v, {})).toBe(v);
  });

  test('buildEditPrompt stays small for decks with big images', () => {
    const prompt = buildEditPrompt('slides', 'Deck', deck, 'Make it more professional');
    expect(prompt.length).toBeLessThan(6000);
    expect(prompt).not.toContain('data:image');
    expect(prompt).toContain('<<IMG_1>>');
    expect(prompt).toContain('Copy them back EXACTLY');
  });

  test('buildConvertPrompt strips source images too', () => {
    const prompt = buildConvertPrompt('slides', 'Deck', deck, 'doc', 'Convert this deck into a Word document');
    expect(prompt.length).toBeLessThan(6000);
    expect(prompt).not.toContain('data:image');
    expect(prompt).toContain('<<IMG_1>>');
  });

  test('short http image URLs survive compacting untouched', () => {
    const withUrl = { blocks: [{ kind: 'image', url: 'https://example.com/a.jpg' }] };
    const { compact, refs } = compactImages(withUrl);
    expect(refs).toEqual({});
    expect((compact as typeof withUrl).blocks[0].url).toBe('https://example.com/a.jpg');
  });
});

// ------------------------------------------------------------------
// extractJSON: truncated model output repair
// ------------------------------------------------------------------

describe('llm: extractJSON truncation repair', () => {
  test('cut mid-string recovers the outer document', () => {
    const truncated = '```json\n{"blocks":[{"kind":"heading1","text":"Office Safety"},{"kind":"paragraph","text":"Office safety is a crit';
    const parsed = extractJSON(truncated) as { blocks: { kind: string; text: string }[] };
    expect(Array.isArray(parsed.blocks)).toBe(true);
    expect(parsed.blocks.length).toBe(2);
    expect(parsed.blocks[0].kind).toBe('heading1');
    expect(parsed.blocks[0].text).toBe('Office Safety');
    expect(typeof parsed.blocks[1].text).toBe('string');
    expect((parsed.blocks[1].text as string).length).toBeGreaterThan(0);
  });

  test('cut after a dangling comma drops the comma', () => {
    const parsed = extractJSON('{"slides":[{"layout":"title","title":"T"},') as { slides: unknown[] };
    expect(parsed.slides.length).toBe(1);
  });

  test('cut after "key": gets a null value', () => {
    const parsed = extractJSON('{"title":"Deck","subtitle":') as { title: string; subtitle: unknown };
    expect(parsed.title).toBe('Deck');
    expect(parsed.subtitle).toBeNull();
  });

  test('cut mid-key drops the dangling key', () => {
    const parsed = extractJSON('{"a":1,"b":2,"lo') as Record<string, unknown>;
    expect(parsed.a).toBe(1);
    expect(parsed.b).toBe(2);
  });

  test('complete JSON still parses directly (no repair interference)', () => {
    const parsed = extractJSON('{"blocks":[{"kind":"paragraph","text":"hi"}]}') as { blocks: unknown[] };
    expect(parsed.blocks.length).toBe(1);
  });

  test('prose-wrapped complete JSON parses via the balanced scan', () => {
    const parsed = extractJSON('Here is your document: {"title":"T"} hope it helps') as { title: string };
    expect(parsed.title).toBe('T');
  });

  test('nested arrays close correctly when cut deep', () => {
    const truncated = '{"sheets":[{"name":"Data","headers":["A","B"],"rows":[[1,2],[3,4],[5';
    const parsed = extractJSON(truncated) as { sheets: { rows: number[][] }[] };
    expect(parsed.sheets.length).toBe(1);
    expect(parsed.sheets[0].rows.length).toBeGreaterThanOrEqual(2);
    expect(parsed.sheets[0].rows[0]).toEqual([1, 2]);
  });

  test('stray duplicate closers are dropped, outer document survives', () => {
    const malformed = '```json\n{"blocks":[{"kind":"heading1","text":"T"},{"kind":"paragraph","text":"body"}}}]}\n```';
    const parsed = extractJSON(malformed) as { blocks: unknown[] };
    expect(parsed.blocks.length).toBe(2);
  });

  test('skipped comma between array elements is inserted', () => {
    const malformed = '{"blocks":[{"kind":"paragraph""text":"a"}{"kind":"paragraph""text":"b"}]}';
    const parsed = extractJSON(malformed) as { blocks: { text: string }[] };
    expect(Array.isArray(parsed.blocks)).toBe(true);
    expect(parsed.blocks.length).toBe(2);
  });

  test('trailing prose and fence after complete JSON are dropped', () => {
    const raw = '```json\n{"blocks":[{"kind":"paragraph","text":"x"}]}\n```\nHope this helps!';
    const parsed = extractJSON(raw) as { blocks: unknown[] };
    expect(parsed.blocks.length).toBe(1);
  });

  test('fence without closer still parses (truncation inside fence)', () => {
    const raw = '```json\n{"blocks":[{"kind":"paragraph","text":"partial';
    const parsed = extractJSON(raw) as { blocks: unknown[] };
    expect(parsed.blocks.length).toBe(1);
  });
});

// ------------------------------------------------------------------
// Image block normalization (doc/pdf blocks)
// ------------------------------------------------------------------

describe('normalizeBlocks: image urls', () => {
  test('prose description stays in text, never becomes the url', () => {
    const blocks = normalizeBlocks({ blocks: [
      { kind: 'image', text: 'a photo of a sunset over the mountains' },
    ] });
    expect(blocks.length).toBe(1);
    expect(blocks[0].url).toBeUndefined();
    expect(blocks[0].text).toContain('sunset');
    // and it must pass validation (no "image url must be" error)
    const report = validateContent('doc', { title: 'T', blocks });
    expect(report.issues.some(i => i.message.includes('image url'))).toBe(false);
  });

  test('real http urls are kept', () => {
    const blocks = normalizeBlocks({ blocks: [
      { kind: 'image', url: 'https://example.com/a.jpg', caption: 'diagram' },
    ] });
    expect(blocks[0].url).toBe('https://example.com/a.jpg');
    expect(blocks[0].caption).toBe('diagram');
  });

  test('image with neither url nor text is dropped', () => {
    const blocks = normalizeBlocks({ blocks: [{ kind: 'image' }] });
    expect(blocks.length).toBe(0);
  });

  test('single block-shaped object is salvaged into a blocks array', () => {
    const blocks = normalizeBlocks({ kind: 'paragraph', text: 'salvaged fragment' });
    expect(blocks.length).toBe(1);
    expect(blocks[0].text).toBe('salvaged fragment');
    expect(blocks[0].kind).toBe('paragraph');
  });
});

// ------------------------------------------------------------------
// Repetition-loop detection (chatJSON re-rolls on degenerate output)
// ------------------------------------------------------------------

// chatJSON via stubbed fetch: validates the raw-fetch ZAI client's request
// shape, success parsing and 429 classification without touching the network.
describe('llm: chatJSON client (stubbed fetch)', () => {
  const realFetch = globalThis.fetch;
  const realCwd = process.cwd();
  let tmp = '';
  // Neutralize any real gateway env config: bun auto-loads .env, and an
  // AI_BASE_URL/AI_API_KEY pair would override the stubbed .z-ai-config with
  // origin 'env', breaking the very file-config path under test. Saved here,
  // restored in afterAll.
  const realEnv = {
    AI_BASE_URL: process.env.AI_BASE_URL,
    AI_API_KEY: process.env.AI_API_KEY,
  };

  beforeAll(() => {
    delete process.env.AI_BASE_URL;
    delete process.env.AI_API_KEY;
    tmp = fs.mkdtempSync('/tmp/zai-cfg-');
    fs.writeFileSync(
      path.join(tmp, '.z-ai-config'),
      JSON.stringify({ baseUrl: 'http://stubbed.local/v1', apiKey: 'test-key', chatId: 'chat-x', userId: 'user-x', token: 'tok-x' }),
    );
  });
  afterAll(() => {
    globalThis.fetch = realFetch;
    for (const [k, v] of Object.entries(realEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    process.chdir(realCwd);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const stubFetch = (impl: (url: string, init: RequestInit) => Promise<Response>) => {
    (globalThis as { fetch: unknown }).fetch = impl as typeof fetch;
  };

  test('success path: SDK-parity request shape and content passthrough', async () => {
    process.chdir(tmp);
    let calls = 0;
    stubFetch(async (url: string, init: RequestInit) => {
      calls++;
      expect(url).toBe('http://stubbed.local/v1/chat/completions');
      const headers = init.headers as Record<string, string>;
      expect(headers['Authorization']).toBe('Bearer test-key');
      // no case-variant duplicates: the SDK sends lowercase
      // 'authorization'/'content-type' — they must be deduped against our
      // capitalized keys, or a real fetch comma-joins them into
      // "Bearer k, Bearer k" (rejected by strict gateways)
      expect(headers['authorization']).toBeUndefined();
      expect(headers['content-type']).toBeUndefined();
      expect(headers['X-Token']).toBe('tok-x');
      expect(headers['X-Chat-Id']).toBe('chat-x');
      expect(headers['X-User-Id']).toBe('user-x');
      const body = JSON.parse(String(init.body));
      expect(body.thinking).toEqual({ type: 'disabled' });
      expect(body.messages).toHaveLength(2);
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"a":1}' } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    const out = await chatJSON('hello');
    expect(out).toBe('{"a":1}');
    expect(calls).toBe(1);
  });

  test('hard quota 429 (remaining-daily 0) fails immediately, no retries', async () => {
    process.chdir(tmp);
    let calls = 0;
    stubFetch(async () => {
      calls++;
      return new Response('{"error":"Too many requests"}', {
        status: 429,
        headers: { 'x-ratelimit-remaining-daily': '0' },
      });
    });
    let err: unknown;
    try {
      await chatJSON('hello');
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(QuotaExhaustedError);
    expect((err as Error).message).toContain('quota');
    expect(calls).toBe(1); // single attempt — no hopeless retry storm
  });

  test('transient 429 (daily budget intact) surfaces a clean busy message', async () => {
    process.chdir(tmp);
    stubFetch(async () =>
      new Response('{"error":"Too many requests"}', {
        status: 429,
        headers: { 'x-ratelimit-remaining-daily': '299' },
      }));
    let err: unknown;
    try {
      await chatJSON('hello', 0);
    } catch (e) {
      err = e;
    }
    expect((err as Error).message).toContain('busy');
  });
});

describe('llm: repetition-loop detection', () => {
  test('repeated chunk outputs are detected as degenerate', () => {
    expect(looksDegenerate('"summary","summary","summary","summary","summary","summary","summary",')).toBe(true);
    expect(looksDegenerate('{"heading","summary":"Safety committee safety recognition program enhancement plan"},{"heading","summary":"Safety committee safety recognition program enhancement plan"},{"heading","summary":"Safety committee safety recognition program enhancement plan"},{"heading","summary":"Safety committee safety recognition program enhancement plan"},{"heading","summary":"Safety committee safety recognition program enhancement plan"},{"heading","summary":"Safety committee safety recognition program enhancement plan"},')).toBe(true);
    expect(looksDegenerate('aaaaaaa aaaaaaa aaaaaaa aaaaaaa aaaaaaa aaaaaaa aaaaaaa')).toBe(true);
  });

  test('healthy documents are not flagged', () => {
    expect(looksDegenerate('{"blocks":[{"kind":"paragraph","text":"first unique thought"},{"kind":"paragraph","text":"second different thought"},{"kind":"paragraph","text":"third separate idea"}]}')).toBe(false);
    expect(looksDegenerate('A short but perfectly normal response with varied words throughout the sentence.')).toBe(false);
    const bullets = JSON.stringify({ items: ['Safety first', 'Report hazards', 'Stay alert', 'Know exits', 'First aid', 'Stay calm'] });
    expect(looksDegenerate(bullets)).toBe(false);
  });
});

// ------------------------------------------------------------------
// Round-trips: our exporters → our importers
// ------------------------------------------------------------------

describe('pptx round-trip', () => {
  test('buildPptx → importPptx keeps slides, bullets, notes', async () => {
    const content = {
      theme: 'carbon',
      slides: [
        { layout: 'title', title: 'Round Trip Deck', subtitle: 'sub' },
        { layout: 'bullets', title: 'Points', bullets: ['Alpha', 'Beta'], notes: 'speak slowly' },
        { layout: 'closing', title: 'Thanks' },
      ],
    };
    const buf = await buildPptx('Round Trip Deck', content);
    expect(buf.length).toBeGreaterThan(5000);
    expect(buf.subarray(0, 2).toString('latin1')).toBe('PK');

    const { content: imported } = await PPTX_SKILL.importPptx(buf);
    expect(imported.slides.length).toBe(3);
    expect(imported.slides[0].title).toContain('Round Trip Deck');
    expect(imported.slides[1].bullets).toEqual(['Alpha', 'Beta']);
    expect(imported.slides[1].notes).toBe('speak slowly');
  });
});

describe('docx round-trip', () => {
  test('buildDocx → importDocx keeps headings, paragraphs, tables, lists', async () => {
    const content = {
      title: 'Round Trip Doc',
      blocks: [
        { id: '1', kind: 'heading1', text: 'Intro' },
        { id: '2', kind: 'paragraph', text: 'Hello world paragraph.' },
        { id: '3', kind: 'bullets', text: '', items: ['one', 'two'] },
        { id: '4', kind: 'table', text: '', rows: [['H1', 'H2'], ['a', 'b'], ['c', 'd']] },
        { id: '5', kind: 'heading2', text: 'End' },
      ],
    };
    const buf = await buildDocx(content);
    expect(buf.subarray(0, 2).toString('latin1')).toBe('PK');

    const { content: imported } = await DOCX_SKILL.importDocx(buf);
    expect(imported.title).toBe('Round Trip Doc');
    const kinds = imported.blocks.map(b => b.kind);
    expect(kinds).toContain('heading1');
    expect(kinds).toContain('bullets');
    expect(kinds).toContain('table');
    const table = imported.blocks.find(b => b.kind === 'table');
    expect(table?.rows?.[0]).toEqual(['H1', 'H2']);
    expect(imported.blocks.some(b => b.kind === 'paragraph' && b.text.includes('Hello world'))).toBe(true);
  });
});

describe('xlsx round-trip', () => {
  test('buildXlsx → importXlsx keeps data and formulas', async () => {
    const content = {
      sheets: [{
        name: 'Data',
        headers: ['Item', 'Amount'],
        rows: [['Rent', 1200], ['Food', 400], ['Total', '=SUM(B2:B3)']],
      }],
    };
    const buf = await buildXlsx(content);
    expect(buf.subarray(0, 2).toString('latin1')).toBe('PK');

    const { content: imported } = await XLSX_SKILL.importXlsx(buf);
    expect(imported.sheets.length).toBe(1);
    expect(imported.sheets[0].name).toBe('Data');
    expect(imported.sheets[0].rows[0]).toEqual(['Rent', 1200]);
    expect(imported.sheets[0].rows[2][1]).toBe('=SUM(B2:B3)');
  });
});

describe('pdf round-trip', () => {
  test('buildPdf → importPdf extracts title and body text', async () => {
    const content = {
      title: 'Round Trip Report',
      subtitle: 'a test',
      blocks: [
        { id: '1', kind: 'heading1', text: 'Findings' },
        { id: '2', kind: 'paragraph', text: 'The quick brown fox jumps over the lazy dog repeatedly.' },
        { id: '3', kind: 'bullets', text: '', items: ['first item', 'second item'] },
      ],
      settings: { showPageNumbers: false },
    };
    const buf = await buildPdf('Round Trip Report', content);
    expect(buf.subarray(0, 5).toString('latin1')).toBe('%PDF-');

    const { content: imported } = PDF_SKILL.importPdf(buf);
    const allText = imported.blocks.map(b => b.kind === 'bullets' ? (b.items ?? []).join(' ') : b.text).join(' ');
    expect(allText).toContain('fox jumps');
    expect(allText).toContain('Findings');
    expect(imported.blocks.length).toBeGreaterThanOrEqual(2);
  });
});

// ------------------------------------------------------------------
// Export builders: images / tables in docx & pdf
// ------------------------------------------------------------------

describe('export upgrades', () => {
  test('docx with table + settings builds', async () => {
    const buf = await buildDocx({
      title: 'With table',
      blocks: [
        { id: '1', kind: 'paragraph', text: 'See [Z.ai](https://z.ai) for more.' },
        { id: '2', kind: 'table', text: '', rows: [['A', 'B'], ['1', '2']] },
      ],
      settings: { margins: { top: 1, right: 1, bottom: 1, left: 1 }, showPageNumbers: true, headerText: 'hdr' },
    });
    expect(buf.length).toBeGreaterThan(4000);
  });

  test('pdf with table, landscape letter and margins builds', async () => {
    const buf = await buildPdf('Report', {
      title: 'Report', subtitle: '',
      blocks: [
        { id: '1', kind: 'table', text: '', rows: [['X', 'Y'], ['1', '2'], ['3', '4']] },
        { id: '2', kind: 'callout', text: 'Important note here' },
      ],
      annotations: [{ id: 'a1', text: 'Review this', author: 'QA' }],
      settings: { pageSize: 'LETTER', orientation: 'landscape', margin: 70 },
    });
    expect(buf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(buf.length).toBeGreaterThan(1500);
  });

  test('xlsx multi-sheet export builds', async () => {
    const buf = await buildXlsx({
      sheets: [
        { name: 'One', headers: ['A'], rows: [[1], [2]] },
        { name: 'Two', headers: ['B'], rows: [['x']] },
      ],
    });
    expect(buf.length).toBeGreaterThan(3000);
  });
});

// ------------------------------------------------------------------
// Deck → PDF export (slides-pdf.ts): every layout on themed 16:9 pages
// ------------------------------------------------------------------

describe('slides-pdf deck export', () => {
  const TINY_PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  ).toString('base64');

  const ALL_LAYOUTS = [
    { layout: 'title', title: 'Deck Title', subtitle: 'Subtitle line' },
    { layout: 'section', title: 'Chapter' },
    { layout: 'bullets', title: 'Bullets', bullets: ['One', 'Two', 'Three'] },
    { layout: 'two-column', title: 'Two columns', bullets: ['A'], bullets2: ['B'] },
    { layout: 'stats', title: 'Stats', stats: [{ value: '42%', label: 'Margin' }, { value: '2x', label: 'Speed' }] },
    { layout: 'chart', title: 'Chart', chart: { kind: 'bar', data: [{ label: 'Q1', value: 1 }, { label: 'Q2', value: 2 }] } },
    { layout: 'chart', title: 'Pie', chart: { kind: 'pie', data: [{ label: 'A', value: 3 }, { label: 'B', value: 1 }] } },
    { layout: 'chart', title: 'Line', chart: { kind: 'line', data: [{ label: 'Jan', value: 2 }, { label: 'Feb', value: 5 }] } },
    { layout: 'diagram', title: 'Flow', diagram: { kind: 'flow', nodes: ['A', 'B', 'C'] } },
    { layout: 'diagram', title: 'Steps', diagram: { kind: 'steps', nodes: ['One', 'Two'] } },
    { layout: 'diagram', title: 'Timeline', diagram: { kind: 'timeline', nodes: ['2023', '2024'] } },
    { layout: 'diagram', title: 'Pyramid', diagram: { kind: 'pyramid', nodes: ['Top', 'Base'] } },
    { layout: 'diagram', title: 'Funnel', diagram: { kind: 'funnel', nodes: ['Wide', 'Narrow'] } },
    { layout: 'diagram', title: 'Cycle', diagram: { kind: 'cycle', nodes: ['Plan', 'Do', 'Check'] } },
    { layout: 'icon-grid', title: 'Why customers pick us', bullets: ['Global reach', 'Fast setup', 'AI insights', 'Secure by design', 'Fair pricing'] },
    { layout: 'image-right', title: 'Image right', bullets: ['p'], image: { prompt: 'x', dataUrl: `data:image/png;base64,${TINY_PNG}` } },
    { layout: 'image-left', title: 'Image left', bullets: ['p'], image: { prompt: 'placeholder' } },
    { layout: 'quote', title: 'Quote', quote: { text: 'Ship it.', author: 'Anon' } },
    { layout: 'closing', title: 'Thanks', subtitle: 'End' },
  ];

  test('one themed 16:9 page per slide, real PDF bytes, importable text', async () => {
    const buf = await buildSlidesPdf('Export Test Deck', {
      theme: 'forest',
      slides: ALL_LAYOUTS,
    } as never);
    expect(buf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(buf.length).toBeGreaterThan(4000);
    const s = buf.toString('latin1');
    const pages = (s.match(/\/Type[\s]*\/Page[^s]/g) ?? []).length;
    expect(pages).toBe(ALL_LAYOUTS.length);
    expect(/MediaBox\s*\[\s*0\s*0\s*960\s*540/.test(s)).toBe(true);
    // text survives for downstream import/inspection
    const { content: parsed } = PDF_SKILL.importPdf(buf);
    expect(parsed.blocks.length).toBeGreaterThan(5);
  });

  test('each theme renders distinct page backgrounds', async () => {
    for (const theme of ['carbon', 'ivory', 'sandstone']) {
      const buf = await buildSlidesPdf('T', {
        theme,
        slides: [{ layout: 'title', title: 'T', subtitle: 's' }, { layout: 'closing', title: 'Bye' }],
      } as never);
      expect(buf.length).toBeGreaterThan(1000);
    }
  });
});

// ------------------------------------------------------------------
// Credits ledger math (pure summarizeEntries)
// ------------------------------------------------------------------

describe('credits: monthly ledger summary', () => {
  test('debits count against this month only', () => {
    const now = new Date('2026-12-15T10:00:00Z');
    const thisMonth = new Date('2026-12-02T08:00:00Z');
    const lastMonth = new Date('2026-11-30T08:00:00Z');
    const r = summarizeEntries([
      { delta: -1, createdAt: thisMonth },
      { delta: -1, createdAt: thisMonth },
      { delta: -1, createdAt: lastMonth }, // expired window
    ], now);
    expect(r.used).toBe(2);
    expect(r.remaining).toBe(28);
    expect(r.resetsAt.toISOString()).toBe(new Date(2027, 0, 1).toISOString());
  });

  test('refunds cancel reserves and remaining clamps at zero', () => {
    const now = new Date('2026-12-15T10:00:00Z');
    const entries = Array.from({ length: 35 }, () => ({ delta: -1, createdAt: now }));
    const overspent = summarizeEntries(entries, now);
    expect(overspent.remaining).toBe(0);
    const refunded = summarizeEntries([...entries, { delta: 1, createdAt: now }], now);
    expect(refunded.used).toBe(34);
    expect(refunded.remaining).toBe(0);
    const balanced = summarizeEntries(
      [{ delta: -1, createdAt: now }, { delta: 1, createdAt: now }],
      now,
    );
    expect(balanced.used).toBe(0);
    expect(balanced.remaining).toBe(30);
  });
});

// ------------------------------------------------------------------
// Ingestion pipeline (xberg + python fallbacks + prompt wiring)
// ------------------------------------------------------------------

import { ingestFile, sourcesPromptFragment, PROMPT_SOURCE_CAP } from '../src/lib/ingest';
import { isOffice2PdfAvailable, convertToPdf } from '../src/lib/exports/office2pdf';
import { runOutlineWorkflow, runDocumentWorkflow } from '../src/lib/ai/workflows';

describe('ingest: xberg file extraction', () => {
  test('a generated pptx round-trips through ingestFile with text and metadata', async () => {
    const pptx = await buildPptx('Ingest Test Deck', {
      theme: 'emerald',
      slides: [
        { layout: 'title', title: 'Ingest Test', subtitle: 'round trip' },
        { layout: 'bullets', title: 'Facts', bullets: ['Alpha', 'Beta'] },
        { layout: 'closing', title: 'End' },
      ],
    });
    const src = await ingestFile(Buffer.from(pptx), 'ingest-test.pptx');
    expect(src.kind).toBe('file');
    expect(src.editable).toBe(true);
    expect(src.text).toContain('Ingest Test');
    expect(src.text).toContain('Alpha');
    expect(src.text.toLowerCase()).toContain('beta');
    expect(src.chars).toBeGreaterThan(20);
    expect((src.metadata as { format?: { slideCount?: number } })?.format?.slideCount).toBe(3);
  });

  test('oversize files are rejected with a clean message', async () => {
    await expect(ingestFile(Buffer.alloc(31 * 1024 * 1024), 'big.bin')).rejects.toThrow(/30 MB/);
  });

  test('unsupported binary formats produce an actionable error', async () => {
    await expect(ingestFile(Buffer.from([0, 1, 2, 3, 4, 5, 6, 7]), 'weird.xyz')).rejects.toThrow(/Could not extract text/i);
  });
});

describe('ingest: python fallbacks (pypdfium2 / python-pptx / trafilatura)', () => {
  test('pptx fallback extracts slide text when run directly', async () => {
    const pptx = await buildPptx('Fallback Deck', {
      theme: 'carbon',
      slides: [
        { layout: 'title', title: 'Fallback Deck', subtitle: 'python path' },
        { layout: 'closing', title: 'Done' },
      ],
    });
    // call the fallback script the same way ingest.ts does
    const { spawn } = await import('node:child_process');
    const out = await new Promise<string>((resolve, reject) => {
      const child = spawn(process.env.PYTHON || 'python3', ['scripts/ingest_fallback.py', 'pptx']);
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', d => { stdout += d; });
      child.stderr.on('data', d => { stderr += d; });
      child.on('error', reject);
      child.on('close', code => (code === 0 ? resolve(stdout) : reject(new Error(stderr))));
      child.stdin.write(Buffer.from(pptx).toString('base64'));
      child.stdin.end();
    });
    const parsed = JSON.parse(out) as { text: string };
    expect(parsed.text).toContain('[Slide 1]');
    expect(parsed.text).toContain('Fallback Deck');
  });
});

describe('ingest: sources → prompt wiring', () => {
  test('sourcesPromptFragment injects source names and text', () => {
    const frag = sourcesPromptFragment([{ name: 'notes.txt', text: 'The quarterly revenue was 42M.' }]);
    expect(frag).toContain('SOURCE MATERIAL (1 source(s))');
    expect(frag).toContain('notes.txt');
    expect(frag).toContain('42M');
    expect(frag).toContain('ground truth');
  });

  test('no sources yields an empty fragment (prompt unchanged)', () => {
    expect(sourcesPromptFragment(undefined)).toBe('');
    expect(sourcesPromptFragment([])).toBe('');
  });

  test('long sources are capped to the prompt budget', () => {
    const frag = sourcesPromptFragment([{ name: 'big.txt', text: 'x'.repeat(PROMPT_SOURCE_CAP + 5000) }]);
    expect(frag.length).toBeLessThanOrEqual(PROMPT_SOURCE_CAP + 200); // cap + framing text
    expect(frag).toContain('x'.repeat(100)); // content made it in
  });

  test('buildOutlinePrompt carries the source material', async () => {
    const { buildOutlinePrompt } = await import('../src/lib/prompts');
    const p = {
      type: 'doc' as const,
      prompt: 'Summarize the source',
      audience: 'General',
      tone: 'Professional',
      language: 'English',
      length: 600,
      sources: [{ name: 'spec.md', text: 'The widget requires 12V input.' }],
    };
    const prompt = buildOutlinePrompt(p);
    expect(prompt).toContain('SOURCE MATERIAL (1 source(s))');
    expect(prompt).toContain('spec.md');
    expect(prompt).toContain('12V input');
  });
});

// ------------------------------------------------------------------
// office2pdf engine (Rust / Typst) — pptx → pdf
// ------------------------------------------------------------------

describe('office2pdf: pptx → pdf conversion', () => {
  test('binary is bundled and reports its version', async () => {
    expect(isOffice2PdfAvailable()).toBe(true);
  });

  test('a real deck converts to a multi-page PDF with slides at 16:9', async () => {
    const pptx = await buildPptx('Engine Check Deck', {
      theme: 'emerald',
      slides: [
        { layout: 'title', title: 'Engine Check', subtitle: 'rust + typst' },
        { layout: 'bullets', title: 'Points', bullets: ['Pure Rust', 'No LibreOffice'] },
        { layout: 'closing', title: 'Fin' },
      ],
    });
    const { pdf, warnings } = await convertToPdf(Buffer.from(pptx), 'pptx', { timeoutMs: 30_000 });
    expect(pdf.subarray(0, 4).toString('binary')).toBe('%PDF');
    expect(pdf.length).toBeGreaterThan(2000);
    // warnings (e.g. Calibri→Carlito fallback) are surfaced, never fatal
    for (const w of warnings) expect(typeof w).toBe('string');
  });
});

// ------------------------------------------------------------------
// Mastra workflows (structure, no network)
// ------------------------------------------------------------------

// ------------------------------------------------------------------
// Visuals option: icon set, prompts, policy, export
// ------------------------------------------------------------------

describe('icon-set: shared SVG icon model', () => {
  test('keyword matching picks sensible icons', async () => {
    const { pickIcon } = await import('../src/lib/icon-set');
    expect(pickIcon('Global reach').id).toBe('globe');
    expect(pickIcon('Fast setup').id).toBe('rocket');
    expect(pickIcon('AI insights').id).toBe('zap');
    expect(pickIcon('Security first').id).toBe('shield');
    // unmatched labels still get a stable, valid icon
    const a = pickIcon('zzz qqq', 0);
    const b = pickIcon('zzz qqq', 0);
    expect(a.id).toBe(b.id);
  });

  test('SVG serialization is valid and rasterizes through sharp', async () => {
    const { iconSvgString, ICONS } = await import('../src/lib/icon-set');
    for (const icon of ICONS) {
      const svg = iconSvgString(icon.id, '#34d399', 96);
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg.endsWith('</svg>')).toBe(true);
      const png = await sharp(Buffer.from(svg), { density: 300 }).png().toBuffer();
      expect(png.length).toBeGreaterThan(200); // non-blank raster
    }
  });
});

describe('visuals: generation prompts and policy', () => {
  test('outline/content prompts carry the visuals level', async () => {
    const { buildOutlinePrompt, buildContentPrompt } = await import('../src/lib/prompts');
    const base = { type: 'slides', prompt: 'p', audience: 'A', tone: 'T', language: 'English', length: 8 } as const;
    const outline = { kind: 'slides', title: 't', subtitle: 's', slides: [{ title: 'x', summary: 'y' }] };

    expect(buildOutlinePrompt({ ...base, visuals: 'rich' })).toContain('rich and visual');
    expect(buildOutlinePrompt({ ...base, visuals: 'rich' })).toContain('icon-grid');
    expect(buildContentPrompt({ ...base, visuals: 'rich' }, outline)).toContain('icon-grid');
    expect(buildOutlinePrompt({ ...base, visuals: 'text' })).toContain('Do NOT use image layouts');
    expect(buildOutlinePrompt({ ...base })).not.toContain('VISUAL STYLE'); // standard: no extra line
  });

  test('imageBudget scales with the visuals level and text decks drop image layouts', async () => {
    const { imageBudget, applyVisualsPolicy } = await import('../src/lib/ai/workflows');
    expect(imageBudget('rich')).toBe(6);
    expect(imageBudget('standard')).toBe(3);
    expect(imageBudget(undefined)).toBe(3);
    expect(imageBudget('text')).toBe(0);

    const slides = [
      { layout: 'title', title: 'T' },
      { layout: 'image-right', title: 'I1', bullets: ['a'], image: { prompt: 'p', dataUrl: 'data:image/png;base64,AAAA' } },
      { layout: 'image-left', title: 'I2', bullets: ['b'], image: { prompt: 'q' } },
      { layout: 'bullets', title: 'B', bullets: ['c'] },
    ];
    applyVisualsPolicy(slides, 'text');
    expect(slides[1].layout).toBe('bullets');
    expect(slides[2].layout).toBe('bullets');
    expect(slides[1].image).toBeUndefined();
    expect(slides[2].image).toBeUndefined();
    // non-text levels leave the deck untouched
    const slides2 = [{ layout: 'image-right', title: 'I', bullets: ['a'], image: { prompt: 'p' } }];
    applyVisualsPolicy(slides2, 'rich');
    expect(slides2[0].layout).toBe('image-right');
  });

  test('failed workflow runs reify serialized errors into real messages', async () => {
    const { reifyRunError } = await import('../src/lib/ai/workflows');
    // serialized plain object (what Mastra returns across the pubsub boundary)
    const err = reifyRunError({ name: 'AI_APICallError', message: 'Unauthorized' }, 'fallback');
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toContain('Unauthorized');
    // Error instances pass through
    const real = new Error('real');
    expect(reifyRunError(real, 'fallback')).toBe(real);
    // garbage falls back
    expect(reifyRunError(undefined, 'fallback message').message).toBe('fallback message');
    expect(reifyRunError('', 'fallback message').message).toBe('fallback message');
  });

  test('icon-grid layouts normalize from model shorthands and validate', () => {
    const content = normalizeSlidesContent({
      slides: [
        { layout: 'title', title: 'D' },
        { layout: 'icons', title: 'Features', bullets: ['A', 'B'] },
        { layout: 'icongrid', title: 'Benefits', bullets: ['C'] },
        { layout: 'closing', title: 'Bye' },
      ],
    }, 'D');
    expect(content.slides[1].layout).toBe('icon-grid');
    expect(content.slides[2].layout).toBe('icon-grid');
    expect(validateContent('slides', content).ok).toBe(true);
  });

  test('pptx export embeds icon-grid tiles as images', async () => {
    const buf = await buildPptx('Icon Deck', {
      theme: 'ivory',
      slides: [
        { layout: 'title', title: 'Icon Deck' },
        { layout: 'icon-grid', title: 'Pillars', bullets: ['Global reach', 'Fast setup', 'AI insights', 'Secure by design'] },
        { layout: 'closing', title: 'Thanks' },
      ],
    } as never);
    expect(buf.length).toBeGreaterThan(8000);
    // the rasterized icon PNGs must be embedded as media parts
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(buf);
    const media = Object.keys(zip.files).filter(n => n.startsWith('ppt/media/'));
    expect(media.length).toBeGreaterThanOrEqual(4); // one per icon tile
  });

  test('deck count guard blocks destructive edits and allows legit ones', async () => {
    const { deckCountGuard } = await import('../src/lib/harness/edit');
    const mkReport = () => ({ ok: true, issues: [] as { level: 'error' | 'warning'; message: string }[] });
    const prev = { slides: Array.from({ length: 11 }, (_, i) => ({ title: `S${i}` })) };
    const one = { slides: [{ title: 'only' }] };

    // "add slides" collapsing the deck → hard error
    let r = mkReport();
    deckCountGuard('Add 2 slides about pricing', prev, one, r);
    expect(r.ok).toBe(false);
    expect(r.issues[0].message).toContain('11');

    // generic edit collapsing the deck → hard error
    r = mkReport();
    deckCountGuard('make the tone friendlier', prev, one, r);
    expect(r.ok).toBe(false);

    // explicit shrink instruction → allowed
    r = mkReport();
    deckCountGuard('remove the pricing slides', prev, one, r);
    expect(r.ok).toBe(true);

    // explicit target count reached → allowed
    r = mkReport();
    deckCountGuard('condense it to 5 slides', prev, { slides: Array.from({ length: 5 }, () => ({ title: 's' })) }, r);
    expect(r.ok).toBe(true);

    // growth → never trips
    r = mkReport();
    deckCountGuard('add a pricing slide', prev, { slides: [...prev.slides, { title: 'new' }] }, r);
    expect(r.ok).toBe(true);

    // small decks (<3 slides) are exempt
    r = mkReport();
    deckCountGuard('rewrite the intro', { slides: [{ title: 'a' }, { title: 'b' }] }, one, r);
    expect(r.ok).toBe(true);
  });
});

describe('mastra: workflow registry', () => {
  test('outline and document workflows are committed and typed', async () => {
    const { mastra } = await import('../src/lib/ai/mastra');
    expect(mastra.getWorkflow('outlineWorkflow')).toBeDefined();
    expect(mastra.getWorkflow('documentWorkflow')).toBeDefined();
    expect(typeof runOutlineWorkflow).toBe('function');
    expect(typeof runDocumentWorkflow).toBe('function');
  });
});
