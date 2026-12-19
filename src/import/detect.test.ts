import { describe, expect, it } from 'vitest';
import type { CsvTemplate } from '../domain/types';
import { makePdf } from './__fixtures__/minipdf';
import { detectBank, parseStatementFile } from './detect';
import { extractTextItems, isPdf } from './pdf/extract';

const enc = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;

describe('detectBank', () => {
  it.each([
    ['Capitec Bank Main Account Statement', 'capitec'],
    ['GoTyme Bank Statement', 'gotyme'],
    ['TymeBank account', 'gotyme'],
    ['ABSA Bank Cheque Account', 'absa'],
    ['African Bank MyWORLD', 'african_bank'],
    ['Some other bank', null],
  ])('%s → %s', (text, bank) => expect(detectBank(text)).toBe(bank));

  it('prefers the header over bank names in rows', () => {
    expect(detectBank(`GoTyme Bank Statement\n${'x'.repeat(700)}\nPayment from Capitec`)).toBe('gotyme');
  });
});

describe('extractTextItems', () => {
  it('extracts positioned text from a real PDF, y measured from the top', async () => {
    const pdf = makePdf([[{ text: 'Hello', x: 50, y: 100 }, { text: 'World', x: 200, y: 100 }], [{ text: 'Page two', x: 50, y: 50 }]]);
    expect(isPdf(pdf)).toBe(true);
    const items = await extractTextItems(pdf);
    expect(items.map((i) => [i.str, i.page, Math.round(i.x), Math.round(i.y)])).toEqual([
      ['Hello', 1, 50, 100],
      ['World', 1, 200, 100],
      ['Page two', 2, 50, 50],
    ]);
  });
});

describe('parseStatementFile', () => {
  it('routes Absa PDFs to a clear unsupported message', async () => {
    const res = await parseStatementFile({ name: 'absa.pdf', bytes: makePdf([[{ text: 'Absa Bank Statement', x: 50, y: 50 }]]) });
    expect(res.kind).toBe('unsupported_pdf');
    if (res.kind === 'unsupported_pdf') expect(res.message).toMatch(/CSV or OFX/);
  });

  it('asks for a column mapping for a new CSV, then uses a saved template', async () => {
    const csv = 'Date,Description,Amount,Balance\n01/11/2026,SPUR,-100.00,900.00\n';
    const first = await parseStatementFile({ name: 'absa.csv', bytes: enc(csv) });
    expect(first.kind).toBe('needs_mapping');
    if (first.kind !== 'needs_mapping') return;
    const tpl = { id: 't1', name: 'Absa cheque', bank: 'absa', ...first.sniff.guess } as CsvTemplate;
    const second = await parseStatementFile({ name: 'absa.csv', bytes: enc(csv) }, { csvTemplates: [tpl] });
    expect(second.kind).toBe('parsed');
    if (second.kind === 'parsed') expect(second.statement).toMatchObject({ bank: 'absa', fileName: 'absa.csv', opening: 100000 });
  });

  it('parses OFX directly and rejects unknown files', async () => {
    const ofx = 'OFXHEADER:100\n<OFX><STMTTRN><DTPOSTED>20261101<TRNAMT>-5.00<NAME>FEE</STMTTRN><LEDGERBAL><BALAMT>10.00</LEDGERBAL></OFX>';
    expect((await parseStatementFile({ name: 'x.ofx', bytes: enc(ofx) })).kind).toBe('parsed');
    expect((await parseStatementFile({ name: 'x.png', bytes: enc('\x89PNG') })).kind).toBe('error');
  });
});
