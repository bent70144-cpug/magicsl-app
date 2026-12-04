// Probe the ZAI image SEARCH service (different endpoint from generation).
import ZAI from 'z-ai-web-dev-sdk';

async function main() {
  const zai = await ZAI.create();
  const queries = ['modern tablet with notes app on screen', 'renewable energy solar panels field'];
  for (const q of queries) {
    const t0 = Date.now();
    try {
      const res = await zai.images.search.create({ query: q, count: 3 } as never);
      const items = (res as { data?: unknown[] }).data ?? (res as { results?: unknown[] }).results ?? [];
      console.log(`OK "${q}" in ${Date.now() - t0}ms -> ${(items as unknown[]).length} items`);
      for (const it of (items as Record<string, unknown>[]).slice(0, 2)) {
        console.log('  keys:', Object.keys(it).join(','));
        const u = (it.imageUrl ?? it.url ?? it.ossUrl ?? '') as string;
        console.log('  url:', String(u).slice(0, 90));
      }
    } catch (err) {
      console.log(`FAIL "${q}" in ${Date.now() - t0}ms: ${err instanceof Error ? err.message.slice(0, 160) : err}`);
    }
  }
}

main().catch(e => { console.error('probe crashed:', e); process.exit(1); });
