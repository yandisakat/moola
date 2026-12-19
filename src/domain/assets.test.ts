import { describe, expect, it } from 'vitest';
import { assetValue, emergencyMonths, netWorth, projectNetWorth } from './assets';
import { rands as r } from './money';
import type { Account, Asset, Debt } from './types';

const account = (id: string, balance?: number, balanceDate?: string): Account => ({
  id,
  name: id,
  bank: 'capitec',
  type: 'savings_pot',
  role: 'buffer',
  minBalanceHold: 0,
  identifiers: [],
  ...(balance != null ? { balance: r(balance), balanceDate } : {}),
});

const asset = (over: Partial<Asset> & Pick<Asset, 'id'>): Asset => ({
  name: over.id,
  kind: 'cash',
  value: 0,
  valueDate: '2026-11-01',
  ...over,
});

const debt = (id: string, balance: number, over: Partial<Debt> = {}): Debt => ({
  id,
  accountId: id,
  name: id,
  balance: r(balance),
  balanceDate: '2026-11-01',
  monthlyRate: 0.02,
  minPayment: r(1_000),
  paymentDay: 25,
  ...over,
});

describe('assetValue', () => {
  it('prefers a linked account balance over the typed value', () => {
    const plan = { accounts: [account('pot', 9_000, '2026-11-20')] };
    expect(assetValue(plan, asset({ id: 'a', accountId: 'pot', value: r(1_000) }))).toBe(r(9_000));
  });

  it('falls back to the typed value when the account has no balance yet', () => {
    const plan = { accounts: [account('pot')] };
    expect(assetValue(plan, asset({ id: 'a', accountId: 'pot', value: r(1_000) }))).toBe(r(1_000));
  });

  it('falls back when the linked account is missing entirely', () => {
    expect(assetValue({ accounts: [] }, asset({ id: 'a', accountId: 'gone', value: r(700) }))).toBe(r(700));
  });
});

describe('netWorth', () => {
  const plan = {
    accounts: [account('pot', 12_000, '2026-11-20')],
    assets: [
      asset({ id: 'cash', kind: 'cash', accountId: 'pot', value: r(1) }),
      asset({ id: 'tfsa', kind: 'investment', value: r(46_000), valueDate: '2026-10-31' }),
      asset({ id: 'car', kind: 'vehicle', value: r(165_000), valueDate: '2026-01-05' }),
      asset({ id: 'old', kind: 'other', value: r(500), archived: true }),
    ],
    debts: [debt('card', 45_000), debt('vehicle-loan', 120_000)],
  };

  it('subtracts debts from assets and ignores archived assets', () => {
    const nw = netWorth(plan, '2026-11-20');
    expect(nw.assets).toBe(r(12_000 + 46_000 + 165_000));
    expect(nw.debts).toBe(r(165_000));
    expect(nw.net).toBe(r(58_000));
  });

  it('reports negative net worth as a plain number, not an error', () => {
    const nw = netWorth({ accounts: [], assets: [], debts: [debt('card', 45_000)] }, '2026-11-20');
    expect(nw.net).toBe(r(-45_000));
  });

  it('groups by kind and counts only liquid assets as liquid', () => {
    const nw = netWorth(plan, '2026-11-20');
    expect(nw.byKind.investment).toBe(r(46_000));
    expect(nw.byKind.vehicle).toBe(r(165_000));
    // Cash and investments are liquid by default; a vehicle is not.
    expect(nw.liquid).toBe(r(58_000));
  });

  it('reports the oldest value date and flags stale figures', () => {
    const nw = netWorth(plan, '2026-11-20');
    expect(nw.asOf).toBe('2026-01-05');
    expect(nw.stale.map((s) => s.id)).toEqual(['car']);
  });

  it('handles an empty plan without dividing by anything', () => {
    const nw = netWorth({ accounts: [], assets: [], debts: [] }, '2026-11-20');
    expect(nw).toMatchObject({ assets: 0, debts: 0, net: 0, asOf: null });
  });
});

describe('emergencyMonths', () => {
  it('divides liquid assets by monthly fixed costs', () => {
    expect(emergencyMonths(r(36_000), r(12_000))).toBe(3);
  });

  it('returns Infinity rather than NaN when there are no fixed costs', () => {
    expect(emergencyMonths(r(1_000), 0)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('projectNetWorth', () => {
  it('grows assets, amortises debts and never pushes a debt below zero', () => {
    const out = projectNetWorth(
      {
        accounts: [],
        assets: [asset({ id: 'tfsa', kind: 'investment', value: r(100_000), annualGrowth: 0.12 })],
        debts: [debt('card', 5_000, { monthlyRate: 0.01, minPayment: r(2_000) })],
      },
      '2026-11-01',
      6,
    );
    expect(out).toHaveLength(7);
    expect(out[0]!.net).toBe(r(95_000));
    expect(out[6]!.assets).toBeGreaterThan(out[0]!.assets);
    expect(out[6]!.debts).toBe(0);
    expect(out.every((p) => p.debts >= 0)).toBe(true);
  });

  it('lets a debt grow when the minimum does not cover the interest', () => {
    const out = projectNetWorth(
      { accounts: [], assets: [], debts: [debt('card', 50_000, { monthlyRate: 0.03, minPayment: r(100) })] },
      '2026-11-01',
      6,
    );
    expect(out[6]!.debts).toBeGreaterThan(out[0]!.debts);
  });
});
