import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runOutlineWorkflow } from '@/lib/ai/workflows';
import { GenParams, isDocType } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 300;

const bodySchema = z.object({
  type: z.string().refine(isDocType, { message: 'Invalid document type' }),
  prompt: z.string().trim().min(3).max(2000),
  audience: z.string().trim().min(1).max(60).default('General'),
  tone: z.string().trim().min(1).max(60).default('Professional'),
  language: z.string().trim().min(1).max(40).default('English'),
  length: z.number().int().min(1).max(4000),
  extra: z.string().trim().max(1000).optional().default(''),
  visuals: z.enum(['standard', 'rich', 'text']).optional().default('standard'),
  templateId: z.string().trim().min(1).max(80).optional(),
  sources: z.array(z.object({
    name: z.string().trim().min(1).max(200),
    text: z.string().max(60000),
  })).max(8).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request', details: parsed.error.flatten().fieldErrors }, { status: 400 });
    }

    const params: GenParams = {
      type: parsed.data.type as GenParams['type'],
      prompt: parsed.data.prompt,
      audience: parsed.data.audience,
      tone: parsed.data.tone,
      language: parsed.data.language,
      length: parsed.data.length,
      extra: parsed.data.extra || undefined,
      visuals: parsed.data.visuals,
      templateId: parsed.data.templateId,
      sources: parsed.data.sources,
    };

    // Mastra workflow: draft → normalize → degenerate-retry (≤3 attempts)
    const outline = await runOutlineWorkflow(params);

    return NextResponse.json({ outline });
  } catch (err) {
    console.error('[generate/outline]', err);
    const message = err instanceof Error && err.message ? err.message : 'Could not generate the outline. Please try again.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
