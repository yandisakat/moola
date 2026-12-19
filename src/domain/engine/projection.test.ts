import { describe, expect, it } from 'vitest';
import { rands } from '../money';
import plan from '../../seed/demo';
import { compareScenario, goalStatus, pensInRange, project } from './projection';

const R = (c: number) => c / 100;

describe('projection (demo plan)', () => {
  const p = project(plan);
  const rows = p.months.slice(0, 5);

  it('pays the card down cycle by cycle', () => {
    const expected = [
      ['2026-11-25', 5_300, 40_600],
      ['2026-12-25', 11_300, 30_112],
      ['2027-01-25', 9_300, 21_414],
      ['2027-02-25', 10_800, 11_043],
    ] as const;
    expected.forEach(([start, pay, after], i) => {
      expect(rows[i]!.cycle.start).toBe(start);
      expect(Math.abs(R(rows[i]!.cardPayment) - pay)).toBeLessThan(1);
      expect(Math.abs(R(rows[i]!.cardBalance) - after)).toBeLessThan(1);
    });
    // March: R10,800 available plus the R5,000 bonus; the card reaches R0 with about R4,537 left for goals.
    const mar = rows[4]!;
    expect(mar.cycle.start).toBe('2027-03-25');
    expect(mar.cardBalance).toBe(0);
    expect(R(mar.pool + mar.directedToCard)).toBe(15_800);
    const surplus = Object.values(mar.goalContrib).reduce((a, b) => a + b, 0);
    expect(Math.abs(R(surplus) - 4_537)).toBeLessThan(1);
    expect(p.cardClear).toBe('2027-03-25');
  });

  it('fills ceremonies to R10,000 on the November payday', () => {
    expect(rows[0]!.goalContrib['g-ceremonies']).toBe(rands(6_000));
    expect(p.goals['g-ceremonies']!.status).toBe('on_track');
  });

  it('clears the card on April payday when ceremonies are R15,000', () => {
    expect(project(plan, { ceremoniesTotal: rands(15_000) }).cardClear).toBe('2027-04-23');
  });

  /**
   * 2027 goal money (April–December 2027 cycles):
   * - medication covered from May 2027: 9 cycles × R12,300 − R800 December keep-back = R109,900
   * - not covered: minus nine R1,500 pens (19 May … 29 Dec, every 28 days) = R96,400
   */
  it('counts 2027 goal money with and without medication cover', () => {
    expect(project(plan, { medicationCoveredFrom: '2027-05-01' }).goalMoney2027).toBe(rands(109_900));
    expect(p.goalMoney2027).toBe(rands(96_400));
  });

  it('lists pens per cycle and stops them once covered', () => {
    expect(pensInRange(plan, '2027-01-25', '2027-02-24').map((x) => x.date)).toEqual(['2027-01-27', '2027-02-24']);
    expect(pensInRange(plan, '2027-04-23', '2027-05-24').map((x) => x.date)).toEqual(['2027-05-19']);
    expect(pensInRange(plan, '2027-04-23', '2027-05-24', '2027-05-01')).toEqual([]);
  });

  it('applies scenario levers', () => {
    const lean = project(plan, { variable: rands(4_000) });
    expect(lean.months[0]!.pool).toBe(p.months[0]!.pool + rands(1_000));
    expect(lean.cardClear! <= p.cardClear!).toBe(true);
    const raise = project(plan, { raiseFromDec: rands(2_000) });
    expect(raise.months[1]!.directedToCard).toBe(rands(1_000));
    const pricey = project(plan, { cardRate: 0.03 });
    expect(pricey.months[0]!.cardInterest).toBeGreaterThan(p.months[0]!.cardInterest);
  });

  it('flags the house deposit honestly and the card on track', () => {
    expect(p.goals['g-card']!.status).toBe('on_track');
    expect(p.goals['g-house']!.status).toBe('not_affordable');
    expect(p.goals['g-house']!.gap).toBeGreaterThan(0);
  });

  it('builds the comparison table', () => {
    const rowsCmp = compareScenario(plan, { medicationCoveredFrom: '2027-05-01' });
    expect(rowsCmp[0]!.label).toBe('Card clears');
    expect(rowsCmp[0]!.base.text).toBe('March 2027');
    const money = rowsCmp.find((r) => r.key === 'money2027')!;
    expect(money.better).toBe('scenario');
  });

  it('maps ratios to status bands', () => {
    expect(goalStatus(1)).toBe('on_track');
    expect(goalStatus(0.9)).toBe('slightly_behind');
    expect(goalStatus(0.7)).toBe('behind');
    expect(goalStatus(0.5)).toBe('not_affordable');
  });
});
