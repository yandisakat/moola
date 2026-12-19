import { describe, expect, it } from 'vitest';
import { dedupe, normaliseDescription } from './dedupe';

const tx = (id: string, description: string, amount = -10000, date = '2026-10-24', runningBalance?: number) => ({
  id,
  accountId: 'capitec-main',
  date,
  amount,
  descriptionRaw: description,
  ...(runningBalance != null ? { runningBalance } : {}),
});

describe('dedupe', () => {
  it('normalises dates, reference numbers and punctuation', () => {
    expect(normaliseDescription('POS Purchase: KFC MENLYN 28/10 Ref 123456789')).toBe('pos purchase kfc menlyn ref');
  });

  it('drops rows already stored, by description or by running balance', () => {
    const existing = [tx('a', 'KFC MENLYN 28/10'), tx('b', 'Something', -500, '2026-10-25', 12345)];
    const incoming = [tx('x', 'KFC Menlyn'), tx('y', 'SOMETHING ELSE ENTIRELY', -500, '2026-10-25', 12345), tx('z', 'New')];
    const { fresh, duplicates } = dedupe(incoming, existing);
    expect(duplicates.map((t) => t.id)).toEqual(['x', 'y']);
    expect(fresh.map((t) => t.id)).toEqual(['z']);
  });

  it('keeps identical rows within one statement (two R10,000 transfers on the same day)', () => {
    const rows = [tx('1', 'PayShap', -1000000), tx('2', 'PayShap', -1000000)];
    expect(dedupe(rows, []).fresh).toHaveLength(2);
    // Re-importing one copy only removes one.
    expect(dedupe(rows, [tx('old', 'PayShap', -1000000)]).fresh.map((t) => t.id)).toEqual(['2']);
  });
});
