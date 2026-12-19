import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { db } from '../db/db';
import { usePlan, useSettings, useToday, useTransactions } from '../db/hooks';
import { CATEGORIES, CATEGORY_BY_ID, categoryName } from '../domain/categories';
import { fmtShort } from '../domain/dates';
import { newId } from '../domain/id';
import { formatRand, sum } from '../domain/money';
import { cycleFor } from '../domain/paycycle';
import type { Account, Transaction } from '../domain/types';
import { Chip, Empty, Field, Sheet } from '../ui/components';
import { Icon } from '../ui/Icon';
import { MoneyInput } from '../ui/MoneyInput';
import { useToast } from '../ui/toast';

const FLAG_LABEL: Record<string, string> = {
  card_rule: 'Card rule',
  bnpl: 'BNPL',
  bounced: 'Bounced',
  insufficient_funds: 'Bounced',
  new_debit_order: 'New debit order',
};

export function Transactions() {
  const today = useToday();
  const settings = useSettings();
  const plan = usePlan();
  const [params, setParams] = useSearchParams();
  const range = params.get('range') ?? 'cycle';
  const accountId = params.get('account') ?? '';
  const categoryId = params.get('category') ?? '';
  const hideTransfers = params.get('transfers') === 'hide';
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [adding, setAdding] = useState(false);

  const cycle = cycleFor(today, settings?.paydayDay);
  const txs = useTransactions(range === 'cycle' ? cycle.start : undefined, range === 'cycle' ? cycle.end : undefined);
  const accounts = useMemo(() => new Map((plan?.accounts ?? []).map((a) => [a.id, a])), [plan]);

  const set = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (txs ?? []).filter((t) => {
      if (accountId && t.accountId !== accountId) return false;
      if (categoryId && t.categoryId !== categoryId && !t.splits?.some((s) => s.categoryId === categoryId)) return false;
      if (hideTransfers && t.isTransfer) return false;
      if (!needle) return true;
      const amount = (Math.abs(t.amount) / 100).toFixed(2);
      return (
        t.descriptionRaw.toLowerCase().includes(needle) ||
        (t.merchant ?? '').toLowerCase().includes(needle) ||
        (t.notes ?? '').toLowerCase().includes(needle) ||
        amount.includes(needle.replace(/[r,\s]/g, ''))
      );
    });
  }, [txs, q, accountId, categoryId, hideTransfers]);

  const byDay = useMemo(() => {
    const m = new Map<string, Transaction[]>();
    for (const t of rows) m.set(t.date, [...(m.get(t.date) ?? []), t]);
    return [...m.entries()];
  }, [rows]);

  if (!plan) return null;
  return (
    <div className="scr">
      <div className="top">
        <div className="t1">
          <span className="eyebrow">
            {accountId ? accounts.get(accountId)?.name : 'All accounts'} · {range === 'cycle' ? 'this cycle' : 'all time'}
          </span>
          <h1>Transactions</h1>
        </div>
        <button className="btn btn-primary btn-icon" aria-label="Add expense" onClick={() => setAdding(true)}>
          <Icon name="plus" />
        </button>
      </div>
      <label className="search">
        <Icon name="search" width={18} />
        <span className="sr-only">Search</span>
        <input type="search" placeholder="Search merchant, amount or note" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="filters">
        <button className={`opt${range === 'cycle' ? ' on' : ''}`} onClick={() => set('range', range === 'cycle' ? 'all' : null)}>
          This cycle
        </button>
        <select className="opt" aria-label="Account" value={accountId} onChange={(e) => set('account', e.target.value || null)}>
          <option value="">Accounts</option>
          {plan.accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <select className="opt" aria-label="Category" value={categoryId} onChange={(e) => set('category', e.target.value || null)}>
          <option value="">Category</option>
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button className={`opt${hideTransfers ? ' on' : ''}`} onClick={() => set('transfers', hideTransfers ? null : 'hide')}>
          Hide transfers
        </button>
      </div>
      {txs && rows.length === 0 && <Empty icon="list">No transactions match. Import a statement to see them here.</Empty>}
      {byDay.map(([day, list]) => (
        <section key={day} className="sec" aria-label={fmtShort(day)}>
          <span className="day">{day === today ? `Today · ${fmtShort(day)}` : fmtShort(day)}</span>
          <div className="list">
            {list.map((t) => (
              <TxRow key={t.id} t={t} account={accounts.get(t.accountId)} onClick={() => setEditing(t)} />
            ))}
          </div>
        </section>
      ))}
      {rows.length > 0 && (
        <p className="foot">
          {rows.length} transactions · out {formatRand(-sum(rows.filter((t) => !t.isTransfer && t.amount < 0).map((t) => t.amount)))}
        </p>
      )}
      <TxSheet tx={editing} onClose={() => setEditing(null)} />
      <AddExpense open={adding} onClose={() => setAdding(false)} accounts={plan.accounts} today={today} />
    </div>
  );
}

