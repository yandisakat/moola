// Privacy guard (spec §9): fail the build if personal plan values leak into the public bundle.
// The strings to look for are personal too, so they live in private/bundle-needles.json
// (git-ignored): a JSON array of names and amounts from your plan. The demo plan's
// marker strings are always checked, since no plan file should ever be bundled.
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const PRIVATE_NEEDLES = 'private/bundle-needles.json';
const DEMO_NEEDLES = ['S SAMPLE', 'House deposit', 'GoalSave events'];
const NEEDLES = [...DEMO_NEEDLES];
if (existsSync(PRIVATE_NEEDLES)) NEEDLES.push(...JSON.parse(await readFile(PRIVATE_NEEDLES, 'utf8')));
else console.warn(`bundle check: ${PRIVATE_NEEDLES} not found, checking the demo plan markers only`);

const files = [];
async function walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) await walk(p);
    else if (/\.(js|mjs|html|json|css|webmanifest)$/.test(e.name)) files.push(p);
  }
}
await walk('dist');
// The demo plan is published on purpose: demo mode fetches it at runtime. It is
// still checked against the personal needles, so real data landing in it fails
// the build exactly as it would anywhere else.
const DEMO_FILE = join('dist', 'demo-plan.json');
const PERSONAL_ONLY = NEEDLES.slice(DEMO_NEEDLES.length);

const hits = [];
for (const f of files) {
  const text = await readFile(f, 'utf8');
  const needles = f === DEMO_FILE ? PERSONAL_ONLY : NEEDLES;
  for (const n of needles) if (text.includes(n)) hits.push(`${f}: ${n}`);
}
if (hits.length) {
  console.error('Personal data found in the build output:\n' + hits.join('\n'));
  process.exit(1);
}
console.log(`bundle check: ${files.length} files, ${NEEDLES.length} markers, no plan data`);
