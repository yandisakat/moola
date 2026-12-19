import { describe, expect, it } from 'vitest';
import { BLOCK_LABEL, checkGuideline, GUIDELINE_BY_ID } from './guidelines';
import { rands as r } from './money';
import {
  assertKindTone,
  DISCOURAGING_WORDS,
  goalCopy,
  isKindTone,
  netWorthCopy,
  paceCopy,
  verdictCopy,
  winCopy,
  type Copy,
} from './tone';
import type { BudgetLine, GoalStatus } from './types';
import type { PaceStatus } from './engine/budget';

const lines = (c: Copy): string[] => [c.headline, c.detail, c.suggestion].filter((s): s is string => !!s);

describe('isKindTone', () => {
  it('rejects shame vocabulary and accepts a plain statement', () => {
    expect(isKindTone('You overspent on groceries')).toBe(false);
    expect(isKindTone('Groceries ran R400 over')).toBe(true);
  });

  it('ignores case', () => {
    expect(isKindTone('That was a DISASTER')).toBe(false);
  });

  it('assertKindTone names the offending word', () => {
    expect(() => assertKindTone('you wasted it')).toThrow(/wasted/);
    expect(() => assertKindTone('that is fine')).not.toThrow();
  });
});

describe('paceCopy', () => {
  const statuses: PaceStatus[] = ['under', 'on_pace', 'ahead', 'over'];

  it('speaks kindly at every pace', () => {
    for (const status of statuses) {
      const copy = paceCopy(status, { name: 'Groceries', spent: r(6_000), planned: r(5_000), daysLeft: 9 });
      for (const l of lines(copy)) assertKindTone(l);
    }
  });

  it('never makes "you" the subject of a problem', () => {
    const copy = paceCopy('over', { name: 'Groceries', spent: r(6_000), planned: r(5_000), daysLeft: 9 });
    expect(copy.headline.toLowerCase().startsWith('you')).toBe(false);
  });

  it('offers a way forward while days remain, and a plan change when none do', () => {
    const mid = paceCopy('over', { name: 'Groceries', spent: r(6_000), planned: r(5_000), daysLeft: 9 });
    expect(mid.suggestion).toMatch(/could/);
    const end = paceCopy('over', { name: 'Groceries', spent: r(6_000), planned: r(5_000), daysLeft: 0 });
    expect(end.suggestion).toMatch(/next cycle/);
  });

  it('turns a light line into money that could go somewhere', () => {
    const copy = paceCopy('under', { name: 'Fuel', spent: r(1_000), planned: r(3_000), daysLeft: 5 });
    expect(copy.suggestion).toMatch(/R2,000/);
  });

  it('does not suggest anything when a line is simply on pace', () => {
    expect(paceCopy('on_pace', { name: 'Fuel', spent: r(1_500), planned: r(3_000), daysLeft: 15 }).suggestion).toBeUndefined();
  });
});

describe('goalCopy', () => {
  const statuses: GoalStatus[] = ['on_track', 'slightly_behind', 'behind', 'not_affordable'];

  it('speaks kindly at every status', () => {
    for (const status of statuses) {
      const copy = goalCopy(status, { name: 'Travel', saved: r(4_000), target: r(20_000), gap: r(16_000) });
      for (const l of lines(copy)) assertKindTone(l);
    }
  });

  it('offers a route forward on every status except the one already met', () => {
    expect(goalCopy('on_track', { name: 'Travel', saved: r(20_000), target: r(20_000) }).suggestion).toBeUndefined();
    for (const status of ['slightly_behind', 'behind', 'not_affordable'] as GoalStatus[]) {
      expect(goalCopy(status, { name: 'Travel', saved: r(4_000), target: r(20_000) }).suggestion, status).toBeTruthy();
    }
  });

  it('hedges a forecast rather than promising it', () => {
    const copy = goalCopy('on_track', { name: 'Travel', saved: r(4_000), target: r(20_000), reachDate: 'March 2027' });
    expect(copy.detail).toMatch(/on this plan/);
  });
});

describe('verdictCopy', () => {
  const balanced = GUIDELINE_BY_ID.get('balanced')!;

  const bandsFor = (fixed: number, goal: number) =>
    checkGuideline(
      {
        budgetLines: [
          { id: 'i', name: 'i', block: 'income', planned: r(40_000), categoryIds: [] } as BudgetLine,
          { id: 'f', name: 'f', block: 'fixed', planned: r(fixed), categoryIds: [] } as BudgetLine,
          { id: 'g', name: 'g', block: 'goal', planned: r(goal), categoryIds: [] } as BudgetLine,
        ],
      },
      balanced,
    ).bands;

  it('speaks kindly whether a block is on, over or under target', () => {
    for (const [fixed, goal] of [
      [20_000, 4_000],
      [30_000, 400],
      [8_000, 12_000],
    ]) {
      for (const band of bandsFor(fixed!, goal!)) {
        for (const l of lines(verdictCopy(band, BLOCK_LABEL[band.block]))) assertKindTone(l);
      }
    }
  });

  it('frames heavy fixed costs as commitments to look at, not a personal fault', () => {
    const band = bandsFor(30_000, 4_000).find((b) => b.block === 'fixed')!;
    const copy = verdictCopy(band, BLOCK_LABEL[band.block]);
    expect(copy.suggestion).toMatch(/commitments/);
    expect(copy.headline).not.toMatch(/you/i);
  });

  it('frames a thin goal share as room to grow', () => {
    const band = bandsFor(20_000, 400).find((b) => b.block === 'goal')!;
    expect(verdictCopy(band, BLOCK_LABEL[band.block]).headline).toMatch(/room to grow/);
  });
});

describe('netWorthCopy', () => {
  it('states a positive figure plainly', () => {
    expect(netWorthCopy(r(58_000)).headline).toMatch(/R58,000/);
  });

  it('frames a negative figure as a starting point, with a way to move it', () => {
    const copy = netWorthCopy(r(-45_000));
    for (const l of lines(copy)) assertKindTone(l);
    expect(copy.suggestion).toBeTruthy();
  });

  it('reports the direction of travel when a previous figure is known', () => {
    expect(netWorthCopy(r(-40_000), r(-45_000)).detail).toMatch(/up R5,000/);
    expect(netWorthCopy(r(-50_000), r(-45_000)).detail).toMatch(/down R5,000/);
  });
});

describe('winCopy', () => {
  it('returns nothing when there is no real saving to report', () => {
    expect(winCopy({ name: 'Fuel', saved: 0, period: 'September' })).toBeNull();
    expect(winCopy({ name: 'Fuel', saved: r(-100), period: 'September' })).toBeNull();
  });

  it('credits a real saving with the number behind it', () => {
    const copy = winCopy({ name: 'Fuel', saved: r(900), period: 'September' })!;
    expect(copy.headline).toMatch(/R900/);
    for (const l of lines(copy)) assertKindTone(l);
  });
});

describe('the word list itself', () => {
  it('is lower-case, so the case-insensitive check can never miss one', () => {
    for (const w of DISCOURAGING_WORDS) expect(w).toBe(w.toLowerCase());
  });
});
