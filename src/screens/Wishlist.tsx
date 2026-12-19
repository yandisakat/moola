import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { useModel } from '../app/useModel';
import { db } from '../db/db';
import { fmtShort } from '../domain/dates';
import { letGoTotal, wishImpactDays, wishStatus } from '../domain/engine';
import { newId } from '../domain/id';
import { formatRand, formatRandWhole } from '../domain/money';
import type { WishItem } from '../domain/types';
import { Field, Ring, Sheet } from '../ui/components';
import { Icon } from '../ui/Icon';
import { MoneyInput } from '../ui/MoneyInput';
import { useToast } from '../ui/toast';

/** Ticks every minute so countdowns stay current. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function Wishlist() {
  const m = useModel();
  const items = useLiveQuery(() => db.wishlist.orderBy('addedAt').reverse().toArray(), []);
  const now = useNow();
  const [adding, setAdding] = useState(false);
  const toast = useToast();

  const impacts = useMemo(() => {
    if (!m || !items) return new Map<string, number>();
    return new Map(items.filter((i) => !i.decision).map((i) => [i.id, wishImpactDays(m.plan, i.amount, m.today)]));
  }, [m, items]);

  if (!m || !items) return null;
  const shopping = m.plan.rules.shopping;
  const open = items.filter((i) => !i.decision);
  const letGo = letGoTotal(items, now.getFullYear());

  const decide = async (item: WishItem, decision: WishItem['decision']) => {
    await db.wishlist.put({ ...item, decision, decidedAt: new Date().toISOString() });
    toast(decision === 'let_go' ? `Let go. ${formatRandWhole(item.amount)} stays in the plan.` : 'Enjoy it. Add it as an expense when it shows on a statement.');
  };

  return (
    <div className="scr">
      <div className="top">
        <div className="t1">
          <span className="eyebrow">Anything over {formatRandWhole(shopping.waitHoursOver)} waits three days</span>
          <h1>72-hour list</h1>
        </div>
        <button className="btn btn-primary btn-icon" aria-label="Add item" onClick={() => setAdding(true)}>
          <Icon name="plus" />
        </button>
      </div>
      {open.length === 0 && <p className="muted">Nothing waiting. Add something you're tempted by and decide in three days.</p>}
      {open.map((item) => {
        const st = wishStatus(item, now, shopping);
        const days = impacts.get(item.id) ?? 0;
        const impact = days > 0 ? `Buying it moves the card-clear date by about ${days} day${days === 1 ? '' : 's'}.` : 'The card is clear, so this comes out of goal money.';
        return (
          <article key={item.id} className="wish">
            <div className="wh">
              {st.ready ? (
                <span className="ic s" style={{ width: 64, height: 64 }}>
                  <Icon name="hourglass" />
                </span>
              ) : (
                <Ring p={st.elapsed * 100} size={64} width={6} tone="a" label={`${st.hoursLeft} hours left`}>
                  <b>{st.hoursLeft}h</b>
                </Ring>
              )}
              <div className="grow">
                {st.ready && <span className="kick">Timer's done</span>}
                <h4>{item.name}</h4>
                <span className="b num">{formatRandWhole(item.amount)}</span>
                {!st.ready && (
                  <span className="s13 muted">
                    Added {fmtShort(item.addedAt.slice(0, 10))}, {new Date(item.addedAt).toLocaleTimeString('en-ZA', { hour: 'numeric', minute: '2-digit' })}
                  </span>
                )}
              </div>
            </div>
            <div className="imp">
              {impact}
              {st.afterHours && ' Added after 9pm, so give it the full three days.'}
            </div>
            {st.ready && (
              <>
                <h4 style={{ fontSize: 20 }}>Still want it?</h4>
                <div className="acts">
                  <button className="btn btn-secondary" onClick={() => void decide(item, 'let_go')}>
                    Let it go
                  </button>
                  <button className="btn btn-primary" onClick={() => void decide(item, 'bought')}>
                    Yes, buy it
                  </button>
                </div>
              </>
            )}
            {!st.ready && (
              <button className="btn btn-ghost" style={{ alignSelf: 'flex-start' }} onClick={() => void decide(item, 'let_go')}>
                Let it go now
              </button>
            )}
          </article>
        );
      })}
      {letGo.count > 0 && (
        <div className="callout s">
          <span className="ic">
            <Icon name="leaf" />
          </span>
          <b>
            {formatRand(letGo.total, { cents: false })} let go this year, across {letGo.count} thing{letGo.count === 1 ? '' : 's'}.
          </b>
          <p>That money stayed with your goals.</p>
        </div>
      )}
      <AddWish open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}

function AddWish({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState(0);
  return (
    <Sheet open={open} onClose={onClose} title="Add to the 72-hour list">
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void db.wishlist.add({ id: newId(), name: name.trim(), amount, addedAt: new Date().toISOString() }).then(() => {
            setName('');
            setAmount(0);
            onClose();
          });
        }}
      >
        <Field label="What is it?">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} required placeholder="e.g. Running shoes" />
        </Field>
        <Field label="Price">
          <MoneyInput value={amount} onChange={setAmount} />
        </Field>
        <p className="s13 muted">Several buys on one day that add up past the limit count as one.</p>
        <button className="btn btn-primary" disabled={!name.trim() || !amount}>
          Start the 72 hours
        </button>
      </form>
    </Sheet>
  );
}
