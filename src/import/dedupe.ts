import { diffDays } from '../domain/dates';
import type { ISODate, Transaction } from '../domain/types';

/** Lower-case, strip punctuation, dates, reference numbers and extra spaces. */
export function normaliseDescription(s: string): string {
  return s
    .toLowerCase()
    .replace(/\b\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?\b/g, ' ')
    .replace(/\b\d{5,}\b/g, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

type Comparable = Pick<Transaction, 'accountId' | 'date' | 'amount' | 'descriptionRaw'> & { runningBalance?: number };

/**
 * Same account + date + amount + normalised description, or same account +
 * date + amount + running balance (descriptions differ between PDF and CSV exports).
 */
export function isDuplicate(a: Comparable, b: Comparable): boolean {
  if (a.accountId !== b.accountId || a.date !== b.date || a.amount !== b.amount) return false;
  if (normaliseDescription(a.descriptionRaw) === normaliseDescription(b.descriptionRaw)) return true;
  return a.runningBalance != null && a.runningBalance === b.runningBalance;
}

/**
 * Split incoming rows into new ones and duplicates of existing rows. Identical
 * rows within the same statement (e.g. two R10,000 transfers on one day) are
 * kept: only matches against `existing` count, and each existing row is used once.
 */
export function dedupe<T extends Comparable>(
  incoming: T[],
  existing: (Comparable & { id?: string; source?: Transaction['source'] })[],
): { fresh: T[]; duplicates: T[]; replacedManualIds: string[] } {
  const index = new Map<string, Comparable[]>();
  const key = (t: { accountId: string; date: ISODate; amount: number }) => `${t.accountId}|${t.date}|${t.amount}`;
  // Expenses logged by hand are matched loosely (same account and amount, within 2 days);
  // the statement row replaces them because it carries the bank's description and balance.
  const manual = existing.filter((e) => e.source === 'manual' && e.id);
  const replacedManualIds: string[] = [];
  for (const e of existing) {
    if (e.source === 'manual') continue;
    const k = key(e);
    if (!index.has(k)) index.set(k, []);
    index.get(k)!.push(e);
  }
  const fresh: T[] = [];
  const duplicates: T[] = [];
  for (const t of incoming) {
    const bucket = index.get(key(t));
    const i = bucket?.findIndex((e) => isDuplicate(t, e)) ?? -1;
    if (bucket && i >= 0) {
      bucket.splice(i, 1);
      duplicates.push(t);
      continue;
    }
    const m = manual.findIndex((e) => e.accountId === t.accountId && e.amount === t.amount && Math.abs(diffDays(e.date, t.date)) <= 2);
    if (m >= 0) replacedManualIds.push(manual.splice(m, 1)[0]!.id!);
    fresh.push(t);
  }
  return { fresh, duplicates, replacedManualIds };
}
