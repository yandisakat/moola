import { CATEGORY_BY_ID } from '../categories';
import { addDays, addMonths, diffDays, fmtDayMonth, fmtRange, monthKey, monthName, parts, startOfMonth } from '../dates';
import { formatRand, formatRandWhole, sum } from '../money';
import { cycleFor } from '../paycycle';
import type { AlertState, BudgetLine, Cents, ID, ISODate, PlanData, ScheduledItem, Transaction } from '../types';
import { cycleActuals, planTotals } from './budget';
import { accountById, ceil100, escapeRegex, FAILED_RE, matchesItem, normaliseMerchant, titleCase } from './common';
import { bounceRisks } from './leftToSpend';

export type AlertAction =
  | { type: 'snooze'; until: ISODate }
  | { type: 'dismiss' }
  | { type: 'flag_tx'; txId: ID; flag: string }
  | { type: 'set_budget'; lineId: ID; planned: Cents }
  | { type: 'add_scheduled'; item: ScheduledItem }
  | { type: 'navigate'; to: string }
  | { type: 'pause_category'; categoryIds: ID[]; until: ISODate };

export type AlertKind =
  | 'pace'
  | 'bnpl'
  | 'pot_withdrawal'
  | 'bounce_risk'
  | 'debit_changed'
  | 'new_recurring'
  | 'cancelled_still_charging'
  | 'shopping_rule'
  | 'card_used'
  | 'airtime'
  | 'fees';

export interface Alert {
  /** Stable key, used for snooze/dismiss state. */
  key: string;
  kind: AlertKind;
  /** Lucide icon name. */
  icon: string;
  /** What happened, with numbers. */
  what: string;
  /** Why it matters. */
  why: string;
  /** Rand impact, used for ranking. */
  impact: Cents;
  date?: ISODate;
  txIds?: ID[];
  actions: { label: string; action: AlertAction }[];
}

export interface AlertInput {
  plan: PlanData;
  transactions: Transaction[];
  today: ISODate;
  states?: AlertState[];
  paydayDay?: number;
}

const R = (c: Cents) => formatRandWhole(c);
const Rc = (c: Cents) => formatRand(c, { cents: 'auto' });
const potName = (name: string) => name.replace(/^GoalSave\s+/i, '');
const hasFlag = (tx: Transaction, ...flags: string[]) => flags.some((f) => tx.flags?.includes(f));

function timeLeft(days: number): string {
  if (days >= 14) return `${Math.round(days / 7)} weeks`;
  if (days >= 7) return '1 week';
  if (days === 1) return '1 day';
  return `${days} days`;
}

/** Instalments per BNPL provider (the purchase counts as the first). */
function bnplInstalments(desc: string): number {
  if (/PAYFLEX/i.test(desc)) return 4;
  if (/HAPPY ?PAY/i.test(desc)) return 2;
  return 3;
}

const SHOPPING_EXCLUDE = new Set(['groceries', 'fuel', 'electricity', 'airtime', 'bank-fees', 'bnpl']);

/**
 * Course-correction alerts (spec §5.7), ranked by rand impact. Each one says
 * what happened, why it matters and offers a next step. No blame, no
 * exclamation marks.
 */
