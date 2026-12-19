/**
 * Weak spots, wins and drift: what the last few cycles say about where the plan
 * and real life disagree.
 *
 * The unit of analysis is the **budget line**, not the raw category, because a
 * line is what the user actually chose a number for. Telling someone that
 * "Takeaways" is over is less useful than telling them "Eating out" is, when
 * eating out is the line they set.
 *
 * Two rules keep this honest:
 *
 * - **One cycle is not a pattern.** A line has to miss repeatedly before it is
 *   called a weak spot; a single bad month is left alone, because reacting to
 *   noise is how people end up distrusting their own budget.
 * - **Wins are reported with the same weight as problems.** The list is not a
 *   list of faults; `spendingInsights` deliberately surfaces improvement and
 *   slack alongside overruns, and `rank` does not push wins to the bottom.
 */

import { sum } from '../money';
import { paceCopy, winCopy } from '../tone';
import type { Block, BudgetLine, Cents, ID, ISODate, PlanData, Transaction } from '../types';
import { categorySpend } from './budget';

export type InsightKind =
  | 'weak_spot' // repeatedly over the planned amount
  | 'drift' // climbing cycle on cycle, even if still inside the plan
  | 'win' // meaningfully better than the cycle before
  | 'opportunity' // consistently well under plan: the budget could be reallocated
  | 'unplanned'; // real spending against no planned amount at all

/**
 * How loudly to say it. `celebrate` and `notice` are the common cases; `act`
 * is reserved for things with a cost attached if ignored, so that it keeps
 * its meaning.
 */
export type InsightSeverity = 'celebrate' | 'notice' | 'act';

export interface SpendingInsight {
  id: string;
  kind: InsightKind;
  severity: InsightSeverity;
  /** The budget line this is about, when it maps to one. */
  lineId?: ID;
  categoryIds: ID[];
  block?: Block;
  name: string;
  headline: string;
  detail?: string;
  /** A move the user could make. Always optional, always a choice. */
  suggestion?: string;
  /** Money at stake: positive is over the plan, negative is money saved. */
  amount: Cents;
  /** 0–1. Grows with the number of cycles backing the finding. */
  confidence: number;
}

export interface InsightPeriod {
  from: ISODate;
  to: ISODate;
  /** Shown in copy, e.g. "last cycle" or "October". */
  label: string;
}

export interface InsightOptions {
  /** Ignore anything smaller than this, so the list isn't noise. Default R50. */
  minAmount?: Cents;
  /** Cycles a line must miss before it counts as a weak spot. Default 2. */
  repeatsForWeakSpot?: number;
  /** Most insights to return. Default 8. */
  limit?: number;
}

const DEFAULTS = { minAmount: 5_000, repeatsForWeakSpot: 2, limit: 8 };

/** Spend for one line in one period, summing the categories the line covers. */
function lineSpend(line: BudgetLine, spend: Record<ID, Cents>): Cents {
  return sum(line.categoryIds.map((c) => spend[c] ?? 0));
}

/** Rising across every step, by a margin worth mentioning. */
function isRising(series: Cents[], minStep: Cents): boolean {
  if (series.length < 3) return false;
  for (let i = 1; i < series.length; i++) if (series[i]! <= series[i - 1]!) return false;
  return series[series.length - 1]! - series[0]! >= minStep;
}

/**
 * Insights across `periods`, which must be ordered oldest to newest and are all
 * treated as complete. Pass only finished cycles: a half-finished cycle looks
 * like an improvement on every line and would manufacture wins that aren't real.
 */
