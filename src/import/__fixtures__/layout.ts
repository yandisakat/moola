/**
 * Synthetic, redacted statement layouts for parser tests. Real statements are
 * never committed (spec §7); these mimic the column geometry, wrapped rows,
 * fees, repeated page headers/footers and summary boxes of each bank.
 */
import type { TextItem } from '../pdf/extract';

const CHAR = 5; // approx width of one character at 10pt

export type Align = 'left' | 'right';
export interface Cell {
  text: string;
  x: number;
  align?: Align;
}

/** A page is a list of lines; each line is a list of cells placed at x. */
export function layout(pages: Cell[][][], lineHeight = 12, top = 40): TextItem[] {
  const items: TextItem[] = [];
  pages.forEach((lines, p) => {
    lines.forEach((cells, i) => {
      const y = top + i * lineHeight;
      for (const c of cells) {
        if (!c.text) continue;
        const width = c.text.length * CHAR;
        items.push({ str: c.text, x: c.align === 'right' ? c.x - width : c.x, y, width, height: 10, page: p + 1 });
      }
    });
  });
  // Shuffle-ish: pdf.js doesn't guarantee reading order.
  return items.reverse();
}

const spaceThousands = (cents: number) => {
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${cents < 0 ? '-' : ''}${whole}.${(abs % 100).toString().padStart(2, '0')}`;
};
const commaThousands = (cents: number, prefix = 'R') => {
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${cents < 0 ? '-' : ''}${prefix}${whole}.${(abs % 100).toString().padStart(2, '0')}`;
};

export interface FixtureRow {
  date: string;
  description: string;
  /** Second line of a wrapped description. */
  wrap?: string;
  category?: string;
  amount: number; // cents, signed
  fee?: number; // cents, positive
}

export interface Fixture {
  items: TextItem[];
  opening: number;
  closing: number;
  moneyIn: number;
  moneyOut: number;
  fees: number;
  balances: number[];
}

function totals(rows: FixtureRow[], opening: number) {
  let bal = opening;
  let moneyIn = 0;
  let moneyOut = 0;
  let fees = 0;
  const balances = rows.map((r) => {
    bal += r.amount - (r.fee ?? 0);
    if (r.amount > 0) moneyIn += r.amount;
    else moneyOut -= r.amount;
    fees += r.fee ?? 0;
    return bal;
  });
  return { balances, moneyIn, moneyOut, fees, closing: bal };
}

// ---------- Capitec ----------

const CAP = { date: 30, desc: 90, cat: 250, in: 375, out: 435, fee: 485, bal: 560 };

export const CAPITEC_ROWS: FixtureRow[][] = [
  [
    { date: '01/10/2026', description: 'Insufficient Funds Fee: Medscheme', category: 'Fees', amount: 0, fee: 300 },
    { date: '01/10/2026', description: 'Insufficient Funds Fee: Gym', category: 'Fees', amount: 0, fee: 300 },
    { date: '01/10/2026', description: 'Insufficient Funds Fee: Cartrack', category: 'Fees', amount: 0, fee: 300 },
    { date: '02/10/2026', description: 'Card Purchase: Woolworths Food', wrap: 'Menlyn Pretoria ZA', category: 'Groceries', amount: -64321 },
    { date: '24/10/2026', description: 'Salary: Example Employer Pty Ltd', category: 'Salary', amount: 3750000 },
    { date: '24/10/2026', description: 'PayShap Payment: Sam S (082…)', category: 'Transfer', amount: -1000000, fee: 100 },
    { date: '24/10/2026', description: 'PayShap Payment: Sam S (082…)', category: 'Transfer', amount: -1000000, fee: 100 },
  ],
  [
    { date: '02/11/2026', description: 'Debit Order: Medscheme Medical', category: 'Medical', amount: -150000 },
    { date: '02/11/2026', description: 'Debit Order: Virgin Active Gym', category: 'Gym', amount: -40000 },
    { date: '02/11/2026', description: 'Debit Order: Cartrack', category: 'Vehicle', amount: -20000 },
    { date: '03/11/2026', description: 'Debit Order: KING PRICE', category: 'Insurance', amount: -45000 },
    { date: '03/11/2026', description: 'Transfer Received from Credit Card', category: 'Transfer', amount: 28000 },
  ],
];

