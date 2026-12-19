import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { plan } from '../seed/demo';
import { decryptJson, encryptJson, hashPin, WrongPassphraseError } from './crypto';
import { MoolaDB } from './db';
import { exportAll, importAll, loadPlan, savePlan } from './repo';

let d: MoolaDB;
beforeEach(() => {
  d = new MoolaDB(`test-${Math.random()}`);
});
afterEach(async () => {
  await d.delete();
});

describe('plan storage', () => {
  it('round-trips the seed plan', async () => {
    await savePlan(plan, d);
    const loaded = await loadPlan(d);
    expect(loaded.budgetLines).toHaveLength(plan.budgetLines.length);
    expect(loaded.goals.map((g) => g.id)).toEqual([...plan.goals].sort((a, b) => a.priority - b.priority).map((g) => g.id));
    expect(loaded.projection).toEqual(plan.projection);
    expect((await d.settings.get('settings'))?.onboarded).toBe(true);
  });

  it('exports and re-imports everything', async () => {
    await savePlan(plan, d);
    await d.transactions.add({ id: 't1', accountId: 'gotyme', date: '2026-11-01', descriptionRaw: 'ENGEN', amount: -50_000, fee: 0, isTransfer: false, source: 'manual' });
    const dump = await exportAll(d);
    const d2 = new MoolaDB(`test-${Math.random()}`);
    await importAll(dump, d2);
    expect(await d2.transactions.count()).toBe(1);
    expect(await d2.accounts.count()).toBe(plan.accounts.length);
    await d2.delete();
  });
});

describe('crypto', () => {
  it('encrypts a backup and refuses the wrong passphrase', async () => {
    const env = await encryptJson({ hello: 'world' }, 'correct horse battery', 1_000);
    expect(JSON.stringify(env)).not.toContain('world');
    expect(await decryptJson(env, 'correct horse battery')).toEqual({ hello: 'world' });
    await expect(decryptJson(env, 'wrong passphrase')).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it('hashes PINs with a salt', async () => {
    const a = await hashPin('1234');
    const b = await hashPin('1234', a.salt);
    const c = await hashPin('1234');
    expect(b.hash).toBe(a.hash);
    expect(c.hash).not.toBe(a.hash);
  }, 20_000); // three PBKDF2 runs: slow on a busy CI runner
});

describe('restore safety', () => {
  it('keeps this device’s PIN and rejects damaged backups', async () => {
    await d.settings.put({ ...(await import('./repo')).DEFAULT_SETTINGS, pinHash: 'mine', pinSalt: 'salt' });
    await importAll({ settings: [{ id: 'settings', pinHash: undefined, onboarded: true }] }, d);
    expect((await d.settings.get('settings'))?.pinHash).toBe('mine');
    await expect(importAll({ transactions: [{ nope: 1 }] }, d)).rejects.toThrow(/damaged/);
  });
});
