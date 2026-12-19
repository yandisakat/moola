import { CATEGORY_BY_ID } from '../categories';
import { addMonths, diffDays, startOfMonth } from '../dates';
import { sum } from '../money';
import type { Block, BudgetLine, Cents, ID, ISODate, PlanData, Transaction } from '../types';

export interface PlanTotals {
  income: Cents;
  fixed: Cents;
  variable: Cents;
  sinking: Cents;
  /** Planned contributions to goals and debt paydown. */
  goal: Cents;
  /** income − fixed − variable − sinking ("available before medication"). */
  available: Cents;
}

const lineActiveIn = (line: BudgetLine, month: ISODate): boolean => {
  const start = startOfMonth(month);
  const end = addMonths(start, 1);
  return (!line.activeFrom || line.activeFrom < end) && (!line.activeTo || line.activeTo >= start);
};

/** Monthly plan totals. Without `month`, every line counts (the steady-state plan). */
export function planTotals(plan: Pick<PlanData, 'budgetLines'>, month?: ISODate): PlanTotals {
  const lines = month ? plan.budgetLines.filter((l) => lineActiveIn(l, month)) : plan.budgetLines;
  const total = (b: Block) => sum(lines.filter((l) => l.block === b).map((l) => l.planned));
  const income = total('income');
  const fixed = total('fixed');
  const variable = total('variable');
  const sinking = total('sinking');
  const goal = total('goal');
  return { income, fixed, variable, sinking, goal, available: income - fixed - variable - sinking };
}

const isIncomeCategory = (id: ID | undefined) => !!id && CATEGORY_BY_ID.get(id)?.block === 'income';

/**
 * Spending per category in [from, to], as positive cents. Outflows add, refunds
 * in the same category net off. Own-account transfers and income categories are
 * excluded; splits are honoured; row fees count under 'bank-fees'.
 */
export function categorySpend(transactions: Transaction[], from: ISODate, to: ISODate): Record<ID, Cents> {
  const out: Record<ID, Cents> = {};
  const add = (id: ID, v: Cents) => {
    out[id] = (out[id] ?? 0) + v;
  };
  for (const tx of transactions) {
    if (tx.date < from || tx.date > to) continue;
    if (tx.fee) add('bank-fees', tx.fee);
    if (tx.isTransfer) continue;
    if (tx.splits?.length) {
      for (const s of tx.splits) if (!isIncomeCategory(s.categoryId)) add(s.categoryId, -s.amount);
      continue;
    }
    const cat = tx.categoryId ?? 'uncategorised';
    if (isIncomeCategory(cat)) continue;
    // Uncategorised money in isn't a refund of anything; ignore it.
    if (cat === 'uncategorised' && tx.amount > 0) continue;
    add(cat, -tx.amount);
  }
  return out;
}

/** Number of rows touching each category in [from, to] (for "48 transactions"). */
export function categoryCounts(transactions: Transaction[], from: ISODate, to: ISODate): Record<ID, number> {
  const out: Record<ID, number> = {};
  for (const tx of transactions) {
    if (tx.date < from || tx.date > to || tx.isTransfer) continue;
    const cats = tx.splits?.length ? tx.splits.map((s) => s.categoryId) : [tx.categoryId ?? 'uncategorised'];
    for (const c of new Set(cats)) out[c] = (out[c] ?? 0) + 1;
  }
  return out;
}

export type PaceStatus = 'under' | 'on_pace' | 'ahead' | 'over';

export interface Pace {
  /** Spent ÷ planned. */
  ratio: number;
  /** Share of the period elapsed. */
  timeRatio: number;
  status: PaceStatus;
}

/**
 * Compare spend share with time share (spec §5.6). "Ahead" means spending is
 * more than 1.3× the time elapsed (the §5.7 alert threshold); "over" means the
 * whole budget is used up.
 */
export function pace(spent: Cents, planned: Cents, elapsedShare: number): Pace {
  const timeRatio = Math.min(1, Math.max(0, elapsedShare));
  const ratio = planned > 0 ? spent / planned : spent > 0 ? Infinity : 0;
  let status: PaceStatus;
  if (ratio > 1) status = 'over';
  else if (ratio > timeRatio * 1.3) status = 'ahead';
  else if (ratio < timeRatio * 0.9) status = 'under';
  else status = 'on_pace';
  return { ratio, timeRatio, status };
}

/** Share of [from, to] elapsed on `today`, counting today. */
export function elapsedShare(from: ISODate, to: ISODate, today: ISODate): number {
  const len = diffDays(from, to) + 1;
  return Math.min(1, Math.max(0, (diffDays(from, today) + 1) / len));
}

export interface LineActual {
  line: BudgetLine;
  actual: Cents;
  txCount: number;
  paceRatio: number;
  timeRatio: number;
  status: PaceStatus;
}

export interface BlockActual {
  block: 'fixed' | 'variable' | 'sinking';
  planned: Cents;
  actual: Cents;
  txCount: number;
  lines: LineActual[];
  status: PaceStatus;
}

export interface CycleActuals {
  blocks: BlockActual[];
  eatingOut: { restaurants: Cents; takeaways: Cents; total: Cents; planned: Cents };
  timeRatio: number;
}

/**
 * Budget vs actual for a period. The fixed and variable blocks measure spending in each line's
 * categories. Sinking lines are pots, so "actual" is money moved into the
 * line's pot account in the period (funded), falling back to spending when the
 * line has no account.
 */
export function cycleActuals(
  plan: Pick<PlanData, 'budgetLines'>,
  transactions: Transaction[],
  from: ISODate,
  to: ISODate,
  today: ISODate,
): CycleActuals {
  const spend = categorySpend(transactions, from, to);
  const counts = categoryCounts(transactions, from, to);
  const timeRatio = elapsedShare(from, to, today);

  const blocks = (['fixed', 'variable', 'sinking'] as const).map((block): BlockActual => {
    const lines = plan.budgetLines
      .filter((l) => l.block === block)
      .map((line): LineActual => {
        let actual: Cents;
        let txCount: number;
        if (block === 'sinking' && line.accountId) {
          const funded = transactions.filter(
            (t) => t.accountId === line.accountId && t.amount > 0 && t.date >= from && t.date <= to,
          );
          actual = sum(funded.map((t) => t.amount));
          txCount = funded.length;
        } else {
          actual = sum(line.categoryIds.map((c) => spend[c] ?? 0));
          txCount = sum(line.categoryIds.map((c) => counts[c] ?? 0));
        }
        const p = pace(actual, line.planned, timeRatio);
        return { line, actual, txCount, paceRatio: p.ratio, timeRatio, status: p.status };
      });
    const planned = sum(lines.map((l) => l.line.planned));
    const actual = sum(lines.map((l) => l.actual));
    return {
      block,
      planned,
      actual,
      txCount: sum(lines.map((l) => l.txCount)),
      lines,
      status: pace(actual, planned, timeRatio).status,
    };
  });

  const restaurants = spend['restaurants'] ?? 0;
  const takeaways = spend['takeaways'] ?? 0;
  const eatingLine = plan.budgetLines.find(
    (l) => l.displayGroup === 'Eating out' || (l.categoryIds.includes('restaurants') && l.categoryIds.includes('takeaways')),
  );
  return {
    blocks,
    eatingOut: { restaurants, takeaways, total: restaurants + takeaways, planned: eatingLine?.planned ?? 0 },
    timeRatio,
  };
}
