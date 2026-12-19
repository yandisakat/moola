import { addDays, diffDays, fmtMonthYear, monthKey, parts } from '../dates';
import { formatRandWhole, sum } from '../money';
import { cycleForMonth, cycleFor, nextCycle, type PayCycle } from '../paycycle';
import type { Cents, Goal, GoalStatus, ID, ISODate, PlanData } from '../types';
import { planTotals } from './budget';

/** What-if inputs applied on top of the base plan (spec §5.5). All money is cents. */
export interface Scenario {
  /** Net monthly raise from the December 2026 payday. */
  raiseFromDec?: Cents;
  /** Net monthly raise from the March 2027 payday (adds to December's). */
  raiseFromMar?: Cents;
  /** Medication covered by medical aid from this date: pens on or after it cost nothing. */
  medicationCoveredFrom?: ISODate | null;
  ceremoniesTotal?: Cents;
  trainer?: Cents;
  variable?: Cents;
  /** One-off money in (+) or out (−), applied in the cycle containing the date. */
  extraIncome?: { date: ISODate; amount: Cents }[];
  cardRate?: number;
}

export interface MonthRow {
  /** First of the calendar month the cycle opens in. */
  month: ISODate;
  cycle: PayCycle;
  income: Cents;
  fixed: Cents;
  variable: Cents;
  sinking: Cents;
  pens: Cents;
  keptBack: Cents;
  /** Allowances, extra income and the like (not directed to the card). */
  otherIncome: Cents;
  /** Money directed to the card (bonus, raise share). */
  directedToCard: Cents;
  /** Money available for priority goals and the card. */
  pool: Cents;
  cardInterest: Cents;
  cardPayment: Cents;
  /** Card balance after this cycle's payment. */
  cardBalance: Cents;
  goalContrib: Record<ID, Cents>;
  /** Goal balances after this cycle's contributions. */
  goalBalances: Record<ID, Cents>;
  /** Money left after every goal is full. */
  unallocated: Cents;
}

export interface GoalProjection {
  goalId: ID;
  /** Projected balance at the target date (for debt: amount paid off). */
  projected: Cents;
  target: Cents;
  ratio: number;
  status: GoalStatus;
  gap: Cents;
  /** Payday on which the goal is first full (or the card reaches R0). */
  reachDate?: ISODate;
}

export interface Projection {
  months: MonthRow[];
  /** Payday of the cycle in which the card reaches R0. */
  cardClear: ISODate | null;
  /**
   * Interpolated clear date inside that cycle (share of the cycle's card money
   * actually needed). Used to measure small shifts, e.g. "moves it by 5 days".
   */
  cardClearExact: ISODate | null;
  /** Money flowing to goals from the April 2027 cycle to the December 2027 cycle. */
  goalMoney2027: Cents;
  goals: Record<ID, GoalProjection>;
}

/** Spec §5.6 status bands. */
export function goalStatus(ratio: number): GoalStatus {
  if (ratio >= 1) return 'on_track';
  if (ratio >= 0.85) return 'slightly_behind';
  if (ratio >= 0.6) return 'behind';
  return 'not_affordable';
}

/** Medication pens due in [from, to]: the listed pens, then the ongoing price every N days. */
export function pensInRange(
  plan: Pick<PlanData, 'projection'>,
  from: ISODate,
  to: ISODate,
  coveredFrom?: ISODate | null,
): { date: ISODate; amount: Cents }[] {
  const { pens, penOngoing } = plan.projection;
  const out = pens.filter((p) => p.date >= from && p.date <= to);
  const last = pens.reduce<ISODate | null>((acc, p) => (!acc || p.date > acc ? p.date : acc), null);
  if (penOngoing && last && penOngoing.everyDays > 0) {
    let d = addDays(last, penOngoing.everyDays);
    if (d < from) d = addDays(d, Math.ceil(diffDays(d, from) / penOngoing.everyDays) * penOngoing.everyDays);
    for (; d <= to && (!penOngoing.until || d <= penOngoing.until); d = addDays(d, penOngoing.everyDays)) {
      out.push({ date: d, amount: penOngoing.amount });
    }
  }
  return out.filter((p) => !coveredFrom || p.date < coveredFrom).sort((a, b) => a.date.localeCompare(b.date));
}

