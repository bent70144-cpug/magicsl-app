import { iconSvgString, pickIcon, ICONS } from '../src/lib/icon-set';
import sharp from 'sharp';

console.log('icons:', ICONS.length);
console.log('pick("Global reach"):', pickIcon('Global reach').id);
console.log('pick("AI engineering"):', pickIcon('AI engineering').id);
console.log('pick("zzz unmatched"):', pickIcon('zzz unmatched').id);
const svg = iconSvgString('globe', '#34d399', 128);
console.log('svg len:', svg.length, '| head:', svg.slice(0, 90));

let ok = 0;
for (const ic of ICONS) {
  const png = await sharp(Buffer.from(iconSvgString(ic.id, '#000000', 96)), { density: 300 }).png().toBuffer();
  if (png.length > 200) ok++;
  else console.log('SUSPICIOUS (blank?):', ic.id, png.length, 'bytes');
}
console.log('rasterizable icons:', `${ok}/${ICONS.length}`);

// Render a composite preview grid to check visual quality
const T = 110, PAD = 20, COLS = 7;
const rows = Math.ceil(ICONS.length / COLS);
const cells: string[] = [];
ICONS.forEach((ic, i) => {
  const col = i % COLS, row = Math.floor(i / COLS);
  const inner = iconSvgString(ic.id, '#fafafa', T, 1.9).replace(/width="\d+" height="\d+"/, `width="${T}" height="${T}"`);
  cells.push(`<g transform="translate(${PAD + col * (T + PAD)}, ${PAD + row * (T + PAD + 24)})">${inner}</g><text x="${PAD + col * (T + PAD) + T / 2}" y="${PAD + row * (T + PAD + 24) + T + 14}" fill="#a1a1aa" font-size="11" text-anchor="middle" font-family="sans-serif">${ic.id}</text>`);
});
const grid = `<svg xmlns="http://www.w3.org/2000/svg" width="${PAD + COLS * (T + PAD)}" height="${PAD + rows * (T + PAD + 24)}" viewBox="0 0 ${PAD + COLS * (T + PAD)} ${PAD + rows * (T + PAD + 24)}"><rect width="100%" height="100%" fill="#18181b"/>${cells.join('')}</svg>`;
await sharp(Buffer.from(grid)).png().toFile('/tmp/icon-preview.png');
console.log('preview written: /tmp/icon-preview.png');
