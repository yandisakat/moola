import type { ISODate } from './types';

/**
 * Local calendar-date helpers. Everything works on `YYYY-MM-DD` strings and
 * UTC-noon Date objects internally, so DST and time zones never shift a day.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const MONTH_ABBR = MONTHS;

export function iso(y: number, m: number, d: number): ISODate {
  return `${y.toString().padStart(4, '0')}-${m.toString().padStart(2, '0')}-${d.toString().padStart(2, '0')}`;
}

export function parts(date: ISODate): { y: number; m: number; d: number } {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return { y, m, d };
}

const toUTC = (date: ISODate): Date => {
  const { y, m, d } = parts(date);
  return new Date(Date.UTC(y, m - 1, d, 12));
};
const fromUTC = (dt: Date): ISODate => iso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());

/** Today's local date. */
export function today(now: Date = new Date()): ISODate {
  return iso(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function addDays(date: ISODate, n: number): ISODate {
  const dt = toUTC(date);
  dt.setUTCDate(dt.getUTCDate() + n);
  return fromUTC(dt);
}

/** Adds months, clamping the day (31 Jan + 1 month → 28/29 Feb). */
export function addMonths(date: ISODate, n: number): ISODate {
  const { y, m, d } = parts(date);
  const idx = y * 12 + (m - 1) + n;
  const ny = Math.floor(idx / 12);
  const nm = (idx % 12) + 1;
  return iso(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

/** Whole days from a to b (b − a). */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((toUTC(b).getTime() - toUTC(a).getTime()) / 86_400_000);
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(date: ISODate): number {
  return toUTC(date).getUTCDay();
}

export const startOfMonth = (date: ISODate): ISODate => {
  const { y, m } = parts(date);
  return iso(y, m, 1);
};

export const monthKey = (date: ISODate): string => date.slice(0, 7);

export const minDate = (a: ISODate, b: ISODate): ISODate => (a < b ? a : b);
export const maxDate = (a: ISODate, b: ISODate): ISODate => (a > b ? a : b);
export const inRange = (date: ISODate, from: ISODate, to: ISODate): boolean => date >= from && date <= to;

/** "Wed 25 Nov" */
export function fmtShort(date: ISODate): string {
  const { m, d } = parts(date);
  return `${DAYS[weekday(date)]} ${d} ${MONTHS[m - 1]}`;
}
/** "25 Nov" */
export function fmtDayMonth(date: ISODate): string {
  const { m, d } = parts(date);
  return `${d} ${MONTHS[m - 1]}`;
}
/** "Tuesday 3 Nov" */
export function fmtLongDay(date: ISODate): string {
  const { m, d } = parts(date);
  return `${DAYS_LONG[weekday(date)]} ${d} ${MONTHS[m - 1]}`;
}
/** "Mar 2027" or "March 2027" */
export function fmtMonthYear(date: ISODate, long = false): string {
  const { y, m } = parts(date);
  return `${(long ? MONTHS_LONG : MONTHS)[m - 1]} ${y}`;
}
/** "Mar 27" for chart axes. */
export function fmtMonthShortYear(date: ISODate): string {
  const { y, m } = parts(date);
  return `${MONTHS[m - 1]} ${String(y).slice(2)}`;
}
/** "1 Oct – 3 Nov" */
export function fmtRange(from: ISODate, to: ISODate): string {
  return `${fmtDayMonth(from)} – ${fmtDayMonth(to)}`;
}

export const monthName = (m: number, long = false): string => (long ? MONTHS_LONG : MONTHS)[m - 1] ?? '';

/** Parse `DD/MM/YYYY`, `DD Mon YYYY`, `YYYY-MM-DD`, `YYYYMMDD`, `DD-MM-YYYY`. */
export function parseDate(input: string, hint?: 'DMY' | 'MDY'): ISODate | null {
  const s = input.trim();
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return valid(+m[1]!, +m[2]!, +m[3]!);
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})/))) return valid(+m[1]!, +m[2]!, +m[3]!);
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) {
    return hint === 'MDY' ? valid(+m[3]!, +m[1]!, +m[2]!) : valid(+m[3]!, +m[2]!, +m[1]!);
  }
  if ((m = s.match(/^(\d{1,2})\s+([A-Za-z]{3,})\.?\s+(\d{4})$/))) {
    const mi = MONTHS.findIndex((x) => x.toLowerCase() === m![2]!.slice(0, 3).toLowerCase());
    if (mi < 0) return null;
    return valid(+m[3]!, mi + 1, +m[1]!);
  }
  return null;
}

function valid(y: number, m: number, d: number): ISODate | null {
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return iso(y, m, d);
}

/** Iterate each date from a to b inclusive. */
export function* eachDay(from: ISODate, to: ISODate): Generator<ISODate> {
  for (let d = from; d <= to; d = addDays(d, 1)) yield d;
}

/** "1–3 Dec", or "28 Nov – 3 Dec" across months. */
export function fmtSpan(from: ISODate, to: ISODate): string {
  if (from === to) return fmtDayMonth(from);
  const a = parts(from);
  const b = parts(to);
  if (a.m === b.m && a.y === b.y) return `${a.d}–${b.d} ${MONTHS[b.m - 1]}`;
  return fmtRange(from, to);
}
