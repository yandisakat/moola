import { describe, expect, it } from 'vitest';
import { rands } from '../money';
import plan from '../../seed/demo';
import type { PlanData, Transaction } from '../types';
import { bounceRisks, leftToSpend, upcomingBills } from './leftToSpend';

describe('left to spend (demo plan, 3 Nov 2026)', () => {
  const lts = leftToSpend({ today: '2026-11-03', plan, transactions: [] });

  it('is about R1,950 until 25 Nov', () => {
    expect(Math.abs(lts.amount / 100 - 1_950)).toBeLessThanOrEqual(1);
    expect(lts.until).toBe('2026-11-25');
    expect(lts.daysLeft).toBe(22);
    expect(Math.abs(lts.perWeek / 100 - 620)).toBeLessThanOrEqual(2);
    expect(Math.round(lts.perDay / 100)).toBe(89);
    expect(lts.breakdown).toMatchObject({ balances: rands(1_500), expectedIncome: rands(450), scheduledDue: 0, bnpl: 0, holds: 0 });
  });

  it('subtracts BNPL instalments and unpaid scheduled items from spending accounts', () => {
    const p: PlanData = {
      ...plan,
      scheduled: [
        ...plan.scheduled,
        { id: 'x', name: 'Gym class', amount: rands(100), accountId: 'gotyme', dayOfMonth: 10, recurrence: 'monthly', matcher: 'CLASS', tolerance: 0 },
      ],
    };
    const res = leftToSpend({ today: '2026-11-03', plan: p, transactions: [], bnplDue: [{ date: '2026-11-16', amount: rands(383.3) }] });
    expect(res.amount).toBe(lts.amount - rands(100) - rands(383.3));
    const paid: Transaction = { id: 't', accountId: 'gotyme', date: '2026-11-10', descriptionRaw: 'CLASS FEE', amount: rands(-100), fee: 0, isTransfer: false, source: 'pdf' };
    expect(leftToSpend({ today: '2026-11-03', plan: p, transactions: [paid] }).breakdown.scheduledDue).toBe(0);
  });
});

describe('bounce risk', () => {
  const risks = bounceRisks({ today: '2026-11-03', plan, transactions: [] });

  it('says keep R3,300 in Capitec for 1–3 Dec', () => {
    const dec = risks.find((r) => r.kind === 'after_payday')!;
    expect(dec.accountId).toBe('capitec-main');
    expect(dec.from).toBe('2026-12-01');
    expect(dec.to).toBe('2026-12-03');
    expect(Math.abs(dec.keep / 100 - 3_300)).toBeLessThanOrEqual(1);
    expect(dec.items.map((i) => i.item.name).sort()).toEqual(
      ['Gym', 'Medical aid', 'Retirement annuity', 'Streaming', 'Tracker'].sort(),
    );
  });

  it('warns about items before payday that R500 cannot cover', () => {
    const before = risks.find((r) => r.kind === 'before_payday')!;
    expect(before.shortfall).toBeGreaterThan(0);
    expect(before.items.some((i) => i.item.name === 'Credit card')).toBe(true);
  });

  it('lists the next bills with their risk group', () => {
    const bills = upcomingBills({ today: '2026-11-03', plan, transactions: [], limit: 10 });
    expect(bills[0]!.date >= '2026-11-03').toBe(true);
    expect(bills.find((b) => b.occurrence.item.name === 'Credit card')?.riskKey).toMatch(/^bounce:/);
  });
});

describe('left to spend follows new transactions', () => {
  it('drops by a manual expense logged after the last balance', async () => {
    const { plan } = await import('../../seed/demo');
    const before = leftToSpend({ today: '2026-11-03', plan, transactions: [] }).amount;
    const after = leftToSpend({
      today: '2026-11-03',
      plan,
      transactions: [{ id: 'm1', accountId: 'gotyme', date: '2026-11-04', descriptionRaw: 'Spur', amount: -80_000, fee: 0, isTransfer: false, source: 'manual' }],
    }).amount;
    expect(before - after).toBe(80_000);
  });
});
