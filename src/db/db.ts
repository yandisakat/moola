import Dexie, { type EntityTable } from 'dexie';
import { hasLegacyIds, migrateLegacyIds } from './migrate';
import { DATA_MODE, DB_NAME } from './mode';
import type {
  Account,
  AlertState,
  Asset,
  BudgetLine,
  CsvTemplate,
  Debt,
  Goal,
  ImportBatch,
  IncomeEvent,
  MerchantRule,
  PaydayStepState,
  ScheduledItem,
  Settings,
  Transaction,
  WishItem,
} from '../domain/types';

/** Small key/value rows for plan-level objects (rules, projection, December split). */
export interface KV {
  key: 'rules' | 'projection' | 'december';
  value: unknown;
}

/**
 * Local-first storage (spec §7, §9): IndexedDB via Dexie. Nothing leaves the
 * device except an explicit export or the opt-in AI categorisation call.
 *
 * IndexedDB was chosen over SQLite-in-the-browser because it is the storage
 * iOS Safari supports best for home-screen apps (OPFS sync handles need a
 * worker and have patchier Safari support), and Dexie gives reactive queries.
 */
/** The stores as of v1. Upgrades iterate these by name; see the v2 upgrade. */
const V1_STORES = {
  accounts: 'id, bank, role',
  transactions: 'id, accountId, date, [accountId+date], categoryId, importBatchId, transferPairId',
  budgetLines: 'id, block',
  scheduled: 'id, accountId',
  goals: 'id, priority',
  debts: 'id, accountId',
  incomeEvents: 'id, date',
  merchantRules: 'id',
  csvTemplates: 'id, bank',
  wishlist: 'id, addedAt',
  paydaySteps: 'id, cycleStart',
  alertStates: 'id',
  importBatches: 'id, accountId, createdAt',
  kv: 'key',
  settings: 'id',
} as const;

export class MoolaDB extends Dexie {
  accounts!: EntityTable<Account, 'id'>;
  assets!: EntityTable<Asset, 'id'>;
  transactions!: EntityTable<Transaction, 'id'>;
  budgetLines!: EntityTable<BudgetLine, 'id'>;
  scheduled!: EntityTable<ScheduledItem, 'id'>;
  goals!: EntityTable<Goal, 'id'>;
  debts!: EntityTable<Debt, 'id'>;
  incomeEvents!: EntityTable<IncomeEvent, 'id'>;
  merchantRules!: EntityTable<MerchantRule, 'id'>;
  csvTemplates!: EntityTable<CsvTemplate, 'id'>;
  wishlist!: EntityTable<WishItem, 'id'>;
  paydaySteps!: EntityTable<PaydayStepState, 'id'>;
  alertStates!: EntityTable<AlertState, 'id'>;
  importBatches!: EntityTable<ImportBatch, 'id'>;
  kv!: EntityTable<KV, 'key'>;
  settings!: EntityTable<Settings, 'id'>;

  constructor(name: string = DB_NAME[DATA_MODE]) {
    super(name);
    this.version(1).stores({ ...V1_STORES });
    // v2: rename legacy medication ids (see migrate.ts). Same indexes.
    //
    // Walks the v1 stores by name rather than `tx.storeNames`: on a jump
    // straight from v1 to the current version, `tx.storeNames` also lists
    // stores that later versions add, and those are not in this upgrade's
    // transaction scope.
    this.version(2).upgrade(async (tx) => {
      for (const table of Object.keys(V1_STORES)) {
        const t = tx.table(table);
        const rows: unknown[] = await t.toArray();
        const pk = t.schema.primKey.keyPath as string;
        for (const row of rows) {
          if (!hasLegacyIds(row)) continue;
          const next = migrateLegacyIds(row) as Record<string, unknown>;
          const oldKey = (row as Record<string, unknown>)[pk];
          if (next[pk] !== oldKey) await t.delete(oldKey as string);
          await t.put(next);
        }
      }
    });
    // v3: the `assets` table, and block1/2/3 → fixed/variable/sinking.
    //
    // Unlike v2 this rewrites `budgetLines` only, rather than walking every
    // store: `block` is a field of BudgetLine and appears nowhere else, and a
    // store created in this same version is not in the upgrade transaction's
    // scope. Plan and backup files take the rename through migrateLegacyIds on
    // restore, so they are covered without touching them here.
    this.version(3)
      .stores({ assets: 'id, kind, accountId' })
      .upgrade(async (tx) => {
        const t = tx.table('budgetLines');
        for (const row of await t.toArray()) {
          if (hasLegacyIds(row)) await t.put(migrateLegacyIds(row));
        }
      });
  }
}

export const db = new MoolaDB();

/** Tables that make up a full backup, in restore order. */
export const BACKUP_TABLES = [
  'accounts',
  'assets',
  'budgetLines',
  'scheduled',
  'goals',
  'debts',
  'incomeEvents',
  'merchantRules',
  'csvTemplates',
  'wishlist',
  'paydaySteps',
  'alertStates',
  'importBatches',
  'transactions',
  'kv',
  'settings',
] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];
