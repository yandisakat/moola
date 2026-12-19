import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { MoolaDB } from './db';
import { hasLegacyIds, migrateLegacyIds } from './migrate';

describe('migrateLegacyIds', () => {
  it('renames legacy id fields and keys, nothing else', () => {
    const before = {
      role: 'wegovy_pocket',
      categoryId: 'wegovy',
      categoryIds: ['gym', 'wegovy'],
      name: 'wegovy', // user-typed: untouched
      pattern: 'wegovy',
      splits: [{ categoryId: 'wegovy', amount: -100 }],
      card: { wegovyCardAccountId: 'main' },
      constructor: 'x',
    };
    expect(migrateLegacyIds(before)).toEqual({
      role: 'medication_pocket',
      categoryId: 'prescription',
      categoryIds: ['gym', 'prescription'],
      name: 'wegovy',
      pattern: 'wegovy',
      splits: [{ categoryId: 'prescription', amount: -100 }],
      card: { medicationCardAccountId: 'main' },
      constructor: 'x',
    });
    expect(hasLegacyIds(before)).toBe(true);
    expect(hasLegacyIds(migrateLegacyIds(before))).toBe(false);
  });

  it('renames payday step ids', () => {
    expect(migrateLegacyIds({ id: '2026-11-25:wegovy', stepKey: 'wegovy' })).toEqual({ id: '2026-11-25:prescription', stepKey: 'prescription' });
    expect(migrateLegacyIds({ id: 'wegovy' })).toEqual({ id: 'wegovy' });
  });
});

describe('database upgrade v1 → v2', () => {
  it('rewrites rows stored by v1', async () => {
    const name = `upgrade-${Math.random()}`;
    const v1 = new Dexie(name);
    v1.version(1).stores({ accounts: 'id, bank, role', transactions: 'id, accountId, date', paydaySteps: 'id, cycleStart', kv: 'key' });
    await v1.open();
    await v1.table('accounts').put({ id: 'pocket', name: 'Meds', role: 'wegovy_pocket' });
    await v1.table('transactions').put({ id: 't1', accountId: 'pocket', date: '2026-12-02', categoryId: 'wegovy' });
    await v1.table('paydaySteps').put({ id: '2026-11-25:wegovy', cycleStart: '2026-11-25', stepKey: 'wegovy', ticked: true });
    await v1.table('kv').put({ key: 'rules', value: { card: { wegovyCardAccountId: 'main' } } });
    v1.close();

    const d = new MoolaDB(name);
    await d.open();
    expect((await d.accounts.get('pocket'))?.role).toBe('medication_pocket');
    expect((await d.transactions.get('t1'))?.categoryId).toBe('prescription');
    expect(await d.paydaySteps.get('2026-11-25:wegovy')).toBeUndefined();
    expect((await d.paydaySteps.get('2026-11-25:prescription'))?.stepKey).toBe('prescription');
    expect((await d.kv.get('rules'))?.value).toEqual({ card: { medicationCardAccountId: 'main' } });
    await d.delete();
  });
});

describe('v0.2 → v0.3: block rename', () => {
  it('renames the block on a stored budget line', () => {
    expect(migrateLegacyIds({ id: 'l1', name: 'Rent', block: 'block1' })).toEqual({
      id: 'l1',
      name: 'Rent',
      block: 'fixed',
    });
    expect(migrateLegacyIds({ block: 'block2' })).toEqual({ block: 'variable' });
    expect(migrateLegacyIds({ block: 'block3' })).toEqual({ block: 'sinking' });
  });

  it('leaves already-renamed blocks alone', () => {
    expect(hasLegacyIds({ block: 'fixed' })).toBe(false);
    expect(migrateLegacyIds({ block: 'fixed' })).toEqual({ block: 'fixed' });
  });

  it('only touches the `block` field, never a name the user typed', () => {
    const row = { id: 'l1', name: 'block1 rent', block: 'block1', notes: 'block2' };
    expect(migrateLegacyIds(row)).toEqual({ id: 'l1', name: 'block1 rent', block: 'fixed', notes: 'block2' });
  });

  it('reports a legacy block as needing migration', () => {
    expect(hasLegacyIds({ block: 'block3' })).toBe(true);
  });

  it('migrates blocks nested inside a whole plan', () => {
    const plan = { budgetLines: [{ id: 'a', block: 'block1' }, { id: 'b', block: 'block3' }] };
    expect(migrateLegacyIds(plan).budgetLines.map((l) => l.block)).toEqual(['fixed', 'sinking']);
  });
});
