/**
 * Demo plan: a fictional person ("Sam Sample") used by the public tests and
 * screens. Every name and amount here is made up.
 *
 * Your real plan lives in private/plan.ts (git-ignored) and is turned into a
 * restore file by `npm run plan:export`. Like the real plan, this file is
 * never bundled into the app (ESLint rule).
 */
import { rands as r } from '../domain/money';
import type { Asset, BudgetLine, PlanData, ScheduledItem } from '../domain/types';

const MAIN = 'capitec-main';
const SPEND = 'gotyme';

const line = (
  id: string,
  name: string,
  block: BudgetLine['block'],
  planned: number,
  categoryIds: string[],
  extra: Partial<BudgetLine> = {},
): BudgetLine => ({ id, name, block, planned: r(planned), categoryIds, ...extra });

export const budgetLines: BudgetLine[] = [
  // Income: R38,000
  line('inc-salary', 'Salary', 'income', 37_500, ['salary'], { accountId: MAIN, dueDay: 25 }),
  line('inc-side', 'Tutoring', 'income', 400, ['income-other'], { accountId: MAIN }),
  line('inc-gym', 'Gym rebate', 'income', 100, ['refund'], { accountId: MAIN }),
  // Fixed (main account): R18,200
  line('b1-car', 'Car', 'fixed', 6_000, ['car', 'car-insurance', 'tracking'], {
    accountId: MAIN,
    parts: [
      { name: 'Instalment', amount: r(5_000) },
      { name: 'Insurance', amount: r(800) },
      { name: 'Tracker', amount: r(200) },
    ],
  }),
  line('b1-medical', 'Medical aid', 'fixed', 1_500, ['medical-aid'], { accountId: MAIN }),
  line('b1-gym', 'Gym', 'fixed', 400, ['gym'], { accountId: MAIN }),
  line('b1-family', 'Family support', 'fixed', 2_000, ['family'], { accountId: MAIN, dueDay: 24 }),
  line('b1-home', 'Rent and water', 'fixed', 5_500, ['rent', 'water'], {
    accountId: MAIN,
    parts: [
      { name: 'Rent', amount: r(5_300) },
      { name: 'Water', amount: r(200) },
    ],
  }),
  line('b1-cover', 'Cover and phone', 'fixed', 1_100, ['life-cover', 'phone'], {
    accountId: MAIN,
    parts: [
      { name: 'Life cover', amount: r(600) },
      { name: 'Funeral', amount: r(200) },
      { name: 'Phone', amount: r(300) },
    ],
  }),
  line('b1-subs', 'Internet and subscriptions', 'fixed', 700, ['internet', 'subscriptions', 'streaming', 'shopping'], {
    accountId: MAIN,
    parts: [
      { name: 'Fibre', amount: r(500) },
      { name: 'Streaming', amount: r(150) },
      { name: 'Delivery club', amount: r(50) },
    ],
  }),
  line('b1-ra', 'Retirement annuity', 'fixed', 1_000, ['retirement'], { accountId: MAIN }),
  // Variable (spending account): R5,000
  line('b2-groceries', 'Groceries', 'variable', 2_000, ['groceries'], { accountId: SPEND }),
  line('b2-fuel', 'Fuel', 'variable', 1_800, ['fuel'], { accountId: SPEND }),
  line('b2-eating-out', 'Eating out', 'variable', 600, ['restaurants', 'takeaways'], { accountId: SPEND, displayGroup: 'Eating out' }),
  line('b2-toiletries', 'Toiletries', 'variable', 250, ['toiletries'], { accountId: SPEND }),
  line('b2-airtime', 'Airtime', 'variable', 150, ['airtime'], { accountId: SPEND }),
  line('b2-electricity', 'Electricity', 'variable', 200, ['electricity'], { accountId: SPEND }),
  // Sinking (GoalSave pots): R2,500
  line('b3-health', 'Health fund', 'sinking', 1_200, ['medication', 'pharmacy', 'dietitian'], { accountId: 'gs-health' }),
  line('b3-pet', 'Pet', 'sinking', 500, [], { accountId: 'gs-pet' }),
  line('b3-gifts', 'Gifts', 'sinking', 400, ['gifts'], { accountId: 'gs-gifts' }),
  line('b3-clothes', 'Clothes', 'sinking', 300, ['clothes'], { accountId: 'gs-clothes' }),
  line('b3-subs', 'Subs', 'sinking', 100, [], { accountId: 'gs-subs' }),
];

