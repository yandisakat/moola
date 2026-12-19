import { addDays, addMonths, iso, maxDate, parts } from '../dates';
import { sum } from '../money';
import { cycleFor, cycleProgress, type PayCycle } from '../paycycle';
import { allOccurrences, type Occurrence } from '../schedule';
import type { Cents, ID, ISODate, PlanData, Transaction } from '../types';
import { accountsWithRole, currentBalance, findPayment } from './common';

export interface LeftToSpendInput {
  today: ISODate;
  plan: PlanData;
  transactions: Transaction[];
  /** BNPL instalments still to come, wherever they're tracked. */
  bnplDue?: { date: ISODate; amount: Cents }[];
  paydayDay?: number;
}

export interface LeftToSpend {
  amount: Cents;
  perWeek: Cents;
  perDay: Cents;
  /** Next payday. */
  until: ISODate;
  daysLeft: number;
  cycle: PayCycle;
  breakdown: { balances: Cents; expectedIncome: Cents; scheduledDue: Cents; bnpl: Cents; holds: Cents };
}

/**
 * Safe to spend until payday (spec §5.2):
 * balance(spending accounts) + expected income before payday − scheduled items
 * due before payday (not yet paid) − BNPL instalments − holds.
 */
export function leftToSpend({ today, plan, transactions, bnplDue = [], paydayDay = 25 }: LeftToSpendInput): LeftToSpend {
  const cycle = cycleFor(today, paydayDay);
  const lastDay = addDays(cycle.nextPayday, -1);
  const spending = accountsWithRole(plan, 'spending');
  const ids = new Set(spending.map((a) => a.id));

  const balances = sum(spending.map((a) => currentBalance(a, transactions)));
  const holds = sum(spending.map((a) => a.minBalanceHold));
  const expectedIncome = sum(
    plan.incomeEvents
      .filter((e) => e.expected && e.accountId && ids.has(e.accountId) && e.date > today && e.date < cycle.nextPayday)
      .map((e) => e.amount),
  );
  const scheduledDue = sum(
    allOccurrences(
      plan.scheduled.filter((s) => ids.has(s.accountId)),
      today,
      lastDay,
    )
      .filter((o) => !findPayment(o, transactions))
      .map((o) => o.item.amount),
  );
  const bnpl = sum(bnplDue.filter((b) => b.date >= today && b.date < cycle.nextPayday).map((b) => b.amount));

  const amount = balances + expectedIncome - scheduledDue - bnpl - holds;
  const { daysLeft } = cycleProgress(today, cycle);
  const days = Math.max(1, daysLeft);
  return {
    amount,
    perWeek: Math.round((amount * 7) / days),
    perDay: Math.round(amount / days),
    until: cycle.nextPayday,
    daysLeft,
    cycle,
    breakdown: { balances, expectedIncome, scheduledDue, bnpl, holds },
  };
}

export interface BounceRisk {
  key: string;
  /**
   * 'before_payday': items due before the next payday that the current balance
   * can't cover. 'after_payday': the debit orders on the 1st–3rd after payday,
   * which go off before you'd normally top up; `keep` is what to leave on payday.
   */
  kind: 'before_payday' | 'after_payday';
  accountId: ID;
  from: ISODate;
  to: ISODate;
  due: Cents;
  hold: Cents;
  /** due + hold: the amount to keep in the account. */
  keep: Cents;
  /** Current balance plus expected income into the account before `to`. */
  available: Cents;
  shortfall: Cents;
  items: Occurrence[];
}

export interface BounceInput {
  today: ISODate;
  plan: PlanData;
  transactions: Transaction[];
  paydayDay?: number;
}

/** Spec §5.2 bounce risk for every fixed-payments account. */
export function bounceRisks({ today, plan, transactions, paydayDay = 25 }: BounceInput): BounceRisk[] {
  const cycle = cycleFor(today, paydayDay);
  const out: BounceRisk[] = [];
  for (const account of accountsWithRole(plan, 'fixed_payments')) {
    const items = plan.scheduled.filter((s) => s.accountId === account.id && s.kind !== 'pen');
    const balance = currentBalance(account, transactions);
    const hold = account.minBalanceHold;
    const incomeBefore = (date: ISODate) =>
      sum(
        plan.incomeEvents
          .filter((e) => e.expected && e.accountId === account.id && e.date > today && e.date <= date)
          .map((e) => e.amount),
      );

    // 1) Before payday: anything still to come this cycle.
    const before = allOccurrences(items, today, addDays(cycle.nextPayday, -1)).filter(
      (o) => !findPayment(o, transactions),
    );
    if (before.length) {
      const due = sum(before.map((o) => o.item.amount));
      const to = before[before.length - 1]!.date;
      const available = balance + incomeBefore(to);
      const shortfall = Math.max(0, due + hold - available);
      if (shortfall > 0) {
        out.push({
          key: `bounce:${account.id}:${today}:${to}`,
          kind: 'before_payday',
          accountId: account.id,
          from: before[0]!.date,
          to,
          due,
          hold,
          keep: due + hold,
          available,
          shortfall,
          items: before,
        });
      }
    }

    // 2) The 1st–3rd cluster right after payday.
    const { y, m } = parts(addMonths(cycle.nextPayday, 1));
    const first = maxDate(iso(y, m, 1), cycle.nextPayday);
    const cluster = allOccurrences(items, first, iso(y, m, 3)).filter((o) => !findPayment(o, transactions));
    if (cluster.length) {
      const due = sum(cluster.map((o) => o.item.amount));
      const to = cluster[cluster.length - 1]!.date;
      const available = balance;
      out.push({
        key: `keep:${account.id}:${iso(y, m, 1)}`,
        kind: 'after_payday',
        accountId: account.id,
        from: cluster[0]!.date,
        to,
        due,
        hold,
        keep: due + hold,
        available,
        shortfall: Math.max(0, due + hold - available),
        items: cluster,
      });
    }
  }
  return out;
}

export interface UpcomingBill {
  occurrence: Occurrence;
  date: ISODate;
  amount: Cents;
  /** Key of the bounce-risk group this bill belongs to, if any. */
  riskKey?: string;
}

/** The next `limit` unpaid scheduled items from today (for the home screen). */
export function upcomingBills({
  today,
  plan,
  transactions,
  limit = 3,
  horizonDays = 45,
  paydayDay = 25,
}: BounceInput & { limit?: number; horizonDays?: number }): UpcomingBill[] {
  const risks = bounceRisks({ today, plan, transactions, paydayDay });
  const riskOf = (o: Occurrence) =>
    risks.find((r) => r.items.some((i) => i.item.id === o.item.id && i.date === o.date))?.key;
  return allOccurrences(plan.scheduled, today, addDays(today, horizonDays))
    .filter((o) => !findPayment(o, transactions))
    .slice(0, limit)
    .map((o) => {
      const riskKey = riskOf(o);
      return { occurrence: o, date: o.date, amount: o.item.amount, ...(riskKey ? { riskKey } : {}) };
    });
}
