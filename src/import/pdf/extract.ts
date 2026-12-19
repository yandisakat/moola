// The legacy build bundles polyfills (Promise.try, Map#getOrInsertComputed, …) that
// pdf.js 6 relies on, so statements still parse on older iOS Safari and in Node 22.
import { getDocument, GlobalWorkerOptions, PasswordException, PasswordResponses } from 'pdfjs-dist/legacy/build/pdf.mjs';
// Vite emits the worker as a hashed asset (cached by the service worker for offline use).
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { TextItem as PdfTextItem, TextMarkedContent } from 'pdfjs-dist/types/src/display/api';

/** A positioned run of text on a PDF page. y grows downwards from the page top. */
export interface TextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  page: number;
}

export class PdfPasswordError extends Error {
  constructor(public readonly reason: 'needed' | 'incorrect') {
    super(reason === 'needed' ? 'This statement is password-protected.' : 'That password did not open the statement.');
    this.name = 'PdfPasswordError';
  }
}

let workerConfigured = false;
function configureWorker(): void {
  if (workerConfigured) return;
  workerConfigured = true;
  if (typeof window === 'undefined') {
    // Node (tests, scripts): pdf.js runs a "fake worker" in-process by importing this module.
    GlobalWorkerOptions.workerSrc = 'pdfjs-dist/legacy/build/pdf.worker.mjs';
  } else {
    GlobalWorkerOptions.workerSrc = workerUrl;
  }
}

/** True when the bytes start with the `%PDF-` signature. */
export function isPdf(bytes: ArrayBuffer | Uint8Array): boolean {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d;
}

const isTextItem = (i: PdfTextItem | TextMarkedContent): i is PdfTextItem => 'str' in i;

/**
 * Extract every text run with its position. Nothing leaves the device: the
 * PDF is parsed locally, fonts aren't loaded and XFA/scripting is disabled.
 */
export async function extractTextItems(data: ArrayBuffer, opts: { password?: string } = {}): Promise<TextItem[]> {
  configureWorker();
  // pdf.js transfers (detaches) the buffer it is given, so pass a copy.
  const task = getDocument({
    data: new Uint8Array(data.slice(0)),
    password: opts.password,
    disableFontFace: true,
    enableXfa: false,
    useSystemFonts: false,
    verbosity: 0,
  });
  let doc;
  try {
    doc = await task.promise;
  } catch (err) {
    if (err instanceof PasswordException || (err as { name?: string })?.name === 'PasswordException') {
      const code = (err as { code?: number }).code;
      throw new PdfPasswordError(code === PasswordResponses.INCORRECT_PASSWORD ? 'incorrect' : 'needed');
    }
    throw err;
  }
  try {
    const out: TextItem[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      for (const item of content.items) {
        if (!isTextItem(item) || !item.str.trim()) continue;
        const [, , , , e, f] = item.transform as number[];
        out.push({
          str: item.str,
          x: e ?? 0,
          y: viewport.height - (f ?? 0),
          width: item.width,
          height: item.height,
          page: p,
        });
      }
      page.cleanup();
    }
    return out;
  } finally {
    await task.destroy();
  }
}
