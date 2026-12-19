import { useRef, useState } from 'react';
import { applyRestore, decryptRestoreFile, readRestoreFile, type RestoreFile } from '../db/backup';
import { WrongPassphraseError } from '../db/crypto';
import { Icon } from '../ui/Icon';

/**
 * Pick a backup (encrypted or not) or a plan file and load it. Used on the
 * welcome screen and in Settings → Data.
 */
export function RestoreFlow({ onDone, confirmReplace }: { onDone: () => void; confirmReplace?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<RestoreFile | null>(null);
  const [pass, setPass] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const finish = async (file: RestoreFile) => {
    if (confirmReplace && !window.confirm('This replaces the data on this device. Continue?')) return;
    await applyRestore(file);
    onDone();
  };

  const onFile = async (f: File | undefined) => {
    setError('');
    if (!f) return;
    try {
      const file = readRestoreFile(await f.text());
      if (file.kind === 'encrypted') setPending(file);
      else await finish(file);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      if (input.current) input.current.value = '';
    }
  };

  const decrypt = async () => {
    if (!pending || pending.kind !== 'encrypted') return;
    setBusy(true);
    setError('');
    try {
      await finish(await decryptRestoreFile(pending.parsed, pass));
    } catch (e) {
      setError(e instanceof WrongPassphraseError ? e.message : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <input
        ref={input}
        type="file"
        accept=".json,.moola,application/json"
        className="sr-only"
        id="restore-file"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      {!pending && (
        <button type="button" className="btn btn-primary btn-block" onClick={() => input.current?.click()}>
          <Icon name="upload" />
          Choose a backup or plan file
        </button>
      )}
      {pending && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void decrypt();
          }}
        >
          <label className="field">
            <span className="lab">This backup is encrypted. Enter its passphrase.</span>
            <input className="input" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} autoFocus />
          </label>
          <button className="btn btn-primary btn-block" disabled={!pass || busy}>
            {busy ? 'Opening…' : 'Open backup'}
          </button>
        </form>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