export function spendingInsights(
  plan: Pick<PlanData, 'budgetLines'>,
  transactions: Transaction[],
  periods: InsightPeriod[],
  opts: InsightOptions = {},
): SpendingInsight[] {
  const { minAmount, repeatsForWeakSpot, limit } = { ...DEFAULTS, ...opts };
  if (periods.length === 0) return [];

  const spends = periods.map((p) => categorySpend(transactions, p.from, p.to));
  const latest = spends[spends.length - 1]!;
  const previous = spends.length > 1 ? spends[spends.length - 2] : undefined;
  const latestLabel = periods[periods.length - 1]!.label;
  const previousLabel = periods.length > 1 ? periods[periods.length - 2]!.label : undefined;
  const out: SpendingInsight[] = [];

  // Lines that measure spending. Sinking lines are funded, not spent, and are
  // judged by whether the pot was filled — not by this comparison.
  const lines = plan.budgetLines.filter((l) => l.block === 'fixed' || l.block === 'variable');

  for (const line of lines) {
    const series = spends.map((s) => lineSpend(line, s));
    const now = series[series.length - 1]!;
    const planned = line.planned;
    const overs = series.filter((v) => v > planned + minAmount).length;
    const daysLeft = 0; // periods are complete

    // Weak spot: over the plan repeatedly, not just once.
    if (planned > 0 && overs >= repeatsForWeakSpot && now > planned + minAmount) {
      const avgOver = Math.round(sum(series.map((v) => Math.max(0, v - planned))) / series.length);
      const copy = paceCopy('over', { name: line.name, spent: now, planned, daysLeft });
      out.push({
        id: `weak:${line.id}`,
        kind: 'weak_spot',
        severity: 'act',
        lineId: line.id,
        categoryIds: line.categoryIds,
        block: line.block,
        name: line.name,
        headline: `${line.name} has gone past its plan ${overs} of the last ${series.length}`,
        detail: `Averaging about ${fmtOver(avgOver)} over. ${copy.detail ?? ''}`.trim(),
        suggestion: `Two honest options: set ${line.name} nearer what it actually costs, or pick one change that brings it down. Guessing low each cycle just moves the gap somewhere else.`,
        amount: avgOver,
        confidence: Math.min(1, 0.5 + 0.15 * overs),
      });
      continue;
    }

    // Drift: climbing steadily, even while still inside the plan.
    //
    // The rise has to be big enough to matter *against this line's plan*, not
    // just big in absolute terms. A R3,000 line creeping R200 over three cycles
    // is arithmetic, not a trend, and calling it drift would bury the lines
    // that are genuinely moving. Such a line usually has slack instead, and
    // falls through to the opportunity check below.
    const driftFloor = Math.max(minAmount, Math.round(planned * 0.1));
    if (isRising(series, driftFloor)) {
      const growth = now - series[0]!;
      out.push({
        id: `drift:${line.id}`,
        kind: 'drift',
        severity: now > planned ? 'act' : 'notice',
        lineId: line.id,
        categoryIds: line.categoryIds,
        block: line.block,
        name: line.name,
        headline: `${line.name} has climbed every cycle`,
        detail: `Up ${fmtOver(growth)} across ${series.length} cycles, now ${fmtOver(now)}${planned > 0 ? ` against a plan of ${fmtOver(planned)}` : ''}.`,
        suggestion: 'Still inside the plan, so nothing is wrong yet — worth knowing before it reaches the limit.',
        amount: growth,
        confidence: 0.6,
      });
      continue;
    }

    // Win: a real improvement on the cycle before.
    if (previous && previousLabel) {
      const before = lineSpend(line, previous);
      const saved = before - now;
      if (saved >= minAmount && before > 0) {
        const copy = winCopy({ name: line.name, saved, period: previousLabel });
        if (copy) {
          out.push({
            id: `win:${line.id}`,
            kind: 'win',
            severity: 'celebrate',
            lineId: line.id,
            categoryIds: line.categoryIds,
            block: line.block,
            name: line.name,
            headline: copy.headline,
            detail: copy.detail,
            suggestion: copy.suggestion,
            amount: -saved,
            confidence: 0.7,
          });
          continue;
        }
      }
    }

    // Opportunity: budgeted well above what it ever costs.
    //
    // Every cycle must show *some* spending. A line sitting at zero throughout
    // almost always means Moola cannot see those payments — an unmatched debit
    // order, an account not imported — not that the money is going spare.
    // Telling someone a rent line they do pay has R5,500 a month free would be
    // confidently wrong, and the kind of wrong that makes the rest untrustworthy.
    const everUsed = series.every((v) => v > 0);
    if (everUsed && planned > 0 && series.length >= 2 && series.every((v) => v < planned - minAmount)) {
      const spare = planned - Math.max(...series);
      if (spare >= minAmount) {
        out.push({
          id: `opp:${line.id}`,
          kind: 'opportunity',
          severity: 'notice',
          lineId: line.id,
          categoryIds: line.categoryIds,
          block: line.block,
          name: line.name,
          headline: `${line.name} has never used its full budget`,
          detail: `Highest in ${series.length} cycles was ${fmtOver(Math.max(...series))} of ${fmtOver(planned)}.`,
          suggestion: `About ${fmtOver(spare)} a month could move to a goal without changing anything you actually do.`,
          amount: -spare,
          confidence: 0.65,
        });
      }
    }
  }

  // Real spending with no plan behind it.
  const planned = new Set(plan.budgetLines.flatMap((l) => l.categoryIds));
  for (const [categoryId, amount] of Object.entries(latest)) {
    if (planned.has(categoryId) || amount < minAmount) continue;
    if (categoryId === 'uncategorised') continue;
    out.push({
      id: `unplanned:${categoryId}`,
      kind: 'unplanned',
      severity: 'notice',
      categoryIds: [categoryId],
      name: categoryId,
      headline: `${fmtOver(amount)} went somewhere with no budget line`,
      detail: `In ${latestLabel}.`,
      suggestion: 'Giving it a line makes it visible next cycle instead of quietly eating the difference.',
      amount,
      confidence: 0.8,
    });
  }

  return rank(out).slice(0, limit);
}

/**
 * Order by how much money is involved, weighted by confidence.
 *
 * Wins are ranked on the same scale as problems rather than being demoted —
 * a R900 saving outranks a R200 overrun, which is both truthful and the reason
 * the list stays worth opening.
 */
export function rank(insights: SpendingInsight[]): SpendingInsight[] {
  return [...insights].sort((a, b) => Math.abs(b.amount) * b.confidence - Math.abs(a.amount) * a.confidence);
}

/** Totals for a one-line summary above the list. */
export interface InsightSummary {
  weakSpots: number;
  wins: number;
  /** Money a month the opportunities and wins add up to. */
  recoverable: Cents;
  /** Money a month the weak spots are running over. */
  overrun: Cents;
}

export function summarise(insights: SpendingInsight[]): InsightSummary {
  return {
    weakSpots: insights.filter((i) => i.kind === 'weak_spot').length,
    wins: insights.filter((i) => i.kind === 'win').length,
    recoverable: -sum(insights.filter((i) => i.amount < 0).map((i) => i.amount)),
    overrun: sum(insights.filter((i) => i.kind === 'weak_spot').map((i) => i.amount)),
  };
}

/** Local whole-rand formatting, kept here so this module has one money format. */
function fmtOver(cents: Cents): string {
  const whole = Math.round(Math.abs(cents) / 100);
  return `R${whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}