export function capitecFixture(opening = 129150, corruptRow?: number): Fixture {
  const flat = CAPITEC_ROWS.flat();
  const t = totals(flat, opening);
  const header: (page: number, pages: number) => Cell[][] = (page, pages) => [
    [{ text: 'Capitec', x: 30 }, { text: 'Main Account Statement', x: 300 }],
    [{ text: 'Account Number: 1052 0000 4321', x: 30 }, { text: `Page ${page} of ${pages}`, x: 500 }],
  ];
  const tableHeader: Cell[] = [
    { text: 'Date', x: CAP.date },
    { text: 'Description', x: CAP.desc },
    { text: 'Category', x: CAP.cat },
    { text: 'Money In', x: CAP.in, align: 'right' },
    { text: 'Money Out', x: CAP.out, align: 'right' },
    { text: 'Fee*', x: CAP.fee, align: 'right' },
    { text: 'Balance', x: CAP.bal, align: 'right' },
  ];
  let k = 0;
  const pages = CAPITEC_ROWS.map((rows, p) => {
    const lines: Cell[][] = [...header(p + 1, CAPITEC_ROWS.length)];
    if (p === 0) {
      lines.push(
        [{ text: 'Statement period: 01/10/2026 to 03/11/2026', x: 30 }],
        [],
        [{ text: 'Opening Balance', x: 30 }, { text: `R${spaceThousands(opening)}`, x: 250, align: 'right' }],
        [{ text: 'Money In', x: 30 }, { text: `R${spaceThousands(t.moneyIn)}`, x: 250, align: 'right' }],
        [{ text: 'Money Out', x: 30 }, { text: `R${spaceThousands(t.moneyOut)}`, x: 250, align: 'right' }],
        [{ text: 'Fees', x: 30 }, { text: `R${spaceThousands(t.fees)}`, x: 250, align: 'right' }],
        [{ text: 'Closing Balance', x: 30 }, { text: `R${spaceThousands(t.closing)}`, x: 250, align: 'right' }],
        [],
        [{ text: 'Scheduled Payments', x: 30 }],
        [{ text: 'Medscheme', x: 30 }, { text: '1 500.00', x: 250, align: 'right' }],
        [],
        [],
      );
    }
    lines.push(tableHeader);
    for (const r of rows) {
      const i = k++;
      const bal = i === corruptRow ? t.balances[i]! + 1000 : t.balances[i]!;
      lines.push([
        { text: r.date, x: CAP.date },
        { text: r.description, x: CAP.desc },
        { text: r.category ?? '', x: CAP.cat },
        { text: r.amount > 0 ? spaceThousands(r.amount) : '', x: CAP.in, align: 'right' },
        { text: r.amount < 0 ? spaceThousands(r.amount) : '', x: CAP.out, align: 'right' },
        { text: r.fee ? spaceThousands(-r.fee) : '', x: CAP.fee, align: 'right' },
        { text: spaceThousands(bal), x: CAP.bal, align: 'right' },
      ]);
      if (r.wrap) lines.push([{ text: r.wrap, x: CAP.desc }]);
    }
    lines.push([], [], [{ text: 'Capitec Bank Limited. Authorised financial services provider.', x: 30 }]);
    return lines;
  });
  return { items: layout(pages), opening, ...t };
}

// ---------- GoTyme ----------

const GT = { date: 30, desc: 100, fee: 330, cr: 410, dr: 480, bal: 565 };