export function computeAlerts({ plan, transactions, today, states = [], paydayDay = 25 }: AlertInput): Alert[] {
  const cycle = cycleFor(today, paydayDay);
  const lastDay = addDays(cycle.nextPayday, -1);
  const daysLeft = Math.max(0, diffDays(today, cycle.nextPayday));
  const inCycle = transactions.filter((t) => t.date >= cycle.start && t.date <= today);
  const recent = transactions.filter((t) => t.date >= addDays(today, -40) && t.date <= today);
  const alerts: Alert[] = [];
  // Rough rands-to-days conversion for "the card clears N days later": the card
  // receives the plan's available money each month once ceremonies are full.
  const perDay = Math.max(1, planTotals(plan).available / 30.4);
  const cardDays = (c: Cents) => Math.max(1, Math.round(c / perDay));
  const cardOpen = plan.projection.cardStart > 0;

  // 1. Category pace > 130% of time elapsed (variable lines).
  const actuals = cycleActuals(plan, inCycle, cycle.start, lastDay, today);
  for (const la of actuals.blocks.find((b) => b.block === 'variable')?.lines ?? []) {
    const { line, actual, timeRatio } = la;
    if (actual <= 0 || line.planned <= 0 || actual / line.planned <= timeRatio * 1.3) continue;
    const projectedOver = Math.max(0, Math.round(actual / Math.max(timeRatio, 0.05)) - line.planned);
    const move = Math.min(ceil100(Math.max(0, actual - line.planned * timeRatio)), ceil100(line.planned));
    alerts.push({
      key: `pace:${line.id}:${cycle.start}`,
      kind: 'pace',
      icon: line.categoryIds.includes('restaurants') ? 'utensils' : (CATEGORY_BY_ID.get(line.categoryIds[0] ?? '')?.icon ?? 'gauge'),
      what: `${line.name} is ${R(actual)} with ${timeLeft(daysLeft)} left. Budget ${R(line.planned)}.`,
      why: cardOpen
        ? `At this pace the card clears about ${cardDays(projectedOver)} days later.`
        : `At this pace it ends the cycle about ${R(projectedOver)} over.`,
      impact: projectedOver,
      actions: [
        { label: `Pause ${line.name.toLowerCase()} until payday`, action: { type: 'pause_category', categoryIds: line.categoryIds, until: lastDay } },
        { label: `Move ${R(move)} from the buffer`, action: { type: 'set_budget', lineId: line.id, planned: line.planned + move } },
      ],
    });
  }

  // 2. BNPL purchases.
  for (const tx of recent) {
    if (tx.categoryId !== 'bnpl' || tx.amount >= 0 || hasFlag(tx, 'repayment_expected', 'instalments_added')) continue;
    const name = tx.merchant ?? (titleCase(normaliseMerchant(tx)) || 'BNPL');
    const left = bnplInstalments(tx.descriptionRaw) - 1;
    const each = -tx.amount;
    const { d } = parts(tx.date);
    alerts.push({
      key: `bnpl:${tx.id}`,
      kind: 'bnpl',
      icon: 'receipt-text',
      what: `${name} ${Rc(each)} on ${fmtDayMonth(tx.date)}. The plan says no BNPL.`,
      why: `${left === 1 ? 'One more instalment' : `${spell(left)} more instalments`} of ${Rc(each)} would follow.`,
      impact: each * left,
      date: tx.date,
      txIds: [tx.id],
      actions: [
        { label: "It's someone else's (expect repayment)", action: { type: 'flag_tx', txId: tx.id, flag: 'repayment_expected' } },
        {
          label: 'Add the remaining instalments',
          action: {
            type: 'add_scheduled',
            item: {
              id: `s-bnpl-${tx.id}`,
              name: `${name} instalment`,
              amount: each,
              accountId: tx.accountId,
              dayOfMonth: d,
              recurrence: 'monthly',
              matcher: escapeRegex(normaliseMerchant(tx).split(' ')[0] ?? name),
              tolerance: 100,
              activeFrom: addDays(tx.date, 1),
              activeTo: addMonths(tx.date, left),
              categoryId: 'bnpl',
              icon: 'receipt-text',
            },
          },
        },
      ],
    });
  }

  // 3. Pot withdrawals back to spending.
  const potRoles = new Set(['sinking_fund', 'ceremonies', 'goal', 'savings_pot']);
  const byPot = new Map<ID, Transaction[]>();
  for (const tx of inCycle) {
    const acc = accountById(plan, tx.accountId);
    if (!acc || tx.amount >= 0 || !tx.isTransfer) continue;
    if (!(potRoles.has(acc.role) || (acc.type === 'savings_pot' && acc.role !== 'medication_pocket'))) continue;
    const pair = tx.transferPairId ? transactions.find((t) => t.id === tx.transferPairId) : undefined;
    const to = accountById(plan, pair?.accountId);
    if (to && (to.type === 'savings_pot' || to.role === 'debt')) continue; // pot-to-pot or card payment
    byPot.set(acc.id, [...(byPot.get(acc.id) ?? []), tx]);
  }
  for (const [accId, txs] of byPot) {
    const acc = accountById(plan, accId)!;
    const total = -sum(txs.map((t) => t.amount));
    const dates = txs.map((t) => t.date).sort();
    const first = dates[0]!;
    const last = dates[dates.length - 1]!;
    const goal = plan.goals.find((g) => g.accountId === accId);
    alerts.push({
      key: `pot:${accId}:${cycle.start}:${last}`,
      kind: 'pot_withdrawal',
      icon: 'piggy-bank',
      what: `${R(total)} left ${potName(acc.name)} on ${first === last ? fmtDayMonth(first) : dayRange(first, last)}.`,
      why: goal ? `That money was set aside for ${goal.name}.` : 'That money was set aside in a pot.',
      impact: total,
      date: last,
      txIds: txs.map((t) => t.id),
      actions: [
        { label: 'Schedule a top-up from next payday', action: { type: 'navigate', to: '/payday' } },
        { label: 'It was planned', action: { type: 'dismiss' } },
      ],
    });
  }

  // 4. Bounce risk.
  for (const r of bounceRisks({ today, plan, transactions, paydayDay })) {
    if (r.shortfall <= 0) continue;
    const acc = accountById(plan, r.accountId);
    const bank = acc?.name.replace(/ Main$/, '') ?? 'The account';
    alerts.push({
      key: r.key,
      kind: 'bounce_risk',
      icon: 'circle-alert',
      what: `${bank} has ${R(r.available)}; ${R(r.due)} is due ${r.from === r.to ? `on ${fmtDayMonth(r.from)}` : dayRange(r.from, r.to)}.`,
      why:
        r.kind === 'after_payday'
          ? `Leave ${R(r.keep)} in ${bank} on payday so nothing bounces. Each failed debit order costs a fee.`
          : `Move ${R(r.shortfall)} in before ${fmtDayMonth(r.from)} so nothing bounces.`,
      impact: r.shortfall,
      date: r.from,
      actions: [
        r.kind === 'after_payday'
          ? { label: 'See the payday amounts', action: { type: 'navigate', to: '/payday' } }
          : { label: 'See the bills', action: { type: 'navigate', to: '/bills' } },
        { label: 'Remind me tomorrow', action: { type: 'snooze', until: addDays(today, 1) } },
      ],
    });
  }

  // 5. Debit order changed, and 7. a cancelled item still charging.
  for (const item of plan.scheduled) {
    if (item.kind === 'pen') continue;
    const hits = recent.filter((t) => matchesItem(item, t) && !FAILED_RE.test(t.descriptionRaw)).sort((a, b) => b.date.localeCompare(a.date));
    const tx = hits[0];
    if (!tx) continue;
    const charged = -tx.amount;
    if (item.markedCancel) {
      alerts.push({
        key: `cancel:${item.id}:${tx.id}`,
        kind: 'cancelled_still_charging',
        icon: 'repeat',
        what: `${item.name} ${Rc(charged)} is still charging.`,
        why: `You marked it to cancel. That's about ${R(charged * 12)} a year.`,
        impact: charged,
        date: tx.date,
        txIds: [tx.id],
        actions: [
          { label: 'Remind me in a week', action: { type: 'snooze', until: addDays(today, 7) } },
          { label: "It's cancelled now", action: { type: 'dismiss' } },
        ],
      });
      continue;
    }
    const diff = charged - item.amount;
    if (Math.abs(diff) <= item.tolerance || hasFlag(tx, 'checked')) continue;
    const line = lineForItem(plan.budgetLines, item);
    alerts.push({
      key: `changed:${item.id}:${tx.id}`,
      kind: 'debit_changed',
      icon: 'arrow-up-down',
      what: `${item.name} was ${Rc(charged)}; the plan expects ${Rc(item.amount)}.`,
      why:
        diff > 0
          ? `If it stays, fixed payments go up by ${R(diff)} a month.`
          : `If it stays, ${R(-diff)} a month frees up.`,
      impact: Math.abs(diff),
      date: tx.date,
      txIds: [tx.id],
      actions: [
        ...(line ? [{ label: 'Update the plan', action: { type: 'set_budget' as const, lineId: line.id, planned: line.planned + diff } }] : []),
        { label: 'Flag to check', action: { type: 'flag_tx', txId: tx.id, flag: 'checked' } },
      ],
    });
  }

  // 6. New recurring charges.
  const activeItems = (date: ISODate) =>
    plan.scheduled.filter((s) => (!s.activeFrom || date >= s.activeFrom) && (!s.activeTo || date <= s.activeTo));
  const DEBIT_ORDER = /DEBIT ?ORDER|DEBICHECK|NAEDO|\bACB\b|\bDO\b/i;
  const seen = new Set<string>();
  for (const tx of recent) {
    if (tx.amount >= 0 || tx.isTransfer || hasFlag(tx, 'one_off', 'checked')) continue;
    if (activeItems(tx.date).some((s) => matchesItem(s, tx))) continue;
    const merchant = normaliseMerchant(tx);
    if (!merchant || seen.has(merchant)) continue;
    const cat = tx.categoryId ? CATEGORY_BY_ID.get(tx.categoryId) : undefined;
    if (cat && (cat.block === 'variable' || cat.block === 'transfer' || cat.block === 'income')) continue;
    const debitLike = DEBIT_ORDER.test(tx.descriptionRaw) || tx.bankCategory?.match(/debit order/i);
    const lastMonth = transactions.some(
      (t) =>
        t.id !== tx.id &&
        normaliseMerchant(t) === merchant &&
        monthKey(t.date) === monthKey(addMonths(tx.date, -1)) &&
        Math.abs(t.amount - tx.amount) <= Math.abs(tx.amount) * 0.05,
    );
    if (!debitLike && !lastMonth) continue;
    seen.add(merchant);
    const name = tx.merchant ?? titleCase(merchant);
    const amount = -tx.amount;
    alerts.push({
      key: `new:${merchant}:${monthKey(tx.date)}`,
      kind: 'new_recurring',
      icon: 'sparkles',
      what: `${name} ${Rc(amount)} is new.`,
      why: "It isn't in the plan yet, so left to spend doesn't count it.",
      impact: amount,
      date: tx.date,
      txIds: [tx.id],
      actions: [
        {
          label: 'Add to fixed',
          action: {
            type: 'add_scheduled',
            item: {
              id: `s-auto-${merchant.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
              name,
              amount,
              accountId: tx.accountId,
              dayOfMonth: parts(tx.date).d,
              recurrence: 'monthly',
              matcher: escapeRegex(merchant.split(' ')[0] ?? merchant),
              tolerance: 500,
              kind: 'debit_order',
              ...(tx.categoryId ? { categoryId: tx.categoryId } : {}),
            },
          },
        },
        { label: 'Mark as one-off', action: { type: 'flag_tx', txId: tx.id, flag: 'one_off' } },
      ],
    });
  }

  // 8. Shopping rule: R1,000+ across shops on one day.
  const limit = plan.rules.shopping.waitHoursOver;
  const byDay = new Map<ISODate, Transaction[]>();
  for (const tx of inCycle) {
    if (tx.amount >= 0 || tx.isTransfer) continue;
    const cat = tx.categoryId ? CATEGORY_BY_ID.get(tx.categoryId) : undefined;
    if (tx.categoryId && SHOPPING_EXCLUDE.has(tx.categoryId)) continue;
    if (cat && cat.block !== 'variable' && cat.block !== 'sinking') continue;
    if (plan.scheduled.some((s) => matchesItem(s, tx))) continue;
    byDay.set(tx.date, [...(byDay.get(tx.date) ?? []), tx]);
  }
  for (const [date, txs] of byDay) {
    const total = -sum(txs.map((t) => t.amount));
    const shops = new Set(txs.map((t) => normaliseMerchant(t))).size;
    if (total < limit || shops < 2) continue;
    alerts.push({
      key: `shopping:${date}`,
      kind: 'shopping_rule',
      icon: 'shopping-bag',
      what: `${R(total)} across ${shops} shops on ${fmtDayMonth(date)}.`,
      why: `The plan waits ${plan.rules.shopping.waitHours} hours on anything over ${R(limit)}, including several buys on one day.`,
      impact: total - limit,
      date,
      txIds: txs.map((t) => t.id),
      actions: [
        { label: 'Use the 72-hour list next time', action: { type: 'navigate', to: '/wishlist' } },
        { label: 'Got it', action: { type: 'dismiss' } },
      ],
    });
  }

  // 9. Credit card used.
  const cardIds = new Set(plan.accounts.filter((a) => a.type === 'credit_card').map((a) => a.id));
  for (const tx of inCycle) {
    const fromCard = /(TRANSFER|RECEIVED|PAYMENT).*FROM CREDIT CARD/i.test(tx.descriptionRaw) && tx.amount > 0;
    const onCard = cardIds.has(tx.accountId) && tx.amount < 0 && !tx.isTransfer && !/INTEREST|FEE/i.test(tx.descriptionRaw);
    if (!(fromCard || onCard || hasFlag(tx, 'card_rule')) || hasFlag(tx, 'card_rule_ack')) continue;
    alerts.push({
      key: `card:${tx.id}`,
      kind: 'card_used',
      icon: 'credit-card',
      what: `${R(Math.abs(tx.amount))} ${fromCard || tx.amount > 0 ? 'moved from' : 'spent on'} the credit card on ${fmtDayMonth(tx.date)}.`,
      why: 'Card rule: no purchases or transfers on it while it is being paid off.',
      impact: Math.abs(tx.amount),
      date: tx.date,
      txIds: [tx.id],
      actions: [{ label: 'Got it', action: { type: 'flag_tx', txId: tx.id, flag: 'card_rule_ack' } }],
    });
  }

  // 10. Many tiny airtime top-ups (this month and last).
  for (const month of [startOfMonth(addMonths(today, -1)), startOfMonth(today)]) {
    const tops = transactions.filter(
      (t) => monthKey(t.date) === monthKey(month) && t.categoryId === 'airtime' && t.amount < 0 && -t.amount < 5_000,
    );
    if (tops.length < 8) continue;
    const total = -sum(tops.map((t) => t.amount));
    const merchants = [...new Set(tops.map((t) => titleCase(normaliseMerchant(t)).split(' ')[0] ?? ''))];
    alerts.push({
      key: `airtime:${monthKey(month)}`,
      kind: 'airtime',
      icon: 'smartphone',
      what: `${tops.length} ${merchants.length === 1 ? `${merchants[0]} ` : ''}top-ups (${R(total)}) in ${monthName(parts(month).m, true)}.`,
      why: 'Small top-ups usually cost more per gig than one bundle.',
      impact: total,
      txIds: tops.map((t) => t.id),
      actions: [{ label: 'Buy one bundle', action: { type: 'snooze', until: addMonths(month, 1) } }],
    });
  }

  // 11. Fees this cycle.
  const feeRows = inCycle.filter((t) => t.fee > 0 || t.categoryId === 'bank-fees');
  const feeOf = (t: Transaction) => t.fee + (t.categoryId === 'bank-fees' && t.amount < 0 ? -t.amount : 0);
  const fees = sum(feeRows.map(feeOf));
  const failed = sum(feeRows.filter((t) => FAILED_RE.test(t.descriptionRaw)).map(feeOf));
  if (fees >= 5_000) {
    alerts.push({
      key: `fees:${cycle.start}`,
      kind: 'fees',
      icon: 'landmark',
      what: `${R(fees)} in bank fees this cycle${failed ? `, ${R(failed)} of them from failed payments` : ''}.`,
      why: failed ? 'Failed debit orders cost a fee each time, and the debit order still has to be paid.' : 'Fees add up over a year.',
      impact: fees,
      actions: [{ label: 'See bounce-risk dates', action: { type: 'navigate', to: '/bills' } }],
    });
  }

  const hidden = (a: Alert) => {
    const s = states.find((x) => x.id === a.key);
    return !!s && (s.dismissed || (!!s.snoozedUntil && s.snoozedUntil >= today));
  };
  return alerts.filter((a) => !hidden(a)).sort((a, b) => b.impact - a.impact);
}

function lineForItem(lines: BudgetLine[], item: ScheduledItem): BudgetLine | undefined {
  return lines.find((l) => l.parts?.some((p) => p.name.toLowerCase() === item.name.toLowerCase()))
    ?? lines.find((l) => l.name.toLowerCase() === item.name.toLowerCase())
    ?? (item.categoryId ? lines.find((l) => l.categoryIds.includes(item.categoryId!)) : undefined);
}

/** "28–29 Oct" or "30 Oct – 2 Nov". */
function dayRange(from: ISODate, to: ISODate): string {
  const a = parts(from);
  const b = parts(to);
  if (a.m === b.m) return `${a.d}–${b.d} ${monthName(b.m)}`;
  return fmtRange(from, to);
}

const spell = (n: number) => ['Zero', 'One', 'Two', 'Three', 'Four', 'Five'][n] ?? String(n);

