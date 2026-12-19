import { useMemo, useState } from 'react';
import { useModel } from '../app/useModel';
import { addMonths, daysInMonth, fmtShort, fmtSpan, iso, monthName, parts, startOfMonth, weekday } from '../domain/dates';
import { bounceRisks } from '../domain/engine';
import { matchScheduled, type ScheduledMatch, type ScheduledStatus } from '../import/matchScheduled';
import { formatRand } from '../domain/money';
import { paydayFor } from '../domain/paycycle';
import { Chip, Segmented } from '../ui/components';
import { Icon } from '../ui/Icon';

const DOT: Record<ScheduledStatus | 'new', string> = { paid: 'dp', due: 'dd', bounced: 'db', missing: 'db', changed: 'dn', new: 'dn' };
const CHIP: Record<ScheduledStatus, { tone: 'on' | 'na' | 'behind' | 'slight'; label: string; icon?: string }> = {
  paid: { tone: 'on', label: 'Paid' },
  due: { tone: 'na', label: 'Due' },
  bounced: { tone: 'behind', label: 'Bounced', icon: 'circle-alert' },
  missing: { tone: 'slight', label: 'Not seen yet' },
  changed: { tone: 'slight', label: 'Amount changed' },
};

export function Bills() {
  const m = useModel();
  const [which, setWhich] = useState<'this' | 'next'>('this');
  const [selected, setSelected] = useState<string | null>(null);

  const monthStart = useMemo(() => (m ? addMonths(startOfMonth(m.today), which === 'next' ? 1 : 0) : ''), [m, which]);
  const data = useMemo(() => {
    if (!m || !monthStart) return null;
    const { y, m: mo } = parts(monthStart);
    const end = iso(y, mo, daysInMonth(y, mo));
    const result = matchScheduled(m.plan.scheduled, m.transactions, monthStart, end, m.today);
    const risks = bounceRisks({ today: m.today, plan: m.plan, transactions: m.transactions, paydayDay: m.settings.paydayDay });
    const byDay = new Map<string, { matches: ScheduledMatch[]; newTx: typeof result.newRecurring }>();
    const slot = (d: string) => byDay.get(d) ?? byDay.set(d, { matches: [], newTx: [] }).get(d)!;
    for (const x of result.matches) slot(x.occurrence.date).matches.push(x);
    for (const t of result.newRecurring) slot(t.date).newTx.push(t);
    return { y, mo, end, byDay, risks, payday: paydayFor(y, mo, m.settings.paydayDay) };
  }, [m, monthStart]);

  if (!m || !data) return null;
  const { y, mo, byDay, risks } = data;
  const lead = (weekday(monthStart) + 6) % 7; // Monday-first
  const days = Array.from({ length: daysInMonth(y, mo) }, (_, i) => iso(y, mo, i + 1));
  const risk = risks.find((r) => r.kind === 'after_payday') ?? risks[0];
  const listDays = [...byDay.keys()].filter((d) => !selected || d === selected).sort((a, b) => (a < b ? 1 : -1));
  const accName = (id: string) => m.plan.accounts.find((a) => a.id === id)?.name ?? '';
  const nextName = monthName(parts(addMonths(startOfMonth(m.today), 1)).m);

  return (
    <div className="scr">
      <div className="top">
        <div className="t1">
          <span className="eyebrow">Debit orders and pens</span>
          <h1>Bills</h1>
        </div>
        <Segmented
          label="Month"
          value={which}
          onChange={(v) => {
            setWhich(v);
            setSelected(null);
          }}
          options={[
            { value: 'this', label: monthName(parts(m.today).m) },
            { value: 'next', label: nextName },
          ]}
        />
      </div>

      {risk && (
        <div className="callout">
          <span className="ic">
            <Icon name="piggy-bank" />
          </span>
          <b>
            Keep {formatRand(risk.keep, { cents: false, round: 1 })} in {accName(risk.accountId).split(' ')[0]} for {fmtSpan(risk.from, risk.to)}.
          </b>
          <p>
            {listNames(risk.items.map((i) => i.item.name))} go off {risk.kind === 'after_payday' ? "before you'd normally top up" : 'before payday'}.
            {risk.shortfall > 0 && ` Right now that's ${formatRand(risk.shortfall, { cents: false, round: 1 })} short.`}
          </p>
        </div>
      )}

      <div className="cal" role="grid" aria-label={`${monthName(mo, true)} ${y}`}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <span key={i} className="wd" aria-hidden="true">
            {d}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`l${i}`} />
        ))}
        {days.map((d) => {
          const slot = byDay.get(d);
          const dots = [...(slot?.matches.map((x) => DOT[x.status]) ?? []), ...(slot?.newTx.map(() => DOT.new) ?? [])];
          const cls = ['c', d === m.today && 'today', d === data.payday && 'pay', d === selected && 'sel'].filter(Boolean).join(' ');
          return (
            <button
              key={d}
              className={cls}
              aria-label={`${fmtShort(d)}${dots.length ? `, ${dots.length} items` : ''}${d === data.payday ? ', payday' : ''}`}
              aria-pressed={d === selected}
              onClick={() => setSelected(d === selected ? null : d)}
            >
              {parts(d).d}
              <i aria-hidden="true">
                {dots.slice(0, 4).map((c, i) => (
                  <u key={i} className={c} />
                ))}
              </i>
            </button>
          );
        })}
      </div>
      <div className="legend">
        <span>
          <u className="dp" />
          Paid
        </span>
        <span>
          <u className="dd" />
          Due
        </span>
        <span>
          <u className="db" />
          Bounced
        </span>
        <span>
          <u className="dn" />
          New
        </span>
        <span>
          <u style={{ background: 'var(--tint-s)', border: '1px solid var(--fill-s)' }} />
          Payday
        </span>
      </div>

      {listDays.map((d) => {
        const slot = byDay.get(d)!;
        return (
          <section key={d} className="sec" aria-label={fmtShort(d)}>
            <span className="day">{d === m.today ? `Today · ${fmtShort(d)}` : fmtShort(d)}</span>
            <div className="list">
              {slot.newTx.map((t) => (
                <div key={t.id} className="li">
                  <span className="ic a">
                    <Icon name="heart-pulse" />
                  </span>
                  <div className="grow">
                    <span className="t">{t.merchant ?? t.descriptionRaw}</span>
                    <span className="s">Not in the plan yet</span>
                  </div>
                  <div className="r">
                    {formatRand(-t.amount, { cents: true })}
                    <Chip tone="slight">New</Chip>
                  </div>
                </div>
              ))}
              {slot.matches.map((x) => {
                const chip = x.status === 'due' && x.occurrence.date === m.today ? { ...CHIP.due, label: 'Due today' } : CHIP[x.status];
                return (
                  <div key={`${x.occurrence.item.id}:${x.occurrence.date}`} className="li">
                    <span className={`ic ${x.status === 'paid' ? 's' : x.status === 'bounced' ? 'a2' : ''}`}>
                      <Icon name={x.occurrence.item.icon ?? 'calendar'} />
                    </span>
                    <div className="grow">
                      <span className="t">{x.occurrence.item.name}</span>
                      <span className="s">
                        {x.status === 'changed' && x.actual != null
                          ? `Plan says ${formatRand(x.occurrence.item.amount)}`
                          : accName(x.occurrence.item.accountId)}
                      </span>
                    </div>
                    <div className="r">
                      {formatRand(x.actual ?? x.occurrence.item.amount, { cents: true })}
                      <Chip tone={chip.tone} icon={chip.icon}>
                        {chip.label}
                      </Chip>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
      {listDays.length === 0 && <p className="muted">Nothing scheduled{selected ? ' that day' : ''}.</p>}
    </div>
  );
}

function listNames(names: string[]): string {
  const u = [...new Set(names)];
  if (u.length <= 1) return u[0] ?? '';
  return `${u.slice(0, -1).join(', ')} and ${u[u.length - 1]}`;
}
