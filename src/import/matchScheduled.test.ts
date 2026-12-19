import { describe, expect, it } from 'vitest';
import type { Transaction } from '../domain/types';
import plan from '../seed/demo';
import { matchScheduled } from './matchScheduled';

let n = 0;
const tx = (date: string, amount: number, descriptionRaw: string, fee = 0): Transaction => ({
  id: `m${++n}`,
  accountId: 'capitec-main',
  date,
  amount,
  fee,
  descriptionRaw,
  isTransfer: false,
  source: 'pdf',
});

const october = [
  tx('2026-10-01', 0, 'Insufficient Funds Fee: Medscheme', 300),
  tx('2026-10-01', 0, 'Insufficient Funds Fee: Virgin Active Gym', 300),
  tx('2026-10-01', 0, 'Insufficient Funds Fee: Cartrack', 300),
  tx('2026-10-02', -5000, 'Recurring Card Purchase: TAKEALOT MORE'),
  tx('2026-11-02', -150000, 'Debit Order: Medscheme Medical'),
  tx('2026-11-02', -40000, 'Debit Order: Virgin Active Gym'),
  tx('2026-11-02', -20000, 'Debit Order: Cartrack'),
  tx('2026-11-03', -45000, 'Debit Order: KING PRICE'),
  tx('2026-10-26', -127615, 'Debit Order: OUTSURANCE CAR INS'),
];

describe('matchScheduled', () => {
  const res = matchScheduled(plan.scheduled, october, '2026-10-01', '2026-11-03', '2026-11-03');
  const status = (name: string, date: string) => res.matches.find((m) => m.occurrence.item.name === name && m.occurrence.date === date)?.status;

  it('marks the 1 Oct medical aid, gym and tracker debit orders as bounced', () => {
    expect(status('Medical aid', '2026-10-01')).toBe('bounced');
    expect(status('Gym', '2026-10-01')).toBe('bounced');
    expect(status('Tracker', '2026-10-01')).toBe('bounced');
  });

  it('marks the 2 Nov collections as paid', () => {
    expect(status('Medical aid', '2026-11-01')).toBe('paid');
    expect(status('Gym', '2026-11-01')).toBe('paid');
    expect(status('Tracker', '2026-11-01')).toBe('paid');
  });

  it('flags a changed amount (car insurance R1,276.15 vs R800)', () => {
    const m = res.matches.find((x) => x.occurrence.item.name === 'Car insurance' && x.occurrence.date === '2026-10-26');
    expect(m).toMatchObject({ status: 'changed', actual: 127615 });
  });

  it('detects King Price R450 on 3 Nov as a new debit order not in the plan', () => {
    expect(res.newRecurring.map((t) => t.descriptionRaw)).toEqual(['Debit Order: KING PRICE']);
  });

  it('reports due items that have not come off yet, and missing ones that are overdue', () => {
    expect(status('Streaming', '2026-11-03')).toBe('due');
    expect(status('Streaming', '2026-10-03')).toBe('missing');
  });
});
