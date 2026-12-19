import { diffDays } from '../domain/dates';
import type { Account, ID, Transaction } from '../domain/types';

export interface TransferPair {
  outId: ID;
  inId: ID;
}

/** Explicit own-account patterns from the spec (§3 step 5). */
const OWN_PATTERNS: RegExp[] = [
  /goal\s?save/i,
  /money transferred (in|out)/i,
  /yandz saving/i,
  /live better/i,
  /transfer (to|from) (savings|pocket|main)/i,
];
// "Pay by ShapID" is any PayShap payment: it only counts as own-account when it names one of your identifiers.
const CARD_RULE = /transfer (received )?from credit card|credit card transfer|cash advance/i;
const POT_WITHDRAWAL = /money transferred in (from|for) goal\s?save|transfer from goal\s?save/i;
/** Wording that suggests money moving between accounts (needed before trusting a name match). */
const TRANSFER_CONTEXT = /transfer|payshap|pay by|payment (to|from)|sweep|moved|send money|immediate payment|eft|instant money/i;
/** Identifiers too generic to count on their own. */
const GENERIC_ID = /^(absa|capitec|gotyme|tymebank|african bank|credit card|health|gifts|subs|clothes|medication|shapid)$/i;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** True when the description clearly names one of the user's own accounts. */
export function looksOwnAccount(description: string, accounts: Account[]): boolean {
  if (OWN_PATTERNS.some((re) => re.test(description)) || CARD_RULE.test(description)) return true;
  if (!TRANSFER_CONTEXT.test(description)) return false;
  return accounts.some((a) =>
    a.identifiers.some((id) => id.length >= 3 && !GENERIC_ID.test(id) && new RegExp(`(^|[^a-z])${escapeRe(id)}`, 'i').test(description)),
  );
}

/**
 * Mark own-account transfers and pair each money-out with a money-in of the
 * same amount in another account within ±2 days (closest date first, each
 * row used once). Only rows where at least one side looks like an own-account
 * movement are paired, so two unrelated R500 rows never pair up.
 * Returns updated copies; input is not mutated.
 */
export function pairTransfers(transactions: Transaction[], accounts: Account[]): { transactions: Transaction[]; pairs: TransferPair[] } {
  const txs = transactions.map((t) => ({ ...t, flags: t.flags ? [...t.flags] : undefined }));
  const own = new Set<ID>();
  // Rows you categorised yourself keep your decision: pairing never overrides them.
  const decided = (t: Transaction) => t.categorisedBy === 'user' || t.categorisedBy === 'manual';
  for (const t of txs) {
    if (t.isTransfer || (!decided(t) && looksOwnAccount(t.descriptionRaw, accounts))) own.add(t.id);
    const addFlag = (f: string) => {
      t.flags = Array.from(new Set([...(t.flags ?? []), f]));
    };
    if (CARD_RULE.test(t.descriptionRaw)) addFlag('card_rule');
    if (POT_WITHDRAWAL.test(t.descriptionRaw) && t.amount > 0) addFlag('pot_withdrawal');
  }

  const used = new Set<ID>();
  for (const t of txs) if (t.transferPairId) used.add(t.id);
  const pairs: TransferPair[] = [];
  const pairable = (t: Transaction) => !used.has(t.id) && (!decided(t) || t.isTransfer);
  const outs = txs.filter((t) => t.amount < 0 && pairable(t)).sort((a, b) => a.date.localeCompare(b.date));
  const ins = txs.filter((t) => t.amount > 0 && pairable(t));
  for (const o of outs) {
    let best: (typeof txs)[number] | undefined;
    let bestGap = Infinity;
    for (const i of ins) {
      if (used.has(i.id) || i.accountId === o.accountId || i.amount !== -o.amount) continue;
      if (!own.has(o.id) && !own.has(i.id)) continue;
      const gap = Math.abs(diffDays(o.date, i.date));
      if (gap <= 2 && gap < bestGap) {
        best = i;
        bestGap = gap;
      }
    }
    if (best) {
      used.add(o.id);
      used.add(best.id);
      o.isTransfer = true;
      best.isTransfer = true;
      o.transferPairId = best.id;
      best.transferPairId = o.id;
      pairs.push({ outId: o.id, inId: best.id });
    }
  }
  for (const t of txs) {
    if (own.has(t.id)) t.isTransfer = true;
    if (t.isTransfer) t.categoryId = 'transfer';
    if (!t.flags?.length) delete t.flags;
  }
  return { transactions: txs, pairs };
}
