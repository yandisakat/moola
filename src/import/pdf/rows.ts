import type { TextItem } from './extract';

/** One visual line of text: items on the same page with (nearly) the same baseline. */
export interface Row {
  page: number;
  y: number;
  items: TextItem[];
  text: string;
}

/** Group items into rows per page (y within `tolerance`), each sorted left to right. */
export function groupRows(items: TextItem[], tolerance = 2.5): Row[] {
  const sorted = [...items].sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
  const rows: Row[] = [];
  for (const it of sorted) {
    const last = rows[rows.length - 1];
    if (last && last.page === it.page && Math.abs(last.y - it.y) <= tolerance) last.items.push(it);
    else rows.push({ page: it.page, y: it.y, items: [it], text: '' });
  }
  for (const r of rows) {
    r.items.sort((a, b) => a.x - b.x);
    r.text = joinItems(r.items);
  }
  return rows;
}

/** Join runs, inserting a space when there's a visible gap between them. */
export function joinItems(items: TextItem[]): string {
  let s = '';
  let prevEnd = -Infinity;
  for (const it of items) {
    if (s && it.x - prevEnd > 0.5) s += ' ';
    s += it.str;
    prevEnd = it.x + it.width;
  }
  return s.replace(/\s+/g, ' ').trim();
}

export interface Column {
  key: string;
  /** Left edge of the header label. */
  start: number;
  /** Right edge of the header label. */
  end: number;
  align: 'left' | 'right';
}

export interface ColumnSpec {
  key: string;
  /** Regex matched against the header label text. */
  label: RegExp;
  align: 'left' | 'right';
}

/**
 * Find a header row containing all the given labels and return the column
 * geometry. Labels may be split across adjacent items ("Money" "In"), so we
 * match on runs of consecutive items.
 */
export function findHeader(rows: Row[], specs: ColumnSpec[], minMatches = specs.length): { row: Row; columns: Column[] }[] {
  const found: { row: Row; columns: Column[] }[] = [];
  for (const row of rows) {
    const columns: Column[] = [];
    for (const spec of specs) {
      const hit = matchRun(row.items, spec.label);
      if (hit) columns.push({ key: spec.key, start: hit.start, end: hit.end, align: spec.align });
    }
    if (columns.length >= minMatches) found.push({ row, columns: columns.sort((a, b) => a.start - b.start) });
  }
  return found;
}

function matchRun(items: TextItem[], label: RegExp): { start: number; end: number } | null {
  for (let i = 0; i < items.length; i++) {
    let text = '';
    for (let j = i; j < Math.min(items.length, i + 4); j++) {
      text = (text ? `${text} ` : '') + items[j]!.str.trim();
      if (label.test(text.trim())) return { start: items[i]!.x, end: items[j]!.x + items[j]!.width };
    }
  }
  return null;
}

/** Looks like a money amount: `12 345.67`, `10,000`, `-1,234.50`, `(12.00)`, `R5.00`. */
export const AMOUNT_RE = /^[(−–-]?\s?R?\s?\d{1,3}(?:[ ,\u00a0]\d{3})*(?:\.\d{2})?\)?-?$/;

/**
 * Assign each item in a row to a column. Amount-looking items go to the
 * right-aligned column whose right edge is nearest (within `rightTolerance`);
 * everything else goes to the right-most left-aligned column it has passed.
 */
export function cellsFor(row: Row, columns: Column[], rightTolerance = 45): Record<string, string> {
  const right = columns.filter((c) => c.align === 'right');
  const left = columns.filter((c) => c.align === 'left').sort((a, b) => a.start - b.start);
  const cells: Record<string, TextItem[]> = {};
  for (const it of row.items) {
    let col: Column | undefined;
    if (AMOUNT_RE.test(it.str.trim())) {
      let bestDist = Infinity;
      for (const c of right) {
        const d = Math.abs(it.x + it.width - c.end);
        if (d < bestDist && d <= rightTolerance) {
          bestDist = d;
          col = c;
        }
      }
    }
    if (!col) col = [...left].reverse().find((c) => it.x >= c.start - 4) ?? left[0];
    if (!col) continue;
    (cells[col.key] ??= []).push(it);
  }
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(cells)) out[k] = joinItems(v);
  return out;
}

/**
 * Remove rows that repeat on most pages (page headers and footers), keyed by
 * text with digits normalised so "Page 2 of 5" matches "Page 3 of 5".
 */
export function stripRepeated(rows: Row[], minPages = 2, keep: (r: Row) => boolean = isTableHeader): Row[] {
  const pages = new Set(rows.map((r) => r.page));
  if (pages.size < minPages) return rows;
  const seen = new Map<string, Set<number>>();
  const key = (r: Row) => r.text.replace(/\d+/g, '#').toLowerCase();
  for (const r of rows) {
    const k = key(r);
    if (!seen.has(k)) seen.set(k, new Set());
    seen.get(k)!.add(r.page);
  }
  const threshold = Math.max(minPages, Math.ceil(pages.size * 0.6));
  return rows.filter((r) => keep(r) || (seen.get(key(r))?.size ?? 0) < threshold);
}

/** Table header rows repeat on every page too, but we need them for column geometry. */
export const isTableHeader = (r: Row): boolean => /\bdate\b/i.test(r.text) && /balance/i.test(r.text);

/** Text of all rows, one per line (for bank detection). */
export const rowsText = (rows: Row[]): string => rows.map((r) => r.text).join('\n');
