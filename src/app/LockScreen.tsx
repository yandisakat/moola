import { useCallback, useEffect, useState } from 'react';
import { checkPin, unlockWithBiometric } from '../db/lock';
import { getSettings } from '../db/repo';
import { Icon } from '../ui/Icon';

const PIN_LENGTH = 4;

export function LockScreen({ biometric, onUnlock }: { biometric: boolean; onUnlock: () => void }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  /** Epoch ms until which the keypad is disabled (persisted lockout from lock.ts). */
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  const tryBiometric = useCallback(async () => {
    if (await unlockWithBiometric()) onUnlock();
  }, [onUnlock]);

  useEffect(() => {
    void getSettings().then((s) => setLockedUntil(s.pinLockedUntil ?? 0));
  }, []);

  useEffect(() => {
    if (biometric) void tryBiometric();
  }, [biometric, tryBiometric]);

  useEffect(() => {
    if (pin.length !== PIN_LENGTH) return;
    void (async () => {
      const res = await checkPin(pin);
      if (res.ok) return onUnlock();
      setPin('');
      if (res.waitMs) {
        setLockedUntil(Date.now() + res.waitMs);
        setNow(Date.now());
      } else setError("That PIN didn't match. Try again.");
    })();
  }, [pin, onUnlock]);

  // Count down while locked out (the lockout itself is stored, so relaunching doesn't skip it).
  const cooling = lockedUntil > now;
  useEffect(() => {
    if (!cooling) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [cooling]);

  const press = (d: string) => {
    if (cooling) return;
    setError('');
    setPin((p) => (p.length < PIN_LENGTH ? p + d : p));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <main className="center">
      <div className="brand" style={{ fontSize: 34 }}>
        Moola
      </div>
      <p className="muted">Enter your PIN</p>
      <div className="pin-dots" aria-label={`${pin.length} of ${PIN_LENGTH} digits entered`} role="status">
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <i key={i} className={i < pin.length ? 'on' : ''} />
        ))}
      </div>
      <p className="error" aria-live="assertive" style={{ minHeight: 20 }}>
        {cooling ? `Too many tries. Try again in ${formatWait(lockedUntil - now)}.` : error}
      </p>
      <div className="keypad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} onClick={() => press(d)} aria-label={d}>
            {d}
          </button>
        ))}
        {biometric ? (
          <button className="ghost" onClick={() => void tryBiometric()} aria-label="Unlock with Face ID">
            <Icon name="fingerprint" />
          </button>
        ) : (
          <span />
        )}
        <button onClick={() => press('0')} aria-label="0">
          0
        </button>
        <button className="ghost" onClick={() => setPin((p) => p.slice(0, -1))} aria-label="Delete">
          <Icon name="chevron-left" />
        </button>
      </div>
    </main>
  );
}

function formatWait(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return s >= 60 ? `${Math.ceil(s / 60)} min` : `${s} s`;
}