export const GOTYME_ROWS: FixtureRow[][] = [
  [
    { date: '24 Oct 2026', description: 'PayShap – Pay by ShapID, S SAMPLE', amount: 1000000 },
    { date: '24 Oct 2026', description: 'PayShap – Pay by ShapID, S SAMPLE', amount: 1000000 },
    { date: '25 Oct 2026', description: 'POS Purchase MOZAMBIK MENLYN', wrap: '28/10 Card ****1234', amount: -41200 },
    { date: '26 Oct 2026', description: 'POS Purchase KFC MENLYN', amount: -8990 },
    { date: '28 Oct 2026', description: 'Money transferred out for GoalSave events', amount: -50000 },
    { date: '29 Oct 2026', description: 'Money transferred in from GoalSave events', amount: 70000 },
  ],
  [
    { date: '01 Nov 2026', description: 'PAYJUSTNOW', amount: -38330, fee: 200 },
    { date: '02 Nov 2026', description: 'VODACOM PREPAID AIRTIME', amount: -1200 },
    { date: '02 Nov 2026', description: 'POS Purchase MYSTERY TRADING CC', amount: -15000 },
  ],
];

export function gotymeFixture(opening = 20068): Fixture {
  const flat = GOTYME_ROWS.flat();
  const t = totals(flat, opening);
  const header: (page: number) => Cell[][] = (page) => [
    [{ text: 'GoTyme Bank', x: 30 }, { text: 'Bank Statement', x: 300 }],
    [{ text: 'S SAMPLE', x: 30 }, { text: 'Account Number: 1100 2233 4455', x: 300 }],
    [{ text: `Page ${page}`, x: 520 }],
  ];
  const tableHeader: Cell[] = [
    { text: 'Date', x: GT.date },
    { text: 'Details', x: GT.desc },
    { text: 'Fees*(−)', x: GT.fee, align: 'right' },
    { text: 'Credits (+)', x: GT.cr, align: 'right' },
    { text: 'Debits (−)', x: GT.dr, align: 'right' },
    { text: 'Running Balance', x: GT.bal, align: 'right' },
  ];
  let k = 0;
  const pages = GOTYME_ROWS.map((rows, p) => {
    const lines: Cell[][] = [...header(p + 1)];
    if (p === 0) {
      lines.push(
        [{ text: '24 Oct 2026 - 02 Nov 2026', x: 30 }],
        [{ text: 'Opening Balance', x: 30 }, { text: commaThousands(opening), x: 200, align: 'right' }, { text: 'Total Credits', x: 300 }, { text: commaThousands(t.moneyIn), x: 480, align: 'right' }],
        [{ text: 'Closing Balance', x: 30 }, { text: commaThousands(t.closing), x: 200, align: 'right' }, { text: 'Total Debits', x: 300 }, { text: commaThousands(t.moneyOut), x: 480, align: 'right' }],
        [{ text: 'Total Fees', x: 300 }, { text: commaThousands(t.fees), x: 480, align: 'right' }],
        [],
        [],
      );
    }
    lines.push(tableHeader);
    for (const r of rows) {
      const bal = t.balances[k++]!;
      lines.push([
        { text: r.date, x: GT.date },
        { text: r.description, x: GT.desc },
        { text: r.fee ? commaThousands(r.fee) : '', x: GT.fee, align: 'right' },
        { text: r.amount > 0 ? commaThousands(r.amount) : '', x: GT.cr, align: 'right' },
        { text: r.amount < 0 ? commaThousands(-r.amount) : '', x: GT.dr, align: 'right' },
        { text: commaThousands(bal), x: GT.bal, align: 'right' },
      ]);
      if (r.wrap) lines.push([{ text: r.wrap, x: GT.desc }]);
    }
    lines.push([], [], [{ text: 'GoTyme Bank Limited is an authorised financial services provider.', x: 30 }]);
    return lines;
  });
  return { items: layout(pages), opening, ...t };
}
