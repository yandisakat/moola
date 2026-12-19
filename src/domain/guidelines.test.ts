import { describe, expect, it } from 'vitest';
import { BUILTIN_GUIDELINES, checkGuideline, GUIDELINE_BY_ID } from './guidelines';
import { rands as r } from './money';
import type { BudgetLine, Guideline } from './types';

const line = (id: string, block: BudgetLine['block'], planned: number, categoryIds: string[] = []): BudgetLine => ({
  id,
  name: id,
  block,
  planned: r(planned),
  categoryIds,
});

/** R40,000 income split exactly 50/30/10/10. */
const onTarget = {
  budgetLines: [
    line('inc', 'income', 40_000),
    line('f', 'fixed', 20_000),
    line('v', 'variable', 12_000),
    line('s', 'sinking', 4_000),
    line('g', 'goal', 4_000),
  ],
};

const balanced = GUIDELINE_BY_ID.get('balanced')!;

describe('built-in guidelines', () => {
  it('never claim more than all of income', () => {
    for (const g of BUILTIN_GUIDELINES) {
      const total = Object.values(g.blockShares).reduce((a, b) => a + b, 0);
      expect(total, g.id).toBeLessThanOrEqual(1);
    }
  });

  it('each cite where the rule comes from, so it can be judged', () => {
    for (const g of BUILTIN_GUIDELINES) expect(g.source, g.id).toBeTruthy();
  });
});

describe('checkGuideline', () => {
  it('calls a plan on the targets "within" on every block', () => {
    const check = checkGuideline(onTarget, balanced);
    expect(check.bands.map((b) => b.verdict)).toEqual(['within', 'within', 'within', 'within']);
    expect(check.comfortable).toBe(true);
    expect(check.slackShare).toBeCloseTo(0, 5);
  });

  it('converts each share into rands at the plan income', () => {
    const fixed = checkGuideline(onTarget, balanced).bands.find((b) => b.block === 'fixed')!;
    expect(fixed.target).toBe(r(20_000));
    expect(fixed.planned).toBe(r(20_000));
    expect(fixed.delta).toBe(0);
  });

  it('flags fixed costs well above the guideline as unfavourable', () => {
    const heavy = {
      budgetLines: [line('inc', 'income', 40_000), line('f', 'fixed', 28_000), line('v', 'variable', 12_000)],
    };
    const band = checkGuideline(heavy, balanced).bands.find((b) => b.block === 'fixed')!;
    expect(band.verdict).toBe('over');
    expect(band.favourable).toBe(false);
    expect(band.delta).toBe(r(8_000));
  });

  it('treats spending less than suggested as favourable, but saving less as not', () => {
    const thin = {
      budgetLines: [line('inc', 'income', 40_000), line('f', 'fixed', 8_000), line('g', 'goal', 400)],
    };
    const bands = checkGuideline(thin, balanced);
    expect(bands.bands.find((b) => b.block === 'fixed')).toMatchObject({ verdict: 'under', favourable: true });
    expect(bands.bands.find((b) => b.block === 'goal')).toMatchObject({ verdict: 'under', favourable: false });
    expect(bands.comfortable).toBe(false);
  });

  it('reports slack when the plan does not claim all of income', () => {
    const loose = { budgetLines: [line('inc', 'income', 40_000), line('f', 'fixed', 10_000)] };
    expect(checkGuideline(loose, balanced).slackShare).toBeCloseTo(0.75, 5);
  });

  it('reports negative slack when the plan spends more than it earns', () => {
    const over = {
      budgetLines: [line('inc', 'income', 10_000), line('f', 'fixed', 9_000), line('v', 'variable', 6_000)],
    };
    expect(checkGuideline(over, balanced).slackShare).toBeCloseTo(-0.5, 5);
  });

  it('returns zero shares rather than NaN or Infinity when there is no income', () => {
    const check = checkGuideline({ budgetLines: [line('f', 'fixed', 5_000)] }, balanced);
    expect(check.income).toBe(0);
    for (const b of check.bands) {
      expect(Number.isFinite(b.plannedShare)).toBe(true);
      expect(b.plannedShare).toBe(0);
    }
    expect(Number.isFinite(check.slackShare)).toBe(true);
  });

  it('raises a cap breach only when the category is actually over its ceiling', () => {
    const capped: Guideline = { ...balanced, categoryCaps: [{ categoryId: 'rent', maxShare: 0.3 }] };
    const plan = {
      budgetLines: [line('inc', 'income', 40_000), line('rent', 'fixed', 14_000, ['rent'])],
    };
    expect(checkGuideline(plan, capped).capBreaches).toEqual([
      { categoryId: 'rent', planned: r(14_000), maxShare: 0.3, share: 0.35 },
    ]);
    const under = { budgetLines: [line('inc', 'income', 40_000), line('rent', 'fixed', 10_000, ['rent'])] };
    expect(checkGuideline(under, capped).capBreaches).toEqual([]);
  });

  it('only reports on blocks the guideline actually speaks about', () => {
    const partial: Guideline = { ...balanced, blockShares: { fixed: 0.5 } };
    expect(checkGuideline(onTarget, partial).bands.map((b) => b.block)).toEqual(['fixed']);
  });
});
