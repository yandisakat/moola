/**
 * Assets and net worth (the other half of the picture from `Debt`).
 *
 * Net worth is deliberately a plain subtraction of two numbers you can both
 * point at. Nothing here estimates or smooths: a value is either a balance
 * Moola already knows or a figure you typed, and `asOf` tells you how stale
 * the oldest of them is, so a cheerful number can never hide an old one.
 */

import { addDays, diffDays } from './dates';
import { sum } from './money';
import type { Asset, AssetKind, Cents, Debt, ID, ISODate, PlanData } from './types';

export const ASSET_KINDS: AssetKind[] = ['cash', 'investment', 'retirement', 'property', 'vehicle', 'other'];

export const ASSET_KIND_LABEL: Record<AssetKind, string> = {
  cash: 'Cash',
  investment: 'Investments',
  retirement: 'Retirement',
  property: 'Property',
  vehicle: 'Vehicle',
  other: 'Other',
};

/** Kinds you can realistically reach within a few days, unless the asset says otherwise. */
const LIQUID_BY_DEFAULT: ReadonlySet<AssetKind> = new Set<AssetKind>(['cash', 'investment']);

export const isLiquid = (a: Asset): boolean => a.liquid ?? LIQUID_BY_DEFAULT.has(a.kind);

const active = (a: Asset) => !a.archived;

/**
 * What one asset is worth today.
 *
 * A linked account wins over the typed value, so importing a statement keeps
 * net worth current for free. The typed value is the fallback, not a default:
 * an account with no balance yet falls back rather than reading zero.
 */
export function assetValue(plan: Pick<PlanData, 'accounts'>, a: Asset): Cents {
  if (a.accountId) {
    const acc = plan.accounts.find((x) => x.id === a.accountId);
    if (acc?.balance != null) return acc.balance;
  }
  return a.value;
}

/** The date `assetValue` is good as of: the linked account's, else the asset's own. */
export function assetValueDate(plan: Pick<PlanData, 'accounts'>, a: Asset): ISODate {
  if (a.accountId) {
    const acc = plan.accounts.find((x) => x.id === a.accountId);
    if (acc?.balance != null && acc.balanceDate) return acc.balanceDate;
  }
  return a.valueDate;
}

export interface NetWorth {
  assets: Cents;
  debts: Cents;
  /** assets − debts. Negative is normal early on and is never styled as failure. */
  net: Cents;
  byKind: Record<AssetKind, Cents>;
  /** Assets reachable in a hurry, for the emergency-fund view. */
  liquid: Cents;
  /** Oldest value date behind these numbers — how stale the picture is. */
  asOf: ISODate | null;
  /** Values older than `staleAfterDays`, so the UI can ask for a refresh. */
  stale: { id: ID; name: string; valueDate: ISODate }[];
}

/**
 * Net worth from the plan's assets and debts.
 *
 * `today` and `staleAfterDays` only decide what counts as stale; they never
 * change the totals.
 */
export function netWorth(
  plan: Pick<PlanData, 'accounts' | 'assets' | 'debts'>,
  today: ISODate,
  staleAfterDays = 90,
): NetWorth {
  const assets = (plan.assets ?? []).filter(active);
  const byKind = Object.fromEntries(ASSET_KINDS.map((k) => [k, 0])) as Record<AssetKind, Cents>;
  const dates: ISODate[] = [];
  const stale: NetWorth['stale'] = [];

  for (const a of assets) {
    const v = assetValue(plan, a);
    byKind[a.kind] += v;
    const d = assetValueDate(plan, a);
    if (d) {
      dates.push(d);
      if (diffDays(d, today) > staleAfterDays) stale.push({ id: a.id, name: a.name, valueDate: d });
    }
  }

  for (const d of plan.debts) if (d.balanceDate) dates.push(d.balanceDate);

  const assetTotal = sum(assets.map((a) => assetValue(plan, a)));
  const debtTotal = sum(plan.debts.map((d) => d.balance));

  return {
    assets: assetTotal,
    debts: debtTotal,
    net: assetTotal - debtTotal,
    byKind,
    liquid: sum(assets.filter(isLiquid).map((a) => assetValue(plan, a))),
    asOf: dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : null,
    stale,
  };
}

/**
 * How many months of fixed costs the liquid assets cover.
 *
 * `Infinity` when there are no fixed costs to cover — a real answer, not an
 * error, and callers show it as "covered" rather than a number.
 */
export function emergencyMonths(liquid: Cents, monthlyFixed: Cents): number {
  if (monthlyFixed <= 0) return Number.POSITIVE_INFINITY;
  return liquid / monthlyFixed;
}

/**
 * Net worth projected forward, compounding each asset's own growth monthly and
 * amortising debts at their monthly rate and minimum payment.
 *
 * This is a straight-line "if nothing changes" line, not a forecast of your
 * actual plan — `project()` in the engine does that. A debt whose minimum
 * doesn't cover its interest is left to grow, and is reported rather than
 * silently capped, because that is the fact worth seeing.
 */
export interface NetWorthPoint {
  date: ISODate;
  assets: Cents;
  debts: Cents;
  net: Cents;
}

export function projectNetWorth(
  plan: Pick<PlanData, 'accounts' | 'assets' | 'debts'>,
  from: ISODate,
  months: number,
): NetWorthPoint[] {
  const live = (plan.assets ?? []).filter(active).map((a) => ({
    value: assetValue(plan, a),
    monthly: a.annualGrowth ? Math.pow(1 + a.annualGrowth, 1 / 12) : 1,
  }));
  const debts = plan.debts.map((d: Debt) => ({ balance: d.balance, rate: d.monthlyRate, pay: d.minPayment }));
  const out: NetWorthPoint[] = [];

  for (let m = 0; m <= months; m++) {
    const assets = sum(live.map((a) => Math.round(a.value)));
    const debtTotal = sum(debts.map((d) => Math.round(Math.max(0, d.balance))));
    out.push({ date: addDays(from, Math.round(m * 30.44)), assets, debts: debtTotal, net: assets - debtTotal });
    for (const a of live) a.value *= a.monthly;
    for (const d of debts) {
      if (d.balance <= 0) continue;
      d.balance = d.balance * (1 + d.rate) - d.pay;
      if (d.balance < 0) d.balance = 0;
    }
  }
  return out;
}
