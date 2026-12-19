import { describe, expect, it } from 'vitest';
import { formatRand, formatRandWhole, parseAmount, rands, splitByShares } from './money';

describe('formatRand', () => {
  it('formats rands the way the spec asks (R prefix, comma thousands, period decimals)', () => {
    expect(formatRand(rands(1_950))).toBe('R1,950');
    expect(formatRand(rands(12_345.67))).toBe('R12,345.67');
    expect(formatRand(rands(-500), { cents: true })).toBe('−R500.00');
    expect(formatRand(rands(280), { sign: true })).toBe('+R280');
    expect(formatRandWhole(rands(3_299.6))).toBe('R3,300');
  });
});

describe('parseAmount', () => {
  it.each([
    ['12 345.67', 1_234_567], // Capitec: space thousands
    ['10,000', 1_000_000], // GoTyme: comma thousands
    ['10,000.00', 1_000_000],
    ['-1 234.50', -123_450],
    ['(1,234.50)', -123_450],
    ['R 95.50', 9_550],
    ['1234,50', 123_450],
    ['1.234,50', 123_450],
    ['12.00-', -1_200],
    ['12 345.67', 1_234_567], // non-breaking space thousands
  ])('%s → %i', (input, cents) => expect(parseAmount(input)).toBe(cents));

  it('returns null for blanks and junk', () => {
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });
});

describe('splitByShares', () => {
  it('always adds back to the total', () => {
    const parts = splitByShares(100_001, [0.5, 1 / 3, 1 / 6]);
    expect(parts.reduce((a, b) => a + b)).toBe(100_001);
  });
});
