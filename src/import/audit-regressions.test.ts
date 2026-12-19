import { describe, expect, it } from 'vitest';
import type { Account, ParsedStatement, Transaction } from '../domain/types';
import { plan } from '../seed/demo';
import { dedupe } from './dedupe';
import { processStatements } from './pipeline';
import { pairTransfers } from './transfers';

const tx = (p: Partial<Transaction> & Pick<Transaction, 'id' | 'accountId' | 'date' | 'amount' | 'descriptionRaw'>): Transaction => ({
  fee: 0,
  isTransfer: false,
  source: 'pdf',
  ...p,
});

describe('audit regressions', () => {
  it('a ShapID payment to someone else is spending, not a transfer', () => {
    const { transactions } = pairTransfers(
      [tx({ id: 'a', accountId: 'gotyme', date: '2026-11-01', amount: -50_000, descriptionRaw: 'PayShap - Pay by ShapID, J SMITH' })],
      plan.accounts,
    );
    expect(transactions[0]!.isTransfer).toBe(false);
  });

  it('a ShapID payment naming you is still an own-account transfer', () => {
    const { transactions } = pairTransfers(
      [tx({ id: 'a', accountId: 'gotyme', date: '2026-11-01', amount: -50_000, descriptionRaw: 'PayShap - Pay by ShapID, S SAMPLE' })],
      plan.accounts,
    );
    expect(transactions[0]!.isTransfer).toBe(true);
  });

  it('pairing never overrides a row you marked as not a transfer', () => {
    const { transactions } = pairTransfers(
      [tx({ id: 'a', accountId: 'gotyme', date: '2026-11-01', amount: -20_000, descriptionRaw: 'Money transferred out for GoalSave', categorisedBy: 'user', categoryId: 'gifts' })],
      plan.accounts,
    );
    expect(transactions[0]).toMatchObject({ isTransfer: false, categoryId: 'gifts' });
  });

  it('a statement row replaces the matching hand-logged expense', () => {
    const manual = tx({ id: 'm', accountId: 'gotyme', date: '2026-10-27', amount: -41_200, descriptionRaw: 'Spur Menlyn', source: 'manual' });
    const row = tx({ id: 'n', accountId: 'gotyme', date: '2026-10-28', amount: -41_200, descriptionRaw: 'POS Purchase SPUR MENLYN 28/10' });
    const res = dedupe([row], [manual]);
    expect(res.fresh).toHaveLength(1);
    expect(res.replacedManualIds).toEqual(['m']);
  });

  it('a CSV without a balance column never sets the account balance', () => {
    const st: ParsedStatement = {
      bank: 'gotyme',
      account: { bank: 'gotyme', name: 'GoTyme Current' },
      periodFrom: '2026-11-01',
      periodTo: '2026-11-02',
      opening: 0,
      closing: -3_000_00,
      balanceKnown: false,
      rows: [{ date: '2026-11-01', description: 'ENGEN', amount: -3_000_00, fee: 0, sourceRow: 1 }],
      warnings: [],
    };
    const accounts: Account[] = plan.accounts;
    const out = processStatements([st], { accounts, existing: [], userRules: [], scheduled: [], now: '2026-11-03' });
    expect(out.accountBalances).toEqual([]);
  });
});
