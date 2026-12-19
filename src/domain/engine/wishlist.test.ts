import { describe, expect, it } from 'vitest';
import { rands } from '../money';
import plan from '../../seed/demo';
import type { WishItem } from '../types';
import { letGoTotal, wishImpactDays, wishStatus } from './wishlist';

const item = (addedAt: string, extra: Partial<WishItem> = {}): WishItem => ({ id: 'w', name: 'Side table', amount: rands(1_450), addedAt, ...extra });

describe('72-hour list (spec §5.8)', () => {
  it('counts down and flags items added after 9pm', () => {
    const s = wishStatus(item('2026-11-01T21:14:00'), '2026-11-03T10:12:00');
    expect(s.hoursLeft).toBe(36);
    expect(s.ready).toBe(false);
    expect(s.afterHours).toBe(true);
    expect(wishStatus(item('2026-10-30T09:00:00'), '2026-11-03T10:12:00').ready).toBe(true);
    expect(wishStatus(item('2026-10-30T09:00:00', { decision: 'let_go' }), '2026-11-03T10:12:00').ready).toBe(false);
  });

  it('measures the impact on the card-clear date in days', () => {
    const days = wishImpactDays(plan, rands(1_899), '2026-11-03');
    expect(days).toBeGreaterThanOrEqual(2);
    expect(days).toBeLessThanOrEqual(10);
    expect(wishImpactDays(plan, 0, '2026-11-03')).toBe(0);
  });

  it('totals what was let go this year', () => {
    const items = [
      item('2026-02-01T10:00:00', { decision: 'let_go', decidedAt: '2026-02-04T10:00:00', amount: rands(2_000) }),
      item('2026-05-01T10:00:00', { decision: 'bought', decidedAt: '2026-05-04T10:00:00' }),
      item('2025-12-01T10:00:00', { decision: 'let_go', decidedAt: '2025-12-04T10:00:00' }),
    ];
    expect(letGoTotal(items, 2026)).toEqual({ total: rands(2_000), count: 1 });
  });
});
