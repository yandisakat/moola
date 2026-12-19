import { updateSettings } from '../db/repo';
import { RestoreFlow } from './RestoreFlow';

export function Welcome() {
  return (
    <main className="center">
      <div className="brand" style={{ fontSize: 44 }}>
        Moola
      </div>
      <h1 style={{ fontSize: 28 }}>Know what's left until payday.</h1>
      <p className="muted">
        Everything stays on this phone. Load your plan file or a backup to start, or begin with an empty plan and set it
        up in Settings.
      </p>
      <div style={{ width: '100%' }}>
        <RestoreFlow onDone={() => undefined} />
      </div>
      <button className="btn btn-ghost" onClick={() => void updateSettings({ onboarded: true })}>
        Start with an empty plan
      </button>
    </main>
  );
}