const monthly = (
  id: string,
  name: string,
  amount: number,
  dayOfMonth: number,
  matcher: string,
  extra: Partial<ScheduledItem> = {},
): ScheduledItem => ({
  id,
  name,
  amount: r(amount),
  accountId: MAIN,
  dayOfMonth,
  dayWindow: 0,
  recurrence: 'monthly',
  matcher,
  tolerance: r(5),
  kind: 'debit_order',
  ...extra,
});

export const scheduled: ScheduledItem[] = [
  monthly('s-medical', 'Medical aid', 1_500, 1, 'MEDSCHEME|MEDICAL AID', { dayWindow: 1, categoryId: 'medical-aid', icon: 'shield-plus' }),
  monthly('s-gym', 'Gym', 400, 1, 'GYM|VIRGIN|PLANET', { dayWindow: 1, categoryId: 'gym', icon: 'dumbbell' }),
  monthly('s-tracker', 'Tracker', 200, 1, 'TRACKER|CARTRACK', { dayWindow: 1, categoryId: 'tracking', icon: 'map-pin' }),
  monthly('s-ra', 'Retirement annuity', 1_000, 1, 'ALLAN GRAY|10X|RETIREMENT', { activeFrom: '2026-12-01', categoryId: 'retirement', icon: 'piggy-bank' }),
  monthly('s-streaming', 'Streaming', 150, 3, 'NETFLIX|SHOWMAX', { categoryId: 'streaming', icon: 'tv' }),
  monthly('s-card', 'Credit card', 1_500, 23, 'CREDIT CARD (REPAYMENT|PAYMENT)|CARD REPAYMENT', {
    dayWindow: 1,
    kind: 'card_payment',
    categoryId: 'credit-card',
    icon: 'credit-card',
  }),
  monthly('s-carfin', 'Car finance', 5_000, 26, 'WESBANK|VEHICLE FIN', { dayWindow: 1, categoryId: 'car', icon: 'car' }),
  monthly('s-carins', 'Car insurance', 800, 26, 'OUTSURANCE|CAR INS', { dayWindow: 1, categoryId: 'car-insurance', icon: 'shield' }),
  monthly('s-life', 'Life cover', 600, 26, 'LIFE|OLD MUTUAL', { dayWindow: 1, categoryId: 'life-cover', icon: 'shield' }),
  monthly('s-funeral', 'Funeral cover', 200, 26, 'FUNERAL|AVBOB', { dayWindow: 1, categoryId: 'life-cover', icon: 'shield' }),
  monthly('s-delivery', 'Delivery club', 50, 26, 'TAKEALOT|CHECKERS SIXTY', { categoryId: 'shopping', icon: 'shopping-bag' }),
  monthly('s-family', 'Family support', 2_000, 24, 'FAMILY|SAMPLE J', { dayWindow: 1, kind: 'transfer', categoryId: 'family', icon: 'heart' }),
  // Prescription pens (planned one-offs from the medication pocket)
  ...[
    ['2026-12-02', 1_000, '1 mg'],
    ['2026-12-30', 1_200, '2 mg'],
    ['2027-01-27', 1_500, '3 mg'],
  ].map(
    ([date, amount, dose], i): ScheduledItem => ({
      id: `s-pen-${i}`,
      name: `Prescription ${dose as string} pen`,
      amount: r(amount as number),
      accountId: 'capitec-meds',
      date: date as string,
      recurrence: 'once',
      matcher: 'PHARM|DIS-?CHEM|CLICKS',
      tolerance: r(50),
      kind: 'pen',
      categoryId: 'prescription',
      icon: 'syringe',
    }),
  ),
];