const isCeremoniesGoal = (g: Goal) => !!g.altTargets?.length;
const cardGoal = (plan: PlanData) => plan.goals.find((g) => g.kind === 'debt');
const firstOfMonth = (d: ISODate) => `${monthKey(d)}-01`;

/** Goals in the order money flows to them, with the scenario's ceremonies total applied. */
function scenarioGoals(plan: PlanData, scenario: Scenario): Goal[] {
  return [...plan.goals]
    .map((g) =>
      isCeremoniesGoal(g) && scenario.ceremoniesTotal != null ? { ...g, target: scenario.ceremoniesTotal } : g,
    )
    .sort((a, b) => a.priority - b.priority);
}

/**
 * Monthly projection per pay cycle (spec §5.4).
 *
 * For each cycle:
 *   pool = income − fixed − variable − sinking − pens due in the cycle
 *          − December keep-back + other income (allowance, extra income)
 *   1. Goals ranked before the card (ceremonies) take money until full, but the
 *      card always keeps at least its minimum payment.
 *   2. The card gets the rest plus anything directed to it (March bonus, raise share):
 *      card[m+1] = card[m] × (1 + rate) − payment.
 *   3. Once the card is at R0, the surplus fills goals in priority order, each only
 *      between its startsFrom and targetDate. Contribution goals (RA) sit in the fixed block.
 *
 * Income events are attributed to the cycle that opens in the event's calendar
 * month (the December allowance arrives around the early December payday), and
 * events paid into spending accounts are left to "left to spend", not the plan.
 */