export function TxRow({ t, account, onClick }: { t: Transaction; account?: Account; onClick?: () => void }) {
  const cat = CATEGORY_BY_ID.get(t.categoryId ?? '');
  const flag = t.flags?.find((f) => FLAG_LABEL[f]);
  const label = t.merchant || t.descriptionRaw;
  return (
    <button className={`li${t.isTransfer ? ' xfer' : ''}`} onClick={onClick}>
      <span className={`ic${flag ? ' a' : ''}`}>
        <Icon name={t.isTransfer ? 'link' : (cat?.icon ?? 'circle-help')} />
      </span>
      <div className="grow">
        <span className="t">{label}</span>
        {t.splits?.length ? (
          <div className="split">
            {t.splits.map((s, i) => (
              <Chip key={i} tone="na">
                {categoryName(s.categoryId)} {formatRand(Math.abs(s.amount))}
              </Chip>
            ))}
          </div>
        ) : (
          <span className="s">
            {t.isTransfer ? 'Own transfer · not spending' : categoryName(t.categoryId)} · {account?.name ?? ''}
          </span>
        )}
      </div>
      <div className={`r${t.amount > 0 ? ' pos' : ''}`}>
        {formatRand(t.amount, { sign: true, cents: true })}
        {flag && <Chip tone={flag === 'card_rule' || flag === 'bounced' ? 'behind' : 'slight'}>{FLAG_LABEL[flag]}</Chip>}
        {t.needsReview && <Chip tone="out">Review</Chip>}
      </div>
    </button>
  );
}

/** Edit category, notes, transfer flag, or split a transaction. */
function TxSheet({ tx, onClose }: { tx: Transaction | null; onClose: () => void }) {
  return (
    <Sheet open={!!tx} onClose={onClose} title={tx?.merchant || 'Transaction'}>
      {tx && <TxForm key={tx.id} tx={tx} onClose={onClose} />}
    </Sheet>
  );
}

