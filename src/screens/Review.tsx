import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState, type PointerEvent } from 'react';
import { Link } from 'react-router';
import { db } from '../db/db';
import { CATEGORIES, CATEGORY_BY_ID, categoryName } from '../domain/categories';
import { fmtShort } from '../domain/dates';
import { formatRand } from '../domain/money';
import type { Account, Transaction } from '../domain/types';
import { extractMerchant, ruleFromCorrection } from '../import/categorise';
import { BackBar, Chip, Toggle } from '../ui/components';
import { Icon } from '../ui/Icon';
import { useToast } from '../ui/toast';

const COMMON = ['restaurants', 'takeaways', 'groceries', 'gifts', 'pharmacy', 'toiletries', 'shopping'];
const SWIPE = 110;

/** Review queue (spec §3 step 6.4, §6 screen 7): swipe right to confirm, left to skip. */
export function Review() {
  const queue = useLiveQuery(async () => {
    const rows = await db.transactions.filter((t) => !!t.needsReview).toArray();
    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, []);
  const accounts = useLiveQuery(() => db.accounts.toArray(), []);
  const [skipped, setSkipped] = useState<string[]>([]);

  if (!queue || !accounts) return null;
  const pending = queue.filter((t) => !skipped.includes(t.id));
  const current = pending[0];

  return (
    <div className="scr">
      <BackBar to="/import" label="Import" right={queue.length > 0 && <Chip tone="out">{Math.min(queue.length - pending.length + 1, queue.length)} of {queue.length}</Chip>} />
      {current ? (
        <>
          <h1 style={{ fontSize: 34, lineHeight: 1.1 }}>Quick check on {pending.length === 1 ? 'one' : pending.length < 10 ? ['', '', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][pending.length] : pending.length}</h1>
          <ReviewCard
            key={current.id}
            tx={current}
            account={accounts.find((a) => a.id === current.accountId)}
            onSkip={() => setSkipped((s) => [...s, current.id])}
          />
          <div className="hint" aria-hidden="true">
            <Icon name="move-right" />
            Swipe right to confirm, left to skip
          </div>
          {pending.length > 1 && (
            <section className="sec">
              <span className="day">Up next</span>
              <div className="list">
                {pending.slice(1, 4).map((t) => (
                  <div key={t.id} className="li">
                    <span className="ic">
                      <Icon name={CATEGORY_BY_ID.get(t.categoryId ?? '')?.icon ?? 'circle-help'} />
                    </span>
                    <div className="grow">
                      <span className="t">{t.merchant ?? extractMerchant(t.descriptionRaw)}</span>
                      <span className="s">{hint(t)}</span>
                    </div>
                    <div className={`r${t.amount > 0 ? ' pos' : ''}`}>{formatRand(t.amount, { sign: true, cents: true })}</div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      ) : (
        <div className="stack">
          <h1 style={{ fontSize: 34 }}>All checked.</h1>
          <p className="muted">{skipped.length ? `${skipped.length} skipped for now. They'll be here next time.` : 'Nothing waiting for review.'}</p>
          <Link to="/" className="btn btn-primary">
            Back to Home
          </Link>
        </div>
      )}
    </div>
  );
}

function hint(t: Transaction) {
  if (t.flags?.includes('suggest_split')) return `${categoryName(t.categoryId)} · might be a split`;
  if (t.amount > 0) return 'Repayment or own transfer?';
  return categoryName(t.categoryId);
}

function ReviewCard({ tx, account, onSkip }: { tx: Transaction; account?: Account; onSkip: () => void }) {
  const merchant = tx.merchant ?? extractMerchant(tx.descriptionRaw);
  const [cat, setCat] = useState(tx.categoryId ?? 'uncategorised');
  const [transfer, setTransfer] = useState(tx.isTransfer);
  const [always, setAlways] = useState(true);
  const [dx, setDx] = useState(0);
  const start = useRef<number | null>(null);
  const toast = useToast();
  const options = [...new Set([tx.categoryId ?? '', ...(tx.amount > 0 ? ['income-other', 'refund'] : COMMON)].filter(Boolean))].slice(0, 5);

  const confirm = async () => {
    await db.transaction('rw', [db.transactions, db.merchantRules], async () => {
      await db.transactions.put({
        ...tx,
        categoryId: transfer ? 'transfer' : cat,
        isTransfer: transfer,
        needsReview: false,
        categorisedBy: 'user',
        confidence: 1,
      });
      if (always) await db.merchantRules.add(ruleFromCorrection(tx, transfer ? 'transfer' : cat, { isTransfer: transfer }));
    });
    toast(always ? `Done. ${merchant} will go to ${transfer ? 'own transfers' : categoryName(cat)} from now on.` : 'Done.');
  };

  const onDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, select, input, a')) return;
    start.current = e.clientX;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => start.current != null && setDx(e.clientX - start.current);
  const onUp = () => {
    if (start.current == null) return;
    start.current = null;
    if (dx > SWIPE) void confirm();
    else if (dx < -SWIPE) onSkip();
    setDx(0);
  };

  const reason =
    tx.aiReason
      ? `${Math.round((tx.confidence ?? 0) * 100)}% sure it's ${categoryName(tx.categoryId)}. ${tx.aiReason}`
      : tx.flags?.includes('suggest_split')
        ? 'Pharmacies often mix medication and toiletries. Confirm as one, or split it in Transactions.'
        : tx.amount > 0
          ? 'Money in from a person. Is it a repayment (income) or one of your own accounts?'
          : `Not sure about this one${tx.categoryId && tx.categoryId !== 'uncategorised' ? `; ${categoryName(tx.categoryId)} is the closest match` : ''}.`;

  return (
    <div
      className="rcard"
      style={{ transform: `translateX(${dx}px) rotate(${dx / 40}deg)`, opacity: 1 - Math.min(0.5, Math.abs(dx) / 400) }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => {
        start.current = null;
        setDx(0);
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <div>
          <h3 style={{ fontSize: 24 }}>{merchant}</h3>
          <span className="s13 muted">
            {fmtShort(tx.date)} · {account?.name ?? ''}
          </span>
        </div>
        <span className="b num" style={{ fontSize: 20 }}>
          {formatRand(tx.amount, { sign: true, cents: true })}
        </span>
      </div>
      <div className="raw">{tx.descriptionRaw}</div>
      <div className="reason">
        <Icon name="sparkles" />
        <span>{reason}</span>
      </div>
      <div className="opts" role="radiogroup" aria-label="Category">
        {options.map((id) => (
          <button key={id} type="button" role="radio" aria-checked={!transfer && cat === id} className={`opt${!transfer && cat === id ? ' on' : ''}`} onClick={() => { setCat(id); setTransfer(false); }}>
            {!transfer && cat === id && <Icon name="check" />}
            {categoryName(id)}
          </button>
        ))}
        <select className="opt" aria-label="Something else" value={options.includes(cat) ? '' : cat} onChange={(e) => e.target.value && (setCat(e.target.value), setTransfer(false))}>
          <option value="">Something else</option>
          {CATEGORIES.filter((c) => c.block !== 'transfer').map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="sw">
        <span>It's an own-account transfer</span>
        <Toggle checked={transfer} onChange={setTransfer} label="Own-account transfer" />
      </div>
      <div className="sw">
        <span>Always do this for {merchant.split(' ').slice(0, 2).join(' ')}</span>
        <Toggle checked={always} onChange={setAlways} label={`Always do this for ${merchant}`} />
      </div>
      <div className="row">
        <button className="btn btn-secondary" style={{ flex: 1 }} onClick={onSkip}>
          Skip
        </button>
        <button className="btn btn-primary" style={{ flex: 2 }} onClick={() => void confirm()}>
          Confirm
        </button>
      </div>
    </div>
  );
}
