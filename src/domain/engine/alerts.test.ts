import { describe, expect, it } from 'vitest';
import { rands } from '../money';
import plan from '../../seed/demo';
import type { PlanData, Transaction } from '../types';
import { computeAlerts, type Alert } from './alerts';

let n = 0;
const tx = (date: string, amount: number, descriptionRaw: string, extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${n++}`,
  accountId: 'gotyme',
  date,
  descriptionRaw,
  amount: rands(amount),
  fee: 0,
  isTransfer: false,
  source: 'pdf',
  ...extra,
});

const today = '2026-11-03';
const run = (transactions: Transaction[], p: PlanData = plan, states = []) => computeAlerts({ plan: p, transactions, today, states });
const ofKind = (alerts: Alert[], kind: Alert['kind']) => alerts.filter((a) => a.kind === kind);

describe('course-correction alerts', () => {
  it('flags eating out running ahead of pace', () => {
    const [a] = ofKind(run([tx('2026-10-28', -1_425, 'SPUR', { categoryId: 'restaurants' }), tx('2026-10-30', -825.01, 'KFC', { categoryId: 'takeaways' })]), 'pace');
    expect(a!.what).toBe('Eating out is R2,250 with 3 weeks left. Budget R600.');
    expect(a!.why).toMatch(/card clears about \d+ days later/);
    expect(a!.actions[0]!.action).toEqual({ type: 'pause_category', categoryIds: ['restaurants', 'takeaways'], until: '2026-11-24' });
  });

  it('flags a BNPL purchase', () => {
    const t = tx('2026-11-02', -383.3, 'PAYJUSTNOW', { categoryId: 'bnpl', merchant: 'PayJustNow' });
    const [a] = ofKind(run([t]), 'bnpl');
    expect(a!.what).toBe('PayJustNow R383.30 on 2 Nov. The plan says no BNPL.');
    expect(a!.why).toBe('Two more instalments of R383.30 would follow.');
    expect(ofKind(run([{ ...t, flags: ['repayment_expected'] }]), 'bnpl')).toHaveLength(0);
  });

  it('flags pot withdrawals back to spending', () => {
    const [a] = ofKind(
      run([
        tx('2026-10-28', -1_000, 'Money transferred out from GoalSave events', { accountId: 'gs-events', isTransfer: true }),
        tx('2026-10-29', -400, 'Money transferred out from GoalSave events', { accountId: 'gs-events', isTransfer: true }),
      ]),
      'pot_withdrawal',
    );
    expect(a!.what).toBe('R1,400 left events on 28–29 Oct.');
  });

  it('flags bounce risk for the 1–3 Dec debit orders', () => {
    const risks = ofKind(run([]), 'bounce_risk');
    const dec = risks.find((r) => r.key.startsWith('keep:'))!;
    expect(dec.what).toBe('Capitec has R500; R3,250 is due 1–3 Dec.');
    expect(dec.why).toContain('Leave R3,300 in Capitec on payday');
  });

  it('flags a debit order that changed', () => {
    const [a] = ofKind(run([tx('2026-10-26', -1_276.15, 'OUTSURANCE CAR INS', { accountId: 'capitec-main' })]), 'debit_changed');
    expect(a!.what).toBe('Car insurance was R1,276.15; the plan expects R800.');
    expect(a!.actions.map((x) => x.action.type)).toEqual(['set_budget', 'flag_tx']);
  });

  it('flags a new recurring charge', () => {
    const [a] = ofKind(run([tx('2026-11-03', -450, 'DEBIT ORDER KING PRICE', { accountId: 'capitec-main', categoryId: 'health-other' })]), 'new_recurring');
    expect(a!.what).toBe('King Price R450 is new.');
    expect(a!.actions[0]!.action.type).toBe('add_scheduled');
  });

  it('flags a cancelled subscription still charging', () => {
    const p: PlanData = { ...plan, scheduled: plan.scheduled.map((s) => (s.id === 's-streaming' ? { ...s, markedCancel: true } : s)) };
    const [a] = ofKind(run([tx('2026-11-02', -159.99, 'NETFLIX.COM', { accountId: 'capitec-main' })], p), 'cancelled_still_charging');
    expect(a!.what).toBe('Streaming R159.99 is still charging.');
  });

  it('flags the shopping rule', () => {
    const [a] = ofKind(
      run([
        tx('2026-10-25', -1_500, 'MR PRICE', { categoryId: 'clothes' }),
        tx('2026-10-25', -1_200, 'TAKEALOT', { categoryId: 'shopping' }),
        tx('2026-10-25', -1_000, 'CNA', { categoryId: 'gifts' }),
        tx('2026-10-25', -900, 'WOOLWORTHS FOOD', { categoryId: 'groceries' }),
      ]),
      'shopping_rule',
    );
    expect(a!.what).toBe('R3,700 across 3 shops on 25 Oct.');
  });

  it('flags credit card use', () => {
    const [a] = ofKind(run([tx('2026-11-03', 280, 'Transfer Received from Credit Card', { accountId: 'capitec-main' })]), 'card_used');
    expect(a!.what).toBe('R280 moved from the credit card on 3 Nov.');
  });

  it('flags many tiny airtime top-ups', () => {
    const tops = Array.from({ length: 16 }, (_, i) =>
      tx(`2026-10-${String(i + 1).padStart(2, '0')}`, i < 15 ? -11.44 : -11.4, 'VODACOM PREPAID', { categoryId: 'airtime' }),
    );
    const [a] = ofKind(run(tops), 'airtime');
    expect(a!.what).toBe('16 Vodacom top-ups (R183) in October.');
  });

  it('flags fees, including failed payments', () => {
    const [a] = ofKind(
      run([
        tx('2026-10-26', -77, 'Monthly fees', { categoryId: 'bank-fees', accountId: 'capitec-main' }),
        tx('2026-11-01', 0, 'MEDSCHEME INSUFFICIENT FUNDS', { fee: rands(34), accountId: 'capitec-main' }),
      ]),
      'fees',
    );
    expect(a!.what).toBe('R111 in bank fees this cycle, R34 of them from failed payments.');
  });

  it('ranks by impact and respects dismissed and snoozed states', () => {
    const t = tx('2026-11-03', 280, 'Transfer Received from Credit Card', { accountId: 'capitec-main' });
    const all = run([t]);
    expect(all.map((a) => a.impact)).toEqual([...all.map((a) => a.impact)].sort((x, y) => y - x));
    const key = ofKind(all, 'card_used')[0]!.key;
    expect(ofKind(computeAlerts({ plan, transactions: [t], today, states: [{ id: key, dismissed: true }] }), 'card_used')).toHaveLength(0);
    expect(ofKind(computeAlerts({ plan, transactions: [t], today, states: [{ id: key, snoozedUntil: '2026-11-05' }] }), 'card_used')).toHaveLength(0);
    expect(ofKind(computeAlerts({ plan, transactions: [t], today, states: [{ id: key, snoozedUntil: '2026-11-02' }] }), 'card_used')).toHaveLength(1);
  });

  it('never uses exclamation marks', () => {
    const all = run([tx('2026-11-02', -383.3, 'PAYJUSTNOW', { categoryId: 'bnpl' })]);
    for (const a of all) expect(`${a.what} ${a.why}`).not.toContain('!');
  });
});
