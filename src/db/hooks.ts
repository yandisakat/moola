import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { today as todayOf } from '../domain/dates';
import type { ISODate, PlanData, Settings, Transaction } from '../domain/types';
import { db } from './db';
import { DEFAULT_SETTINGS, loadPlan } from './repo';

/** Live plan from the database. `undefined` while loading. */
export function usePlan(): PlanData | undefined {
  return useLiveQuery(() => loadPlan(), []);
}

export function useSettings(): Settings | undefined {
  return useLiveQuery(async () => (await db.settings.get('settings')) ?? DEFAULT_SETTINGS, []);
}

/** Transactions, optionally within [from, to], newest first. */
export function useTransactions(from?: ISODate, to?: ISODate): Transaction[] | undefined {
  return useLiveQuery(async () => {
    const coll =
      from && to ? db.transactions.where('date').between(from, to, true, true) : db.transactions.toCollection();
    const rows = await coll.toArray();
    return rows.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  }, [from, to]);
}

/**
 * Today's date. Re-renders at midnight and when the app returns to the
 * foreground (a home-screen app can stay "open" for days on iOS).
 */
export function useToday(): ISODate {
  const [t, setT] = useState(() => todayOf());
  useEffect(() => {
    const tick = () => setT(todayOf());
    const now = new Date();
    const msToMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime() + 1000;
    const timer = setTimeout(tick, msToMidnight);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [t]);
  return t;
}
