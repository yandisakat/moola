/**
 * Personal vs demo data, chosen before the database is opened.
 *
 * The two modes are **different IndexedDB databases**, not a flag filtering one
 * store. That matters: the point of demo mode is showing the app to someone
 * without the real plan being present, and a filter is only ever one bug away
 * from leaking. A separate database means a stray query returns demo rows or
 * nothing at all — never a real salary.
 *
 * The mode lives in `localStorage` rather than in `Settings`, because settings
 * are rows *inside* a database and the mode is what picks the database. It is
 * read once at startup; `setDataMode` reloads so every open Dexie handle is
 * replaced rather than left pointing at the previous store.
 */

import type { DataMode } from '../domain/types';

const KEY = 'moola:dataMode';

export const DB_NAME: Record<DataMode, string> = {
  personal: 'moola',
  demo: 'moola-demo',
};

/** Reads the stored mode, defaulting to `personal`. Safe where storage is blocked. */
export function readDataMode(): DataMode {
  try {
    return localStorage.getItem(KEY) === 'demo' ? 'demo' : 'personal';
  } catch {
    return 'personal';
  }
}

/**
 * The mode this page was loaded with. Fixed for the lifetime of the page so the
 * database handle and the UI can never disagree about which store is open.
 */
export const DATA_MODE: DataMode = readDataMode();

export const isDemo = (): boolean => DATA_MODE === 'demo';

/**
 * Switch mode and reload.
 *
 * Reloading is the feature, not laziness: it guarantees no component keeps a
 * live query against the store we just left. Returns without reloading when the
 * mode is already current, so a no-op click doesn't throw work away.
 */
export function setDataMode(mode: DataMode, reload: () => void = () => location.reload()): void {
  if (mode === DATA_MODE) return;
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    // Private browsing with storage denied: the switch can't persist, so don't
    // reload into a mode that won't survive. Caller shows the failure.
    throw new Error('This browser is blocking local storage, so the mode cannot be changed.');
  }
  reload();
}
