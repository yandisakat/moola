import { describe, expect, it } from 'vitest';
import { layout } from '../__fixtures__/layout';
import { cellsFor, findHeader, groupRows, stripRepeated } from './rows';

describe('rows', () => {
  const items = layout([
    [
      [{ text: 'Bank header', x: 10 }],
      [{ text: 'Date', x: 10 }, { text: 'Description', x: 80 }, { text: 'Amount', x: 300, align: 'right' }, { text: 'Balance', x: 400, align: 'right' }],
      [{ text: '01/10/2026', x: 10 }, { text: 'Spur', x: 80 }, { text: '-120.00', x: 300, align: 'right' }, { text: '1 000.00', x: 400, align: 'right' }],
      [{ text: 'Page 1 of 2', x: 10 }],
    ],
    [
      [{ text: 'Bank header', x: 10 }],
      [{ text: 'Date', x: 10 }, { text: 'Description', x: 80 }, { text: 'Amount', x: 300, align: 'right' }, { text: 'Balance', x: 400, align: 'right' }],
      [{ text: 'Page 2 of 2', x: 10 }],
    ],
  ]);

  it('groups items into left-to-right rows per page', () => {
    const rows = groupRows(items);
    expect(rows.map((r) => r.text)).toEqual([
      'Bank header',
      'Date Description Amount Balance',
      '01/10/2026 Spur -120.00 1 000.00',
      'Page 1 of 2',
      'Bank header',
      'Date Description Amount Balance',
      'Page 2 of 2',
    ]);
  });

  it('strips repeated headers and footers but keeps table headers', () => {
    const rows = stripRepeated(groupRows(items));
    expect(rows.map((r) => r.text)).toEqual(['Date Description Amount Balance', '01/10/2026 Spur -120.00 1 000.00', 'Date Description Amount Balance']);
  });

  it('maps cells to header columns', () => {
    const rows = groupRows(items);
    const [h] = findHeader(rows, [
      { key: 'date', label: /^Date$/, align: 'left' },
      { key: 'description', label: /^Description$/, align: 'left' },
      { key: 'amount', label: /^Amount$/, align: 'right' },
      { key: 'balance', label: /^Balance$/, align: 'right' },
    ]);
    expect(cellsFor(rows[2]!, h!.columns)).toEqual({ date: '01/10/2026', description: 'Spur', amount: '-120.00', balance: '1 000.00' });
  });
});
