/**
 * The voice Moola speaks in.
 *
 * Money apps slide into scolding very easily, and a scolded user stops opening
 * the app — which is the one outcome that guarantees the budget fails. So the
 * tone rules below are not decoration; they are a feature, and they live in the
 * domain layer where they can be tested rather than in scattered JSX strings.
 *
 * The rules:
 *
 * 1. **Describe the money, not the person.** "Groceries ran R400 over" — not
 *    "you overspent". The subject of a sentence about a problem is never "you".
 * 2. **Every difficulty comes with a next step.** Naming a gap without offering
 *    a move is just bad news. If there is nothing to suggest, say the fact
 *    plainly and stop.
 * 3. **Suggestions are options, not orders.** "You could…", "One option is…" —
 *    never "You should" or "You need to".
 * 4. **Credit what actually happened.** No praise for nothing: a win needs a
 *    real number behind it, or it reads as flattery and devalues the real ones.
 * 5. **No shame vocabulary.** See `DISCOURAGING_WORDS`. A tone test asserts
 *    that generated copy avoids them, so the rule survives future edits.
 * 6. **Never fake certainty.** Forecasts say "on this plan" or "if nothing
 *    changes", because they are arithmetic about assumptions, not predictions.
 */

import { formatRandWhole } from './money';
import type { Cents } from './types';
import type { GoalStatus } from './types';
import type { PaceStatus } from './engine/budget';
import type { GuidelineBand } from './guidelines';

/**
 * Words that blame rather than inform. `assertKindTone` rejects copy using
 * them; the replacements in the comments are what to reach for instead.
 */
export const DISCOURAGING_WORDS: readonly string[] = [
  'overspent', // → "ran over", "went past the plan"
  'overspending',
  'failed', // → "didn't reach", "came up short of"
  'failure',
  'bad', // → name the number instead
  'terrible',
  'awful',
  'wasted', // → "went to", "spent on"
  'irresponsible',
  'reckless',
  'guilty',
  'shame',
  'shameful',
  'should have', // → "next time you could"
  'you must',
  'stop buying',
  'cut out', // → "trim", "ease back on"
  'blew', // → "spent"
  'disaster',
  'hopeless',
  'never going to',
];

/** True when `text` avoids the shame vocabulary. Case-insensitive. */
export function isKindTone(text: string): boolean {
  const lower = text.toLowerCase();
  return !DISCOURAGING_WORDS.some((w) => lower.includes(w));
}

/** Throws with the offending word, for use in tests over generated copy. */
export function assertKindTone(text: string): void {
  const lower = text.toLowerCase();
  const hit = DISCOURAGING_WORDS.find((w) => lower.includes(w));
  if (hit) throw new Error(`Discouraging word ${JSON.stringify(hit)} in copy: ${JSON.stringify(text)}`);
}

const R = formatRandWhole;

export interface Copy {
  /** The fact, in one short line. */
  headline: string;
  /** Why it matters, or what it means in context. Optional. */
  detail?: string;
  /** A move the user could make. Always phrased as a choice. */
  suggestion?: string;
}

/**
 * How a budget line is tracking.
 *
 * `over` is the hardest case to word well: the money is already spent, so the
 * only useful thing left to say is what it means for the rest of the cycle.
 */
export function paceCopy(
  status: PaceStatus,
  opts: { name: string; spent: Cents; planned: Cents; daysLeft: number },
): Copy {
  const { name, spent, planned, daysLeft } = opts;
  const diff = spent - planned;
  switch (status) {
    case 'under':
      return {
        headline: `${name} is running light`,
        detail: `${R(spent)} of ${R(planned)} so far.`,
        suggestion: diff < 0 ? `That leaves about ${R(-diff)} spare — it could go to a goal.` : undefined,
      };
    case 'on_pace':
      return { headline: `${name} is on pace`, detail: `${R(spent)} of ${R(planned)}, right where it should be.` };
    case 'ahead':
      return {
        headline: `${name} is moving faster than the month`,
        detail: `${R(spent)} of ${R(planned)} with ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} to go.`,
        suggestion: `Easing back to about ${R(Math.max(0, Math.round((planned - spent) / Math.max(1, daysLeft))))} a day keeps it inside the plan.`,
      };
    case 'over':
      return {
        headline: `${name} has used its budget`,
        detail: `${R(spent)} against ${R(planned)} — ${R(diff)} past it.`,
        suggestion:
          daysLeft > 0
            ? `You could hold it here for the last ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}, or move ${R(diff)} across from another line.`
            : `Worth setting ${name} nearer ${R(spent)} next cycle if this is the real number.`,
      };
  }
}