export function project(plan: PlanData, scenario: Scenario = {}): Projection {
  const base = planTotals(plan);
  const trainerLine = plan.budgetLines.find((l) => l.categoryIds.includes('personal-trainer'));
  const fixed = base.fixed - (scenario.trainer != null && trainerLine ? trainerLine.planned - scenario.trainer : 0);
  const variable = scenario.variable ?? base.variable;
  const sinking = base.sinking;
  const rate = scenario.cardRate ?? plan.projection.cardRate;
  const minPayment = plan.projection.cardMinPayment;
  const spendingIds = new Set(plan.accounts.filter((a) => a.role === 'spending').map((a) => a.id));
  const goals = scenarioGoals(plan, scenario);
  const card = cardGoal(plan);
  const cardPriority = card?.priority ?? Number.POSITIVE_INFINITY;
  const saveGoals = goals.filter((g) => g.kind !== 'debt' && g.kind !== 'contribution');
  const beforeCard = saveGoals.filter((g) => g.priority < cardPriority);
  const afterCard = saveGoals.filter((g) => g.priority >= cardPriority);
  const raise = plan.rules.raise;

  const balances: Record<ID, Cents> = Object.fromEntries(saveGoals.map((g) => [g.id, g.saved]));
  const reach: Record<ID, ISODate> = {};
  let cardBalance = plan.projection.cardStart;
  let cardClear: ISODate | null = cardBalance <= 0 ? plan.projection.startMonth : null;
  let cardClearExact: ISODate | null = cardClear;
  const months: MonthRow[] = [];

  const { y: sy, m: sm } = parts(plan.projection.startMonth);
  let cycle = cycleForMonth(sy, sm);
  const startCycle = cycle;
  const extra = scenario.extraIncome ?? [];

  while (cycle.start <= addDays(plan.projection.endMonth, 40) && firstOfMonth(cycle.start) <= plan.projection.endMonth) {
    const month = firstOfMonth(cycle.start);
    const isDecember = parts(cycle.start).m === 12;

    // Raises: net monthly amounts; only the card share stays in the plan.
    const raiseNet =
      (scenario.raiseFromDec && month >= '2026-12-01' ? scenario.raiseFromDec : 0) +
      (scenario.raiseFromMar && month >= '2027-03-01' ? scenario.raiseFromMar : 0);
    const raiseToPlan = Math.round(raiseNet * raise.cardShare);

    const events = plan.incomeEvents.filter(
      (e) => e.expected && monthKey(e.date) === monthKey(cycle.start) && !(e.accountId && spendingIds.has(e.accountId)),
    );
    const directedEvents = sum(events.filter((e) => e.directedTo === 'card').map((e) => e.amount));
    const otherEvents = sum(events.filter((e) => e.directedTo !== 'card').map((e) => e.amount));
    const extraHere = sum(
      extra
        .filter((x) => (x.date >= cycle.start && x.date <= cycle.end) || (cycle === startCycle && x.date < cycle.start))
        .map((x) => x.amount),
    );
    const pens = sum(pensInRange(plan, cycle.start, cycle.end, scenario.medicationCoveredFrom).map((p) => p.amount));
    const keptBack = isDecember ? plan.projection.decemberKeepBack : 0;
    const otherIncome = otherEvents + extraHere;
    const income = base.income + raiseNet;

    let pool = base.income - fixed - variable - sinking - pens - keptBack + otherIncome;
    let directedToCard = directedEvents;
    // While the card is open the raise share goes to it; after that, to goals.
    if (cardBalance > 0) directedToCard += raiseToPlan;
    else pool += raiseToPlan;

    const contrib: Record<ID, Cents> = {};
    const give = (g: Goal, amount: Cents) => {
      if (amount <= 0) return;
      contrib[g.id] = (contrib[g.id] ?? 0) + amount;
      balances[g.id] = (balances[g.id] ?? 0) + amount;
      if (!reach[g.id] && balances[g.id]! >= g.target) reach[g.id] = cycle.start;
    };

    // 1. Goals ranked before the card fill first (ceremonies until full), keeping the card minimum.
    for (const g of beforeCard) {
      if (g.startsFrom && cycle.start < g.startsFrom) continue;
      const need = g.target - (balances[g.id] ?? 0);
      const spare = cardBalance > 0 ? pool - minPayment : pool;
      const amount = Math.max(0, Math.min(need, spare));
      give(g, amount);
      pool -= amount;
    }

    // 2. The card.
    let cardInterest = 0;
    let cardPayment = 0;
    if (cardBalance > 0) {
      cardInterest = Math.round(cardBalance * rate);
      const owed = cardBalance + cardInterest;
      const capacity = Math.max(minPayment, pool) + directedToCard;
      cardPayment = Math.min(owed, capacity);
      cardBalance = owed - cardPayment;
      const leftover = capacity - cardPayment;
      if (cardBalance <= 0) {
        cardBalance = 0;
        cardClear = cycle.start;
        cardClearExact = addDays(cycle.start, Math.round((owed / capacity) * cycle.length));
        if (card && !reach[card.id]) reach[card.id] = cycle.start;
      }
      pool = leftover;
    } else {
      pool += directedToCard;
      directedToCard = 0;
    }

    // 3. Surplus to goals by priority.
    if (cardBalance <= 0) {
      for (const g of afterCard) {
        if (pool <= 0) break;
        if (g.startsFrom && cycle.start < g.startsFrom) continue;
        if (cycle.start > g.targetDate) continue;
        const need = g.target - (balances[g.id] ?? 0);
        const amount = Math.max(0, Math.min(need, pool));
        give(g, amount);
        pool -= amount;
      }
    }

    months.push({
      month,
      cycle,
      income,
      fixed,
      variable,
      sinking,
      pens,
      keptBack,
      otherIncome,
      directedToCard,
      pool: base.income - fixed - variable - sinking - pens - keptBack + otherIncome,
      cardInterest,
      cardPayment,
      cardBalance,
      goalContrib: contrib,
      goalBalances: { ...balances },
      unallocated: Math.max(0, cardBalance <= 0 ? pool : 0),
    });
    cycle = nextCycle(cycle);
  }

  const goalMoney2027 = sum(
    months
      .filter((r) => r.month >= '2027-04-01' && r.month <= '2027-12-01')
      .map((r) => sum(afterCard.map((g) => r.goalContrib[g.id] ?? 0))),
  );

  const goalsOut: Record<ID, GoalProjection> = {};
  for (const g of goals) {
    // The last cycle that opens on or before the target date.
    const atTarget = [...months].reverse().find((r) => r.cycle.start <= g.targetDate);
    let projected: Cents;
    let target = g.target;
    if (g.kind === 'debt') {
      target = plan.projection.cardStart;
      projected = target - (atTarget ? atTarget.cardBalance : target);
    } else if (g.kind === 'contribution') {
      projected = g.target;
    } else {
      projected = atTarget ? (atTarget.goalBalances[g.id] ?? g.saved) : g.saved;
    }
    const ratio = target > 0 ? projected / target : 1;
    goalsOut[g.id] = {
      goalId: g.id,
      projected,
      target,
      ratio,
      status: goalStatus(ratio),
      gap: Math.max(0, target - projected),
      ...(reach[g.id] ? { reachDate: reach[g.id] } : {}),
    };
  }

  return { months, cardClear, cardClearExact, goalMoney2027, goals: goalsOut };
}

