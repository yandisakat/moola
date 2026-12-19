import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { applyAlertAction } from '../app/alertActions';
import { useModel } from '../app/useModel';
import { fmtLongDay, fmtShort, fmtSpan } from '../domain/dates';
import { bounceRisks, cycleActuals, upcomingBills, type Alert } from '../domain/engine';
import { formatRand, formatRandWhole } from '../domain/money';
import { Chip, CycleRing } from '../ui/components';
import { Icon } from '../ui/Icon';
import { useToast } from '../ui/toast';
import { AddExpense } from './Transactions';

export function Home() {
  const m = useModel();
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);

  const spentShare = useMemo(() => {
    if (!m) return 0;
    const b2 = cycleActuals(m.plan, m.transactions, m.cycle.start, m.cycle.end, m.today).blocks.find((b) => b.block === 'variable');
    return b2 && b2.planned > 0 ? b2.actual / b2.planned : 0;
  }, [m]);

  const [bills, risks] = useMemo(() => {
    if (!m) return [[], []] as const;
    const input = { today: m.today, plan: m.plan, transactions: m.transactions, paydayDay: m.settings.paydayDay };
    return [upcomingBills({ ...input, limit: 12 }), bounceRisks(input)] as const;
  }, [m]);

  if (!m) return null;
  const { left, progress } = m;
  const groupedBills = groupBills(bills);

  return (
    <div className="scr">
      <div className="top">
        <div className="t1">
          <span className="eyebrow">{fmtLongDay(m.today)}</span>
          <h2 className="brand" style={{ fontSize: 30 }}>
            Moola
          </h2>
        </div>
        <Link to="/alerts" className="btn btn-secondary btn-icon" aria-label={`Alerts, ${m.alerts.length}`}>
          <Icon name="bell" />
        </Link>
      </div>

      <section className="hero" aria-label="Left to spend">
        <div className="kick">Left to spend</div>
        <div className="hrow">
          <div>
            <div className="big">{formatRandWhole(Math.max(0, left.amount))}</div>
            <div className="until">until {fmtShort(left.until)}</div>
          </div>
          <CycleRing day={progress.day} length={progress.length} spentShare={spentShare} />
        </div>
        {left.amount > 0 ? (
          <div className="rate">
            <span>{formatRandWhole(left.perWeek)} a week</span>
            <i aria-hidden="true" />
            <span>{formatRandWhole(left.perDay)} a day</span>
          </div>
        ) : (
          <p className="rate" style={{ color: 'var(--ink-a2)' }}>
            {left.amount < 0 ? `${formatRandWhole(-left.amount)} short before payday.` : 'Nothing spare before payday.'}
          </p>
        )}
      </section>

      <div className="qa">
        <Link to="/import" className="p">
          <span className="ic">
            <Icon name="file-up" />
          </span>
          Import statement
        </Link>
        <button onClick={() => setAdding(true)}>
          <span className="ic">
            <Icon name="plus" />
          </span>
          Add expense
        </button>
        <Link to="/payday">
          <span className="ic">
            <Icon name="list-checks" />
          </span>
          Payday routine
        </Link>
      </div>

      {m.alerts.length > 0 && (
        <section className="sec" aria-labelledby="alerts-h">
          <div className="sh">
            <h4 id="alerts-h">Worth a look</h4>
            {m.alerts.length > 3 && <Link to="/alerts">All {m.alerts.length}</Link>}
          </div>
          {m.alerts.slice(0, 3).map((a, i) => (
            <AlertCard key={a.key} alert={a} primaryFirst={i === 0} onNavigate={navigate} />
          ))}
        </section>
      )}

      <section className="sec" aria-labelledby="bills-h">
        <div className="sh">
          <h4 id="bills-h">Next bills</h4>
          <Link to="/bills">Schedule</Link>
        </div>
        <div className="list">
          {groupedBills.slice(0, 3).map((b) => (
            <Link key={b.key} to="/bills" className="li">
              <span className={`ic${b.risk ? ' a2' : ''}`}>
                <Icon name={b.icon} />
              </span>
              <div className="grow">
                <span className="t">{b.name}</span>
                <span className="s">{b.when}</span>
              </div>
              <div className="r">
                {formatRand(b.amount, { cents: false, round: 1 })}
                {b.risk && (
                  <Chip tone="behind" icon="circle-alert">
                    Keep in {b.account}
                  </Chip>
                )}
              </div>
            </Link>
          ))}
          {groupedBills.length === 0 && <div className="li muted">No bills in the next few weeks.</div>}
        </div>
      </section>
      <AddExpense open={adding} onClose={() => setAdding(false)} accounts={m.plan.accounts} today={m.today} />
    </div>
  );

  function groupBills(list: typeof bills) {
    // Bills that share a bounce-risk cluster show as one row: "Medical aid + 4 more · 1–3 Dec".
    const out: { key: string; name: string; when: string; amount: number; icon: string; risk: boolean; account: string }[] = [];
    const seen = new Set<string>();
    for (const b of list) {
      if (b.riskKey) {
        if (seen.has(b.riskKey)) continue;
        seen.add(b.riskKey);
        const risk = risks.find((r) => r.key === b.riskKey);
        const count = risk?.items.length ?? 1;
        const acc = m!.plan.accounts.find((a) => a.id === b.occurrence.item.accountId);
        out.push({
          key: b.riskKey,
          name: count > 1 ? `${b.occurrence.item.name} + ${count - 1} more` : b.occurrence.item.name,
          when: risk && risk.from !== risk.to ? fmtSpan(risk.from, risk.to) : fmtShort(b.date),
          amount: risk?.keep ?? b.amount,
          icon: b.occurrence.item.icon ?? 'calendar',
          risk: true,
          account: acc?.bank === 'capitec' ? 'Capitec' : (acc?.name ?? 'account'),
        });
      } else {
        out.push({
          key: `${b.occurrence.item.id}:${b.date}`,
          name: b.occurrence.item.name,
          when: `${fmtShort(b.date)}${b.occurrence.item.kind === 'card_payment' ? ' · minimum' : ''}`,
          amount: b.amount,
          icon: b.occurrence.item.icon ?? 'calendar',
          risk: false,
          account: '',
        });
      }
    }
    return out;
  }
}

