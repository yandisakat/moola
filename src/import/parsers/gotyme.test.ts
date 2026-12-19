import { describe, expect, it } from 'vitest';
import { gotymeFixture } from '../__fixtures__/layout';
import { validateStatement } from '../validate';
import { parseGoTyme } from './gotyme';

describe('parseGoTyme', () => {
  const fx = gotymeFixture();
  const ps = parseGoTyme(fx.items);

  it('reads the summary box and header', () => {
    expect(ps.bank).toBe('gotyme');
    expect(ps.account.accountNumberLast4).toBe('4455');
    expect(ps.periodFrom).toBe('2026-10-24');
    expect(ps.periodTo).toBe('2026-11-02');
    expect(ps.opening).toBe(20068);
    expect(ps.closing).toBe(fx.closing);
    expect(ps.printedTotals).toEqual({ moneyIn: fx.moneyIn, moneyOut: fx.moneyOut, fees: fx.fees });
  });

  it('strips the repeated page header/footer but keeps the table header on each page', () => {
    expect(ps.rows).toHaveLength(9);
    expect(ps.rows.some((r) => /Page|GoTyme Bank|authorised/i.test(r.description))).toBe(false);
    expect(ps.rows.at(-1)?.date).toBe('2026-11-02');
  });

  it('parses DD Mon YYYY dates, comma thousands, credits/debits and fees', () => {
    expect(ps.rows[0]).toMatchObject({ date: '2026-10-24', amount: 1000000, fee: 0 });
    const pjn = ps.rows.find((r) => r.description === 'PAYJUSTNOW');
    expect(pjn).toMatchObject({ amount: -38330, fee: 200 });
  });

  it('joins wrapped details', () => {
    expect(ps.rows[2]?.description).toBe('POS Purchase MOZAMBIK MENLYN 28/10 Card ****1234');
  });

  it('validates', () => {
    const v = validateStatement(ps);
    expect(v.mismatches).toEqual([]);
    expect(v.ok).toBe(true);
    expect(v.totalMismatches).toEqual([]);
  });
});
