import { parseDate } from '../../domain/dates';
import { parseAmount } from '../../domain/money';
import type { BankId, ParsedStatement, RawTransaction } from '../../domain/types';

/** Value of an OFX tag in either SGML (`<TAG>value`) or XML (`<TAG>value</TAG>`) form. */
function tag(block: string, name: string): string | undefined {
  const m = block.match(new RegExp(`<${name}>([^<\\r\\n]*)`, 'i'));
  return m?.[1]?.trim();
}

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");

/** Parse OFX/QFX bank statements (SGML 1.x or XML 2.x). */
export function parseOfx(text: string, bank: BankId = 'other'): ParsedStatement {
  const warnings: string[] = [];
  const blocks = text.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>/i)[0] ?? b);
  const rows: RawTransaction[] = [];
  blocks.forEach((b, i) => {
    const dt = tag(b, 'DTPOSTED');
    const date = dt ? parseDate(dt.slice(0, 8)) : null;
    const amount = parseAmount(tag(b, 'TRNAMT'));
    if (!date || amount == null) {
      warnings.push(`Transaction ${i + 1} is missing a date or amount.`);
      return;
    }
    const name = decode(tag(b, 'NAME') ?? '');
    const memo = decode(tag(b, 'MEMO') ?? '');
    const description = [name, memo && memo !== name ? memo : ''].filter(Boolean).join(' ').trim();
    rows.push({ date, description, amount, fee: 0, sourceRow: i + 1 });
  });
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.sourceRow - b.sourceRow);
  const ledger = text.match(/<LEDGERBAL>([\s\S]*?)(?:<\/LEDGERBAL>|<AVAILBAL>|$)/i)?.[1] ?? '';
  const closing = parseAmount(tag(ledger, 'BALAMT')) ?? 0;
  const net = rows.reduce((s, r) => s + r.amount, 0);
  const acctId = tag(text, 'ACCTID')?.replace(/\D/g, '');
  const type = tag(text, 'ACCTTYPE');
  const start = tag(text, 'DTSTART');
  const end = tag(text, 'DTEND');
  if (!ledger) warnings.push('No ledger balance in the file; balances are not validated.');
  return {
    bank,
    account: {
      bank,
      name: `${bank === 'other' ? 'Bank' : bank} account`,
      ...(acctId ? { accountNumberLast4: acctId.slice(-4) } : {}),
      type: /CREDITLINE|CREDITCARD/i.test(type ?? '') || /<CCACCTFROM>/i.test(text) ? 'credit_card' : 'transactional',
    },
    periodFrom: (start && parseDate(start.slice(0, 8))) || rows[0]?.date || '',
    periodTo: (end && parseDate(end.slice(0, 8))) || rows[rows.length - 1]?.date || '',
    opening: closing - net,
    closing,
    balanceKnown: !!ledger && parseAmount(tag(ledger, 'BALAMT')) != null,
    rows,
    warnings,
    source: 'ofx',
  };
}
