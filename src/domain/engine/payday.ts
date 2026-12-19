import { addDays, fmtDayMonth, monthKey, parts } from '../dates';
import { formatRandWhole, rands, sum } from '../money';
import { cycleStartingAt } from '../paycycle';
import type { Cents, ID, ISODate, PlanData, Transaction } from '../types';
import { accountById, accountsWithRole } from './common';
import { planTotals } from './budget';
import { pensInRange } from './projection';

export interface StepMatch {
  accountId: ID;
  amount: Cents;
  direction: 'in' | 'out';
  tolerance: Cents;
  /** Date window in which the transfer should show up in an import. */
  from: ISODate;
  to: ISODate;
}

export interface PaydayStep {
  key: string;
  title: string;
  detail: string;
  amount: Cents;
  fromAccountId?: ID;
  toAccountId?: ID;
  /** Every match must be found in imported transactions for the step to count as confirmed. */
  match: StepMatch[];
}

export interface PaydayRoutine {
  cycleStart: ISODate;
  income: Cents;
  steps: PaydayStep[];
  /** Money left in Capitec as a buffer after every step. */
  leftover: Cents;
}

export interface PaydayInput {
  plan: PlanData;
  cycleStart: ISODate;
  /** Current goal balances, overriding goal.saved (e.g. from pot accounts). */
  goalsSaved?: Record<ID, Cents>;
  /** Current card balance, overriding the plan's debt balance. */
  cardBalance?: Cents;
}

const short = (name: string) => name.replace(/^GoalSave\s+/i, '');

/**
 * The payday checklist (spec §5.3): keep fixed bills in the main account, fund spending,
 * the pots and the next pen, then the current priority goal, then the card.
 */
