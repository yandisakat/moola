import { describe, expect, it } from 'vitest';
import { rands } from '../money';
import plan from '../../seed/demo';
import type { Transaction } from '../types';
import { confirmSteps, paydayRoutine } from './payday';

const near = (cents: number | undefined, r: number) => expect(Math.abs((cents ?? 0) / 100 - r)).toBeLessThanOrEqual(1);

describe('payday routine (demo plan, 25 Nov 2026)', () => {
  const routine = paydayRoutine({ plan, cycleStart: '2026-11-25' });
  const step = (key: string) => routine.steps.find((s) => s.key === key);

  it('produces the six moves with the expected amounts', () => {
    expect(routine.steps.map((s) => s.key)).toEqual(['keep-fixed', 'variable', 'pots', 'prescription', 'goal:g-ceremonies', 'card']);
    near(step('keep-fixed')?.amount, 18_200);
    near(step('variable')?.amount, 5_000);
    near(step('pots')?.amount, 2_500);
    near(step('prescription')?.amount, 1_000);
    near(step('goal:g-ceremonies')?.amount, 6_000);
    near(step('card')?.amount, 5_300);
    expect(routine.leftover).toBeLessThan(rands(1));
  });

  it('writes plain-language titles', () => {
    expect(step('variable')?.title).toBe('Move R5,000 to GoTyme');
    expect(step('prescription')?.detail).toBe('For the 1 mg pen on 2 Dec.');
    expect(step('goal:g-ceremonies')?.title).toBe('Put R6,000 in events');
    expect(step('goal:g-ceremonies')?.detail).toBe('Ceremonies reach R10,000. Done after this.');
    expect(step('card')?.detail).toBe('R3,800 above the R1,500 debit order.');
    expect(step('pots')?.detail).toContain('Health fund R1,200');
  });

  it('sends the surplus to the card once ceremonies are full', () => {
    const dec = paydayRoutine({ plan, cycleStart: '2026-12-25', goalsSaved: { 'g-ceremonies': rands(10_000) } });
    expect(dec.steps.some((s) => s.key.startsWith('goal:'))).toBe(false);
    // December: R5,000 − R800 kept back for January; allowance R1,000 in.
    near(dec.steps.find((s) => s.key === 'variable')?.amount, 4_200);
    near(dec.steps.find((s) => s.key === 'card')?.amount, 11_300);
  });

  it('confirms steps from imported transfers', () => {
    const tx = (id: string, accountId: string, amount: number, date = '2026-11-25'): Transaction => ({
      id, accountId, date, descriptionRaw: 'Transfer', amount: rands(amount), fee: 0, isTransfer: true, source: 'pdf',
    });
    const res = confirmSteps(routine.steps, [
      tx('a', 'gotyme', 5_000),
      tx('b', 'capitec-main', 37_500),
      tx('c', 'gs-health', 1_200),
      tx('d', 'gs-pet', 500),
      tx('e', 'gotyme', 5_000, '2026-12-10'), // too late
    ]);
    expect(res['variable']).toBe('a');
    expect(res['keep-fixed']).toBe('b');
    expect(res['pots']).toBeUndefined(); // gifts, clothes, subs not seen yet
    expect(res['card']).toBeUndefined();
  });
});
