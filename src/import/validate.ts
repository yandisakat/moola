import type { Cents, ParsedStatement } from '../domain/types';

export interface BalanceMismatch {
  sourceRow: number;
  /** Running balance we expected from the previous row. */
  expected: Cents;
  /** Running balance printed on the statement. */
  actual: Cents;
  description: string;
}

export interface Validation {
  ok: boolean;
  totals: { moneyIn: Cents; moneyOut: Cents; fees: Cents };
  closingComputed: Cents;
  /** Closing balance check: opening + Σin − Σout − Σfees = closing. */
  closingMatches: boolean;
  /** Printed summary totals that disagree with the rows. */
  totalMismatches: { field: 'moneyIn' | 'moneyOut' | 'fees'; printed: Cents; computed: Cents }[];
  mismatches: BalanceMismatch[];
}

/** Spec §3 step 3: balances must chain row to row and add up to the closing balance. */
export function validateStatement(ps: ParsedStatement): Validation {
  let moneyIn = 0;
  let moneyOut = 0;
  let fees = 0;
  let balance = ps.opening;
  /** After a mismatch, the printed balance is also an acceptable starting point for the next row. */
  let alt: Cents | null = null;
  const mismatches: BalanceMismatch[] = [];
  for (const row of ps.rows) {
    if (row.amount > 0) moneyIn += row.amount;
    else moneyOut += -row.amount;
    fees += row.fee;
    const delta = row.amount - row.fee;
    balance += delta;
    const altBalance: Cents | null = alt == null ? null : alt + delta;
    alt = null;
    if (row.runningBalance == null || row.runningBalance === balance) continue;
    if (row.runningBalance === altBalance) {
      // A missing/extra row earlier: follow the printed chain from here.
      balance = row.runningBalance;
      continue;
    }
    mismatches.push({ sourceRow: row.sourceRow, expected: balance, actual: row.runningBalance, description: row.description });
    // Don't re-anchor yet: a one-row typo shouldn't flag the row after it.
    alt = row.runningBalance;
  }
  const closingComputed = ps.opening + moneyIn - moneyOut - fees;
  const closingMatches = closingComputed === ps.closing;
  const totalMismatches: Validation['totalMismatches'] = [];
  const pt = ps.printedTotals ?? {};
  const check = (field: 'moneyIn' | 'moneyOut' | 'fees', computed: Cents) => {
    const printed = pt[field];
    if (printed != null && printed !== computed) totalMismatches.push({ field, printed, computed });
  };
  check('moneyIn', moneyIn);
  check('moneyOut', moneyOut);
  check('fees', fees);
  return {
    ok: closingMatches && mismatches.length === 0,
    totals: { moneyIn, moneyOut, fees },
    closingComputed,
    closingMatches,
    totalMismatches,
    mismatches,
  };
}
