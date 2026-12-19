/**
 * Passphrase encryption for backups (spec §9) and PIN hashing, using WebCrypto only.
 * AES-256-GCM with a PBKDF2-SHA-256 derived key (OWASP 2023 iteration count).
 */

export const PBKDF2_ITERATIONS = 600_000;

const enc = new TextEncoder();
const dec = new TextDecoder();

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export const toBase64Url = (bytes: Uint8Array) => toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromBase64Url = (s: string) => fromBase64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));

export const randomBytes = (n: number): Uint8Array<ArrayBuffer> => crypto.getRandomValues(new Uint8Array(n));

async function deriveBits(secret: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<ArrayBuffer> {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, 256);
}

async function aesKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const bits = await deriveBits(passphrase, salt, iterations);
  return crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export interface EncryptedEnvelope {
  format: 'moola-encrypted';
  v: 1;
  kdf: { name: 'PBKDF2-SHA256'; iterations: number; salt: string };
  cipher: 'AES-256-GCM';
  iv: string;
  data: string;
}

export async function encryptJson(value: unknown, passphrase: string, iterations = PBKDF2_ITERATIONS): Promise<EncryptedEnvelope> {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await aesKey(passphrase, salt, iterations);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(value)));
  return {
    format: 'moola-encrypted',
    v: 1,
    kdf: { name: 'PBKDF2-SHA256', iterations, salt: toBase64(salt) },
    cipher: 'AES-256-GCM',
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(ct)),
  };
}

export class WrongPassphraseError extends Error {
  constructor() {
    super('That passphrase does not open this backup.');
    this.name = 'WrongPassphraseError';
  }
}

export async function decryptJson<T = unknown>(env: EncryptedEnvelope, passphrase: string): Promise<T> {
  // The iteration count comes from the file: bound it so a crafted file can't hang the app.
  if (!Number.isInteger(env.kdf.iterations) || env.kdf.iterations < 1_000 || env.kdf.iterations > 5_000_000) {
    throw new Error('This backup uses settings Moola does not recognise.');
  }
  const key = await aesKey(passphrase, fromBase64(env.kdf.salt), env.kdf.iterations);
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(env.iv) }, key, fromBase64(env.data));
    return JSON.parse(dec.decode(pt)) as T;
  } catch {
    throw new WrongPassphraseError();
  }
}

export const isEncryptedEnvelope = (x: unknown): x is EncryptedEnvelope =>
  typeof x === 'object' && x !== null && (x as { format?: unknown }).format === 'moola-encrypted';

/** PIN hash: PBKDF2 with a per-device salt. Returns base64 strings. */
export async function hashPin(pin: string, saltB64?: string): Promise<{ hash: string; salt: string }> {
  const salt = saltB64 ? fromBase64(saltB64) : randomBytes(16);
  const bits = await deriveBits(pin, salt, 200_000);
  return { hash: toBase64(new Uint8Array(bits)), salt: toBase64(salt) };
}

/** Constant-time string compare. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
