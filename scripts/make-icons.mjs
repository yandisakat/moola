// Generates the PWA / iOS home-screen icons from one SVG (run: npm run icons).
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const BG = '#16131d';
const ACCENT = '#f0a15e';
const SAGE = '#8fc3a0';

// A ring (the cycle) with an "R" — the app's one-number idea.
const svg = (size, pad = 0) => {
  const s = 512;
  const inner = s - pad * 2;
  const c = s / 2;
  const r = inner * 0.33;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${s} ${s}">
  <rect width="${s}" height="${s}" fill="${BG}"/>
  <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#3a3347" stroke-width="${inner * 0.07}"/>
  <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${ACCENT}" stroke-width="${inner * 0.07}" stroke-linecap="round"
    stroke-dasharray="${2 * Math.PI * r * 0.68} ${2 * Math.PI * r}" transform="rotate(-90 ${c} ${c})"/>
  <circle cx="${c + r * Math.cos(Math.PI * 2 * 0.68 - Math.PI / 2)}" cy="${c + r * Math.sin(Math.PI * 2 * 0.68 - Math.PI / 2)}" r="${inner * 0.045}" fill="${SAGE}"/>
  <text x="${c}" y="${c + inner * 0.095}" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="${inner * 0.27}" fill="#f4ede4">R</text>
</svg>`;
};

await mkdir('public/icons', { recursive: true });
await writeFile('public/icons/favicon.svg', svg(64));
const out = [
  ['icon-192.png', 192, 0],
  ['icon-512.png', 512, 0],
  ['icon-maskable-512.png', 512, 56],
  ['apple-touch-icon.png', 180, 0],
];
for (const [name, size, pad] of out) {
  await sharp(Buffer.from(svg(size, pad))).resize(size, size).png().toFile(`public/icons/${name}`);
}
console.log('icons written');
