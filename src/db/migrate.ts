/**
 * Renames ids from older versions of Moola, so data on the device and older
 * backup or plan files keep working after an id changes.
 *
 * v0.1 → v0.2: the medication pens feature was generalised.
 *   - account role `wegovy_pocket`        → `medication_pocket`
 *   - category / payday step `wegovy`     → `prescription`
 *   - `wegovyCardAccountId`               → `medicationCardAccountId`
 *   - `wegovyCoveredFrom`                 → `medicationCoveredFrom`
 *
 * v0.2 → v0.3: the three spending blocks were renamed from the private tracker's
 * numbering to plain budgeting words, so the app reads sensibly to anyone.
 *   - block `block1` → `fixed`      (bills and debit orders)
 *   - block `block2` → `variable`   (day-to-day spending)
 *   - block `block3` → `sinking`    (pots for lumpy costs)
 * Only exact id values and keys change; names the user typed are left alone.
 */

/** Field name → old value → new value. Only these fields are touched. */
const BLOCKS: Record<string, string> = { block1: 'fixed', block2: 'variable', block3: 'sinking' };

const VALUE_RENAMES: Record<string, Record<string, string>> = {
  role: { wegovy_pocket: 'medication_pocket' },
  categoryId: { wegovy: 'prescription' },
  categoryIds: { wegovy: 'prescription' },
  stepKey: { wegovy: 'prescription' },
  // `block` is the field on BudgetLine; `Block` values appear nowhere else.
  block: BLOCKS,
};

const KEY_RENAMES: Record<string, string> = {
  wegovyCardAccountId: 'medicationCardAccountId',
  wegovyCoveredFrom: 'medicationCoveredFrom',
};

/** Payday step rows are keyed "<cycleStart>:<stepKey>". */
const STEP_ID = /^(\d{4}-\d{2}-\d{2}):wegovy$/;

function renameValue(v: unknown, field?: string): unknown {
  if (typeof v === 'string') {
    const map = field ? VALUE_RENAMES[field] : undefined;
    if (map && Object.hasOwn(map, v)) return map[v];
    const m = field === 'id' ? STEP_ID.exec(v) : null;
    return m ? `${m[1]}:prescription` : v;
  }
  if (Array.isArray(v)) return v.map((x) => renameValue(x, field));
  if (typeof v === 'object' && v !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) out[Object.hasOwn(KEY_RENAMES, k) ? KEY_RENAMES[k]! : k] = renameValue(val, k);
    return out;
  }
  return v;
}

/** Return a copy of `value` with legacy ids renamed. Plain JSON data only. */
export function migrateLegacyIds<T>(value: T): T {
  return renameValue(value) as T;
}

/** True when `value` still holds a legacy id (cheap check before rewriting a row). */
export function hasLegacyIds(value: unknown): boolean {
  return JSON.stringify(value) !== JSON.stringify(renameValue(value));
}