function TxForm({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  const [t, setDraft] = useState<Transaction>(() => structuredClone(tx));
  const [error, setError] = useState('');
  const toast = useToast();
  const splitTotal = sum((t.splits ?? []).map((s) => s.amount));

  const save = async () => {
    if (t.splits?.length && splitTotal !== t.amount) {
      // Shown inline: a toast would sit underneath the open sheet.
      setError(`Splits add up to ${formatRand(splitTotal)}, not ${formatRand(t.amount)}.`);
      return;
    }
    await db.transaction('rw', db.transactions, async () => {
      // Turning "own transfer" off un-pairs the other half too.
      if (tx.isTransfer && !t.isTransfer && tx.transferPairId) {
        const other = await db.transactions.get(tx.transferPairId);
        if (other) await db.transactions.put({ ...other, isTransfer: false, transferPairId: undefined, categoryId: other.categoryId === 'transfer' ? 'uncategorised' : other.categoryId, needsReview: true });
      }
      await db.transactions.put({
        ...t,
        transferPairId: t.isTransfer ? t.transferPairId : undefined,
        needsReview: false,
        categorisedBy: 'manual',
        splits: t.splits?.length ? t.splits : undefined,
      });
    });
    toast('Saved.');
    onClose();
  };

  return (
        <div className="stack">
          <div className="raw">{t.descriptionRaw}</div>
          <div className="kv">
            <span>Date</span>
            <span>{fmtShort(t.date)}</span>
            <span>Amount</span>
            <span>{formatRand(t.amount, { sign: true, cents: true })}</span>
            {t.fee > 0 && (
              <>
                <span>Fee</span>
                <span>{formatRand(t.fee, { cents: true })}</span>
              </>
            )}
          </div>
          {!t.splits?.length && (
            <Field label="Category">
              <select className="input" value={t.categoryId ?? 'uncategorised'} onChange={(e) => setDraft({ ...t, categoryId: e.target.value })}>
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.group} · {c.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {t.splits?.map((s, i) => (
            <div key={i} className="row">
              <select className="input" aria-label={`Split ${i + 1} category`} value={s.categoryId} onChange={(e) => setDraft({ ...t, splits: t.splits!.map((x, j) => (j === i ? { ...x, categoryId: e.target.value } : x)) })}>
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <MoneyInput aria-label={`Split ${i + 1} amount`} value={Math.abs(s.amount)} onChange={(v) => setDraft({ ...t, splits: t.splits!.map((x, j) => (j === i ? { ...x, amount: Math.sign(t.amount || -1) * v } : x)) })} />
            </div>
          ))}
          <div className="row">
            <button
              className="btn btn-secondary"
              onClick={() => {
                const base = t.splits?.length ? t.splits : [{ categoryId: t.categoryId ?? 'uncategorised', amount: t.amount }];
                setDraft({ ...t, splits: [...base, { categoryId: 'toiletries', amount: 0 }] });
              }}
            >
              <Icon name="split" />
              Split
            </button>
            {!!t.splits?.length && (
              <span className={`s13 ${splitTotal === t.amount ? 'muted' : 'error'}`}>
                {formatRand(Math.abs(splitTotal))} of {formatRand(Math.abs(t.amount))}
              </span>
            )}
          </div>
          <div className="sw">
            <span className="b">Own-account transfer</span>
            <button className="tog" role="switch" aria-checked={t.isTransfer} aria-label="Own-account transfer" onClick={() => setDraft({ ...t, isTransfer: !t.isTransfer, categoryId: !t.isTransfer ? 'transfer' : t.categoryId === 'transfer' ? (tx.categoryId !== 'transfer' ? tx.categoryId : 'uncategorised') : t.categoryId })} />
          </div>
          <Field label="Note">
            <input className="input" value={t.notes ?? ''} onChange={(e) => setDraft({ ...t, notes: e.target.value })} />
          </Field>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="row">
            {t.source === 'manual' && (
              <button
                className="btn btn-danger"
                onClick={() => {
                  const del = t;
                  void db.transactions.delete(del.id).then(() => toast('Deleted.', { label: 'Undo', run: () => void db.transactions.put(del) }));
                  onClose();
                }}
              >
                <Icon name="trash" />
              </button>
            )}
            <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => void save()}>
              Save
            </button>
          </div>
        </div>
  );
}

export function AddExpense({ open, onClose, accounts, today }: { open: boolean; onClose: () => void; accounts: Account[]; today: string }) {
  const spending = accounts.find((a) => a.role === 'spending') ?? accounts[0];
  const [amount, setAmount] = useState(0);
  const [desc, setDesc] = useState('');
  const [cat, setCat] = useState('groceries');
  const [acc, setAcc] = useState(spending?.id ?? '');
  const [date, setDate] = useState(today);
  const toast = useToast();
  return (
    <Sheet open={open} onClose={onClose} title="Add expense">
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!amount || !acc) return;
          void db.transactions
            .add({
              id: newId('m-'),
              accountId: acc,
              date,
              descriptionRaw: desc || categoryName(cat),
              merchant: desc || undefined,
              amount: -Math.abs(amount),
              fee: 0,
              categoryId: cat,
              isTransfer: false,
              source: 'manual',
              categorisedBy: 'manual',
            })
            .then(() => {
              toast(`Added ${formatRand(amount)}.`);
              setAmount(0);
              setDesc('');
              onClose();
            });
        }}
      >
        <div className="fields">
          <Field label="Amount">
            <MoneyInput value={amount} onChange={setAmount} />
          </Field>
          <Field label="Date">
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="What was it?" full>
            <input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="e.g. Spur Menlyn" />
          </Field>
          <Field label="Category">
            <select className="input" value={cat} onChange={(e) => setCat(e.target.value)}>
              {CATEGORIES.filter((c) => c.block !== 'income' && c.block !== 'transfer').map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Paid from">
            <select className="input" value={acc} onChange={(e) => setAcc(e.target.value)}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <p className="s13 muted">When the statement comes in, its matching row (same account and amount, within 2 days) replaces this one.</p>
        <button className="btn btn-primary" disabled={!amount}>
          Add expense
        </button>
      </form>
    </Sheet>
  );
}
