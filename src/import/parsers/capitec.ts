import { parseDate } from '../../domain/dates';
import type { ParsedStatement } from '../../domain/types';
import type { TextItem } from '../pdf/extract';
import { groupRows, rowsText, stripRepeated } from '../pdf/rows';
import { findLabelledAmount, parseTable } from './table';

/**
 * Capitec "Main Account Statement" (PDF).
 * Table: Date | Description | Category | Money In | Money Out | Fee* | Balance.
 * Dates DD/MM/YYYY, space thousands (`12 345.67`). Summary sections on pages
 * 1–2 are ignored except opening/closing balances and printed totals.
 */
export function parseCapitec(items: TextItem[]): ParsedStatement {
  const all = groupRows(items);
  const text = rowsText(all);
  const rows = stripRepeated(all);
  const table = parseTable(rows, {
    columns: [
      { key: 'date', label: /^Date$/i, align: 'left' },
      { key: 'description', label: /^Description$/i, align: 'left' },
      { key: 'category', label: /^Category$/i, align: 'left' },
      { key: 'in', label: /^Money In$/i, align: 'right' },
      { key: 'out', label: /^Money Out$/i, align: 'right' },
      { key: 'fee', label: /^Fees?\*?$/i, align: 'right' },
      { key: 'balance', label: /^Balance$/i, align: 'right' },
    ],
    minHeaderMatches: 6,
    parseDate: (cell) => {
      const m = cell.match(/^(\d{2}\/\d{2}\/\d{4})/);
      return m ? parseDate(m[1]!) : null;
    },
    balanceMarker: /^(opening balance|balance brought forward)/i,
  });

  const warnings = [...table.warnings];
  const period = text.match(/(\d{2}\/\d{2}\/\d{4})\s*(?:to|-|–)\s*(\d{2}\/\d{2}\/\d{4})/i);
  const first = table.rows[0];
  const last = table.rows[table.rows.length - 1];
  const periodFrom = (period && parseDate(period[1]!)) || first?.date || '';
  const periodTo = (period && parseDate(period[2]!)) || last?.date || '';

  let opening = findLabelledAmount(text, /Opening Balance/) ?? table.markerOpening;
  let closing = findLabelledAmount(text, /Closing Balance/);
  if (opening == null && first?.runningBalance != null) {
    opening = first.runningBalance - first.amount + first.fee;
    warnings.push('Opening balance not printed; derived from the first row.');
  }
  if (closing == null && last?.runningBalance != null) {
    closing = last.runningBalance;
    warnings.push('Closing balance not printed; taken from the last row.');
  }

  const acct = text.match(/Account (?:Number|No)\.?\s*:?\s*(\d[\d ]{5,})/i);
  const digits = acct?.[1]?.replace(/\D/g, '');
  const moneyIn = findLabelledAmount(text, /Money In/);
  const moneyOut = findLabelledAmount(text, /Money Out/);
  const fees = findLabelledAmount(text, /(?:Total )?Fees/);

  return {
    bank: 'capitec',
    account: {
      bank: 'capitec',
      name: /Main Account/i.test(text) ? 'Capitec Main' : 'Capitec',
      ...(digits ? { accountNumberLast4: digits.slice(-4) } : {}),
      type: /credit card/i.test(text.slice(0, 400)) ? 'credit_card' : 'transactional',
    },
    periodFrom,
    periodTo,
    opening: opening ?? 0,
    closing: closing ?? 0,
    balanceKnown: opening != null && closing != null,
    printedTotals: {
      ...(moneyIn != null ? { moneyIn: Math.abs(moneyIn) } : {}),
      ...(moneyOut != null ? { moneyOut: Math.abs(moneyOut) } : {}),
      ...(fees != null ? { fees: Math.abs(fees) } : {}),
    },
    rows: table.rows,
    warnings: opening == null || closing == null ? [...warnings, 'Opening or closing balance missing.'] : warnings,
  };
}
