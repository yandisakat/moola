import { describe, expect, it } from 'vitest';
import { rands as r } from '../money';
import { assertKindTone } from '../tone';
import type { BudgetLine, Transaction } from '../types';
import { rank, spendingInsights, summarise, type InsightPeriod } from './insights';

const PERIODS: InsightPeriod[] = [
  { from: '2026-08-01', to: '2026-08-31', label: 'August' },
  { from: '2026-09-01', to: '2026-09-30', label: 'September' },
  { from: '2026-10-01', to: '2026-10-31', label: 'October' },
];

const line = (id: string, block: BudgetLine['block'], planned: number, categoryIds: string[]): BudgetLine => ({
  id,
  name: id,
  block,
  planned: r(planned),
  categoryIds,
});

let n = 0;
/** One outflow of `amount` rands in `categoryId` on `date`. */
const tx = (date: string, categoryId: string, amount: number): Transaction => ({
  id: `t${n++}`,
  accountId: 'acc',
  date,
  descriptionRaw: categoryId,
  amount: -r(amount),
  fee: 0,
  categoryId,
  isTransfer: false,
  source: 'manual',
});

/** `amounts` is one figure per period, in period order. */
const across = (categoryId: string, amounts: number[]): Transaction[] =>
  amounts.map((a, i) => tx(`${PERIODS[i]!.from.slice(0, 8)}15`, categoryId, a));

