// Writes public/demo-plan.json: the fake "Sam Sample" plan plus a generated
// transaction history, loaded at runtime when the app is in demo mode.
//
// Two things this file is careful about:
//
// 1. **It is generated, not committed.** Transactions are dated relative to the
//    day it runs, so the demo always has "the last few cycles" to talk about
//    instead of ageing into a screen full of stale months. `npm run dev` and
//    `npm run build` both regenerate it.
// 2. **The history is shaped, not random.** Each line is given a deliberate
//    story so the insights engine has something true to find: groceries drift
//    over plan, eating out improves, toiletries never use their budget, and one
//    category has no budget line at all. A demo where nothing is detectable
//    shows the feature switched on but says nothing about what it does.
import { mkdir, writeFile } from 'node:fs/promises';
import { plan } from '../src/seed/demo';
import type { Cents, ISODate, Transaction } from '../src/domain/types';

const PAYDAY = 25;
/** Complete cycles of history, newest last, plus the current partial one. */
const COMPLETE_CYCLES = 4;

const iso = (d: Date): ISODate => d.toISOString().slice(0, 10);
const at = (y: number, m: number, day: number) => new Date(Date.UTC(y, m - 1, day));
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);
const r = (rands: number): Cents => Math.round(rands * 100);

/** Start of the pay cycle containing `d`: the PAYDAY on or before it. */
function cycleStart(d: Date): Date {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  return d.getUTCDate() >= PAYDAY ? at(y, m, PAYDAY) : m === 1 ? at(y - 1, 12, PAYDAY) : at(y, m - 1, PAYDAY);
}

function previousCycleStart(start: Date): Date {
  const y = start.getUTCFullYear();
  const m = start.getUTCMonth() + 1;
  return m === 1 ? at(y - 1, 12, PAYDAY) : at(y, m - 1, PAYDAY);
}

/**
 * The date `day` falls on inside the cycle opening at `start`.
 *
 * A cycle opens on the 25th and runs into the next month, so a day before the
 * 25th belongs to the following calendar month. Stepping by whole months
 * rather than by a number of days keeps that true in February.
 */
function dayInCycle(start: Date, day: number): Date {
  const y = start.getUTCFullYear();
  const m = start.getUTCMonth() + 1;
  if (day >= PAYDAY) return at(y, m, day);
  return m === 12 ? at(y + 1, 1, day) : at(y, m + 1, day);
}

const today = new Date();
const current = cycleStart(today);
/** Cycle starts, oldest first; the last is the current (incomplete) cycle. */
const starts: Date[] = [current];
for (let i = 0; i < COMPLETE_CYCLES; i++) starts.unshift(previousCycleStart(starts[0]!));

const SPEND = 'gotyme';
const MAIN = 'capitec-main';

let seq = 0;
const tx = (
  date: ISODate,
  accountId: string,
  descriptionRaw: string,
  amount: Cents,
  categoryId: string,
  extra: Partial<Transaction> = {},
): Transaction => ({
  id: `demo-${String(seq++).padStart(4, '0')}`,
  accountId,
  date,
  descriptionRaw,
  amount,
  fee: 0,
  categoryId,
  isTransfer: false,
  source: 'csv',
  categorisedBy: 'rule',
  ...extra,
});

/**
 * Per-cycle totals for each variable line, oldest cycle first. The last entry
 * is the current partial cycle, so it is deliberately a part-month figure.
 *
 * `spread` splits a cycle total over that many shopping trips, which keeps the
 * transaction list looking like a real statement rather than one lump a month.
 */