export function paydayRoutine({ plan, cycleStart, goalsSaved = {}, cardBalance }: PaydayInput): PaydayRoutine {
  const cycle = cycleStartingAt(cycleStart);
  const totals = planTotals(plan);
  const window = { from: addDays(cycleStart, -1), to: addDays(cycleStart, 5) };
  const main = accountsWithRole(plan, 'fixed_payments')[0];
  const spending = accountsWithRole(plan, 'spending')[0];
  const medPocket = accountsWithRole(plan, 'medication_pocket')[0];
  const mainId = main?.id ?? '';
  const isDecember = parts(cycleStart).m === 12;

  const events = plan.incomeEvents.filter(
    (e) => e.expected && monthKey(e.date) === monthKey(cycleStart) && e.accountId === mainId,
  );
  const toCard = sum(events.filter((e) => e.directedTo === 'card').map((e) => e.amount));
  const other = sum(events.filter((e) => e.directedTo !== 'card').map((e) => e.amount));
  const income = totals.income + other + toCard;
  const keepBack = isDecember ? plan.projection.decemberKeepBack : 0;
  const steps: PaydayStep[] = [];
  // Money directed to the card (the March bonus) is added at the card step, not the pool.
  let pool = totals.income + other - totals.fixed;

  // 1. Keep fixed bills in the main account.
  const family = plan.scheduled.find((s) => s.categoryId === 'family' && s.accountId === mainId);
  const salary = plan.budgetLines.find((l) => l.categoryIds.includes('salary'));
  steps.push({
    key: 'keep-fixed',
    title: `Keep ${formatRandWhole(totals.fixed)} in ${short(main?.name ?? 'Capitec').replace(/ Main$/, '')}`,
    detail: `Fixed debit orders.${family ? ` ${family.name}'s ${formatRandWhole(family.amount)} is scheduled for the ${ordinal(family.dayOfMonth ?? 24)}.` : ''}`,
    amount: totals.fixed,
    ...(main ? { toAccountId: main.id } : {}),
    match: salary
      ? [{ accountId: mainId, amount: salary.planned, direction: 'in', tolerance: rands(2_000), ...window }]
      : [],
  });

  // 2. Spending money.
  const variable = totals.variable - keepBack;
  pool -= totals.variable;
  if (spending) {
    steps.push({
      key: 'variable',
      title: `Move ${formatRandWhole(variable)} to ${spending.name.replace(/ Current$/, '')}`,
      detail: keepBack
        ? `Spending for December. ${formatRandWhole(keepBack)} stays back for January.`
        : 'Spending for the cycle.',
      amount: variable,
      fromAccountId: mainId,
      toAccountId: spending.id,
      match: [{ accountId: spending.id, amount: variable, direction: 'in', tolerance: rands(1), ...window }],
    });
  }

  // 3. Sinking-fund pots.
  const potLines = plan.budgetLines.filter((l) => l.block === 'sinking');
  pool -= totals.sinking;
  steps.push({
    key: 'pots',
    title: `Move ${formatRandWhole(totals.sinking)} to the pots`,
    detail: potLines.map((l) => `${l.name} ${formatRandWhole(l.planned)}`).join(' · '),
    amount: totals.sinking,
    fromAccountId: mainId,
    match: potLines
      .filter((l) => l.accountId)
      .map((l) => ({ accountId: l.accountId!, amount: l.planned, direction: 'in' as const, tolerance: rands(1), ...window })),
  });

  // 4. Pens due before the next payday.
  const pens = pensInRange(plan, cycle.start, cycle.end);
  const penTotal = sum(pens.map((p) => p.amount));
  pool -= penTotal;
  if (penTotal > 0 && medPocket) {
    const names = pens.map((p) => {
      const item = plan.scheduled.find((s) => s.kind === 'pen' && s.date === p.date);
      const dose = item?.name.match(/(\d+(?:\.\d+)?\s*mg)/)?.[1];
      return `${dose ? `the ${dose} pen` : 'the pen'} on ${fmtDayMonth(p.date)}`;
    });
    steps.push({
      key: 'prescription',
      title: `Move ${formatRandWhole(penTotal)} to the ${medPocket.name}`,
      detail: `For ${names.join(' and ')}.`,
      amount: penTotal,
      fromAccountId: mainId,
      toAccountId: medPocket.id,
      match: [{ accountId: medPocket.id, amount: penTotal, direction: 'in', tolerance: rands(1), ...window }],
    });
  }

  pool -= keepBack;

  // 5. Current priority goal(s) ranked before the card, keeping the card minimum.
  const cardGoal = plan.goals.find((g) => g.kind === 'debt');
  const cardPriority = cardGoal?.priority ?? Infinity;
  const owed = cardBalance ?? plan.debts[0]?.balance ?? plan.projection.cardStart;
  const minPayment = plan.projection.cardMinPayment;
  const goals = [...plan.goals].sort((a, b) => a.priority - b.priority);
  for (const g of goals) {
    if (g.kind !== 'save' || g.priority >= cardPriority) continue;
    const saved = goalsSaved[g.id] ?? g.saved;
    const need = g.target - saved;
    if (need <= 0) continue;
    const amount = Math.max(0, Math.min(need, owed > 0 ? pool - minPayment : pool));
    if (amount <= 0) continue;
    pool -= amount;
    const pot = accountById(plan, g.accountId);
    const full = saved + amount >= g.target;
    steps.push({
      key: `goal:${g.id}`,
      title: `Put ${formatRandWhole(amount)} in ${pot ? short(pot.name) : g.name}`,
      detail: full
        ? `${goalLabel(g.name)} ${goalLabel(g.name).endsWith('s') ? 'reach' : 'reaches'} ${formatRandWhole(g.target)}. Done after this.`
        : `${formatRandWhole(g.target - saved - amount)} still to go after this.`,
      amount,
      fromAccountId: mainId,
      ...(pot ? { toAccountId: pot.id } : {}),
      match: pot ? [{ accountId: pot.id, amount, direction: 'in', tolerance: rands(1), ...window }] : [],
    });
  }

  // 6. The card gets the rest (plus anything directed to it), or the next goal once it's at R0.
  const cardAccount = accountById(plan, cardGoal?.accountId) ?? accountsWithRole(plan, 'debt')[0];
  if (owed > 0 && cardAccount) {
    const amount = Math.min(owed, Math.max(minPayment, pool) + toCard);
    pool -= amount - toCard;
    const above = amount - minPayment;
    steps.push({
      key: 'card',
      title: `Pay ${formatRandWhole(amount)} to the card`,
      detail:
        above > 0
          ? `${formatRandWhole(above)} above the ${formatRandWhole(minPayment)} debit order.${toCard ? ` Includes the ${formatRandWhole(toCard)} bonus.` : ''}`
          : `The ${formatRandWhole(minPayment)} debit order.`,
      amount,
      fromAccountId: mainId,
      toAccountId: cardAccount.id,
      match: [{ accountId: cardAccount.id, amount, direction: 'in', tolerance: rands(5), ...window }],
    });
  } else {
    for (const g of goals) {
      if (g.kind !== 'save' || g.priority < cardPriority || pool <= 0) continue;
      if (g.startsFrom && cycleStart < g.startsFrom) continue;
      if (cycleStart > g.targetDate) continue;
      const need = g.target - (goalsSaved[g.id] ?? g.saved);
      const amount = Math.min(need, pool);
      if (amount <= 0) continue;
      pool -= amount;
      const pot = accountById(plan, g.accountId);
      steps.push({
        key: `goal:${g.id}`,
        title: `Put ${formatRandWhole(amount)} towards ${g.name}`,
        detail: 'The card is at R0, so the surplus goes to goals in order.',
        amount,
        fromAccountId: mainId,
        ...(pot ? { toAccountId: pot.id } : {}),
        match: pot ? [{ accountId: pot.id, amount, direction: 'in', tolerance: rands(1), ...window }] : [],
      });
      break;
    }
  }

  return { cycleStart, income, steps, leftover: Math.max(0, pool) };
}

/**
 * Which steps are confirmed by imported transactions. A step is confirmed when
 * every one of its matches is found; the value is the first matching tx id.
 */
export function confirmSteps(steps: PaydayStep[], transactions: Transaction[]): Record<string, ID | undefined> {
  const used = new Set<ID>();
  const out: Record<string, ID | undefined> = {};
  for (const step of steps) {
    if (!step.match.length) {
      out[step.key] = undefined;
      continue;
    }
    const found: ID[] = [];
    for (const m of step.match) {
      const tx = transactions.find(
        (t) =>
          !used.has(t.id) &&
          t.accountId === m.accountId &&
          t.date >= m.from &&
          t.date <= m.to &&
          (m.direction === 'in' ? t.amount > 0 : t.amount < 0) &&
          Math.abs(Math.abs(t.amount) - m.amount) <= m.tolerance,
      );
      if (!tx) break;
      found.push(tx.id);
    }
    if (found.length === step.match.length) {
      found.forEach((id) => used.add(id));
      out[step.key] = found[0];
    } else {
      out[step.key] = undefined;
    }
  }
  return out;
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

/** "Ceremonies 2026" → "Ceremonies". */
const goalLabel = (name: string) => name.replace(/\s\d{4}$/, '');
