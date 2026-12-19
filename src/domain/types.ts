/**
 * Core data model (spec §2).
 *
 * Conventions:
 * - Money is integer cents (`Cents`). R12,345.67 is 1_234_567. Never store floats.
 * - Dates are local calendar dates as ISO strings `YYYY-MM-DD` (`ISODate`).
 *   Bank statements have no time zone, and pay cycles are calendar-day based.
 * - Signed amounts: positive is money in, negative is money out.
 */

export type Cents = number;
export type ISODate = string; // YYYY-MM-DD
export type ID = string;

export type BankId = 'capitec' | 'gotyme' | 'absa' | 'african_bank' | 'other';

export type AccountType = 'transactional' | 'savings_pot' | 'credit_card' | 'notice_savings';

export type AccountRole =
  | 'fixed_payments' // fixed bills
  | 'spending' // variable spending
  | 'sinking_fund' // pots for lumpy costs
  | 'medication_pocket'
  | 'ceremonies'
  | 'debt'
  | 'buffer'
  | 'goal'
  | 'unassigned';

export interface Account {
  id: ID;
  name: string;
  bank: BankId;
  type: AccountType;
  role: AccountRole;
  /** Amount the bank keeps back, subtracted in left-to-spend (e.g. Capitec R28). */
  minBalanceHold: Cents;
  /** Last 4 digits, ShapID/phone fragments, GoalSave numbers: used to spot own-account transfers. */
  identifiers: string[];
  /** Latest known balance and when, from the most recent import or manual entry. */
  balance?: Cents;
  balanceDate?: ISODate;
  archived?: boolean;
}

export type TxSource = 'pdf' | 'csv' | 'ofx' | 'sync' | 'manual';

export interface Transaction {
  id: ID;
  accountId: ID;
  date: ISODate;
  descriptionRaw: string;
  /** Signed: +in / −out. Excludes the fee. */
  amount: Cents;
  /** Fee charged on this row (positive number, money out). 0 when none. */
  fee: Cents;
  runningBalance?: Cents;
  bankCategory?: string;
  categoryId?: ID;
  merchant?: string;
  isTransfer: boolean;
  transferPairId?: ID;
  source: TxSource;
  importBatchId?: ID;
  notes?: string;
  /** How the category was chosen; drives the Review queue. */
  categorisedBy?: 'user' | 'rule' | 'builtin' | 'ai' | 'manual';
  confidence?: number;
  /** Claude's one-line reason, shown in the Review queue. */
  aiReason?: string;
  needsReview?: boolean;
  /** Split lines (e.g. a Clicks receipt into medication and toiletries). Sum equals amount. */
  splits?: { categoryId: ID; amount: Cents }[];
  /** Flags raised on import, e.g. 'card_rule', 'bnpl', 'bounced', 'insufficient_funds'. */
  flags?: string[];
}

export type Block = 'fixed' | 'variable' | 'sinking' | 'goal' | 'income' | 'transfer' | 'one_off';

export type CategoryGroup =
  | 'Debt'
  | 'Education'
  | 'Entertainment'
  | 'Everyday'
  | 'Gifts'
  | 'Health/medical'
  | 'Home'
  | 'Insurance'
  | 'Occasions'
  | 'Technology'
  | 'Transportation'
  | 'Travel'
  | 'Utilities'
  | 'Savings'
  | 'Income'
  | 'Transfers'
  | 'Fees';

export interface Category {
  id: ID;
  name: string;
  group: CategoryGroup;
  block: Block;
  /** Lucide icon name used in lists. */
  icon?: string;
}

export interface BudgetLine {
  id: ID;
  name: string;
  /** Either a category or a whole block. */
  categoryIds: ID[];
  block: Block;
  /** Monthly planned amount, positive. */
  planned: Cents;
  accountId?: ID;
  dueDay?: number;
  activeFrom?: ISODate;
  activeTo?: ISODate;
  /** Sub-lines shown under the line (e.g. car: instalment, insurance, tracker). Informational. */
  parts?: { name: string; amount: Cents }[];
  /** Lines grouped for display, e.g. Restaurants + Takeaways → "Eating out". */
  displayGroup?: string;
}

export type Recurrence = 'monthly' | 'once' | 'every_4_weeks';

export interface ScheduledItem {
  id: ID;
  name: string;
  /** Positive amount expected to leave the account. */
  amount: Cents;
  accountId: ID;
  /** For monthly items: day of month. Use with `dayWindow` for "1st–2nd". */
  dayOfMonth?: number;
  /** Extra days the item may arrive after dayOfMonth (e.g. 1 for "1st–2nd"). */
  dayWindow?: number;
  /** For one-offs and the anchor of every_4_weeks. */
  date?: ISODate;
  recurrence: Recurrence;
  /** Case-insensitive regex source matched against descriptionRaw. */
  matcher: string;
  /** Allowed difference in cents before we call it "changed". */
  tolerance: Cents;
  categoryId?: ID;
  activeFrom?: ISODate;
  activeTo?: ISODate;
  kind?: 'debit_order' | 'pen' | 'transfer' | 'card_payment';
  /** The user said they're cancelling this; alert if it still charges. */
  markedCancel?: boolean;
  icon?: string;
}