/** Where a goal stands against its target date. */
export function goalCopy(
  status: GoalStatus,
  opts: { name: string; saved: Cents; target: Cents; reachDate?: string; gap?: Cents },
): Copy {
  const { name, saved, target, reachDate, gap } = opts;
  const pct = target > 0 ? Math.round((saved / target) * 100) : 0;
  switch (status) {
    case 'on_track':
      return {
        headline: `${name} is on track`,
        detail: reachDate ? `${R(saved)} of ${R(target)} — fully funded by ${reachDate} on this plan.` : `${R(saved)} of ${R(target)}.`,
      };
    case 'slightly_behind':
      return {
        headline: `${name} is close`,
        detail: `${pct}% there — about ${R(gap ?? target - saved)} short by the target date on this plan.`,
        suggestion: 'A small monthly top-up, or a few extra weeks, closes it.',
      };
    case 'behind':
      return {
        headline: `${name} needs more room`,
        detail: `On this plan it reaches about ${pct}% of ${R(target)} by the date you set.`,
        suggestion: 'You could move the date out, trim the target, or raise it above another goal in priority.',
      };
    case 'not_affordable':
      return {
        headline: `${name} doesn't fit yet`,
        detail: `This plan puts little towards it before the target date — the money is committed elsewhere first.`,
        suggestion: 'It fits once a goal above it finishes. Moving the date past that point makes it reachable.',
      };
  }
}

/** Wording for one guideline band. Referenced by `guidelines.ts`. */
export function verdictCopy(band: GuidelineBand, blockLabel: string): Copy {
  const plannedPct = Math.round(band.plannedShare * 100);
  const targetPct = Math.round(band.targetShare * 100);
  const base = `${blockLabel} is ${plannedPct}% of what you earn, where this guideline suggests about ${targetPct}%.`;

  if (band.verdict === 'within') return { headline: `${blockLabel} sits in the suggested range`, detail: base };
  if (band.favourable) {
    return {
      headline: `${blockLabel} is better than the guideline asks`,
      detail: base,
      suggestion: band.block === 'goal' ? 'Worth keeping if it still leaves room to live.' : undefined,
    };
  }
  const amount = R(Math.abs(band.delta));
  if (band.block === 'goal' || band.block === 'sinking') {
    return {
      headline: `${blockLabel} has room to grow`,
      detail: base,
      suggestion: `Another ${amount} a month would meet it — worth checking whether a variable line can spare it.`,
    };
  }
  return {
    headline: `${blockLabel} is carrying more than the guideline expects`,
    detail: base,
    suggestion: `That's ${amount} a month above it. Often it's one or two large commitments rather than daily spending — worth a look before changing habits.`,
  };
}

/**
 * Net worth, which is the number most likely to be negative and most likely to
 * be read as a judgement. Early negatives are framed as a starting point,
 * because for someone paying off a car or a card that is exactly what they are.
 */
export function netWorthCopy(net: Cents, previous?: Cents): Copy {
  const moved = previous != null ? net - previous : null;
  const direction =
    moved == null ? undefined : moved > 0 ? `up ${R(moved)} since last time.` : moved < 0 ? `down ${R(-moved)} since last time.` : 'unchanged since last time.';
  if (net >= 0) {
    return { headline: `You're worth ${R(net)} more than you owe`, detail: direction };
  }
  return {
    headline: `You owe ${R(-net)} more than you hold`,
    detail: direction ?? 'This is the usual starting point when a car or a card is still being paid off.',
    suggestion: moved != null && moved > 0 ? 'It moved the right way this period.' : 'Every payment on the debt side moves this number.',
  };
}

/** A real win, with the number that earned it. Returns null when there isn't one. */
export function winCopy(opts: { name: string; saved: Cents; period: string }): Copy | null {
  if (opts.saved <= 0) return null;
  return {
    headline: `${opts.name} came in ${R(opts.saved)} under`,
    detail: `Compared with ${opts.period}.`,
    suggestion: 'That difference is real money — it could go straight at a goal.',
  };
}
