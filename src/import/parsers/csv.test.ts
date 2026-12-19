import { describe, expect, it } from 'vitest';
import type { CsvTemplate } from '../../domain/types';
import { validateStatement } from '../validate';
import { parseCsv, parseCsvWithTemplate, sniffCsv } from './csv';

describe('parseCsv', () => {
  it('handles quotes, embedded commas and newlines, doubled quotes and a BOM', () => {
    const text = '﻿Date,Description,Amount\r\n2026-10-02,"Woolworths, Menlyn",-643.21\n2026-10-03,"Line one\nline two",10\n2026-10-04,"Say ""hi""",1\n';
    expect(parseCsv(text)).toEqual([
      ['Date', 'Description', 'Amount'],
      ['2026-10-02', 'Woolworths, Menlyn', '-643.21'],
      ['2026-10-03', 'Line one\nline two', '10'],
      ['2026-10-04', 'Say "hi"', '1'],
    ]);
  });
});

const ABSA_STYLE = `Account,1234560000
Statement,Cheque Account
Date,Description,Amount,Balance
02/11/2026,"ABSA BANK PAYMENT TO S SAMPLE",-500.00,"1,234.50"
01/11/2026,"SALARY ACME",1734.50,1734.50
`;

const FNB_STYLE = `Date;Description;Money In;Money Out;Balance
2026-10-01;Opening transfer;100,00;;100,00
2026-10-02;KFC;;-50,25;49,75
`;

describe('sniffCsv', () => {
  it('finds the header row below preamble lines and guesses an Absa-style mapping', () => {
    const s = sniffCsv(ABSA_STYLE);
    expect(s.delimiter).toBe(',');
    expect(s.headerRow).toBe(2);
    expect(s.columns).toEqual(['Date', 'Description', 'Amount', 'Balance']);
    expect(s.guess).toMatchObject({ dateColumn: 0, descriptionColumn: 1, amountColumn: 2, balanceColumn: 3, skipRows: 3, dateFormat: 'DD/MM/YYYY' });
  });

  it('detects semicolons and money in/out columns', () => {
    const s = sniffCsv(FNB_STYLE);
    expect(s.delimiter).toBe(';');
    expect(s.guess).toMatchObject({ moneyInColumn: 2, moneyOutColumn: 3, balanceColumn: 4, dateFormat: 'YYYY-MM-DD' });
  });
});

describe('parseCsvWithTemplate', () => {
  it('parses a newest-first export into oldest-first rows that validate', () => {
    const s = sniffCsv(ABSA_STYLE);
    const tpl = { id: 't', name: 'Absa', bank: 'absa', ...s.guess } as CsvTemplate;
    const ps = parseCsvWithTemplate(ABSA_STYLE, tpl, { bank: 'absa', name: 'Absa', accountNumberLast4: '0000' });
    expect(ps.source).toBe('csv');
    expect(ps.rows.map((r) => r.amount)).toEqual([173450, -50000]);
    expect(ps.opening).toBe(0);
    expect(ps.closing).toBe(123450);
    expect(validateStatement(ps).ok).toBe(true);
  });

  it('handles separate money in / out columns with comma decimals', () => {
    const s = sniffCsv(FNB_STYLE);
    const tpl = { id: 't', name: 'FNB', bank: 'other', ...s.guess } as CsvTemplate;
    const ps = parseCsvWithTemplate(FNB_STYLE, tpl, { bank: 'other', name: 'FNB' });
    expect(ps.rows.map((r) => r.amount)).toEqual([10000, -5025]);
    expect(validateStatement(ps).ok).toBe(true);
  });
});