export function AlertCard({ alert, primaryFirst, onNavigate }: { alert: Alert; primaryFirst?: boolean; onNavigate: (to: string) => void }) {
  const toast = useToast();
  return (
    <article className="alert">
      <span className={`ic ${alert.kind === 'bounce_risk' || alert.kind === 'card_used' ? 'a2' : 'a'}`}>
        <Icon name={alert.icon} />
      </span>
      <div className="what">{alert.what}</div>
      <div className="why">{alert.why}</div>
      {alert.actions.length > 0 && (
        <div className="acts">
          {alert.actions.map((a, i) => (
            <button
              key={a.label}
              className={`btn ${primaryFirst && i === 0 ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() =>
                void applyAlertAction(alert.key, a.action).then(({ to, message }) => {
                  if (to) onNavigate(to);
                  if (message) toast(message);
                })
              }
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

export function Alerts() {
  const m = useModel();
  const navigate = useNavigate();
  if (!m) return null;
  return (
    <div className="scr">
      <div className="back">
        <Link className="btn btn-secondary btn-icon" to="/" aria-label="Back to Home">
          <Icon name="chevron-left" />
        </Link>
        <span className="eyebrow">Home</span>
      </div>
      <h1>Worth a look</h1>
      {m.alerts.length === 0 && <p className="muted">Nothing needs your attention right now.</p>}
      {m.alerts.map((a) => (
        <AlertCard key={a.key} alert={a} onNavigate={navigate} />
      ))}
    </div>
  );
}
