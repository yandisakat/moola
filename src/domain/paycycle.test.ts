import { describe, expect, it } from 'vitest';
import { addMonths, fmtShort, fmtSpan, parseDate } from './dates';
import { cycleFor, cycleProgress, paydayFor } from './paycycle';

describe('payday', () => {
  it('is the 25th, or the Friday before when it lands on a weekend', () => {
    expect(paydayFor(2026, 11)).toBe('2026-11-25'); // Wednesday
    expect(paydayFor(2026, 10)).toBe('2026-10-23'); // 25 Oct 2026 is a Sunday
    expect(paydayFor(2027, 4)).toBe('2027-04-23'); // 25 Apr 2027 is a Sunday
    expect(paydayFor(2027, 12)).toBe('2027-12-24'); // Saturday → Friday
  });

  it('puts 3 Nov 2026 on day 12 of 33, 22 days before payday', () => {
    const c = cycleFor('2026-11-03');
    expect(c).toMatchObject({ start: '2026-10-23', end: '2026-11-24', nextPayday: '2026-11-25', length: 33 });
    expect(cycleProgress('2026-11-03', c)).toMatchObject({ day: 12, length: 33, daysLeft: 22 });
  });

  it('starts a new cycle on payday itself', () => {
    expect(cycleFor('2026-11-25').start).toBe('2026-11-25');
    expect(cycleFor('2026-11-24').start).toBe('2026-10-23');
  });
});

describe('dates', () => {
  it('parses bank formats', () => {
    expect(parseDate('03/11/2026')).toBe('2026-11-03');
    expect(parseDate('4 Oct 2026')).toBe('2026-10-04');
    expect(parseDate('20261103')).toBe('2026-11-03');
    expect(parseDate('31/02/2026')).toBeNull();
  });

  it('formats like the designs', () => {
    expect(fmtShort('2026-11-25')).toBe('Wed 25 Nov');
    expect(fmtSpan('2026-12-01', '2026-12-03')).toBe('1–3 Dec');
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
  });
});
