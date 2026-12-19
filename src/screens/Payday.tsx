import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { useModel } from '../app/useModel';
import { db } from '../db/db';
import { fmtShort } from '../domain/dates';
import { confirmSteps, paydayRoutine } from '../domain/engine';
import { formatRand, formatRandWhole } from '../domain/money';
import { cycleFor } from '../domain/paycycle';
import { BackBar, Chip } from '../ui/components';
import { Icon } from '../ui/Icon';

const WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];

export function Payday() {
  const m = useModel();
  // In the first week of a cycle you're doing this payday's moves; after that, show the next payday's.
  const cycleStart = useMemo(() => {
    if (!m) return '';
    return m.progress.day > 7 ? cycleFor(m.cycle.nextPayday, m.settings.paydayDay).start : m.cycle.start;
  }, [m]);
  const ticks = useLiveQuery(() => (cycleStart ? db.paydaySteps.where('cycleStart').equals(cycleStart).toArray() : []), [cycleStart]);

  const routine = useMemo(() => {
    if (!m || !cycleStart) return null;
    const goalsSaved = Object.fromEntries(
      m.plan.goals.flatMap((g) => {
        const acc = m.plan.accounts.find((a) => a.id === g.accountId);
        return acc?.balance != null && acc.type === 'savings_pot' ? [[g.id, acc.balance]] : [];
      }),
    );
    return paydayRoutine({ plan: m.plan, cycleStart, goalsSaved });
  }, [m, cycleStart]);
  const confirmed = useMemo(() => (routine && m ? confirmSteps(routine.steps, m.transactions) : {}), [routine, m]);

  if (!m || !routine || !ticks) return null;
  const tickedKeys = new Set(ticks.filter((t) => t.ticked).map((t) => t.stepKey));
  const state = (key: string) => (confirmed[key] ? 'done' : tickedKeys.has(key) ? 'tick' : '');
  const nConfirmed = routine.steps.filter((s) => state(s.key) === 'done').length;
  const nTicked = routine.steps.filter((s) => state(s.key) === 'tick').length;
  const toGo = routine.steps.length - nConfirmed - nTicked;

  const toggle = (stepKey: string, on: boolean) =>
    db.paydaySteps.put({ id: `${cycleStart}:${stepKey}`, cycleStart, stepKey, ticked: on });

  return (
    <div className="scr">
      <BackBar to="/" label="Home" />
      <div className="t1" style={{ gap: 6 }}>
        <span className="kick">
          {fmtShort(cycleStart)} · {formatRandWhole(routine.income)} in
        </span>
        <h1 style={{ fontSize: 34, lineHeight: 1.1 }}>
          {cycleStart > m.today ? 'Payday is coming.' : "Salary's in."} {WORDS[routine.steps.length] ?? routine.steps.length} moves, about two minutes.
        </h1>
      </div>
      <div className="sec">
        <div className="prog" style={{ '--n': routine.steps.length } as React.CSSProperties} aria-hidden="true">
          {routine.steps.map((s) => (
            <i key={s.key} className={state(s.key) === 'done' ? 'on' : state(s.key) === 'tick' ? 't' : ''} />
          ))}
        </div>
        <span className="s13 muted" role="status">
          {nConfirmed} confirmed · {nTicked} ticked · {toGo} to go
        </span>
      </div>
      <ol className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {routine.steps.map((s, i) => {
          const st = state(s.key);
          return (
            <li key={s.key} className="step">
              <span className={`n ${st}`} aria-hidden="true">
                {st ? <Icon name="check" /> : i + 1}
              </span>
              <h4>{s.title}</h4>
              <p className="d">{s.detail}</p>
              <div className="x">
                {st === 'done' && (
                  <Chip tone="on" icon="circle-check">
                    Seen in an import
                  </Chip>
                )}
                {st === 'tick' && (
                  <>
                    <Chip tone="na" icon="clock">
                      Ticked · waiting for import
                    </Chip>
                    <button className="btn btn-ghost" onClick={() => void toggle(s.key, false)}>
                      Undo
                    </button>
                  </>
                )}
                {!st && (
                  <button className="btn btn-secondary" onClick={() => void toggle(s.key, true)}>
                    Mark as done
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="foot">
        {routine.leftover > 0
          ? `${formatRand(routine.leftover, { cents: false, round: 1 })} stays in Capitec as a buffer.`
          : 'Nothing left over this month. Every rand has a job.'}
      </p>
    </div>
  );
}