export type GoalStatus = 'on_track' | 'slightly_behind' | 'behind' | 'not_affordable';

export interface Goal {
  id: ID;
  name: string;
  target: Cents;
  targetDate: ISODate;
  /** Lower is funded first. */
  priority: number;
  accountId?: ID;
  /** Current saved balance (from the pot account or set manually). */
  saved: Cents;
  /** Monthly contribution when the goal is a fixed contribution (e.g. RA). */
  monthly?: Cents;
  kind?: 'save' | 'debt' | 'contribution';
  notes?: string;
  /** Scenario alternatives, e.g. a higher ceremonies total. */
  altTargets?: Cents[];
  /** Earliest month money may flow here (YYYY-MM-DD, first of month). */
  startsFrom?: ISODate;
}

export interface Debt {
  id: ID;
  accountId: ID;
  name: string;
  balance: Cents;
  balanceDate: ISODate;
  /** Monthly rate including fees, e.g. 0.021. */
  monthlyRate: number;
  minPayment: Cents;
  paymentDay: number;
}

export type AssetKind =
  | 'cash' // current and savings balances
  | 'investment' // TFSA, unit trusts, shares, crypto
  | 'retirement' // RA, pension, provident
  | 'property'
  | 'vehicle'
  | 'other';

/**
 * Something you own, counted on the other side of net worth from `Debt`.
 *
 * An asset either tracks an account (`accountId` set: the value follows that
 * account's balance, so cash never has to be keyed in twice) or carries its own
 * `value` that you revalue now and then — a car, a flat, a broker you don't import.
 */
export interface Asset {
  id: ID;
  name: string;
  kind: AssetKind;
  /** Manual value. Ignored while `accountId` is set and that account has a balance. */
  value: Cents;
  valueDate: ISODate;
  /** Track a Moola account's balance instead of keying a value in. */
  accountId?: ID;
  /** Expected annual change as a fraction: 0.09 grows, −0.15 depreciates a car. */
  annualGrowth?: number;
  /** Assets you could reach in a hurry count towards the emergency-fund view. */
  liquid?: boolean;
  notes?: string;
  archived?: boolean;
}

/**
 * A budgeting rule of thumb to measure the plan against, e.g. 50/30/20.
 *
 * Guidelines are advice, never gates: nothing in the app refuses an action
 * because a plan sits outside one. They exist to give a number some context.
 */
export interface Guideline {
  id: ID;
  name: string;
  description: string;
  /** Target share of net income per block, 0–1. Blocks left out aren't checked. */
  blockShares: Partial<Record<Block, number>>;
  /** Optional ceiling on one category's share of net income. */
  categoryCaps?: { categoryId: ID; maxShare: number }[];
  /** Months of fixed costs an emergency fund should cover. */
  emergencyMonths?: number;
  /** Where the rule comes from, shown so you can judge it for yourself. */
  source?: string;
  builtin?: boolean;
}

export type IncomeType =
  | 'salary'
  | 'allowance'
  | 'bonus'
  | 'raise'
  | 'refund'
  | 'yaga_sale'
  | 'family_transfer'
  | 'other';

export interface IncomeEvent {
  id: ID;
  type: IncomeType;
  amount: Cents;
  date: ISODate;
  expected: boolean;
  /** Where the money goes if it is pre-committed (e.g. the March bonus to the card). */
  directedTo?: 'card' | 'priority' | 'spend';
  accountId?: ID;
  note?: string;
}

export interface Rules {
  windfall: { priorityShare: number; spendShare: number; priorityOrder: ID[] };
  raise: { cardShare: number; raShare: number; lifestyleShare: number };
  shopping: { waitHoursOver: Cents; waitHours: number; noShoppingAfterHour: number };
  card: { spendingAccountId?: ID; medicationCardAccountId?: ID; creditCardAccountId?: ID };
}

export interface MerchantRule {
  id: ID;
  /** Case-insensitive regex source, or plain substring when `plain` is true. */
  pattern: string;
  plain?: boolean;
  categoryId: ID;
  /** Mark matching rows as own-account transfers. */
  isTransfer?: boolean;
  merchant?: string;
  createdFrom?: 'user' | 'builtin';
}

export interface CsvTemplate {
  id: ID;
  name: string;
  bank: BankId;
  accountId?: ID;
  delimiter: ',' | ';' | '\t';
  dateColumn: number;
  dateFormat: 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'DD MMM YYYY' | 'YYYYMMDD' | 'MM/DD/YYYY';
  descriptionColumn: number;
  amountColumn?: number;
  moneyInColumn?: number;
  moneyOutColumn?: number;
  balanceColumn?: number;
  feeColumn?: number;
  skipRows: number;
}

export interface WishItem {
  id: ID;
  name: string;
  amount: Cents;
  /** ISO timestamp, local time. */
  addedAt: string;
  decidedAt?: string;
  decision?: 'bought' | 'let_go';
  note?: string;
}

