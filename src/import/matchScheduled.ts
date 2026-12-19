import { addDays } from '../domain/dates';
import { allOccurrences, type Occurrence } from '../domain/schedule';
import type { Cents, ID, ISODate, ScheduledItem, Transaction } from '../domain/types';

export type ScheduledStatus = 'paid' | 'bounced' | 'missing' | 'due' | 'changed';

export interface ScheduledMatch {
  occurrence: Occurrence;
  status: ScheduledStatus;
  /** The successful debit, when paid or changed. */
  txId?: ID;
  /** Amount actually collected (positive). */
  actual?: Cents;
  /** The failed-collection row, when bounced. */
  bouncedTxId?: ID;
}

export interface MatchResult {
  matches: ScheduledMatch[];
  /** Debit-order-like rows that no scheduled item explains (e.g. a new insurance debit order). */
  newRecurring: Transaction[];
}

/** Wording banks use on failed collections. */
export const BOUNCE_RE = /insufficient funds|unpaid|returned|dishono(u)?red|reversal|rejected|failed/i;
/** Wording of debit orders and subscriptions. */
const DEBIT_ORDER_RE = /debit order|\bd\/o\b|\bdebit\b|recurring|subscription|premium|insurance|monthly/i;

function matcherFor(item: ScheduledItem): RegExp | null {
  try {
    return new RegExp(item.matcher, 'i');
  } catch {
    return null;
  }
}

/** Days before the expected date and after the latest date we still accept a collection. */
const EARLY = 2;
const LATE = 3;

/**
 * Spec §3 step 7: mark each expected debit order in [from, to] as paid,
 * changed (amount outside tolerance), bounced, due or missing. Bounces come
 * from "Insufficient Funds"-style rows naming the item.
 */
export function matchScheduled(
  items: ScheduledItem[],
  transactions: Transaction[],
  from: ISODate,
  to: ISODate,
  today: ISODate,
): MatchResult {
  const used = new Set<ID>();
  const candidates = transactions.filter((t) => !t.isTransfer || t.flags?.includes('scheduled_transfer'));
  const matches: ScheduledMatch[] = [];
  for (const occ of allOccurrences(items, from, to)) {
    const re = matcherFor(occ.item);
    const winFrom = addDays(occ.date, -EARLY);
    const winTo = addDays(occ.latest, LATE);
    const inWindow = (t: Transaction) => t.date >= winFrom && t.date <= winTo && !used.has(t.id) && !!re?.test(t.descriptionRaw);
    const sameAccount = (t: Transaction) => t.accountId === occ.item.accountId;
    const debits = candidates
      .filter((t) => inWindow(t) && t.amount < 0 && !BOUNCE_RE.test(t.descriptionRaw))
      .sort((a, b) => Number(sameAccount(b)) - Number(sameAccount(a)) || Math.abs(-a.amount - occ.item.amount) - Math.abs(-b.amount - occ.item.amount));
    const paid = debits[0];
    if (paid) {
      used.add(paid.id);
      const actual = -paid.amount;
      const status: ScheduledStatus = Math.abs(actual - occ.item.amount) > occ.item.tolerance ? 'changed' : 'paid';
      matches.push({ occurrence: occ, status, txId: paid.id, actual });
      continue;
    }
    const bounce = transactions.find((t) => inWindow(t) && BOUNCE_RE.test(t.descriptionRaw));
    if (bounce) {
      used.add(bounce.id);
      matches.push({ occurrence: occ, status: 'bounced', bouncedTxId: bounce.id });
      continue;
    }
    matches.push({ occurrence: occ, status: today <= addDays(occ.latest, LATE - 1) ? 'due' : 'missing' });
  }

  // A row an item explains on its date isn't new. An item that only starts
  // later (say, from December) doesn't explain a November row: that one is new.
  const newRecurring = transactions.filter(
    (t) =>
      t.date >= from &&
      t.date <= to &&
      t.amount < 0 &&
      !t.isTransfer &&
      !used.has(t.id) &&
      !BOUNCE_RE.test(t.descriptionRaw) &&
      (DEBIT_ORDER_RE.test(t.descriptionRaw) || /debit order/i.test(t.bankCategory ?? '')) &&
      !activeAt(items, t),
  );
  return { matches, newRecurring };
}

function activeAt(items: ScheduledItem[], t: Transaction): boolean {
  return items.some((i) => {
    const re = matcherFor(i);
    return !!re && re.test(t.descriptionRaw) && (!i.activeFrom || i.activeFrom <= t.date) && (!i.activeTo || i.activeTo >= t.date);
  });
}
