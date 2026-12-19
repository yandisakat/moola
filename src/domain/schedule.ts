import { addDays, addMonths, daysInMonth, diffDays, iso, parts } from './dates';
import type { ISODate, ScheduledItem } from './types';

export interface Occurrence {
  item: ScheduledItem;
  /** Expected date (first day of the window). */
  date: ISODate;
  /** Last day it may arrive (date + dayWindow). */
  latest: ISODate;
}

const active = (item: ScheduledItem, date: ISODate) =>
  (!item.activeFrom || date >= item.activeFrom) && (!item.activeTo || date <= item.activeTo);

/** Every expected occurrence of `item` whose date falls in [from, to]. */
export function occurrences(item: ScheduledItem, from: ISODate, to: ISODate): Occurrence[] {
  const out: Occurrence[] = [];
  const win = item.dayWindow ?? 0;
  const push = (date: ISODate) => {
    if (date >= from && date <= to && active(item, date)) out.push({ item, date, latest: addDays(date, win) });
  };
  switch (item.recurrence) {
    case 'once':
      if (item.date) push(item.date);
      break;
    case 'monthly': {
      if (!item.dayOfMonth) break;
      const { y, m } = parts(from);
      for (let cursor = iso(y, m, 1); cursor <= to; cursor = addMonths(cursor, 1)) {
        const c = parts(cursor);
        push(iso(c.y, c.m, Math.min(item.dayOfMonth, daysInMonth(c.y, c.m))));
      }
      break;
    }
    case 'every_4_weeks': {
      if (!item.date) break;
      let d = item.date;
      if (d < from) d = addDays(d, Math.ceil(diffDays(d, from) / 28) * 28);
      for (; d <= to; d = addDays(d, 28)) push(d);
      break;
    }
  }
  return out;
}

export function allOccurrences(items: ScheduledItem[], from: ISODate, to: ISODate): Occurrence[] {
  return items.flatMap((i) => occurrences(i, from, to)).sort((a, b) => a.date.localeCompare(b.date));
}
