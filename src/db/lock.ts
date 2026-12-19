import { fromBase64Url, hashPin, randomBytes, safeEqual, toBase64Url } from './crypto';
import { getSettings, updateSettings } from './repo';

/**
 * App lock (spec §6 settings, §9). A PIN, plus optional Face ID / Touch ID via
 * WebAuthn's platform authenticator. This is a privacy screen for the app; the
 * data itself is protected by iOS device encryption and the browser sandbox.
 */

export async function setPin(pin: string): Promise<void> {
  const { hash, salt } = await hashPin(pin);
  await updateSettings({ pinHash: hash, pinSalt: salt });
}

export async function clearLock(): Promise<void> {
  await updateSettings({ pinHash: undefined, pinSalt: undefined, webauthnCredentialId: undefined });
}

export type PinResult = { ok: true } | { ok: false; waitMs: number };

/** After 5 wrong tries, each further wrong try doubles the wait: 30s, 1m, 2m… up to an hour. */
export function lockoutMs(attempts: number): number {
  return attempts < 5 ? 0 : Math.min(3_600_000, 30_000 * 2 ** (attempts - 5));
}

export async function checkPin(pin: string, now = Date.now()): Promise<PinResult> {
  const s = await getSettings();
  if (!s.pinHash || !s.pinSalt) return { ok: true };
  if (s.pinLockedUntil && now < s.pinLockedUntil) return { ok: false, waitMs: s.pinLockedUntil - now };
  const { hash } = await hashPin(pin, s.pinSalt);
  if (safeEqual(hash, s.pinHash)) {
    await updateSettings({ failedPinAttempts: 0, pinLockedUntil: undefined });
    return { ok: true };
  }
  const attempts = (s.failedPinAttempts ?? 0) + 1;
  const wait = lockoutMs(attempts);
  await updateSettings({ failedPinAttempts: attempts, pinLockedUntil: wait ? now + wait : undefined });
  return { ok: false, waitMs: wait };
}

export async function biometricAvailable(): Promise<boolean> {
  return (
    typeof PublicKeyCredential !== 'undefined' &&
    (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false))
  );
}

export async function enrolBiometric(): Promise<void> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: randomBytes(32),
      rp: { name: 'Moola' },
      user: { id: randomBytes(16), name: 'moola-user', displayName: 'Moola' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error('Face ID was not set up.');
  await updateSettings({ webauthnCredentialId: toBase64Url(new Uint8Array(cred.rawId)) });
}

export async function unlockWithBiometric(): Promise<boolean> {
  const s = await getSettings();
  if (!s.webauthnCredentialId) return false;
  try {
    const res = await navigator.credentials.get({
      publicKey: {
        challenge: randomBytes(32),
        allowCredentials: [{ type: 'public-key', id: fromBase64Url(s.webauthnCredentialId) }],
        userVerification: 'required',
        timeout: 60_000,
      },
    });
    if (res) await updateSettings({ failedPinAttempts: 0, pinLockedUntil: undefined });
    return res !== null;
  } catch {
    return false;
  }
}
