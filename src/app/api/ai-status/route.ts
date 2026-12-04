import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// AI gateway diagnostic endpoint. Answers "why does generation fail?" with
// ground truth. Two modes:
//
//   /api/ai-status          — raw fetch POST /chat/completions with the env
//                              key (bypasses the AI SDK entirely)
//   /api/ai-status?mode=agent — runs the app's REAL generation pipeline
//                              (chatJSON -> jsonAgent -> AI SDK -> zaiFetch)
//                              with globalThis.fetch wrapped so the exact
//                              outgoing request (URL, headers, body) is
//                              captured and reported alongside the result.
//
// The key itself is NEVER exposed — only a masked fingerprint.

const mask = (s: string): string =>
  s.length <= 12 ? `${s.length} chars` : `${s.slice(0, 8)}…${s.slice(-4)} (${s.length} chars)`;

const maskAuth = (v: string): string => mask(v.replace(/^Bearer\s+/i, ''));

function safeHeaders(h: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) {
    out[k] = /authorization|x-api-key|x-token/i.test(k) ? `${k}: ${maskAuth(v)}` : v;
  }
  return out;
}

async function rawPing(): Promise<unknown> {
  const baseUrl = process.env.AI_BASE_URL?.trim();
  const apiKey = process.env.AI_API_KEY?.trim();
  const model = process.env.AI_MODEL || 'unset';
  if (!baseUrl || !apiKey) {
    return { configured: false, note: 'AI_BASE_URL / AI_API_KEY are not set.' };
  }
  const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Reply with the single word OK' }],
        max_tokens: 8,
        stream: false,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    return {
      configured: true,
      baseUrl: url,
      model,
      keyFingerprint: mask(apiKey),
      httpStatus: res.status,
      responseBody: (await res.text()).slice(0, 400),
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    return {
      configured: true,
      baseUrl: url,
      keyFingerprint: mask(apiKey),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function agentPing(): Promise<unknown> {
  // capture the request(s) the real pipeline makes
  const captured: Array<{ url: string; headers: Record<string, string>; bodyHead?: string }> = [];
  const origFetch = globalThis.fetch;
  const wrappedFetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : (input as Request).url;
    if (url.includes('/chat/completions')) {
      const h: Record<string, string> = {};
      if (init?.headers) {
        for (const [k, v] of new Headers(init.headers).entries()) h[k] = v;
      } else if (input instanceof Request) {
        for (const [k, v] of input.headers.entries()) h[k] = v;
      }
      captured.push({
        url,
        headers: safeHeaders(h),
        bodyHead: init?.body ? String(init.body).slice(0, 500) : undefined,
      });
    }
    return origFetch(input as RequestInfo | URL, init);
  };
  globalThis.fetch = wrappedFetch as typeof fetch;

  let result: string;
  let outcome: 'success' | 'error';
  try {
    const { chatJSON } = await import('@/lib/llm');
    const out = await chatJSON('Reply with exactly {"ok":true} and nothing else.', 0);
    outcome = 'success';
    result = out.slice(0, 300);
  } catch (err) {
    outcome = 'error';
    result = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  } finally {
    globalThis.fetch = origFetch;
  }
  return { outcome, result, requests: captured };
}

export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get('mode') || 'raw';
  const data = mode === 'agent' ? await agentPing() : await rawPing();
  return NextResponse.json({ mode, data });
}
