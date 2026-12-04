// Template registry tests — integrity of the 52 blueprints plus the prompt
// plumbing that injects them into generation. Run: bun test tests/templates.test.ts

import { describe, expect, test } from 'bun:test';

import {
  TEMPLATES, TEMPLATE_CATEGORIES, DocTemplate,
  templateById, templatesForType, templateCountsByType, filterTemplates,
  templatePromptFragment, templateTheme, lengthIndexFor,
} from '../src/lib/templates';
import { LENGTH_RANGES, SLIDE_THEMES, isDocType } from '../src/lib/types';
import { buildOutlinePrompt, buildContentPrompt } from '../src/lib/prompts';

const baseParams = (patch: Record<string, unknown> = {}) => ({
  type: 'slides' as const,
  prompt: 'A test prompt',
  audience: 'General',
  tone: 'Professional',
  language: 'English',
  length: 8,
  ...patch,
});

// ------------------------------------------------------------------
// Registry integrity
// ------------------------------------------------------------------

describe('templates: registry integrity', () => {
  test('ships around 50 templates (exactly 52)', () => {
    expect(TEMPLATES.length).toBe(52);
  });

  test('every id is unique and kebab-case', () => {
    const ids = TEMPLATES.map(t => t.id);
    expect(new Set(ids).size).toBe(TEMPLATES.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });

  test('every template has a valid type, category and non-empty fields', () => {
    for (const t of TEMPLATES as DocTemplate[]) {
      expect(isDocType(t.type)).toBe(true);
      expect((TEMPLATE_CATEGORIES as readonly string[]).includes(t.category)).toBe(true);
      expect(t.name.length).toBeGreaterThan(2);
      expect(t.description.length).toBeGreaterThan(10);
      expect(t.prompt.length).toBeGreaterThan(5);
      expect(t.tone.length).toBeGreaterThan(2);
      expect(t.audience.length).toBeGreaterThan(2);
      expect(t.structure.length).toBeGreaterThan(30);
      expect(t.tags.length).toBeGreaterThan(0);
    }
  });

  test('suggested length is always one of the type length options', () => {
    for (const t of TEMPLATES) {
      expect(LENGTH_RANGES[t.type]).toContain(t.length);
    }
  });

  test('structure blueprints have multiple structured lines', () => {
    for (const t of TEMPLATES) {
      const lines = t.structure.split('\n').filter(l => l.trim().length > 0);
      // sheets are column specs (Columns + Guidance = 2 lines); the other
      // kinds carry a numbered section/slide blueprint with 4+ lines
      const min = t.type === 'sheet' ? 2 : 4;
      expect(lines.length).toBeGreaterThanOrEqual(min);
      if (t.type !== 'sheet') {
        // numbered blueprint: most lines start with "N. "
        const numbered = lines.filter(l => /^\d+[.]/.test(l.trim())).length;
        expect(numbered).toBeGreaterThanOrEqual(Math.min(4, lines.length - 1));
      }
    }
  });

  test('themes reference existing slide design systems', () => {
    for (const t of TEMPLATES) {
      if (t.theme !== undefined) {
        expect(t.type).toBe('slides');
        expect(SLIDE_THEMES.some(th => th.id === t.theme)).toBe(true);
      }
      if (t.visuals !== undefined) {
        expect(t.type).toBe('slides');
        expect(['standard', 'rich', 'text']).toContain(t.visuals);
      }
    }
  });

  test('every doc type has templates', () => {
    const counts = templateCountsByType();
    expect(counts.slides).toBe(22);
    expect(counts.doc).toBe(13);
    expect(counts.sheet).toBe(9);
    expect(counts.pdf).toBe(8);
    expect(counts.slides + counts.doc + counts.sheet + counts.pdf).toBe(TEMPLATES.length);
  });

  test('no duplicate template names', () => {
    const names = TEMPLATES.map(t => t.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

// ------------------------------------------------------------------
// Lookups and filters
// ------------------------------------------------------------------

describe('templates: lookups', () => {
  test('templateById finds known ids', () => {
    expect(templateById('startup-pitch-deck')?.name).toBe('Startup Pitch Deck');
    expect(templateById('personal-budget-sheet')?.type).toBe('sheet');
  });

  test('templateById returns undefined for unknown/absent ids', () => {
    expect(templateById('nope-does-not-exist')).toBeUndefined();
    expect(templateById(undefined)).toBeUndefined();
    expect(templateById(null)).toBeUndefined();
    expect(templateById('')).toBeUndefined();
  });

  test('templatesForType only returns that type', () => {
    for (const t of templatesForType('pdf')) expect(t.type).toBe('pdf');
    expect(templatesForType('doc').length).toBe(13);
  });

  test('filterTemplates searches name, description, tags and category', () => {
    expect(filterTemplates({ q: 'pitch' }).length).toBeGreaterThan(0);
    const pitchHits = filterTemplates({ q: 'pitch' });
    for (const t of pitchHits) {
      const hay = `${t.name} ${t.description} ${t.category} ${t.tags.join(' ')}`.toLowerCase();
      expect(hay).toContain('pitch');
    }
    expect(filterTemplates({ type: 'sheet', category: 'Marketing' }).length).toBeGreaterThan(0);
    for (const t of filterTemplates({ type: 'sheet', category: 'Marketing' })) {
      expect(t.type).toBe('sheet');
      expect(t.category).toBe('Marketing');
    }
    expect(filterTemplates({ q: 'zzzzz-never-matches' })).toEqual([]);
  });

  test('lengthIndexFor maps a template length onto the composer index', () => {
    const pitch = templateById('startup-pitch-deck')!; // length 12, slides [5,8,12,16]
    expect(lengthIndexFor(pitch)).toBe(2);
    const memo = templateById('business-memo')!; // length 600, doc [600,1200,2000,3000]
    expect(lengthIndexFor(memo)).toBe(0);
  });
});

// ------------------------------------------------------------------
// Prompt injection
// ------------------------------------------------------------------

describe('templates: prompt plumbing', () => {
  test('templatePromptFragment injects name and structure', () => {
    const frag = templatePromptFragment('startup-pitch-deck');
    expect(frag).toContain('TEMPLATE: Startup Pitch Deck');
    expect(frag).toContain('TEMPLATE STRUCTURE');
    expect(frag).toContain('The ask');
  });

  test('templatePromptFragment is empty without a template', () => {
    expect(templatePromptFragment(undefined)).toBe('');
    expect(templatePromptFragment('bogus')).toBe('');
  });

  test('buildOutlinePrompt includes the template blueprint', () => {
    const p = baseParams({ templateId: 'incident-postmortem', type: 'doc', length: 1200 }) as never;
    const prompt = buildOutlinePrompt(p);
    expect(prompt).toContain('TEMPLATE: Incident Postmortem');
    expect(prompt).toContain('Root cause');
    // and the standard context is still there
    expect(prompt).toContain('TOPIC / REQUEST');
  });

  test('buildContentPrompt includes the template blueprint', () => {
    const p = baseParams({ templateId: 'marketing-budget-sheet', type: 'sheet', length: 15 }) as never;
    const prompt = buildContentPrompt(p, { kind: 'sheet', title: 'Budget', sheetName: 'Budget', description: '', headers: ['Campaign'], rowCount: 15 });
    expect(prompt).toContain('TEMPLATE: Marketing Budget Tracker');
    expect(prompt).toContain('Campaign');
  });

  test('prompts without a template are unchanged (no TEMPLATE line)', () => {
    const p = baseParams() as never;
    const prompt = buildOutlinePrompt(p);
    expect(prompt).not.toContain('TEMPLATE:');
    expect(prompt).toContain('TOPIC / REQUEST');
  });

  test('templateTheme resolves known themes and rejects unknown', () => {
    expect(templateTheme('startup-pitch-deck')).toBe('inkNight');
    expect(templateTheme('business-memo')).toBeUndefined(); // doc template: no theme
    expect(templateTheme('bogus')).toBeUndefined();
  });
});
