// Writes your personal plan as a restore file: private/moola-plan.json (git-ignored).
// AirDrop or save it to Files on the phone, then load it from the Moola welcome screen.
// The plan itself lives in private/plan.ts (git-ignored); see README → "Your private plan".
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { PlanData } from '../src/domain/types';

if (!existsSync('private/plan.ts')) {
  console.error('No private/plan.ts found. Copy src/seed/demo.ts to private/plan.ts, fix its imports and fill in your own plan.');
  process.exit(1);
}
// A variable path keeps TypeScript from requiring the file in clones that don't have it.
const path = resolve('private/plan.ts');
const { plan } = (await import(path)) as { plan: PlanData };

await mkdir('private', { recursive: true });
await writeFile('private/moola-plan.json', JSON.stringify(plan, null, 2));
console.log('Wrote private/moola-plan.json');
