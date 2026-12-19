import { diffDays } from '../dates';
import { sum } from '../money';
import type { Cents, ISODate, PlanData, Rules, WishItem } from '../types';
import { project } from './projection';

export interface WishStatus {
  hoursLeft: number;
  /** The wait is over and no decision has been made yet. */
  ready: boolean;
  /** Added at or after the no-shopping hour (9pm by default). */
  afterHours: boolean;
  /** Share of the wait elapsed, 0–1 (for the ring). */
  elapsed: number;
}

/** Local timestamp `YYYY-MM-DDTHH:mm[:ss]` → epoch ms, treating it as local time. */
const toMs = (ts: string | Date) => (ts instanceof Date ? ts.getTime() : new Date(ts).getTime());

/** 72-hour list status (spec §5.8). `now` is passed in; the engine never reads the clock. */
export function wishStatus(
  item: WishItem,
  now: string | Date,
  shopping: Pick<Rules['shopping'], 'waitHours' | 'noShoppingAfterHour'> = { waitHours: 72, noShoppingAfterHour: 21 },
): WishStatus {
  const added = new Date(item.addedAt);
  const hoursSince = Math.max(0, (toMs(now) - added.getTime()) / 3_600_000);
  const hoursLeft = Math.max(0, Math.ceil(shopping.waitHours - hoursSince));
  return {
    hoursLeft,
    ready: hoursLeft === 0 && !item.decision,
    afterHours: added.getHours() >= shopping.noShoppingAfterHour,
    elapsed: Math.min(1, hoursSince / shopping.waitHours),
  };
}

/**
 * How many days buying something moves the card-clear date (or, once the card
 * is clear, nothing). Uses the interpolated clear date so small amounts show.
 */
export function wishImpactDays(plan: PlanData, amount: Cents, today: ISODate): number {
  const base = project(plan).cardClearExact;
  const after = project(plan, { extraIncome: [{ date: today, amount: -amount }] }).cardClearExact;
  if (!base || !after) return 0;
  return Math.max(0, diffDays(base, after));
}

/** Total let go in a year: the "R6,240 let go this year, across 5 things" callout. */
export function letGoTotal(items: WishItem[], year: number): { total: Cents; count: number } {
  const gone = items.filter((i) => i.decision === 'let_go' && (i.decidedAt ?? i.addedAt).startsWith(String(year)));
  return { total: sum(gone.map((i) => i.amount)), count: gone.length };
}
