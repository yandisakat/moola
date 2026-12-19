import { describe, expect, it } from 'vitest';
import { capitecFixture } from '../__fixtures__/layout';
import { validateStatement } from '../validate';
import { parseCapitec } from './capitec';

describe('parseCapitec', () => {
  const fx = capitecFixture();
  const ps = parseCapitec(fx.items);

  it('reads the header: account, period, opening and closing', () => {
    expect(ps.bank).toBe('capitec');
    expect(ps.account).toMatchObject({ name: 'Capitec Main', accountNumberLast4: '4321', type: 'transactional' });
    expect(ps.periodFrom).toBe('2026-10-01');
    expect(ps.periodTo).toBe('2026-11-03');
    expect(ps.opening).toBe(fx.opening);
    expect(ps.closing).toBe(fx.closing);
  });

  it('parses every table row across pages and ignores the summary sections', () => {
    expect(ps.rows).toHaveLength(12);
    expect(ps.rows.map((r) => r.date)[0]).toBe('2026-10-01');
    expect(ps.rows.some((r) => /Scheduled|Opening/i.test(r.description))).toBe(false);
  });

  it('joins wrapped descriptions and keeps space-thousand amounts exact', () => {
    const woolies = ps.rows.find((r) => r.description.startsWith('Card Purchase: Woolworths'));
    expect(woolies?.description).toBe('Card Purchase: Woolworths Food Menlyn Pretoria ZA');
    expect(woolies?.amount).toBe(-64321);
    const salary = ps.rows.find((r) => r.description.startsWith('Salary'));
    expect(salary?.amount).toBe(3750000);
    expect(salary?.bankCategory).toBe('Salary');
  });

  it('moves the Fee column into the fee field', () => {
    const bounce = ps.rows[0]!;
    expect(bounce).toMatchObject({ amount: 0, fee: 300, description: 'Insufficient Funds Fee: Medscheme' });
    const payshap = ps.rows.filter((r) => r.description.startsWith('PayShap'));
    expect(payshap.map((r) => [r.amount, r.fee])).toEqual([
      [-1000000, 100],
      [-1000000, 100],
    ]);
  });

  it('validates opening to closing, row by row, and against printed totals', () => {
    const v = validateStatement(ps);
    expect(v.ok).toBe(true);
    expect(v.totalMismatches).toEqual([]);
    expect(v.totals).toEqual({ moneyIn: fx.moneyIn, moneyOut: fx.moneyOut, fees: fx.fees });
    expect(ps.printedTotals).toEqual({ moneyIn: fx.moneyIn, moneyOut: fx.moneyOut, fees: fx.fees });
  });

  it('points at the row whose running balance is off', () => {
    const bad = parseCapitec(capitecFixture(129150, 4).items);
    const v = validateStatement(bad);
    expect(v.ok).toBe(false);
    expect(v.mismatches).toHaveLength(1);
    expect(v.mismatches[0]).toMatchObject({ sourceRow: 5, actual: v.mismatches[0]!.expected + 1000 });
  });
});