/**
 * Sam's assets: the other side of net worth from the car loan and the card.
 *
 * Two track accounts Moola already knows (`accountId`), so importing a
 * statement keeps net worth current without re-keying. The rest are revalued
 * by hand now and then. The car depreciates — a negative `annualGrowth` — so
 * the demo shows a net-worth line that is honest rather than only cheerful.
 */
export const assets: Asset[] = [
  { id: 'a-rainy', name: 'Rainy Day savings', kind: 'cash', value: r(12_000), valueDate: '2026-11-03', accountId: 'capitec-savings', liquid: true },
  { id: 'a-current', name: 'GoTyme Current', kind: 'cash', value: r(1_500), valueDate: '2026-11-03', accountId: SPEND, liquid: true },
  { id: 'a-tfsa', name: 'Tax-free savings', kind: 'investment', value: r(46_000), valueDate: '2026-10-31', annualGrowth: 0.09, liquid: true },
  { id: 'a-ra', name: 'Retirement annuity', kind: 'retirement', value: r(128_000), valueDate: '2026-10-31', annualGrowth: 0.08, liquid: false },
  { id: 'a-car', name: 'Polo Vivo', kind: 'vehicle', value: r(165_000), valueDate: '2026-09-30', annualGrowth: -0.15, liquid: false },
];

