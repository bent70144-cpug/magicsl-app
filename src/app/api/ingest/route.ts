import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { ingestFile, ingestUrl } from '@/lib/ingest';

export const runtime = 'nodejs';
export const maxDuration = 120;

// Ingestion endpoint: turns an uploaded file or a URL into extracted source
// text (xberg primary, yt-dlp for YouTube, Python fallbacks) that the client
// attaches to a generation request. Files that parse into editable documents
// (.pptx/.docx/.xlsx/.pdf) are flagged `editable` so the UI can offer the
// /api/import route as well.

const urlSchema = z.object({
  url: z.string().trim().min(4).max(2048),
});

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get('content-type') ?? '';

    if (contentType.includes('application/json')) {
      const json = await req.json();
      const parsed = urlSchema.safeParse(json);
      if (!parsed.success) {
        return NextResponse.json({ error: 'Invalid ingest request' }, { status: 400 });
      }
      const source = await ingestUrl(parsed.data.url);
      return NextResponse.json({ source });
    }

    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const file = form.get('file');
      if (!(file instanceof File)) {
        return NextResponse.json({ error: 'No file uploaded (field "file")' }, { status: 400 });
      }
      if (file.size === 0) {
        return NextResponse.json({ error: 'The uploaded file is empty.' }, { status: 400 });
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const source = await ingestFile(buffer, file.name || 'source');
      return NextResponse.json({ source });
    }

    return NextResponse.json({ error: 'Send either JSON {url} or a multipart file upload.' }, { status: 400 });
  } catch (err) {
    console.error('[ingest]', err);
    const message = err instanceof Error && err.message ? err.message : 'Extraction failed. Please try another source.';
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
