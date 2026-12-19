import { addDays } from '../domain/dates';
import { newId } from '../domain/id';
import type { Account, Cents, ID, ImportBatch, ISODate, MerchantRule, ParsedStatement, RawAccount, ScheduledItem, Transaction } from '../domain/types';
import { categorise } from './categorise';
import { dedupe } from './dedupe';
import { matchScheduled, type ScheduledMatch } from './matchScheduled';
import { pairTransfers } from './transfers';
import { validateStatement, type Validation } from './validate';

/** Confidence below this sends a row to the Review queue (spec §3 step 6.4). */
export const REVIEW_THRESHOLD = 0.8;

export interface ImportContext {
  accounts: Account[];
  existing: Transaction[];
  userRules: MerchantRule[];
  scheduled: ScheduledItem[];
  now: ISODate;
  /** Override account resolution (e.g. the user picked the account in the UI). */
  accountFor?: (raw: RawAccount, statement: ParsedStatement) => ID | undefined;
}

export interface StatementValidation {
  batchId: ID;
  accountId: ID;
  validation: Validation;
  duplicates: number;
  warnings: string[];
}

export interface ImportOutcome {
  batches: ImportBatch[];
  /** New rows, with ids, categories, transfer pairing and flags. */
  transactions: Transaction[];
  /** Existing rows whose pairing or flags changed. */
  updatedExisting: Transaction[];
  validations: StatementValidation[];
  accountBalances: { accountId: ID; balance: Cents; date: ISODate }[];
  scheduled: ScheduledMatch[];
  newDebitOrders: Transaction[];
  /** Hand-logged expenses that a statement row now replaces; delete them. */
  replacedManualIds: ID[];
  summary: {
    transactions: number;
    duplicates: number;
    transfersPaired: number;
    toReview: number;
    debitOrdersMatched: number;
    bounced: number;
    newDebitOrders: number;
    unmatchedAccounts: RawAccount[];
  };
}

/** Find the user's account a statement belongs to: by last 4 digits, then bank + type. */
export function resolveAccount(raw: RawAccount, accounts: Account[]): ID | undefined {
  const live = accounts.filter((a) => !a.archived);
  if (raw.accountNumberLast4) {
    const byDigits = live.find((a) => a.bank === raw.bank && a.identifiers.includes(raw.accountNumberLast4!));
    if (byDigits) return byDigits.id;
  }
  const sameBank = live.filter((a) => a.bank === raw.bank);
  const byName = sameBank.find((a) => a.name.toLowerCase() === raw.name.toLowerCase());
  if (byName) return byName.id;
  const wantType = raw.type ?? 'transactional';
  const byType = sameBank.filter((a) => a.type === wantType);
  return byType.length === 1 ? byType[0]!.id : sameBank.length === 1 ? sameBank[0]!.id : byType[0]?.id;
}

/**
 * Pure import pipeline (spec §3 steps 2–8): validate, dedupe, categorise,
 * pair transfers and match debit orders. The caller persists the result and
 * may then send `rowsForAi(outcome)` to Claude for the low-confidence rows.
 */
