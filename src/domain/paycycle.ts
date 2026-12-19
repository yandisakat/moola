import { addDays, addMonths, diffDays, iso, parts, weekday } from './dates';
import type { ISODate } from './types';

/**
 * Pay cycle (spec §5.1). Payday is the 25th, or the Friday before when the
 * 25th is a Saturday or Sunday. A cycle runs from payday to the day before the
 * next payday.
 */

export interface PayCycle {
  /** Payday that opens the cycle. */
  start: ISODate;
  /** Day before the next payday. */
  end: ISODate;
  nextPayday: ISODate;
  /** Total days in the cycle. */
  length: number;
}

export function paydayFor(year: number, month: number, day = 25): ISODate {
  const d = iso(year, month, day);
  const wd = weekday(d);
  if (wd === 6) return addDays(d, -1); // Saturday → Friday
  if (wd === 0) return addDays(d, -2); // Sunday → Friday
  return d;
}

/** The pay cycle containing `date`. */
export function cycleFor(date: ISODate, day = 25): PayCycle {
  const { y, m } = parts(date);
  const thisMonth = paydayFor(y, m, day);
  let start: ISODate;
  if (date >= thisMonth) {
    start = thisMonth;
  } else {
    const prev = parts(addMonths(iso(y, m, 1), -1));
    start = paydayFor(prev.y, prev.m, day);
  }
  return cycleStartingAt(start, day);
}

export function cycleStartingAt(start: ISODate, day = 25): PayCycle {
  const { y, m } = parts(start);
  // A cycle that starts on a Friday-before payday (e.g. 23 Oct) still belongs to that month.
  const next = parts(addMonths(iso(y, m, 1), 1));
  const nextPayday = paydayFor(next.y, next.m, day);
  return { start, end: addDays(nextPayday, -1), nextPayday, length: diffDays(start, nextPayday) };
}

/** The cycle that opens on the payday in the given calendar month. */
export function cycleForMonth(year: number, month: number, day = 25): PayCycle {
  return cycleStartingAt(paydayFor(year, month, day), day);
}

export function nextCycle(c: PayCycle, day = 25): PayCycle {
  return cycleStartingAt(c.nextPayday, day);
}

export interface CycleProgress {
  /** 1-based day number within the cycle (3 Nov in 23 Oct–24 Nov is day 12). */
  day: number;
  length: number;
  /** Days from today until payday, not counting payday itself (3 Nov → 25 Nov = 22). */
  daysLeft: number;
  /** Share of the cycle elapsed, 0–1, counting today as elapsed. */
  elapsed: number;
}

export function cycleProgress(date: ISODate, cycle: PayCycle = cycleFor(date)): CycleProgress {
  const day = diffDays(cycle.start, date) + 1;
  return {
    day,
    length: cycle.length,
    daysLeft: diffDays(date, cycle.nextPayday),
    elapsed: Math.min(1, Math.max(0, day / cycle.length)),
  };
}
