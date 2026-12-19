/**
 * Budgeting guidelines: rules of thumb a plan can be measured against.
 *
 * Three deliberate choices here:
 *
 * 1. Guidelines are *advice*. Nothing in Moola blocks, warns or nags because a
 *    plan sits outside one. They turn "R18,200 on fixed costs" into "62% of
 *    what you earn, where this rule suggests about 50%" — context, not a verdict.
 * 2. Every guideline carries its `source`, so you can decide whether a rule
 *    invented for a different country and a different cost of living applies
 *    to you. Several of them don't, and the app shouldn't pretend otherwise.
 * 3. A plan outside a guideline is described as a *choice with a consequence*,
 *    never a failure. See `verdictCopy` for the wording.
 */

import { sum } from './money';
import type { Block, Cents, Guideline, ID, PlanData } from './types';
import { planTotals, type PlanTotals } from './engine/budget';

/**
 * Built-in guidelines, roughest-and-readiest first.
 *
 * Shares are fractions of *net* (take-home) income and are allowed to sum to
 * less than 1 — the remainder is slack, which is a healthy thing for a plan to
 * have. They never sum to more than 1.
 */
export const BUILTIN_GUIDELINES: Guideline[] = [
  {
    id: 'balanced',
    name: 'Balanced (50/30/20)',
    description:
      'Half your take-home on needs, under a third on day-to-day wants, a fifth towards savings and debt. A good first yardstick.',
    blockShares: { fixed: 0.5, variable: 0.3, sinking: 0.1, goal: 0.1 },
    emergencyMonths: 3,
    source: 'Popularised by Elizabeth Warren in All Your Worth (2005).',
    builtin: true,
  },
  {
    id: 'debt-focus',
    name: 'Clearing debt',
    description:
      'Holds day-to-day spending down for a while so more goes at what you owe. Built for a stretch with an end date, not forever.',
    blockShares: { fixed: 0.5, variable: 0.2, sinking: 0.05, goal: 0.25 },
    emergencyMonths: 1,
    source: 'Common debt-avalanche guidance; the tight variable share is meant to be temporary.',
    builtin: true,
  },
  {
    id: 'building',
    name: 'Building savings',
    description: 'Leans towards goals and pots once debt is under control and your income can take it.',
    blockShares: { fixed: 0.45, variable: 0.25, sinking: 0.1, goal: 0.2 },
    emergencyMonths: 6,
    source: 'A saver-leaning variant of 50/30/20.',
    builtin: true,
  },
  {
    id: 'starting-out',
    name: 'Starting out',
    description:
      'Accepts that rent and transport eat more of a first salary. Keeps a small, real savings habit rather than an impossible one.',
    blockShares: { fixed: 0.6, variable: 0.25, sinking: 0.05, goal: 0.1 },
    emergencyMonths: 1,
    source: 'Adjusted for a high fixed-cost starting salary; not a formal rule.',
    builtin: true,
  },
];

export const GUIDELINE_BY_ID = new Map(BUILTIN_GUIDELINES.map((g) => [g.id, g]));

/** Blocks a guideline can speak about, in the order they're shown. */
export const GUIDED_BLOCKS: Block[] = ['fixed', 'variable', 'sinking', 'goal'];

export const BLOCK_LABEL: Record<Block, string> = {
  fixed: 'Fixed',
  variable: 'Variable',
  sinking: 'Sinking',
  goal: 'Goals and debt',
  income: 'Income',
  transfer: 'Transfers',
  one_off: 'One-off',
};

/**
 * How a block compares with its target share.
 *
 * `under` is not automatically good and `over` is not automatically bad —
 * being under on `goal` means saving less than the rule suggests. Callers use
 * `favourable` rather than the raw direction when choosing a tone.
 */
export type GuidelineVerdict = 'under' | 'within' | 'slightly_over' | 'over';

export interface GuidelineBand {
  block: Block;
  planned: Cents;
  /** What the guideline's share works out to in rands at this income. */
  target: Cents;
  plannedShare: number;
  targetShare: number;
  /** planned − target. Positive means more than the guideline suggests. */
  delta: Cents;
  verdict: GuidelineVerdict;
  /** True when the direction of travel is the helpful one for this block. */
  favourable: boolean;
}

export interface CapBreach {
  categoryId: ID;
  planned: Cents;
  maxShare: number;
  share: number;
}

export interface GuidelineCheck {
  guideline: Guideline;
  income: Cents;
  bands: GuidelineBand[];
  capBreaches: CapBreach[];
  /** Share of income no block claims. Negative means the plan spends more than it earns. */
  slackShare: number;
  /** True when every checked block is `within` or favourably off-target. */
  comfortable: boolean;
}

/** Within this much of the target share still counts as `within`. */
const TOLERANCE = 0.03;
/** Beyond this much over, `over` rather than `slightly_over`. */
const WIDE = 0.08;

/** Spending less than suggested helps on these; saving less than suggested does not. */
const LESS_IS_BETTER: ReadonlySet<Block> = new Set<Block>(['fixed', 'variable']);

function verdictFor(plannedShare: number, targetShare: number): GuidelineVerdict {
  const diff = plannedShare - targetShare;
  if (Math.abs(diff) <= TOLERANCE) return 'within';
  if (diff < 0) return 'under';
  return diff > WIDE ? 'over' : 'slightly_over';
}

/**
 * Measure a plan against a guideline.
 *
 * Returns shares of 0 and empty bands when income is 0 rather than dividing by
 * it, so an empty or half-built plan renders as "nothing to compare yet"
 * instead of `NaN` or `Infinity` on screen.
 */
export function checkGuideline(
  plan: Pick<PlanData, 'budgetLines'>,
  guideline: Guideline,
  totals?: PlanTotals,
): GuidelineCheck {
  const t = totals ?? planTotals(plan);
  const income = t.income;
  const plannedFor: Record<string, Cents> = {
    fixed: t.fixed,
    variable: t.variable,
    sinking: t.sinking,
    goal: t.goal,
  };

  const bands: GuidelineBand[] = GUIDED_BLOCKS.filter((b) => guideline.blockShares[b] != null).map((block) => {
    const targetShare = guideline.blockShares[block]!;
    const planned = plannedFor[block] ?? 0;
    const plannedShare = income > 0 ? planned / income : 0;
    const verdict = income > 0 ? verdictFor(plannedShare, targetShare) : 'within';
    const lessIsBetter = LESS_IS_BETTER.has(block);
    const favourable =
      verdict === 'within' || (lessIsBetter ? verdict === 'under' : verdict === 'slightly_over' || verdict === 'over');
    return {
      block,
      planned,
      target: Math.round(income * targetShare),
      plannedShare,
      targetShare,
      delta: planned - Math.round(income * targetShare),
      verdict,
      favourable,
    };
  });

  const capBreaches: CapBreach[] = [];
  if (income > 0) {
    for (const cap of guideline.categoryCaps ?? []) {
      const planned = sum(
        plan.budgetLines.filter((l) => l.categoryIds.includes(cap.categoryId)).map((l) => l.planned),
      );
      const share = planned / income;
      if (share > cap.maxShare) capBreaches.push({ categoryId: cap.categoryId, planned, maxShare: cap.maxShare, share });
    }
  }

  const claimed = t.fixed + t.variable + t.sinking + t.goal;
  return {
    guideline,
    income,
    bands,
    capBreaches,
    slackShare: income > 0 ? (income - claimed) / income : 0,
    comfortable: bands.every((b) => b.favourable) && capBreaches.length === 0,
  };
}
