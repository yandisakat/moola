import { parseDate } from '../../domain/dates';
import { parseAmount } from '../../domain/money';
import type { CsvTemplate, ParsedStatement, RawAccount, RawTransaction } from '../../domain/types';

/** RFC 4180 parser: quoted fields, doubled quotes, embedded delimiters and newlines, BOM. */
export function parseCsv(text: string, delimiter: string = ','): string[][] {
  const s = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export interface CsvSniff {
  delimiter: CsvTemplate['delimiter'];
  headerRow: number;
  columns: string[];
  sampleRows: string[][];
  guess: Partial<CsvTemplate>;
}

const HEADERS: { key: keyof CsvTemplate; re: RegExp }[] = [
  { key: 'dateColumn', re: /^(transaction |posting |value )?date$|^date posted$|^txn date$/i },
  { key: 'descriptionColumn', re: /^(description|details|narrative|transaction description|reference|payee|memo)$/i },
  { key: 'amountColumn', re: /^(amount|transaction amount|value|amount \(zar\))$/i },
  { key: 'moneyInColumn', re: /^(money in|credit|credits|credit amount|deposits?|in)$/i },
  { key: 'moneyOutColumn', re: /^(money out|debit|debits|debit amount|withdrawals?|out)$/i },
  { key: 'balanceColumn', re: /^(balance|running balance|available balance|closing balance)$/i },
  { key: 'feeColumn', re: /^(fees?|charges?|service fee)$/i },
];

/** Guess the delimiter, header row and column mapping of a bank CSV export. */
export function sniffCsv(text: string): CsvSniff {
  const firstLines = text.replace(/^\uFEFF/, '').split(/\r?\n/).slice(0, 20).join('\n');
  const candidates: CsvTemplate['delimiter'][] = [',', ';', '\t'];
  const delimiter =
    candidates
      .map((d) => ({ d, n: parseCsv(firstLines, d).filter((r) => r.length > 2).length }))
      .sort((a, b) => b.n - a.n)[0]?.d ?? ',';
  const rows = parseCsv(text, delimiter);
  let headerRow = rows.findIndex((r) => r.filter((c) => HEADERS.some((h) => h.re.test(c.trim()))).length >= 2);
  if (headerRow < 0) headerRow = 0;
  const columns = (rows[headerRow] ?? []).map((c) => c.trim());
  const guess: Partial<CsvTemplate> = { delimiter, skipRows: headerRow + 1 };
  columns.forEach((c, i) => {
    const h = HEADERS.find((x) => x.re.test(c));
    if (h && (guess as Record<string, unknown>)[h.key] == null) (guess as Record<string, unknown>)[h.key] = i;
  });
  const sampleRows = rows.slice(headerRow + 1, headerRow + 6);
  if (guess.dateColumn != null) {
    const sample = sampleRows.map((r) => r[guess.dateColumn!]?.trim() ?? '').find(Boolean) ?? '';
    guess.dateFormat = /^\d{4}-\d{2}-\d{2}/.test(sample)
      ? 'YYYY-MM-DD'
      : /^\d{8}$/.test(sample)
        ? 'YYYYMMDD'
        : /^\d{1,2} [A-Za-z]{3}/.test(sample)
          ? 'DD MMM YYYY'
          : 'DD/MM/YYYY';
  }
  return { delimiter, headerRow, columns, sampleRows, guess };
}

function dateFrom(cell: string, fmt: CsvTemplate['dateFormat']): string | null {
  return parseDate(cell.trim(), fmt === 'MM/DD/YYYY' ? 'MDY' : 'DMY');
}

/** Parse a CSV export with a saved column mapping (spec §3 "CSV / OFX fallback"). */
export function parseCsvWithTemplate(text: string, template: CsvTemplate, account: RawAccount): ParsedStatement {
  const rows = parseCsv(text, template.delimiter).slice(template.skipRows);
  const out: RawTransaction[] = [];
  const warnings: string[] = [];
  const cell = (r: string[], i: number | undefined) => (i == null ? undefined : r[i]);
  rows.forEach((r, idx) => {
    const date = dateFrom(cell(r, template.dateColumn) ?? '', template.dateFormat);
    if (!date) return; // totals / blank rows
    let amount: number | null;
    if (template.amountColumn != null) {
      amount = parseAmount(cell(r, template.amountColumn));
    } else {
      const inAmt = Math.abs(parseAmount(cell(r, template.moneyInColumn)) ?? 0);
      const outAmt = Math.abs(parseAmount(cell(r, template.moneyOutColumn)) ?? 0);
      amount = inAmt - outAmt;
    }
    if (amount == null) {
      warnings.push(`Row ${idx + template.skipRows + 1}: couldn't read the amount.`);
      return;
    }
    const fee = Math.abs(parseAmount(cell(r, template.feeColumn)) ?? 0);
    const bal = parseAmount(cell(r, template.balanceColumn));
    out.push({
      date,
      description: (cell(r, template.descriptionColumn) ?? '').replace(/\s+/g, ' ').trim(),
      amount,
      fee,
      ...(bal != null ? { runningBalance: bal } : {}),
      sourceRow: idx + template.skipRows + 1,
    });
  });
  // Many exports list newest first; statements are processed oldest first.
  if (out.length > 1 && out[0]!.date > out[out.length - 1]!.date) out.reverse();
  const first = out[0];
  const last = out[out.length - 1];
  let opening = 0;
  let closing = 0;
  if (first?.runningBalance != null && last?.runningBalance != null) {
    opening = first.runningBalance - first.amount + first.fee;
    closing = last.runningBalance;
  } else {
    closing = out.reduce((s, t) => s + t.amount - t.fee, 0);
    warnings.push('No balance column: opening is assumed to be R0, so balances are not validated.');
  }
  return {
    bank: template.bank,
    account,
    periodFrom: first?.date ?? '',
    periodTo: last?.date ?? '',
    opening,
    closing,
    balanceKnown: last?.runningBalance != null,
    rows: out,
    warnings,
    source: 'csv',
  };
}