describe('spendingInsights', () => {
  it('returns nothing when there are no periods to compare', () => {
    expect(spendingInsights({ budgetLines: [line('g', 'variable', 5_000, ['groceries'])] }, [], [])).toEqual([]);
  });

  it('calls a line a weak spot only after it misses repeatedly', () => {
    const plan = { budgetLines: [line('Groceries', 'variable', 5_000, ['groceries'])] };
    const once = spendingInsights(plan, across('groceries', [4_000, 4_000, 8_000]), PERIODS);
    expect(once.find((i) => i.kind === 'weak_spot')).toBeUndefined();

    const repeatedly = spendingInsights(plan, across('groceries', [7_000, 7_500, 8_000]), PERIODS);
    const weak = repeatedly.find((i) => i.kind === 'weak_spot');
    expect(weak).toBeDefined();
    expect(weak!.severity).toBe('act');
    expect(weak!.amount).toBeGreaterThan(0);
  });

  it('grows confidence with the number of cycles behind the finding', () => {
    const plan = { budgetLines: [line('Groceries', 'variable', 5_000, ['groceries'])] };
    const two = spendingInsights(plan, across('groceries', [4_000, 7_000, 8_000]), PERIODS);
    const three = spendingInsights(plan, across('groceries', [7_000, 7_500, 8_000]), PERIODS);
    const c2 = two.find((i) => i.kind === 'weak_spot')!.confidence;
    const c3 = three.find((i) => i.kind === 'weak_spot')!.confidence;
    expect(c3).toBeGreaterThan(c2);
    expect(c3).toBeLessThanOrEqual(1);
  });

  it('spots drift while a line is still inside its plan', () => {
    const plan = { budgetLines: [line('Fuel', 'variable', 20_000, ['fuel'])] };
    const out = spendingInsights(plan, across('fuel', [2_000, 4_000, 6_000]), PERIODS);
    const drift = out.find((i) => i.kind === 'drift')!;
    expect(drift).toBeDefined();
    expect(drift.severity).toBe('notice');
    expect(drift.amount).toBe(r(4_000));
  });

  it('celebrates a real improvement on the cycle before', () => {
    const plan = { budgetLines: [line('Takeaways', 'variable', 3_000, ['takeaways'])] };
    const out = spendingInsights(plan, across('takeaways', [2_000, 2_900, 1_000]), PERIODS);
    const win = out.find((i) => i.kind === 'win')!;
    expect(win.severity).toBe('celebrate');
    // A win is recorded as money saved, so it reads as negative.
    expect(win.amount).toBe(r(-1_900));
  });

  it('does not invent a win out of a change too small to matter', () => {
    const plan = { budgetLines: [line('Takeaways', 'variable', 3_000, ['takeaways'])] };
    const out = spendingInsights(plan, across('takeaways', [2_000, 2_000, 1_990]), PERIODS);
    expect(out.find((i) => i.kind === 'win')).toBeUndefined();
  });

  it('offers budget that is never used as an opportunity', () => {
    const plan = { budgetLines: [line('Clothes', 'variable', 3_000, ['clothes'])] };
    const out = spendingInsights(plan, across('clothes', [500, 600, 700]), PERIODS);
    const opp = out.find((i) => i.kind === 'opportunity')!;
    expect(opp).toBeDefined();
    expect(opp.amount).toBe(r(-2_300));
  });

  it('does not call an unspent line an opportunity: no spend means no evidence', () => {
    // A rent line Moola cannot see transactions for must not be reported as
    // having its whole budget going spare.
    const plan = { budgetLines: [line('Rent', 'fixed', 5_500, ['rent'])] };
    const out = spendingInsights(plan, across('rent', [0, 0, 0]), PERIODS);
    expect(out.find((i) => i.kind === 'opportunity')).toBeUndefined();
  });

  it('still reports an opportunity when a line is used every cycle but never fully', () => {
    const plan = { budgetLines: [line('Clothes', 'variable', 3_000, ['clothes'])] };
    const out = spendingInsights(plan, across('clothes', [500, 600, 700]), PERIODS);
    expect(out.find((i) => i.kind === 'opportunity')).toBeDefined();
  });

  it('names spending that has no budget line behind it', () => {
    const out = spendingInsights({ budgetLines: [] }, across('gym', [0, 0, 1_200]), PERIODS);
    const unplanned = out.find((i) => i.kind === 'unplanned')!;
    expect(unplanned.categoryIds).toEqual(['gym']);
    expect(unplanned.amount).toBe(r(1_200));
  });

  it('leaves sinking lines out: pots are funded, not spent', () => {
    const plan = { budgetLines: [line('Gifts pot', 'sinking', 500, ['gifts'])] };
    const out = spendingInsights(plan, across('gifts', [3_000, 3_000, 3_000]), PERIODS);
    expect(out.filter((i) => i.lineId === 'Gifts pot')).toEqual([]);
  });

  it('honours the limit', () => {
    const plan = {
      budgetLines: Array.from({ length: 12 }, (_, i) => line(`L${i}`, 'variable', 100, [`cat${i}`])),
    };
    const txs = Array.from({ length: 12 }, (_, i) => across(`cat${i}`, [5_000, 6_000, 7_000])).flat();
    expect(spendingInsights(plan, txs, PERIODS, { limit: 3 })).toHaveLength(3);
  });

  it('writes every line of copy in the encouraging voice', () => {
    const plan = {
      budgetLines: [
        line('Groceries', 'variable', 5_000, ['groceries']),
        line('Clothes', 'variable', 3_000, ['clothes']),
        line('Takeaways', 'variable', 3_000, ['takeaways']),
        line('Fuel', 'variable', 20_000, ['fuel']),
      ],
    };
    const out = spendingInsights(
      plan,
      [
        ...across('groceries', [7_000, 7_500, 8_000]),
        ...across('clothes', [500, 600, 700]),
        ...across('takeaways', [2_000, 2_900, 1_000]),
        ...across('fuel', [2_000, 4_000, 6_000]),
        ...across('gym', [0, 0, 1_200]),
      ],
      PERIODS,
    );
    expect(out.length).toBeGreaterThan(3);
    for (const i of out) {
      assertKindTone(i.headline);
      if (i.detail) assertKindTone(i.detail);
      if (i.suggestion) assertKindTone(i.suggestion);
    }
  });
});

describe('rank', () => {
  it('orders by money at stake, so a big win outranks a small overrun', () => {
    const base = { categoryIds: [] as string[], name: 'x', headline: 'x', confidence: 1 };
    const out = rank([
      { ...base, id: 'small', kind: 'weak_spot', severity: 'act', amount: r(200) },
      { ...base, id: 'big', kind: 'win', severity: 'celebrate', amount: r(-900) },
    ]);
    expect(out.map((i) => i.id)).toEqual(['big', 'small']);
  });
});

describe('summarise', () => {
  it('totals wins and weak spots separately', () => {
    const base = { categoryIds: [] as string[], name: 'x', headline: 'x', confidence: 1 };
    const s = summarise([
      { ...base, id: 'a', kind: 'weak_spot', severity: 'act', amount: r(400) },
      { ...base, id: 'b', kind: 'win', severity: 'celebrate', amount: r(-900) },
      { ...base, id: 'c', kind: 'opportunity', severity: 'notice', amount: r(-300) },
    ]);
    expect(s).toEqual({ weakSpots: 1, wins: 1, recoverable: r(1_200), overrun: r(400) });
  });
});