export interface CompareCell {
  text: string;
  value: number | null;
  status?: GoalStatus;
}

export interface CompareRow {
  key: string;
  label: string;
  base: CompareCell;
  scenario: CompareCell;
  /** Which side is better for the user, when they differ. */
  better: 'base' | 'scenario' | null;
}

const STATUS_TEXT: Record<GoalStatus, string> = {
  on_track: 'on track',
  slightly_behind: 'slightly behind',
  behind: 'behind',
  not_affordable: 'not affordable',
};

/** Rows for the Plan screen's base-vs-scenario table. */
export function compareScenario(plan: PlanData, scenario: Scenario): CompareRow[] {
  const a = project(plan);
  const b = project(plan, scenario);
  const rows: CompareRow[] = [];

  const clearCell = (p: Projection): CompareCell => ({
    text: p.cardClear ? fmtMonthYear(p.cardClear, true) : 'Not by Dec 2029',
    value: p.cardClear ? Date.parse(p.cardClear) : null,
  });
  const ca = clearCell(a);
  const cb = clearCell(b);
  rows.push({
    key: 'card',
    label: 'Card clears',
    base: ca,
    scenario: cb,
    better: betterOf(ca.value, cb.value, 'lower'),
  });
  rows.push({
    key: 'money2027',
    label: '2027 goal money (Apr–Dec)',
    base: { text: formatRandWhole(round100(a.goalMoney2027)), value: a.goalMoney2027 },
    scenario: { text: formatRandWhole(round100(b.goalMoney2027)), value: b.goalMoney2027 },
    better: betterOf(a.goalMoney2027, b.goalMoney2027, 'higher', 10_000),
  });
  for (const g of scenarioGoals(plan, scenario)) {
    if (g.kind === 'debt' || g.kind === 'contribution') continue;
    const ga = a.goals[g.id]!;
    const gb = b.goals[g.id]!;
    const cell = (p: GoalProjection): CompareCell => ({
      text: `${formatRandWhole(round100(p.projected))}${p.status === 'on_track' ? '' : ` · ${STATUS_TEXT[p.status]}`}`,
      value: p.projected,
      status: p.status,
    });
    rows.push({
      key: `goal:${g.id}`,
      label: `${g.name} at ${fmtMonthYear(g.targetDate)}`,
      base: cell(ga),
      scenario: cell(gb),
      better: betterOf(ga.ratio, gb.ratio, 'higher', 0.005),
    });
  }
  return rows;
}

const round100 = (c: Cents) => Math.round(c / 10_000) * 10_000;

function betterOf(
  a: number | null,
  b: number | null,
  want: 'higher' | 'lower',
  epsilon = 0,
): 'base' | 'scenario' | null {
  if (a === b) return null;
  if (a == null) return 'scenario';
  if (b == null) return 'base';
  if (Math.abs(a - b) <= epsilon) return null;
  return (want === 'higher' ? b > a : b < a) ? 'scenario' : 'base';
}

/** The projection row for the cycle containing `date`, if projected. */
export function rowFor(p: Projection, date: ISODate): MonthRow | undefined {
  const c = cycleFor(date);
  return p.months.find((r) => r.cycle.start === c.start);
}
