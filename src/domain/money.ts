import type { Cents } from './types';

/** R1,950 → 195_000. Accepts numbers in rands (may have decimals). */
export const rands = (value: number): Cents => Math.round(value * 100);

export const toRands = (cents: Cents): number => cents / 100;

/**
 * Format cents as rands: `R1,950` or `R12,345.67` (comma thousands, period decimals, R prefix).
 * - `cents: 'auto'` shows decimals only when the value isn't whole rands.
 * - `sign: true` prefixes a real minus sign (−) for negatives and + for positives.
 */
export function formatRand(
  value: Cents,
  opts: { cents?: boolean | 'auto'; sign?: boolean; round?: number } = {},
): string {
  const { cents = 'auto', sign = false, round } = opts;
  let abs = Math.abs(value);
  if (round) abs = Math.round(abs / (round * 100)) * round * 100;
  const showCents = cents === true || (cents === 'auto' && abs % 100 !== 0);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const body = `R${wholeStr}${showCents ? `.${frac.toString().padStart(2, '0')}` : ''}`;
  if (value < 0) return `−${body}`;
  if (sign && value > 0) return `+${body}`;
  return body;
}

/** Whole-rand display, rounded: R1,950. */
export const formatRandWhole = (value: Cents): string =>
  formatRand(Math.round(value / 100) * 100, { cents: false });

/** Compact for chart axes: R60k. */
export function formatRandShort(value: Cents): string {
  const r = value / 100;
  if (Math.abs(r) >= 1000) return `R${Math.round(r / 1000)}k`;
  return `R${Math.round(r)}`;
}

/**
 * Parse a bank amount string into cents. Handles:
 * `12 345.67` (Capitec, space thousands), `10,000` and `10,000.00` (GoTyme),
 * `-1 234.50`, `(1,234.50)`, `1234,50` (comma decimal when it's the only separator and 2 digits follow),
 * a trailing `-`/`Cr`/`Dr`, and an `R` prefix. Returns null for empty or unparseable input.
 */
export function parseAmount(input: string | undefined | null): Cents | null {
  if (input == null) return null;
  let s = input.trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (/\s*(dr|-)$/i.test(s) && !/^-?$/.test(s)) {
    if (/dr$/i.test(s) || /\d-$/.test(s)) negative = true;
    s = s.replace(/\s*(dr|-)$/i, '');
  }
  s = s.replace(/\s*cr$/i, '');
  s = s.replace(/^[−–-]\s*/, () => {
    negative = !negative;
    return '';
  });
  s = s.replace(/^R\s*/i, '');
  s = s.replace(/^[−–-]\s*/, () => {
    negative = !negative;
    return '';
  });
  // Remove space / non-breaking-space thousands separators.
  s = s.replace(/[\s\u00a0\u202f]/g, '');
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) || /^\d+\.\d+$/.test(s) || /^\d+$/.test(s)) {
    s = s.replace(/,/g, '');
  } else if (/^\d+,\d{2}$/.test(s)) {
    s = s.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+,\d{2}$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    return null;
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  const cents = Math.round(n * 100);
  return negative ? -cents : cents;
}

export const sum = (values: Cents[]): Cents => values.reduce((a, b) => a + b, 0);

/** Integer-safe percentage split that always adds back up to the total. */
export function splitByShares(total: Cents, shares: number[]): Cents[] {
  const raw = shares.map((s) => Math.floor(total * s));
  let rest = total - sum(raw);
  for (let i = 0; rest > 0 && i < raw.length; i++, rest--) raw[i]! += 1;
  return raw;
}
