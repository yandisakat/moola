import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { db } from '../db/db';
import { usePlan, useSettings, useToday, useTransactions } from '../db/hooks';
import { computeAlerts, leftToSpend, project, type Alert, type LeftToSpend, type Projection } from '../domain/engine';
import { cycleFor, cycleProgress, type CycleProgress, type PayCycle } from '../domain/paycycle';
import type { AlertState, ISODate, PlanData, Settings, Transaction } from '../domain/types';

export interface Model {
  today: ISODate;
  plan: PlanData;
  settings: Settings;
  transactions: Transaction[];
  alertStates: AlertState[];
  cycle: PayCycle;
  progress: CycleProgress;
  left: LeftToSpend;
  alerts: Alert[];
  projection: Projection;
}

/**
 * The shared, memoised view of the plan used by most screens. Everything is
 * derived from the local database and today's date; nothing is cached.
 */
export function useModel(): Model | undefined {
  const today = useToday();
  const plan = usePlan();
  const settings = useSettings();
  const transactions = useTransactions();
  const alertStates = useLiveQuery(() => db.alertStates.toArray(), []);

  return useMemo(() => {
    if (!plan || !settings || !transactions || !alertStates) return undefined;
    const paydayDay = settings.paydayDay;
    const cycle = cycleFor(today, paydayDay);
    return {
      today,
      plan,
      settings,
      transactions,
      alertStates,
      cycle,
      progress: cycleProgress(today, cycle),
      left: leftToSpend({ today, plan, transactions, paydayDay }),
      alerts: computeAlerts({ plan, transactions, today, states: alertStates, paydayDay }),
      projection: project(plan),
    };
  }, [today, plan, settings, transactions, alertStates]);
}