const STORY: { category: string; merchants: string[]; totals: number[]; spread: number }[] = [
  // Drifts over its R2,000 plan every cycle — the weak spot.
  { category: 'groceries', merchants: ['CHECKERS HYPER', 'WOOLWORTHS FOOD', 'PICK N PAY', 'SHOPRITE'], totals: [2_600, 2_750, 2_900, 3_050, 1_400], spread: 4 },
  // Steady, inside its R1,800 plan.
  { category: 'fuel', merchants: ['ENGEN QUICKSHOP', 'SHELL ULTRA CITY'], totals: [1_700, 1_750, 1_680, 1_720, 800], spread: 2 },
  // Over for three cycles, then a real improvement — the win.
  { category: 'takeaways', merchants: ['UBER EATS', 'KFC', 'DEBONAIRS PIZZA'], totals: [620, 700, 780, 300, 140], spread: 3 },
  { category: 'restaurants', merchants: ['OCEAN BASKET', 'MUGG AND BEAN'], totals: [280, 250, 320, 180, 90], spread: 1 },
  // Never uses its R250 budget — the opportunity.
  { category: 'toiletries', merchants: ['CLICKS'], totals: [120, 140, 150, 130, 60], spread: 1 },
  { category: 'airtime', merchants: ['VODACOM PREPAID'], totals: [150, 150, 150, 150, 75], spread: 1 },
  { category: 'electricity', merchants: ['PREPAID ELECTRICITY'], totals: [200, 210, 190, 205, 100], spread: 1 },
  // No budget line covers 'outings' — the unplanned finding.
  { category: 'outings', merchants: ['STER KINEKOR', 'COMPUTICKET'], totals: [0, 0, 0, 450, 0], spread: 1 },
];

const rows: Transaction[] = [];

starts.forEach((start, ci) => {
  // A cycle runs to the day before the next payday; the current one runs to today.
  const next = starts[ci + 1];
  const end = next ? addDays(next, -1) : today;
  const lengthDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1);

  // Salary on payday.
  rows.push(tx(iso(start), MAIN, 'SALARY ACME CORP', r(37_500), 'salary', { categorisedBy: 'rule' }));

  // Every fixed line gets a payment each cycle.
  //
  // Driving this from the budget lines rather than only from `plan.scheduled`
  // matters: several fixed lines (rent, medical aid, the RA) have no scheduled
  // item, and leaving them at zero makes the demo look like money is going
  // spare on bills that are in fact paid every month.
  for (const line of plan.budgetLines) {
    if (line.block !== 'fixed') continue;
    const when = dayInCycle(start, line.dueDay ?? 26);
    if (when < start || when > end) continue;
    // Lines made of parts (car = instalment + insurance + tracker) pay as
    // separate rows, the way they appear on a real statement.
    const parts = line.parts?.length
      ? line.parts.map((p) => ({ name: p.name, amount: p.amount }))
      : [{ name: line.name, amount: line.planned }];
    parts.forEach((part, i) => {
      const category = line.categoryIds[Math.min(i, line.categoryIds.length - 1)] ?? 'uncategorised';
      rows.push(
        tx(iso(addDays(when, i)), line.accountId ?? MAIN, part.name.toUpperCase(), -part.amount, category),
      );
    });
  }

  // Variable spending, spread through the cycle.
  for (const line of STORY) {
    const total = line.totals[ci] ?? 0;
    if (total <= 0) continue;
    const n = Math.max(1, Math.min(line.spread, Math.ceil(lengthDays / 5)));
    const each = Math.round(r(total) / n);
    for (let i = 0; i < n; i++) {
      const when = addDays(start, Math.min(lengthDays - 1, Math.round(((i + 1) * lengthDays) / (n + 1))));
      const merchant = line.merchants[i % line.merchants.length]!;
      // Last slice carries the rounding remainder so the totals stay exact.
      const amount = i === n - 1 ? r(total) - each * (n - 1) : each;
      rows.push(tx(iso(when), SPEND, merchant, -amount, line.category, { merchant }));
    }
  }

  // Money moved to the spending account on payday, as an own transfer.
  rows.push(tx(iso(start), MAIN, 'TRANSFER TO S SAMPLE', r(-5_000), 'transfer', { isTransfer: true }));
  rows.push(tx(iso(start), SPEND, 'TRANSFER FROM SAM S', r(5_000), 'transfer', { isTransfer: true }));
});

rows.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

await mkdir('public', { recursive: true });
await writeFile('public/demo-plan.json', JSON.stringify({ version: 1, plan, transactions: rows }, null, 2));
console.log(`Wrote public/demo-plan.json (${rows.length} transactions over ${starts.length} cycles)`);
