import type { PlanData } from '../domain/types';
import { decryptJson, encryptJson, isEncryptedEnvelope } from './crypto';
import { exportAll, importAll, savePlan, type BackupData } from './repo';

export interface BackupFile {
  format: 'moola-backup';
  v: 1;
  createdAt: string;
  data: BackupData;
}

export type RestoreFile =
  | { kind: 'backup'; backup: BackupFile }
  | { kind: 'plan'; plan: PlanData }
  | { kind: 'encrypted'; parsed: unknown };

const isPlan = (x: unknown): x is PlanData =>
  typeof x === 'object' && x !== null && (x as PlanData).version === 1 && Array.isArray((x as PlanData).budgetLines);
const isBackup = (x: unknown): x is BackupFile =>
  typeof x === 'object' && x !== null && (x as BackupFile).format === 'moola-backup';

/** Work out what kind of file the user picked. */
export function readRestoreFile(text: string): RestoreFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('This file is not a Moola backup or plan file.');
  }
  if (isEncryptedEnvelope(parsed)) return { kind: 'encrypted', parsed };
  if (isBackup(parsed)) return { kind: 'backup', backup: parsed };
  if (isPlan(parsed)) return { kind: 'plan', plan: parsed };
  throw new Error('This file is not a Moola backup or plan file.');
}

export async function decryptRestoreFile(parsed: unknown, passphrase: string): Promise<RestoreFile> {
  if (!isEncryptedEnvelope(parsed)) throw new Error('Not an encrypted file.');
  const inner = await decryptJson(parsed, passphrase);
  if (isBackup(inner)) return { kind: 'backup', backup: inner };
  if (isPlan(inner)) return { kind: 'plan', plan: inner };
  throw new Error('The decrypted file is not a Moola backup.');
}

export async function applyRestore(file: RestoreFile): Promise<void> {
  if (file.kind === 'backup') await importAll(file.backup.data);
  else if (file.kind === 'plan') await savePlan(file.plan);
  else throw new Error('Decrypt the file first.');
}

/** Build an encrypted backup of everything on the device. */
export async function makeEncryptedBackup(passphrase: string): Promise<string> {
  const backup: BackupFile = { format: 'moola-backup', v: 1, createdAt: new Date().toISOString(), data: await exportAll() };
  // Never put the AI key in a backup file.
  const settings = backup.data.settings as { anthropicApiKey?: string }[] | undefined;
  settings?.forEach((s) => delete s.anthropicApiKey);
  return JSON.stringify(await encryptJson(backup, passphrase));
}

/** Hand a file to the user. Uses the share sheet on iOS when available, else a download. */
export async function saveFile(name: string, text: string, type = 'application/json'): Promise<void> {
  const file = new File([text], name, { type });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: name });
      return;
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
