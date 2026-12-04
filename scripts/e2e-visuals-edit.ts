// E2E: visuals option + icon-grid + AI edit protection (Playwright, chromium).
// Verifies the new code paths end-to-end against the dev server.
import { chromium } from 'playwright';

const BASE = 'http://localhost:3000';
const log = (...a) => console.log('[e2e]', ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const results: { name: string; ok: boolean }[] = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`);
};

const run = async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const consoleErrors = [];
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => consoleErrors.push(String(e)));

  // 1) landing: visuals option row
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.getByRole('group', { name: 'Visual density' }).waitFor({ timeout: 90000 });
  const visuals = page.getByRole('group', { name: 'Visual density' });
  check('visuals option row visible', await visuals.isVisible());
  const rich = page.getByRole('button', { name: 'Rich visuals' });
  check('rich visuals is the default', await rich.getAttribute('aria-pressed') === 'true');

  // 2) generate a deck through the UI
  await page.getByRole('textbox', { name: 'What should we create?' }).fill('Customer success playbook deck');
  await page.getByRole('button', { name: 'Generate Slides' }).click();

  // outline review
  await page.getByRole('button', { name: 'Create Slides' }).waitFor({ timeout: 120000 });
  const outlineRows = await page.locator('ol input').count();
  check('outline review shows slides', outlineRows >= 5, `${outlineRows} outline rows`);
  await page.getByRole('button', { name: 'Create Slides' }).click();

  // editor
  await page.getByRole('textbox', { name: 'Document title' }).waitFor({ timeout: 240000 });
  const slideCounter = await page.locator('aside .text-xs.font-medium').first().textContent();
  const nSlides = parseInt(slideCounter ?? '0', 10);
  check('editor opens with generated deck', nSlides >= 5, `${nSlides} slides`);

  // 3) the AI edit bar with slides quick actions
  const quick = page.getByRole('button', { name: 'Add 2 slides about pricing' });
  check('slides-specific quick actions', await quick.isVisible());

  // 4) icon-grid slide renders — walk the thumbnails and read the layout
  // radio in the setup panel (the thumbnail aria-labels carry no layout)
  const thumbEls = page.locator('aside button[aria-label^="Slide "]');
  const nThumbs = await thumbEls.count();
  let iconGridSlideNo = 0;
  for (let i = 0; i < nThumbs; i++) {
    await thumbEls.nth(i).click();
    await sleep(250);
    if (await page.getByRole('radio', { name: 'Icon grid' }).isChecked()) {
      iconGridSlideNo = i + 1;
      break;
    }
  }
  if (iconGridSlideNo > 0) {
    await sleep(400);
    const canvasIcons = await page.locator('.aspect-video svg[viewBox="0 0 24 24"]').count();
    check('icon-grid canvas renders SVG icons', canvasIcons >= 3, `${canvasIcons} icon svgs on slide ${iconGridSlideNo}`);
    const conceptsBox = page.getByRole('textbox', { name: 'Concept labels, one per line' });
    check('icon-grid editor fields', await conceptsBox.isVisible());
  } else {
    check('deck contains an icon-grid slide', false, `no icon-grid among ${nThumbs} slides`);
  }

  // 5) per-slide AI edit: scoped, only the active slide changes
  const thumbsBefore = page.locator('aside button[aria-label^="Slide "]');
  const beforeThumbs = [];
  for (let i = 0; i < await thumbsBefore.count(); i++) {
    beforeThumbs.push((await thumbsBefore.nth(i).getAttribute('aria-label')) ?? '');
  }
  await page.getByRole('button', { name: 'AI edit slide' }).click();
  const slideAiBox = page.getByRole('textbox', { name: /AI edits only this slide/ });
  await slideAiBox.fill('rewrite the concepts to be two words each');
  await page.getByRole('button', { name: 'Apply' }).last().click();
  // wait for the toast + content update (scoped edit ~15-40s)
  const appliedToast = page.locator('[data-sonner-toast]').filter({ hasText: /updated by the AI|left unchanged/ }).first();
  await appliedToast.waitFor({ timeout: 180000 });
  const toastText = await appliedToast.textContent();
  const thumbsAfter = page.locator('aside button[aria-label^="Slide "]');
  const afterThumbs = [];
  for (let i = 0; i < await thumbsAfter.count(); i++) {
    afterThumbs.push((await thumbsAfter.nth(i).getAttribute('aria-label')) ?? '');
  }
  check('per-slide AI edit keeps slide count', afterThumbs.length === beforeThumbs.length,
    `${beforeThumbs.length} -> ${afterThumbs.length} | toast: ${toastText?.slice(0, 60)}`);

  // 6) destructive-edit guard: "add slides" must grow the deck or leave it intact
  const countBefore = afterThumbs.length;
  await page.getByRole('button', { name: 'Add 2 slides about pricing' }).click();
  const growToast = page.locator('[data-sonner-toast]').filter({
    hasText: /Editing the current document|Applied your edits|left unchanged/,
  }).first();
  await growToast.waitFor({ timeout: 240000 });
  await sleep(1500);
  const countAfter = parseInt((await page.locator('aside .text-xs.font-medium').first().textContent()) ?? '0', 10);
  check('deck-wide edit never destroys the deck', countAfter >= countBefore,
    `${countBefore} -> ${countAfter} (grow or unchanged + error toast)`);

  // 7) export menu works from the editor
  await page.getByRole('button', { name: 'Export' }).click();
  const pptxItem = page.getByRole('menuitem', { name: /PowerPoint/i }).first();
  check('export menu offers PPTX', await pptxItem.isVisible());
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 90000 }),
    pptxItem.click(),
  ]);
  const path = '/tmp/e2e-export.pptx';
  await download.saveAs(path);
  const fs = await import('fs');
  const buf = fs.readFileSync(path);
  check('PPTX downloads from the editor', buf.length > 8000 && buf.subarray(0, 2).toString('latin1') === 'PK',
    `${Math.round(buf.length / 1024)}KB`);

  // console errors: ignore devtool noise (React devtools, Next.js overlay)
  const realErrors = consoleErrors.filter(e => !/Download the React DevTools|traces an anti-pattern|act\(/i.test(e));
  check('zero console errors', realErrors.length === 0, realErrors.slice(0, 2).join(' | ').slice(0, 200));

  await browser.close();
  const failed = results.filter(r => !r.ok);
  log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
};

run().catch(err => { console.error('[e2e] fatal:', err); process.exit(2); });
