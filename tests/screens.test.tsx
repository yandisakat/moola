// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../src/app/App';
import { db } from '../src/db/db';
import { savePlan } from '../src/db/repo';
import { plan } from '../src/seed/demo';

// The PWA registration is a no-op in tests.
vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], offlineReady: [false, () => {}], updateServiceWorker: async () => {} }),
}));

/**
 * Smoke tests: every screen renders with the demo plan on 3 Nov 2026 and shows
 * the numbers the designs and spec expect. Catches wiring mistakes the unit
 * tests can't.
 */
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-03T10:12:00'));
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  window.scrollTo = () => {};
  await savePlan(plan);
});
afterAll(async () => {
  cleanup();
  vi.useRealTimers();
  await db.delete();
});

async function visit(hash: string) {
  cleanup();
  window.location.hash = hash;
  render(<App />);
}

describe('screens with the demo plan', () => {
  it('Home shows left to spend, the cycle ring and the Capitec keep amount', async () => {
    await visit('#/');
    expect(await screen.findByText('R1,950')).toBeTruthy();
    expect(screen.getByText('until Wed 25 Nov')).toBeTruthy();
    expect(screen.getByText('R620 a week')).toBeTruthy();
    expect(screen.getByText('R89 a day')).toBeTruthy();
    expect(screen.getByRole('img', { name: /Day 12 of 33/ })).toBeTruthy();
    const bills = screen.getByRole('region', { name: 'Next bills' });
    expect(within(bills).getAllByText(/Keep in Capitec/).length).toBeGreaterThan(0);
  });

  it('This cycle shows the three blocks', async () => {
    await visit('#/cycle');
    expect(await screen.findByText('Bills and debit orders')).toBeTruthy();
    expect(screen.getByText('Day-to-day spending')).toBeTruthy();
    expect(screen.getByText('Pots for lumpy costs')).toBeTruthy();
    expect(screen.getByText(/day 12 of 33/)).toBeTruthy();
  });

  it('Payday routine reproduces the 25 Nov waterfall', async () => {
    await visit('#/payday');
    expect(await screen.findByText(/Move R5,000 to GoTyme/)).toBeTruthy();
    expect(screen.getAllByText(/R2,500/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/R1,000 to the Medication pocket/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/R6,000/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/R5,300/).length).toBeGreaterThan(0);
  });

  it('Goals shows ceremonies first and the card clearing in March 2027', async () => {
    await visit('#/goals');
    expect(await screen.findByText('Ceremonies 2026')).toBeTruthy();
    expect(screen.getByText(/Clears on March payday/)).toBeTruthy();
    expect(screen.getByText('House deposit')).toBeTruthy();
  });

  it('Goal detail shows the honest gap for the house deposit', async () => {
    await visit('#/goals/g-house');
    expect(await screen.findByRole('heading', { name: 'House deposit' })).toBeTruthy();
    expect(screen.getByText(/more than the plan covers/)).toBeTruthy();
    expect(screen.getByText('Ways to close it')).toBeTruthy();
  });

  it('Plan shows the comparison table', async () => {
    await visit('#/plan');
    expect(await screen.findByText('Card clears')).toBeTruthy();
    expect(screen.getAllByText(/March 2027/).length).toBeGreaterThan(0);
  });

  it('Bills shows the Capitec callout for 1–3 Dec', async () => {
    await visit('#/bills');
    expect(await screen.findByText(/Keep R3,300 in Capitec for 1–3 Dec/)).toBeTruthy();
  });

  it.each(['#/transactions', '#/wishlist', '#/more', '#/settings', '#/settings/budget', '#/settings/data', '#/kit', '#/alerts'])(
    '%s renders',
    async (hash) => {
      await visit(hash);
      expect((await screen.findAllByRole('heading', {}, { timeout: 5_000 })).length).toBeGreaterThan(0);
    },
    10_000,
  );
});
