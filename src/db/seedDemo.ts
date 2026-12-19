/**
 * Fills the demo database the first time it is opened.
 *
 * The demo plan is **fetched**, not imported. Importing `src/seed/demo.ts`
 * would bundle a plan file into the app, which `scripts/check-bundle.mjs`
 * exists to prevent and an ESLint rule forbids — the rule is about keeping any
 * plan out of the bundle, and making an exception for this one would blunt a
 * guard that protects the real plan. Fetching also means the demo can be
 * regenerated with fresh dates without rebuilding the app.
 *
 * Seeding only ever touches the demo database: `DATA_MODE` chose which store
 * `db` points at before this module was loaded, and the guard below refuses to
 * run in personal mode, so this cannot overwrite a real plan.
 */

import type { PlanData, Transaction } from '../domain/types';
import { db } from './db';
import { DATA_MODE } from './mode';
import { savePlan, updateSettings } from './repo';

interface DemoFile {
  version: 1;
  plan: PlanData;
  transactions: Transaction[];
}

/** Resolved against the app's base URL so it works at a domain root or sub-path. */
const DEMO_URL = new URL('demo-plan.json', document.baseURI).href;

/**
 * Seeds the demo store when it is empty. Safe to call on every start: it is a
 * no-op in personal mode and once the demo store has accounts in it.
 *
 * Returns what happened, so the caller can tell the difference between "demo
 * is ready" and "demo could not load" rather than showing an empty app with no
 * explanation.
 */
export async function seedDemoIfEmpty(): Promise<'skipped' | 'seeded' | 'already' | 'failed'> {
  if (DATA_MODE !== 'demo') return 'skipped';
  if ((await db.accounts.count()) > 0) return 'already';

  try {
    const res = await fetch(DEMO_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const file = (await res.json()) as DemoFile;
    await savePlan(file.plan);
    await db.transactions.bulkPut(file.transactions);
    await updateSettings({ onboarded: true });
    return 'seeded';
  } catch (err) {
    console.error('Could not load the demo plan:', err);
    return 'failed';
  }
}
