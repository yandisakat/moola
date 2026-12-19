import { parseDate } from '../../domain/dates';
import type { ParsedStatement } from '../../domain/types';
import type { TextItem } from '../pdf/extract';
import { groupRows, rowsText, stripRepeated } from '../pdf/rows';
import { findLabelledAmount, parseTable } from './table';

const DMY_TEXT = /(\d{1,2} [A-Za-z]{3} \d{4})/;

/**
 * GoTyme Bank statement (PDF, formerly TymeBank).
 * Table: Date | Details | Fees*(−) | Credits (+) | Debits (−) | Running Balance.
 * Dates `DD Mon YYYY`, comma thousands. Page header/footer repeat on every page.
 */
export function parseGoTyme(items: TextItem[]): ParsedStatement {
  const all = groupRows(items);
  const text = rowsText(all);
  const rows = stripRepeated(all);
  const table = parseTable(rows, {
    columns: [
      { key: 'date', label: /^Date$/i, align: 'left' },
      { key: 'description', label: /^Details$/i, align: 'left' },
      { key: 'fee', label: /^Fees\*?\s*\(?[−–-]?\)?$/i, align: 'right' },
      { key: 'in', label: /^Credits\s*\(?\+?\)?$/i, align: 'right' },
      { key: 'out', label: /^Debits\s*\(?[−–-]?\)?$/i, align: 'right' },
      { key: 'balance', label: /^Running Balance$/i, align: 'right' },
    ],
    minHeaderMatches: 5,
    parseDate: (cell) => {
      const m = cell.match(DMY_TEXT);
      return m ? parseDate(m[1]!) : null;
    },
    balanceMarker: /^(opening balance|balance brought forward)/i,
  });

  const warnings = [...table.warnings];
  const period = text.match(new RegExp(`${DMY_TEXT.source}\\s*(?:to|-|–)\\s*${DMY_TEXT.source}`, 'i'));
  const first = table.rows[0];
  const last = table.rows[table.rows.length - 1];
  let opening = findLabelledAmount(text, /Opening Balance/) ?? table.markerOpening;
  let closing = findLabelledAmount(text, /Closing Balance/);
  if (opening == null && first?.runningBalance != null) {
    opening = first.runningBalance - first.amount + first.fee;
    warnings.push('Opening balance not printed; derived from the first row.');
  }
  if (closing == null && last?.runningBalance != null) closing = last.runningBalance;

  const acct = text.match(/Account (?:Number|No)\.?\s*:?\s*(\d[\d ]{5,})/i);
  const digits = acct?.[1]?.replace(/\D/g, '');
  const credits = findLabelledAmount(text, /Total Credits|Credits/);
  const debits = findLabelledAmount(text, /Total Debits|Debits/);
  const fees = findLabelledAmount(text, /Total Fees|Fees/);

  return {
    bank: 'gotyme',
    account: {
      bank: 'gotyme',
      name: 'GoTyme Current',
      ...(digits ? { accountNumberLast4: digits.slice(-4) } : {}),
      type: 'transactional',
    },
    periodFrom: (period && parseDate(period[1]!)) || first?.date || '',
    periodTo: (period && parseDate(period[2]!)) || last?.date || '',
    opening: opening ?? 0,
    closing: closing ?? 0,
    balanceKnown: opening != null && closing != null,
    printedTotals: {
      ...(credits != null ? { moneyIn: Math.abs(credits) } : {}),
      ...(debits != null ? { moneyOut: Math.abs(debits) } : {}),
      ...(fees != null ? { fees: Math.abs(fees) } : {}),
    },
    rows: table.rows,
    warnings: opening == null || closing == null ? [...warnings, 'Opening or closing balance missing.'] : warnings,
  };
}
