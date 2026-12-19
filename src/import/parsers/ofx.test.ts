import { describe, expect, it } from 'vitest';
import { validateStatement } from '../validate';
import { parseOfx } from './ofx';

const SGML = `OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKACCTFROM><BANKID>632005<ACCTID>1234560000<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST><DTSTART>20261001<DTEND>20261031
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261005120000<TRNAMT>-250.00<NAME>SPUR MENLYN<MEMO>Card purchase</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261002<TRNAMT>1000.00<NAME>Transfer &amp; more</STMTTRN>
</BANKTRANLIST>
<LEDGERBAL><BALAMT>1250.00<DTASOF>20261031</LEDGERBAL>
</STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

const XML = `<?xml version="1.0"?><?OFX OFXHEADER="200"?>
<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><CCACCTFROM><ACCTID>5555666677778888</ACCTID></CCACCTFROM>
<BANKTRANLIST><STMTTRN><DTPOSTED>20261101</DTPOSTED><TRNAMT>-99.90</TRNAMT><NAME>NETFLIX</NAME></STMTTRN></BANKTRANLIST>
<LEDGERBAL><BALAMT>-4500.00</BALAMT></LEDGERBAL></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`;

describe('parseOfx', () => {
  it('parses SGML OFX, sorting by date and decoding entities', () => {
    const ps = parseOfx(SGML, 'absa');
    expect(ps.source).toBe('ofx');
    expect(ps.account).toMatchObject({ accountNumberLast4: '0000', type: 'transactional' });
    expect(ps.rows).toEqual([
      expect.objectContaining({ date: '2026-10-02', amount: 100000, description: 'Transfer & more' }),
      expect.objectContaining({ date: '2026-10-05', amount: -25000, description: 'SPUR MENLYN Card purchase' }),
    ]);
    expect(ps.periodFrom).toBe('2026-10-01');
    expect(ps.closing).toBe(125000);
    expect(ps.opening).toBe(50000);
    expect(validateStatement(ps).ok).toBe(true);
  });

  it('parses XML OFX credit card statements', () => {
    const ps = parseOfx(XML);
    expect(ps.account).toMatchObject({ accountNumberLast4: '8888', type: 'credit_card' });
    expect(ps.rows[0]).toMatchObject({ amount: -9990, description: 'NETFLIX' });
    expect(ps.closing).toBe(-450000);
  });
});
