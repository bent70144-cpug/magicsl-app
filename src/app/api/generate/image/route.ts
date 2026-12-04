import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { generateSlideImage, isImageGenAvailable } from '@/lib/image-gen';

export const runtime = 'nodejs';
export const maxDuration = 120;

const bodySchema = z.object({
  prompt: z.string().trim().min(3).max(400),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid image request' }, { status: 400 });
    }
    if (!(await isImageGenAvailable())) {
      return NextResponse.json(
        { error: 'AI image generation is not configured on this deployment — decks still get charts, diagrams, icons and stat visuals.' },
        { status: 503 },
      );
    }
    const dataUrl = await generateSlideImage(parsed.data.prompt);
    return NextResponse.json({ dataUrl, prompt: parsed.data.prompt });
  } catch (err) {
    console.error('[generate/image]', err);
    return NextResponse.json({ error: 'Image generation failed. Please try again.' }, { status: 500 });
  }
}
