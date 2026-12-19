import { addDays } from '../dates';
import type { Occurrence } from '../schedule';
import type { Account, AccountRole, Cents, ISODate, PlanData, ScheduledItem, Transaction } from '../types';

const reCache = new Map<string, RegExp | null>();

/** Case-insensitive regex from a stored source; invalid patterns never match. */
export function regex(source: string): RegExp | null {
  let re = reCache.get(source);
  if (re === undefined) {
    try {
      re = new RegExp(source, 'i');
    } catch {
      re = null;
    }
    reCache.set(source, re);
  }
  return re;
}

export const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function matchesItem(item: ScheduledItem, tx: Transaction): boolean {
  if (tx.accountId !== item.accountId || tx.amount >= 0) return false;
  return regex(item.matcher)?.test(tx.descriptionRaw) ?? false;
}

/** True when a row looks like a bounced / failed debit order. */
export const FAILED_RE = /INSUFFICIENT|UNPAID|RETURNED|DISHONOU?RED|FAILED|REVERSAL/i;

/**
 * The transaction that paid an expected occurrence: same account, matcher hit,
 * dated from 3 days before the expected date to 3 days after the window closes.
 */
export function findPayment(occ: Occurrence, transactions: Transaction[]): Transaction | undefined {
  const from = addDays(occ.date, -3);
  const to = addDays(occ.latest, 3);
  return transactions.find(
    (tx) =>
      tx.date >= from &&
      tx.date <= to &&
      matchesItem(occ.item, tx) &&
      !FAILED_RE.test(tx.descriptionRaw) &&
      !tx.flags?.includes('bounced'),
  );
}

export const accountsWithRole = (plan: PlanData, ...roles: AccountRole[]): Account[] =>
  plan.accounts.filter((a) => roles.includes(a.role) && !a.archived);

export const accountById = (plan: PlanData, id: string | undefined): Account | undefined =>
  plan.accounts.find((a) => a.id === id);

/** "POS PURCHASE MOZAMBIK MENLYN 28/10" → "MOZAMBIK MENLYN". Used to group repeat charges. */
export function normaliseMerchant(tx: Pick<Transaction, 'merchant' | 'descriptionRaw'>): string {
  const base = tx.merchant ?? tx.descriptionRaw;
  return base
    .toUpperCase()
    .replace(/\b(POS|PURCHASE|DEBIT ORDER|DEBICHECK|CARD|PAYMENT|ONLINE|LOCAL|INTERNATIONAL|RECURRING|PREPAID)\b/g, ' ')
    .replace(/[0-9/*#.:-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Display form of a merchant: "MOZAMBIK MENLYN" → "Mozambik Menlyn". */
export const titleCase = (s: string): string =>
  s.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase());

export const inWindow = (date: ISODate, from: ISODate, to: ISODate): boolean => date >= from && date <= to;

/** Ceil to a multiple of R100 (in cents). */
export const ceil100 = (c: number): number => Math.ceil(c / 10_000) * 10_000;

/**
 * An account's balance today: the last known balance (statement closing or
 * manual entry) plus every transaction on the account dated after it, so a
 * logged expense moves left-to-spend straight away.
 */
export function currentBalance(account: Account, transactions: Transaction[]): Cents {
  const base = account.balance ?? 0;
  const since = account.balanceDate;
  return (
    base +
    transactions
      .filter((t) => t.accountId === account.id && (!since || t.date > since))
      .reduce((s, t) => s + t.amount - t.fee, 0)
  );
}