export const plan: PlanData = {
  version: 1,
  accounts: [
    { id: MAIN, name: 'Capitec Main', bank: 'capitec', type: 'transactional', role: 'fixed_payments', minBalanceHold: r(50), identifiers: ['Sam S', 'SAM S'], balance: r(500), balanceDate: '2026-11-03' },
    { id: 'capitec-savings', name: 'Rainy Day', bank: 'capitec', type: 'savings_pot', role: 'buffer', minBalanceHold: 0, identifiers: ['Rainy Day', 'Live Better'] },
    { id: 'capitec-meds', name: 'Medication pocket', bank: 'capitec', type: 'savings_pot', role: 'medication_pocket', minBalanceHold: 0, identifiers: ['Medication'] },
    { id: 'capitec-card', name: 'Capitec Credit Card', bank: 'capitec', type: 'credit_card', role: 'debt', minBalanceHold: 0, identifiers: ['Credit Card'], balance: r(-45_000), balanceDate: '2026-10-31' },
    { id: SPEND, name: 'GoTyme Current', bank: 'gotyme', type: 'transactional', role: 'spending', minBalanceHold: 0, identifiers: ['S SAMPLE', 'S. SAMPLE', 'ShapID'], balance: r(1_500), balanceDate: '2026-11-03' },
    { id: 'gs-events', name: 'GoalSave events', bank: 'gotyme', type: 'savings_pot', role: 'ceremonies', minBalanceHold: 0, identifiers: ['events'], balance: r(4_000), balanceDate: '2026-11-03' },
    { id: 'gs-travel', name: 'GoalSave travel', bank: 'gotyme', type: 'savings_pot', role: 'goal', minBalanceHold: 0, identifiers: ['travel'] },
    { id: 'gs-health', name: 'GoalSave health fund', bank: 'gotyme', type: 'savings_pot', role: 'sinking_fund', minBalanceHold: 0, identifiers: ['health fund', 'health'] },
    { id: 'gs-pet', name: 'GoalSave pet', bank: 'gotyme', type: 'savings_pot', role: 'sinking_fund', minBalanceHold: 0, identifiers: ['pet'] },
    { id: 'gs-gifts', name: 'GoalSave gifts', bank: 'gotyme', type: 'savings_pot', role: 'sinking_fund', minBalanceHold: 0, identifiers: ['gifts'] },
    { id: 'gs-clothes', name: 'GoalSave clothes', bank: 'gotyme', type: 'savings_pot', role: 'sinking_fund', minBalanceHold: 0, identifiers: ['clothes'] },
    { id: 'gs-subs', name: 'GoalSave subs', bank: 'gotyme', type: 'savings_pot', role: 'sinking_fund', minBalanceHold: 0, identifiers: ['subs'] },
    { id: 'absa', name: 'Absa ••0000', bank: 'absa', type: 'transactional', role: 'unassigned', minBalanceHold: 0, identifiers: ['0000', 'Absa'] },
    { id: 'african-bank', name: 'African Bank', bank: 'african_bank', type: 'transactional', role: 'unassigned', minBalanceHold: 0, identifiers: ['African Bank'] },
  ],
  assets,
  budgetLines,
  scheduled,
  goals: [
    { id: 'g-ceremonies', name: 'Ceremonies 2026', target: r(10_000), targetDate: '2026-12-01', priority: 1, accountId: 'gs-events', saved: r(4_000), kind: 'save', altTargets: [r(10_000), r(12_000)], notes: 'Two family events' },
    { id: 'g-card', name: 'Credit card to R0', target: r(45_000), targetDate: '2027-03-25', priority: 2, accountId: 'capitec-card', saved: 0, kind: 'debt' },
    { id: 'g-emergency', name: 'Emergency fund', target: r(15_000), targetDate: '2027-12-31', priority: 3, saved: 0, kind: 'save', notes: 'Then R40,000 by end 2028.' },
    { id: 'g-house', name: 'House deposit', target: r(250_000), targetDate: '2027-12-31', priority: 4, saved: 0, kind: 'save' },
    { id: 'g-travel', name: 'Trip abroad', target: r(40_000), targetDate: '2028-05-31', priority: 5, accountId: 'gs-travel', saved: 0, kind: 'save' },
    { id: 'g-emergency-2', name: 'Emergency fund to R40,000', target: r(25_000), targetDate: '2028-12-31', priority: 6, saved: 0, kind: 'save', startsFrom: '2028-01-01' },
    { id: 'g-ra', name: 'RA', target: r(1_000), targetDate: '2029-12-31', priority: 7, saved: 0, monthly: r(1_000), kind: 'contribution', notes: 'From 1 Dec 2026.' },
  ],
  debts: [
    { id: 'd-card', accountId: 'capitec-card', name: 'Capitec Credit Card', balance: r(45_000), balanceDate: '2026-10-31', monthlyRate: 0.02, minPayment: r(1_500), paymentDay: 23 },
  ],
  incomeEvents: [
    { id: 'i-nov-side', type: 'other', amount: r(300), date: '2026-11-10', expected: true, accountId: SPEND, note: 'Expected before payday' },
    { id: 'i-nov-refund', type: 'refund', amount: r(150), date: '2026-11-10', expected: true, accountId: SPEND, note: 'Refund' },
    { id: 'i-dec-allowance', type: 'allowance', amount: r(1_000), date: '2026-12-24', expected: true, accountId: MAIN },
    { id: 'i-mar-bonus', type: 'bonus', amount: r(5_000), date: '2027-03-25', expected: true, directedTo: 'card', accountId: MAIN },
  ],
  rules: {
    windfall: { priorityShare: 0.7, spendShare: 0.3, priorityOrder: ['g-ceremonies', 'g-card', 'g-emergency', 'g-ra'] },
    raise: { cardShare: 0.5, raShare: 1 / 3, lifestyleShare: 1 / 6 },
    shopping: { waitHoursOver: r(1_000), waitHours: 72, noShoppingAfterHour: 21 },
    card: { spendingAccountId: SPEND, medicationCardAccountId: MAIN, creditCardAccountId: 'capitec-card' },
  },
  merchantRules: [],
  projection: {
    startMonth: '2026-11-01',
    endMonth: '2029-12-01',
    cardStart: r(45_000),
    cardRate: 0.02,
    cardMinPayment: r(1_500),
    pens: [
      { date: '2026-12-02', amount: r(1_000) },
      { date: '2026-12-30', amount: r(1_200) },
      { date: '2027-01-27', amount: r(1_500) },
    ],
    penOngoing: { amount: r(1_500), everyDays: 28 },
    decemberKeepBack: r(800),
  },
  december: { keepBack: r(800), decemberSpend: r(3_000), januarySpend: r(1_500) },
};

export default plan;
