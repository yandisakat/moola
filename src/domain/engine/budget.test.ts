import { describe, expect, it } from 'vitest';
import { rands } from '../money';
import plan from '../../seed/demo';
import type { Transaction } from '../types';
import { categorySpend, cycleActuals, pace, planTotals } from './budget';

const whole = (c: number) => Math.round(c / 100);

describe('plan totals', () => {
  it('matches the demo budget', () => {
    const t = planTotals(plan);
    expect(whole(t.income)).toBe(38_000);
    expect(whole(t.fixed)).toBe(18_200);
    expect(whole(t.variable)).toBe(5_000);
    expect(whole(t.sinking)).toBe(2_500);
    expect(whole(t.available)).toBe(12_300);
  });
});

let n = 0;
const tx = (date: string, amount: number, categoryId?: string, extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${n++}`,
  accountId: 'gotyme',
  date,
  descriptionRaw: 'X',
  amount: rands(amount),
  fee: 0,
  isTransfer: false,
  source: 'pdf',
  ...(categoryId ? { categoryId } : {}),
  ...extra,
});

describe('category spend', () => {
  it('nets refunds, skips transfers and income, honours splits and fees', () => {
    const s = categorySpend(
      [
        tx('2026-10-25', -500, 'restaurants'),
        tx('2026-10-26', 100, 'restaurants'),
        tx('2026-10-26', -200, 'groceries', { isTransfer: true }),
        tx('2026-10-27', 37_500, 'salary'),
        tx('2026-10-28', -289.9, 'pharmacy', { splits: [{ categoryId: 'medication', amount: rands(-180) }, { categoryId: 'toiletries', amount: rands(-109.9) }], fee: rands(3.5) }),
        tx('2026-11-30', -999, 'restaurants'),
      ],
      '2026-10-23',
      '2026-11-24',
    );
    expect(s).toEqual({ restaurants: rands(400), medication: rands(180), toiletries: rands(109.9), 'bank-fees': rands(3.5) });
  });
});

describe('pace', () => {
  it('classifies spend vs time', () => {
    expect(pace(rands(350), rands(700), 0.33).status).toBe('ahead');
    expect(pace(rands(240), rands(700), 0.33).status).toBe('on_pace');
    expect(pace(rands(100), rands(700), 0.33).status).toBe('under');
    expect(pace(rands(2_250), rands(700), 0.33).status).toBe('over');
  });
});

describe('cycle actuals', () => {
  it('shows eating out split into restaurants and takeaways', () => {
    const a = cycleActuals(
      plan,
      [tx('2026-10-28', -1_425, 'restaurants'), tx('2026-10-29', -825.01, 'takeaways'), tx('2026-10-30', -2_332.68, 'groceries'), tx('2026-10-25', 1_600, undefined, { accountId: 'gs-health', isTransfer: true })],
      '2026-10-23',
      '2026-11-24',
      '2026-11-03',
    );
    expect(a.eatingOut).toEqual({ restaurants: rands(1_425), takeaways: rands(825.01), total: rands(2_250.01), planned: rands(600) });
    const b2 = a.blocks.find((b) => b.block === 'variable')!;
    expect(b2.actual).toBe(rands(4_582.69));
    expect(b2.lines.find((l) => l.line.id === 'b2-eating-out')!.status).toBe('over');
    const b3 = a.blocks.find((b) => b.block === 'sinking')!;
    expect(b3.lines.find((l) => l.line.id === 'b3-health')!.actual).toBe(rands(1_600));
    expect(Math.abs(a.timeRatio - 12 / 33)).toBeLessThan(1e-9);
  });
});
