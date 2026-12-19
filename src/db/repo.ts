import type { Table } from 'dexie';
import type { PlanData, ProjectionPlan, Rules, Settings } from '../domain/types';
import { BACKUP_TABLES, db, type BackupTable, type MoolaDB } from './db';
import { migrateLegacyIds } from './migrate';

export const DEFAULT_RULES: Rules = {
  windfall: { priorityShare: 0.7, spendShare: 0.3, priorityOrder: [] },
  raise: { cardShare: 0.5, raShare: 1 / 3, lifestyleShare: 1 / 6 },
  shopping: { waitHoursOver: 100_000, waitHours: 72, noShoppingAfterHour: 21 },
  card: {},
};

export const DEFAULT_PROJECTION: ProjectionPlan = {
  startMonth: '2026-11-01',
  endMonth: '2029-12-01',
  cardStart: 0,
  cardRate: 0.021,
  cardMinPayment: 0,
  pens: [],
  penOngoing: null,
  decemberKeepBack: 0,
};

export const DEFAULT_SETTINGS: Settings = {
  id: 'settings',
  aiCategorisation: false,
  theme: 'system',
  lockAfterMinutes: 5,
  paydayDay: 25,
  projection: DEFAULT_PROJECTION,
  onboarded: false,
};

export async function getSettings(d: MoolaDB = db): Promise<Settings> {
  return (await d.settings.get('settings')) ?? DEFAULT_SETTINGS;
}

export async function updateSettings(patch: Partial<Settings>, d: MoolaDB = db): Promise<void> {
  const current = await getSettings(d);
  await d.settings.put({ ...current, ...patch, id: 'settings' });
}

/** Assemble the plan from its tables. */
export async function loadPlan(d: MoolaDB = db, opts: { includeArchived?: boolean } = {}): Promise<PlanData> {
  const [accounts, assets, budgetLines, scheduled, goals, debts, incomeEvents, merchantRules, kv] = await Promise.all([
    d.accounts.toArray(),
    d.assets.toArray(),
    d.budgetLines.toArray(),
    d.scheduled.toArray(),
    d.goals.orderBy('priority').toArray(),
    d.debts.toArray(),
    d.incomeEvents.orderBy('date').toArray(),
    d.merchantRules.toArray(),
    d.kv.toArray(),
  ]);
  const get = <T>(k: string, fallback: T): T => (kv.find((r) => r.key === k)?.value as T | undefined) ?? fallback;
  return {
    version: 1,
    accounts: opts.includeArchived ? accounts : accounts.filter((a) => !a.archived),
    assets: opts.includeArchived ? assets : assets.filter((a) => !a.archived),
    budgetLines,
    scheduled,
    goals,
    debts,
    incomeEvents,
    merchantRules,
    rules: get('rules', DEFAULT_RULES),
    projection: get('projection', DEFAULT_PROJECTION),
    december: get('december', undefined),
  };
}

/** Replace the plan (not transactions) with `plan`. Used by the restore-plan flow. */
export async function savePlan(planIn: PlanData, d: MoolaDB = db): Promise<void> {
  const plan = migrateLegacyIds(planIn);
  await d.transaction(
    'rw',
    [d.accounts, d.assets, d.budgetLines, d.scheduled, d.goals, d.debts, d.incomeEvents, d.merchantRules, d.kv, d.settings],
    async () => {
      // A plan file can be older than this device: keep any balance that's newer than the file's.
      const current = new Map((await d.accounts.toArray()).map((a) => [a.id, a]));
      const accounts = plan.accounts.map((a) => {
        const now = current.get(a.id);
        return now?.balanceDate && (!a.balanceDate || now.balanceDate > a.balanceDate)
          ? { ...a, balance: now.balance, balanceDate: now.balanceDate }
          : a;
      });
      await Promise.all([
        d.accounts.clear(),
        d.budgetLines.clear(),
        d.scheduled.clear(),
        d.goals.clear(),
        d.debts.clear(),
        d.assets.clear(),
        d.incomeEvents.clear(),
      ]);
      await d.accounts.bulkPut(accounts);
      await d.budgetLines.bulkPut(plan.budgetLines);
      await d.scheduled.bulkPut(plan.scheduled);
      await d.goals.bulkPut(plan.goals);
      await d.debts.bulkPut(plan.debts);
      // Older plan files predate assets; `?? []` keeps them restorable.
      await d.assets.bulkPut(plan.assets ?? []);
      await d.incomeEvents.bulkPut(plan.incomeEvents);
      await d.merchantRules.bulkPut(plan.merchantRules);
      await d.kv.bulkPut([
        { key: 'rules', value: plan.rules },
        { key: 'projection', value: plan.projection },
        ...(plan.december ? [{ key: 'december' as const, value: plan.december }] : []),
      ]);
      const s = await getSettings(d);
      await d.settings.put({ ...s, projection: plan.projection, onboarded: true });
    },
  );
}

export async function setKV(key: 'rules' | 'projection' | 'december', value: unknown, d: MoolaDB = db) {
  await d.kv.put({ key, value });
}

export type BackupData = Partial<Record<BackupTable, unknown[]>>;

export async function exportAll(d: MoolaDB = db): Promise<BackupData> {
  const out: BackupData = {};
  for (const t of BACKUP_TABLES) out[t] = await (d[t] as Table).toArray();
  return out;
}

const KEY_OF: Partial<Record<BackupTable, string>> = { kv: 'key' };

/**
 * Restore a full backup. Rows must be objects with their primary key; anything
 * else is rejected before a single table is touched. This device's lock (PIN,
 * Face ID) and AI key are kept: a backup file can never remove or replace them.
 */
export async function importAll(dataIn: BackupData, d: MoolaDB = db): Promise<void> {
  const data = migrateLegacyIds(dataIn);
  for (const t of BACKUP_TABLES) {
    const rows = data[t];
    if (rows === undefined) continue;
    const key = KEY_OF[t] ?? 'id';
    if (!Array.isArray(rows) || rows.some((r) => typeof r !== 'object' || r === null || typeof (r as Record<string, unknown>)[key] !== 'string')) {
      throw new Error(`This backup is damaged (${t}). Nothing was changed.`);
    }
  }
  const tables = BACKUP_TABLES.map((t) => d[t] as Table);
  await d.transaction('rw', tables, async () => {
    const keep = await getSettings(d);
    for (const t of BACKUP_TABLES) {
      const table = d[t] as Table;
      await table.clear();
      const rows = data[t];
      if (Array.isArray(rows) && rows.length) await table.bulkPut(rows);
    }
    const restored = await getSettings(d);
    await d.settings.put({
      ...restored,
      pinHash: keep.pinHash,
      pinSalt: keep.pinSalt,
      webauthnCredentialId: keep.webauthnCredentialId,
      anthropicApiKey: keep.anthropicApiKey,
      failedPinAttempts: keep.failedPinAttempts,
      pinLockedUntil: keep.pinLockedUntil,
      onboarded: true,
    });
  });
}

/** POPIA: the user can delete everything. */
export async function deleteEverything(d: MoolaDB = db): Promise<void> {
  d.close();
  await d.delete();
}
