import { parseAmount } from '../../domain/money';
import type { RawTransaction } from '../../domain/types';
import { cellsFor, findHeader, type Column, type ColumnSpec, type Row } from '../pdf/rows';

/** Cell keys every bank table maps onto. */
export type CellKey = 'date' | 'description' | 'category' | 'in' | 'out' | 'fee' | 'balance';

export interface TableConfig {
  columns: (ColumnSpec & { key: CellKey })[];
  /** Header must match at least this many columns. */
  minHeaderMatches: number;
  /** Parse the date cell; return null when the row doesn't start a transaction. */
  parseDate: (cell: string) => string | null;
  /** Descriptions that are balance markers, not transactions. */
  balanceMarker?: RegExp;
  /** Max vertical distance (pt) for a dateless line to count as a wrapped continuation. */
  wrapGap?: number;
}

export interface TableResult {
  rows: RawTransaction[];
  /** Balance on a "Balance brought forward"/"Opening balance" marker row, if any. */
  markerOpening?: number;
  warnings: string[];
}

/**
 * Generic statement-table walker. For each page it uses the nearest header
 * row above as column geometry, starts a transaction on every row with a date
 * in the date column, and joins dateless lines just below into the description
 * (wrapped rows). Amounts in a continuation line fill empty cells.
 */
export function parseTable(rows: Row[], cfg: TableConfig): TableResult {
  const headers = findHeader(rows, cfg.columns, cfg.minHeaderMatches);
  const warnings: string[] = [];
  if (!headers.length) return { rows: [], warnings: ['Could not find the transaction table header.'] };
  const headerRows = new Set(headers.map((h) => h.row));
  const out: RawTransaction[] = [];
  let markerOpening: number | undefined;
  let current: { tx: Partial<Record<CellKey, string>> & { date: string }; lastY: number; page: number; row: number } | null = null;
  let rowNo = 0;

  const flush = () => {
    if (!current) return;
    const c = current.tx;
    const inAmt = Math.abs(parseAmount(c.in) ?? 0);
    const outAmt = Math.abs(parseAmount(c.out) ?? 0);
    const fee = Math.abs(parseAmount(c.fee) ?? 0);
    const balance = parseAmount(c.balance);
    const description = (c.description ?? '').replace(/\s+/g, ' ').trim();
    if (cfg.balanceMarker?.test(description) && !inAmt && !outAmt && !fee) {
      if (balance != null && markerOpening == null && !out.length) markerOpening = balance;
    } else if (!inAmt && !outAmt && !fee) {
      warnings.push(`Row ${current.row} (${c.date} ${description}) has no amount and was skipped.`);
    } else {
      out.push({
        date: c.date,
        description,
        amount: inAmt - outAmt,
        fee,
        ...(balance != null ? { runningBalance: balance } : {}),
        ...(c.category ? { bankCategory: c.category } : {}),
        sourceRow: current.row,
      });
    }
    current = null;
  };

  let columns: Column[] | null = null;
  let page = -1;
  for (const row of rows) {
    if (row.page !== page) {
      flush();
      page = row.page;
      columns = null;
    }
    if (headerRows.has(row)) {
      flush();
      columns = headers.find((h) => h.row === row)!.columns;
      continue;
    }
    if (!columns) continue;
    const cells = cellsFor(row, columns);
    const date = cells.date ? cfg.parseDate(cells.date) : null;
    if (date) {
      flush();
      rowNo++;
      current = { tx: { ...cells, date }, lastY: row.y, page: row.page, row: rowNo };
      continue;
    }
    // Wrapped continuation: close below the previous line, no date.
    if (current && row.y - current.lastY <= (cfg.wrapGap ?? 14)) {
      for (const [k, v] of Object.entries(cells) as [CellKey, string][]) {
        if (k === 'description' || k === 'date') {
          current.tx.description = `${current.tx.description ?? ''} ${v}`.trim();
        } else if (!current.tx[k]) {
          current.tx[k] = v;
        } else if (k === 'category') {
          current.tx.category = `${current.tx.category} ${v}`;
        }
      }
      current.lastY = row.y;
      continue;
    }
    flush();
  }
  flush();
  return { rows: out, markerOpening, warnings };
}

const AMOUNT_TEXT = '[-−–]?\\s?R?\\s?\\d{1,3}(?:[ ,\\u00a0]\\d{3})*\\.\\d{2}';

/** Find "<label> ... <amount>" anywhere in the text and parse the first amount after it. */
export function findLabelledAmount(text: string, label: RegExp): number | undefined {
  const re = new RegExp(`(?:${label.source})[^\\d\\n\\-−–]{0,30}(${AMOUNT_TEXT})`, 'i');
  const m = text.match(re);
  if (!m?.[1]) return undefined;
  return parseAmount(m[1]) ?? undefined;
}
