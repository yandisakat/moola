import type { Cents, Goal, PlanData } from './types';

/** Live balance for a goal: its pot account when it has one, else what's recorded on the goal. */
export function goalSaved(plan: Pick<PlanData, 'accounts'>, g: Goal): Cents {
  const acc = plan.accounts.find((a) => a.id === g.accountId);
  if (acc?.balance != null && acc.type === 'savings_pot') return acc.balance;
  return g.saved;
}