export interface PaydayStepState {
  id: string; // e.g. "2026-11-25:gotyme"
  cycleStart: ISODate;
  stepKey: string;
  ticked: boolean;
  confirmedTxId?: ID;
}

export interface AlertState {
  id: string; // alert key
  snoozedUntil?: ISODate;
  dismissed?: boolean;
  resolution?: string;
}

export interface ImportBatch {
  id: ID;
  createdAt: string;
  fileName: string;
  bank: BankId;
  accountId: ID;
  periodFrom: ISODate;
  periodTo: ISODate;
  opening: Cents;
  closing: Cents;
  moneyIn: Cents;
  moneyOut: Cents;
  fees: Cents;
  rowCount: number;
  validated: boolean;
}

export interface Settings {
  id: 'settings';
  aiCategorisation: boolean;
  /** Anthropic API key, stored on this device only. */
  anthropicApiKey?: string;
  theme: 'system' | 'dusk' | 'dawn';
  /** PBKDF2 hash of the PIN, base64. */
  pinHash?: string;
  pinSalt?: string;
  /** WebAuthn credential id (base64url) for Face ID / Touch ID unlock. */
  webauthnCredentialId?: string;
  lockAfterMinutes: number;
  /** Wrong PIN tries since the last unlock, and when the next try is allowed (epoch ms). Persisted so relaunching doesn't reset them. */
  failedPinAttempts?: number;
  pinLockedUntil?: number;
  /** Pay cycle config. */
  paydayDay: number;
  /** Planning baseline for projections. */
  projection: ProjectionPlan;
  onboarded: boolean;
  /** Guideline the plan is measured against. Unset means no guideline shown. */
  guidelineId?: ID;
}

/**
 * Which store the app reads and writes.
 *
 * `demo` points every query at a separate IndexedDB database holding the Sam
 * Sample plan, so real figures are not merely hidden but unreachable while
 * showing the app to someone.
 *
 * This deliberately does **not** live in `Settings`: settings are stored inside
 * the database, and the mode is what chooses the database. It is kept in
 * `localStorage` instead — see `db/mode.ts`.
 */
export type DataMode = 'personal' | 'demo';

/** Inputs to the monthly projection that aren't derived from budget lines. */
export interface ProjectionPlan {
  startMonth: ISODate; // first of month, e.g. 2026-11-01
  endMonth: ISODate; // e.g. 2029-12-01
  /** Card balance at the start of startMonth. */
  cardStart: Cents;
  cardRate: number;
  cardMinPayment: Cents;
  /** Medication pens: price per dated pen, plus the ongoing monthly maintenance price. */
  pens: { date: ISODate; amount: Cents }[];
  penOngoing: { amount: Cents; everyDays: number; until?: ISODate } | null;
  /** December: amount kept back for January. */
  decemberKeepBack: Cents;
}

/**
 * Everything that describes the plan (no transactions). This is the shape of the
 * restore file used to load a personal plan onto a device, and part of a backup.
 */
export interface PlanData {
  version: 1;
  accounts: Account[];
  budgetLines: BudgetLine[];
  scheduled: ScheduledItem[];
  goals: Goal[];
  debts: Debt[];
  assets: Asset[];
  incomeEvents: IncomeEvent[];
  rules: Rules;
  merchantRules: MerchantRule[];
  projection: ProjectionPlan;
  /** Spending rules for December (spec §5.1): split of the variable-spending budget. */
  december?: { keepBack: Cents; decemberSpend: Cents; januarySpend: Cents };
}

/** A transaction as produced by a parser, before ids, categories and pairing. */
export interface RawTransaction {
  date: ISODate;
  description: string;
  amount: Cents; // signed, excludes fee
  fee: Cents; // positive
  runningBalance?: Cents;
  bankCategory?: string;
  /** Row number in the source, for pointing at mismatches. */
  sourceRow: number;
}

export interface RawAccount {
  bank: BankId;
  name: string;
  accountNumberLast4?: string;
  type?: AccountType;
}

export interface ParsedStatement {
  bank: BankId;
  account: RawAccount;
  periodFrom: ISODate;
  periodTo: ISODate;
  opening: Cents;
  closing: Cents;
  /** Summary totals printed on the statement, when present (for cross-checking). */
  printedTotals?: { moneyIn?: Cents; moneyOut?: Cents; fees?: Cents };
  /** False when the closing balance was assumed or derived, not read from the file. Such files never update an account balance. */
  balanceKnown?: boolean;
  rows: RawTransaction[];
  warnings: string[];
  /** Where the rows came from (defaults to 'pdf'). Added by the import pipeline. */
  source?: TxSource;
  /** Original file name, for the import batch. */
  fileName?: string;
}

/** Spec §4: pluggable transaction sources. */
export interface TransactionSource {
  id: string;
  bank: BankId;
  fetch(since: Date): Promise<RawTransaction[]>;
  accounts(): Promise<RawAccount[]>;
}
