import { describe, expect, it } from 'vitest';
import plan from '../seed/demo';
import { capitecFixture, gotymeFixture } from './__fixtures__/layout';
import { parseCapitec } from './parsers/capitec';
import { parseGoTyme } from './parsers/gotyme';
import { processStatements, resolveAccount, rowsForAi } from './pipeline';

const ctx = { accounts: plan.accounts, existing: [], userRules: [], scheduled: plan.scheduled, now: '2026-11-03' };
const statements = () => [parseCapitec(capitecFixture().items), parseGoTyme(gotymeFixture().items)];

describe('processStatements', () => {
  const out = processStatements(statements(), ctx);

  it('maps each statement to the right account and validates it', () => {
    expect(out.batches.map((b) => [b.accountId, b.validated])).toEqual([
      ['capitec-main', true],
      ['gotyme', true],
    ]);
    expect(out.accountBalances.map((b) => b.accountId)).toEqual(['capitec-main', 'gotyme']);
  });

  it('pairs the 24 Oct R10,000 PayShaps across banks and excludes them from spending', () => {
    expect(out.summary.transfersPaired).toBe(2);
    const payshaps = out.transactions.filter((t) => /PayShap/.test(t.descriptionRaw));
    expect(payshaps).toHaveLength(4);
    expect(payshaps.every((t) => t.isTransfer && t.transferPairId && t.categoryId === 'transfer')).toBe(true);
  });

  it('categorises, flags BNPL and the card rule, and queues uncertain rows for review', () => {
    const by = (re: RegExp) => out.transactions.find((t) => re.test(t.descriptionRaw))!;
    expect(by(/KFC/).categoryId).toBe('takeaways');
    expect(by(/MOZAMBIK/).categoryId).toBe('restaurants');
    expect(by(/PAYJUSTNOW/).flags).toContain('bnpl');
    expect(by(/Credit Card/).flags).toContain('card_rule');
    expect(by(/MYSTERY/).needsReview).toBe(true);
    expect(by(/KFC/).needsReview).toBeUndefined();
    expect(out.summary.toReview).toBe(out.transactions.filter((t) => t.needsReview).length);
    expect(rowsForAi(out).map((t) => t.descriptionRaw)).toContain('POS Purchase MYSTERY TRADING CC');
  });

  it('matches debit orders: bounced in October, paid in November, King Price new', () => {
    expect(out.summary.bounced).toBe(3);
    expect(out.summary.debitOrdersMatched).toBe(3);
    expect(out.newDebitOrders.map((t) => t.descriptionRaw)).toEqual(['Debit Order: KING PRICE']);
  });

  it('re-importing the same statements adds nothing', () => {
    const again = processStatements(statements(), { ...ctx, existing: out.transactions });
    expect(again.transactions).toHaveLength(0);
    expect(again.summary.duplicates).toBe(out.transactions.length);
  });

  it('reports statements it cannot place', () => {
    const res = processStatements(statements(), { ...ctx, accounts: plan.accounts.filter((a) => a.bank !== 'gotyme') });
    expect(res.summary.unmatchedAccounts).toEqual([expect.objectContaining({ bank: 'gotyme' })]);
  });
});

describe('resolveAccount', () => {
  it('prefers last-4 digits, then name, then the only account of that type', () => {
    expect(resolveAccount({ bank: 'absa', name: 'x', accountNumberLast4: '0000' }, plan.accounts)).toBe('absa');
    expect(resolveAccount({ bank: 'capitec', name: 'Capitec Main' }, plan.accounts)).toBe('capitec-main');
    expect(resolveAccount({ bank: 'capitec', name: 'Card', type: 'credit_card' }, plan.accounts)).toBe('capitec-card');
  });
});
