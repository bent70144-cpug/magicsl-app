import { NextRequest, NextResponse } from 'next/server';
import { isDocType } from '@/lib/types';
import { TEMPLATE_CATEGORIES, TEMPLATES, templateCountsByType } from '@/lib/templates';

export const runtime = 'nodejs';

// Template registry introspection — the same static registry the composer
// imports client-side, served for programmatic access.
//
//   GET /api/templates                      → all templates
//   GET /api/templates?type=slides          → one document kind
//   GET /api/templates?category=Marketing   → one category
//   GET /api/templates?q=pitch              → free-text search
//   GET /api/templates?id=startup-pitch-deck → single lookup

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (id) {
      const template = TEMPLATES.find(t => t.id === id);
      if (!template) {
        return NextResponse.json({ error: 'Unknown template id' }, { status: 404 });
      }
      return NextResponse.json({ template });
    }

    const type = searchParams.get('type');
    const category = searchParams.get('category');
    const q = searchParams.get('q');

    let templates = TEMPLATES;
    if (type) {
      if (!isDocType(type)) {
        return NextResponse.json({ error: 'Invalid type filter' }, { status: 400 });
      }
      templates = templates.filter(t => t.type === type);
    }
    if (category) {
      templates = templates.filter(t => t.category === category);
    }
    if (q) {
      const needle = q.toLowerCase();
      templates = templates.filter(t =>
        `${t.name} ${t.description} ${t.category} ${t.tags.join(' ')} ${t.type}`.toLowerCase().includes(needle),
      );
    }

    return NextResponse.json({
      count: templates.length,
      total: TEMPLATES.length,
      countsByType: templateCountsByType(),
      categories: TEMPLATE_CATEGORIES,
      templates,
    }, {
      headers: { 'Cache-Control': 'public, max-age=3600' },
    });
  } catch (err) {
    console.error('[templates:list]', err);
    return NextResponse.json({ error: 'Could not load the template registry' }, { status: 500 });
  }
}