export function processStatements(statements: ParsedStatement[], ctx: ImportContext): ImportOutcome {
  const batches: ImportBatch[] = [];
  const validations: StatementValidation[] = [];
  const accountBalances: ImportOutcome['accountBalances'] = [];
  const unmatchedAccounts: RawAccount[] = [];
  let fresh: Transaction[] = [];
  let duplicateCount = 0;
  const replacedManualIds: ID[] = [];
  const createdAt = new Date(`${ctx.now}T12:00:00`).toISOString();

  for (const st of statements) {
    const accountId = ctx.accountFor?.(st.account, st) ?? resolveAccount(st.account, ctx.accounts);
    if (!accountId) {
      unmatchedAccounts.push(st.account);
      continue;
    }
    const batchId = newId('batch_');
    const validation = validateStatement(st);
    const rows: Transaction[] = st.rows.map((r) => {
      const guess = categorise({ descriptionRaw: r.description, amount: r.amount }, { userRules: ctx.userRules });
      const flags: string[] = [];
      if (guess.categoryId === 'bnpl') flags.push('bnpl');
      if (guess.suggestSplit) flags.push('suggest_split');
      if (/insufficient funds/i.test(r.description)) flags.push('insufficient_funds');
      return {
        id: newId('tx_'),
        accountId,
        date: r.date,
        descriptionRaw: r.description,
        amount: r.amount,
        fee: r.fee,
        ...(r.runningBalance != null ? { runningBalance: r.runningBalance } : {}),
        ...(r.bankCategory ? { bankCategory: r.bankCategory } : {}),
        categoryId: guess.categoryId,
        ...(guess.merchant ? { merchant: guess.merchant } : {}),
        isTransfer: !!guess.isTransfer,
        source: st.source ?? 'pdf',
        importBatchId: batchId,
        categorisedBy: guess.by === 'user' ? 'rule' : guess.by === 'builtin' ? 'builtin' : undefined,
        confidence: guess.confidence,
        ...(flags.length ? { flags } : {}),
      } satisfies Transaction;
    });
    const { fresh: newRows, duplicates, replacedManualIds: replaced } = dedupe(rows, [...ctx.existing, ...fresh]);
    duplicateCount += duplicates.length;
    replacedManualIds.push(...replaced);
    fresh = fresh.concat(newRows);
    batches.push({
      id: batchId,
      createdAt,
      fileName: st.fileName ?? '',
      bank: st.bank,
      accountId,
      periodFrom: st.periodFrom,
      periodTo: st.periodTo,
      opening: st.opening,
      closing: st.closing,
      moneyIn: validation.totals.moneyIn,
      moneyOut: validation.totals.moneyOut,
      fees: validation.totals.fees,
      rowCount: st.rows.length,
      validated: validation.ok,
    });
    validations.push({ batchId, accountId, validation, duplicates: duplicates.length, warnings: st.warnings });
    // Only a closing balance read from the file, that the rows add up to, may become the account balance.
    if (st.periodTo && st.balanceKnown !== false && validation.ok) accountBalances.push({ accountId, balance: st.closing, date: st.periodTo });
  }

  // Pair across new rows and nearby existing rows (a transfer's other half may already be stored).
  const freshIds = new Set(fresh.map((t) => t.id));
  const dates = fresh.map((t) => t.date).sort();
  const lo = dates[0] ?? ctx.now;
  const hi = dates[dates.length - 1] ?? ctx.now;
  const removed = new Set(replacedManualIds);
  const existing = ctx.existing.filter((t) => !removed.has(t.id));
  const nearby = existing.filter((t) => t.date >= addDays(lo, -3) && t.date <= addDays(hi, 3));
  const paired = pairTransfers([...nearby, ...fresh], ctx.accounts);
  const before = new Map(nearby.map((t) => [t.id, t]));
  const updatedExisting = paired.transactions.filter((t) => {
    const old = before.get(t.id);
    return old && (old.transferPairId !== t.transferPairId || old.isTransfer !== t.isTransfer || String(old.flags) !== String(t.flags));
  });
  const transactions = paired.transactions
    .filter((t) => freshIds.has(t.id))
    .map((t) => {
      const needsReview = !t.isTransfer && (t.confidence ?? 0) < REVIEW_THRESHOLD;
      return needsReview ? { ...t, needsReview } : t;
    });
  const newPairs = paired.pairs.filter((p) => freshIds.has(p.outId) || freshIds.has(p.inId));

  const periodFrom = batches.map((b) => b.periodFrom).filter(Boolean).sort()[0] ?? lo;
  const periodTo = batches.map((b) => b.periodTo).filter(Boolean).sort().reverse()[0] ?? hi;
  const all = [...existing.filter((t) => !before.has(t.id)), ...paired.transactions];
  const { matches, newRecurring } = matchScheduled(ctx.scheduled, all, periodFrom, periodTo, ctx.now);
  const newDebitOrders = newRecurring.filter((t) => freshIds.has(t.id));
  const touched = matches.filter((m) => (m.txId && freshIds.has(m.txId)) || (m.bouncedTxId && freshIds.has(m.bouncedTxId)));

  return {
    batches,
    transactions,
    updatedExisting,
    validations,
    accountBalances,
    scheduled: matches,
    newDebitOrders,
    replacedManualIds,
    summary: {
      transactions: transactions.length,
      duplicates: duplicateCount,
      transfersPaired: newPairs.length,
      toReview: transactions.filter((t) => t.needsReview).length,
      debitOrdersMatched: touched.filter((m) => m.status === 'paid' || m.status === 'changed').length,
      bounced: touched.filter((m) => m.status === 'bounced').length,
      newDebitOrders: newDebitOrders.length,
      unmatchedAccounts,
    },
  };
}

/** Rows worth asking Claude about: in the Review queue and not decided by a user rule. */
export function rowsForAi(outcome: Pick<ImportOutcome, 'transactions'>): Transaction[] {
  // Money in is almost always from a person (repayments, family), so it stays on the device.
  return outcome.transactions.filter(
    (t) => t.needsReview && t.amount < 0 && t.categorisedBy !== 'rule' && !t.flags?.includes('suggest_split'),
  );
}
