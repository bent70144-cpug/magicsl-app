// Probe the ZAI image API with different prompt/size combinations to find
// what actually works (or confirm a global outage / content-filter state).
import ZAI from 'z-ai-web-dev-sdk';

type ImgSize = '1024x1024' | '1152x864' | '864x1152' | '768x1344' | '1344x768' | '1440x720' | '720x1440';

async function main() {
  const zai = await ZAI.create();
  const tests: { prompt: string; size: ImgSize }[] = [
    { prompt: 'a red circle on a white background', size: '1024x1024' },
    { prompt: 'a red circle on a white background', size: '1152x864' },
    { prompt: 'abstract gradient shapes, professional style', size: '1024x1024' },
    { prompt: 'a blue square', size: '864x1152' },
  ];
  for (const t of tests) {
    const t0 = Date.now();
    try {
      const res = await zai.images.generations.create({ prompt: t.prompt, size: t.size });
      const b64 = res.data?.[0]?.base64;
      console.log(`OK   ${t.size.padEnd(10)} "${t.prompt.slice(0, 40)}" -> b64 ${b64?.length ?? 0} chars in ${Date.now() - t0}ms`);
    } catch (err) {
      console.log(`FAIL ${t.size.padEnd(10)} "${t.prompt.slice(0, 40)}" in ${Date.now() - t0}ms: ${err instanceof Error ? err.message.slice(0, 140) : err}`);
    }
  }
}

main().catch(e => { console.error('probe crashed:', e); process.exit(1); });
