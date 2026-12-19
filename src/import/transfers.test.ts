import { describe, expect, it } from 'vitest';
import type { Transaction } from '../domain/types';
import plan from '../seed/demo';
import { looksOwnAccount, pairTransfers } from './transfers';

let n = 0;
const tx = (accountId: string, date: string, amount: number, descriptionRaw: string): Transaction => ({
  id: `t${++n}`,
  accountId,
  date,
  amount,
  fee: 0,
  descriptionRaw,
  isTransfer: false,
  source: 'pdf',
});

describe('pairTransfers', () => {
  it('pairs the two R10,000 Capitec PayShaps with the two GoTyme credits, each used once', () => {
    const rows = [
      tx('capitec-main', '2026-10-24', -1000000, 'PayShap Payment: Sam S (082…)'),
      tx('capitec-main', '2026-10-24', -1000000, 'PayShap Payment: Sam S (082…)'),
      tx('gotyme', '2026-10-24', 1000000, 'PayShap – Pay by ShapID, S SAMPLE'),
      tx('gotyme', '2026-10-25', 1000000, 'PayShap – Pay by ShapID, S SAMPLE'),
      tx('gotyme', '2026-10-24', -1000000, 'Takealot big shop'),
    ];
    const { transactions, pairs } = pairTransfers(rows, plan.accounts);
    expect(pairs).toHaveLength(2);
    const ins = new Set(pairs.map((p) => p.inId));
    expect(ins.size).toBe(2);
    expect(transactions.filter((t) => t.isTransfer)).toHaveLength(4);
    expect(transactions.find((t) => t.descriptionRaw === 'Takealot big shop')?.isTransfer).toBe(false);
    for (const p of pairs) {
      expect(transactions.find((t) => t.id === p.outId)?.transferPairId).toBe(p.inId);
      expect(transactions.find((t) => t.id === p.inId)?.categoryId).toBe('transfer');
    }
  });

  it('pairs cross-bank by amount, ±2 days and identifiers, but not beyond 2 days', () => {
    const near = pairTransfers(
      [tx('absa', '2026-10-20', -300000, 'Payment to S SAMPLE GoTyme'), tx('gotyme', '2026-10-22', 300000, 'Payment from S. SAMPLE Absa')],
      plan.accounts,
    );
    expect(near.pairs).toHaveLength(1);
    const far = pairTransfers(
      [tx('absa', '2026-10-20', -300000, 'Payment to S SAMPLE GoTyme'), tx('gotyme', '2026-10-23', 300000, 'Payment from S. SAMPLE Absa')],
      plan.accounts,
    );
    expect(far.pairs).toHaveLength(0);
    expect(far.transactions.every((t) => t.isTransfer)).toBe(true);
  });

  it('marks GoalSave moves, sweeps and flags credit card transfers and pot withdrawals', () => {
    const { transactions } = pairTransfers(
      [
        tx('gotyme', '2026-10-28', -50000, 'Money transferred out for GoalSave events'),
        tx('gotyme', '2026-10-29', 70000, 'Money transferred in from GoalSave events'),
        tx('capitec-main', '2026-11-03', 28000, 'Transfer Received from Credit Card'),
        tx('capitec-main', '2026-11-01', -10000, 'Live Better round-up'),
      ],
      plan.accounts,
    );
    expect(transactions.every((t) => t.isTransfer)).toBe(true);
    expect(transactions[1]?.flags).toContain('pot_withdrawal');
    expect(transactions[2]?.flags).toContain('card_rule');
  });

  it("does not treat a family member's PayShap or unrelated equal amounts as own-account", () => {
    expect(looksOwnAccount('PayShap Payment: J Sample', plan.accounts)).toBe(false);
    const { pairs } = pairTransfers(
      [tx('capitec-main', '2026-10-24', -50000, 'Card purchase Spur'), tx('gotyme', '2026-10-24', 50000, 'Refund Takealot')],
      plan.accounts,
    );
    expect(pairs).toHaveLength(0);
  });
});
