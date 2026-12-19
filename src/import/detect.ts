import type { BankId, CsvTemplate, ParsedStatement } from '../domain/types';
import { extractTextItems, isPdf, PdfPasswordError, type TextItem } from './pdf/extract';
import { groupRows, rowsText } from './pdf/rows';
import { parseCapitec } from './parsers/capitec';
import { parseCsvWithTemplate, sniffCsv, type CsvSniff } from './parsers/csv';
import { parseGoTyme } from './parsers/gotyme';
import { parseOfx } from './parsers/ofx';

/** Identify the bank from statement header text (first page is enough). */
export function detectBank(input: string | TextItem[]): BankId | null {
  const text = (typeof input === 'string' ? input : rowsText(groupRows(input.filter((i) => i.page === 1)))).slice(0, 4000);
  // The bank's own name sits in the header; check the top first so a row like
  // "Payment from Capitec" on a GoTyme statement doesn't win.
  for (const chunk of [text.slice(0, 600), text]) {
    if (/go\s?tyme|tyme\s?bank/i.test(chunk)) return 'gotyme';
    if (/capitec/i.test(chunk)) return 'capitec';
    if (/african bank/i.test(chunk)) return 'african_bank';
    if (/\babsa\b/i.test(chunk)) return 'absa';
  }
  return null;
}

export type FileParseResult =
  | { kind: 'parsed'; statement: ParsedStatement; fileName: string }
  | { kind: 'needs_mapping'; fileName: string; text: string; sniff: CsvSniff; bank: BankId | null }
  | { kind: 'needs_password'; fileName: string; reason: 'needed' | 'incorrect' }
  | { kind: 'unsupported_pdf'; fileName: string; bank: BankId | null; message: string }
  | { kind: 'error'; fileName: string; message: string };

export interface ParseFileOptions {
  password?: string;
  /** Saved CSV templates; one matching the file's bank and header layout is applied automatically. */
  csvTemplates?: CsvTemplate[];
}

const decoder = () => new TextDecoder('utf-8');

/** Dispatch a statement file to the right parser by content and extension. */
export async function parseStatementFile(
  file: { name: string; bytes: ArrayBuffer },
  opts: ParseFileOptions = {},
): Promise<FileParseResult> {
  const { name, bytes } = file;
  try {
    if (isPdf(bytes)) {
      const items = await extractTextItems(bytes, opts.password ? { password: opts.password } : {});
      const bank = detectBank(items);
      if (bank === 'capitec') return { kind: 'parsed', statement: { ...parseCapitec(items), fileName: name }, fileName: name };
      if (bank === 'gotyme') return { kind: 'parsed', statement: { ...parseGoTyme(items), fileName: name }, fileName: name };
      const label = bank === 'absa' ? 'Absa' : bank === 'african_bank' ? 'African Bank' : 'this bank';
      return {
        kind: 'unsupported_pdf',
        fileName: name,
        bank,
        message: `PDF statements from ${label} aren't supported yet. Download a CSV or OFX export from online banking and import that instead.`,
      };
    }
    const text = decoder().decode(bytes);
    if (/<OFX>|OFXHEADER/i.test(text.slice(0, 2000))) {
      return { kind: 'parsed', statement: { ...parseOfx(text, detectBank(text) ?? 'other'), fileName: name }, fileName: name };
    }
    if (/\.(csv|txt|tsv)$/i.test(name) || text.includes(',') || text.includes(';')) {
      const sniff = sniffCsv(text);
      const bank = detectBank(`${name}\n${text.slice(0, 500)}`);
      const template = opts.csvTemplates?.find(
        (t) =>
          (bank == null || t.bank === bank) &&
          t.delimiter === sniff.delimiter &&
          t.skipRows === sniff.headerRow + 1 &&
          t.dateColumn === sniff.guess.dateColumn &&
          t.descriptionColumn === sniff.guess.descriptionColumn,
      );
      if (template) {
        const statement = parseCsvWithTemplate(text, template, { bank: template.bank, name: template.name });
        return { kind: 'parsed', statement: { ...statement, fileName: name }, fileName: name };
      }
      return { kind: 'needs_mapping', fileName: name, text, sniff, bank };
    }
    return { kind: 'error', fileName: name, message: "This doesn't look like a PDF, CSV or OFX statement." };
  } catch (err) {
    if (err instanceof PdfPasswordError) return { kind: 'needs_password', fileName: name, reason: err.reason };
    return { kind: 'error', fileName: name, message: err instanceof Error ? err.message : String(err) };
  }
}
