import { useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useModel } from '../app/useModel';
import { db } from '../db/db';
import { addMonths, fmtMonthShortYear, fmtMonthYear, parts } from '../domain/dates';
import { project, type GoalProjection, type Projection } from '../domain/engine';
import { formatRand, formatRandWhole } from '../domain/money';
import type { Goal, PlanData } from '../domain/types';
import { BackBar, Ring, StatusChip } from '../ui/components';
import { GOAL_STATUS } from '../ui/status';
import { goalSaved } from '../domain/goals';
import { Icon } from '../ui/Icon';
import { LineChart } from '../ui/LineChart';
import { useToast } from '../ui/toast';

const isDebt = (g: Goal) => g.kind === 'debt';


export function Goals() {
  const m = useModel();
  if (!m) return null;
  const { plan, projection, today } = m;
  const goals = plan.goals.filter((g) => g.kind !== 'contribution' || g.monthly);
  const live = goals.filter((g) => g.targetDate >= today);
  const priority = live.find((g) => !isDebt(g) && goalSaved(plan, g) < g.target);
  const card = goals.find(isDebt);
  const rest = goals.filter((g) => g !== priority && g !== card);
  const okCount = goals.filter((g) => {
    const st = projection.goals[g.id]?.status;
    return !st || st === 'on_track' || st === 'slightly_behind';
  }).length;

  return (
    <div className="scr">
      <div className="top">
        <div className="t1">
          <span className="eyebrow">
            {okCount} of {goals.length} on track or close
          </span>
          <h1>Goals</h1>
        </div>
        <Link className="btn btn-secondary btn-icon" to="/settings/goals" aria-label="Add or edit goals">
          <Icon name="plus" />
        </Link>
      </div>
      {priority && <WideGoal g={priority} kick="Priority now" plan={plan} gp={projection.goals[priority.id]} />}
      {card && <CardGoal g={card} plan={plan} projection={projection} kick={priority ? 'Next' : 'Priority now'} />}
      <div className="goals">
        {rest.map((g) => {
          const gp = projection.goals[g.id];
          const st = gp?.status ?? 'on_track';
          const saved = goalSaved(plan, g);
          return (
            <Link key={g.id} to={`/goals/${g.id}`} className="goal">
              <Ring p={(saved / (g.target || 1)) * 100} size={48} width={6} tone={GOAL_STATUS[st].ring} label={`${Math.round((saved / (g.target || 1)) * 100)}% saved`} />
              <h4>{g.name}</h4>
              <span className="gv num">{g.kind === 'contribution' ? `${formatRandWhole(g.monthly ?? g.target)} a month` : formatRandWhole(g.target)}</span>
              <span className="gm">
                {g.kind === 'contribution'
                  ? (g.notes?.split('.')[0] ?? 'Monthly')
                  : `${fmtMonthYear(g.targetDate)}${gp && gp.ratio < 1 ? ` · ${Math.round(gp.ratio * 100)}% projected` : gp?.reachDate ? ` · full ${fmtMonthYear(gp.reachDate)}` : ''}`}
              </span>
              <span style={{ alignSelf: 'flex-start' }}>
                <StatusChip status={st} />
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function WideGoal({ g, kick, plan, gp }: { g: Goal; kick: string; plan: PlanData; gp?: GoalProjection }) {
  const saved = goalSaved(plan, g);
  const pct = Math.round((saved / (g.target || 1)) * 100);
  return (
    <Link to={`/goals/${g.id}`} className="goal wide">
      <Ring p={pct} size={76} tone={GOAL_STATUS[gp?.status ?? 'on_track'].ring} label={`${pct}% saved`}>
        <b>{pct}%</b>
      </Ring>
      <div className="grow" style={{ gap: 4 }}>
        <span className="kick">{kick}</span>
        <h4>{g.name}</h4>
        <span className="gv num">
          {formatRandWhole(saved)} of {formatRandWhole(g.target)}
        </span>
        <span className="gm">{gp?.reachDate ? `Full on ${fmtMonthYear(gp.reachDate)} payday` : `By ${fmtMonthYear(g.targetDate)}`}</span>
      </div>
      <span style={{ alignSelf: 'flex-start' }}>
        <StatusChip status={gp?.status ?? 'on_track'} />
      </span>
    </Link>
  );
}

function CardGoal({ g, plan, projection, kick }: { g: Goal; plan: PlanData; projection: Projection; kick: string }) {
  const debt = plan.debts[0];
  const balance = debt?.balance ?? g.target;
  const paid = Math.max(0, g.target - balance);
  const clear = projection.cardClear;
  const gp = projection.goals[g.id];
  return (
    <Link to={`/goals/${g.id}`} className="goal wide">
      <Ring p={(paid / (g.target || 1)) * 100 || 4} size={76} label={clear ? `Clears ${fmtMonthYear(clear)}` : 'Not clearing in the plan'}>
        {clear ? (
          <>
            <b>{fmtMonthYear(clear).split(' ')[0]}</b>
            {parts(clear).y}
          </>
        ) : (
          <b>—</b>
        )}
      </Ring>
      <div className="grow" style={{ gap: 4 }}>
        <span className="kick">{kick}</span>
        <h4>{g.name}</h4>
        <span className="gv num">{formatRandWhole(balance)} to go</span>
        <span className="gm">{clear ? `Clears on ${fmtMonthYear(clear, true).split(' ')[0]} payday` : 'Not clearing before 2030'}</span>
      </div>
      <span style={{ alignSelf: 'flex-start' }}>
        <StatusChip status={gp?.status ?? 'on_track'} />
      </span>
    </Link>
  );
}

export function GoalDetail() {
  const { id } = useParams();
  const m = useModel();
  const navigate = useNavigate();
  const toast = useToast();

  const g = m?.plan.goals.find((x) => x.id === id);
  const fixes = useMemo(() => (m && g ? waysToClose(m.plan, g, m.projection) : []), [m, g]);
  if (!m) return null;
  if (!g) return <div className="scr"><BackBar to="/goals" label="Goals" /><p>That goal no longer exists.</p></div>;

  const gp = m.projection.goals[g.id];
  const months = m.projection.months.filter((r) => r.month <= addMonths(g.targetDate, isDebt(g) ? 2 : 0));
  const values = months.map((r) => (isDebt(g) ? r.cardBalance : (r.goalBalances[g.id] ?? 0)));
  const status = gp?.status ?? 'on_track';

  return (
    <div className="scr">
      <BackBar to="/goals" label="Goals" />
      <div className="stack" style={{ gap: 8 }}>
        <span style={{ alignSelf: 'flex-start' }}>
          <StatusChip status={status} />
        </span>
        <h1 style={{ fontSize: 40 }}>{g.name}</h1>
        <span className="b num">
          {isDebt(g) ? `${formatRandWhole(m.plan.debts[0]?.balance ?? g.target)} to clear by ${fmtMonthYear(g.targetDate)}` : `${formatRandWhole(g.target)} by ${fmtMonthYear(g.targetDate)}`}
        </span>
      </div>
      <div className="chart">
        <LineChart
          height={200}
          xLabels={months.map((r) => fmtMonthShortYear(r.month))}
          series={[{ key: g.id, label: isDebt(g) ? 'Card balance' : 'Projected balance', color: status === 'not_affordable' ? 'var(--fill-n)' : 'var(--color-accent)', values }]}
          target={isDebt(g) ? undefined : { value: g.target, label: `Target ${formatRandWhole(g.target)}` }}
          summary={
            isDebt(g)
              ? `Card balance falls to ${formatRandWhole(values[values.length - 1] ?? 0)} by ${fmtMonthYear(g.targetDate)}.`
              : `Projected ${g.name} balance reaches about ${formatRandWhole(gp?.projected ?? 0)} by ${fmtMonthYear(g.targetDate)}, against a ${formatRandWhole(g.target)} target.`
          }
        />
      </div>
      {gp && gp.gap > 0 && !isDebt(g) && (
        <div className={`callout ${status === 'not_affordable' ? 'n' : ''}`}>
          <span className="ic">
            <Icon name="scale" />
          </span>
          <b>About {formatRand(gp.gap, { cents: false, round: 1000 })} more than the plan covers by then.</b>
          <p>
            By {fmtMonthYear(g.targetDate)} that's roughly {formatRand(gp.projected, { cents: false, round: 1000 })}.
            {firstContribution(m.projection, g.id) && ` Money starts flowing here in ${fmtMonthYear(firstContribution(m.projection, g.id)!)}.`}
          </p>
        </div>
      )}
      {gp && gp.gap <= 0 && (
        <div className="callout s">
          <span className="ic">
            <Icon name="circle-check" />
          </span>
          <b>{isDebt(g) ? `Clears on ${fmtMonthYear(m.projection.cardClear ?? g.targetDate, true)} payday.` : `On track: full ${gp.reachDate ? `by ${fmtMonthYear(gp.reachDate)}` : 'in time'}.`}</b>
          <p>Keep the payday routine going and this looks after itself.</p>
        </div>
      )}
      {fixes.length > 0 && (
        <section className="sec">
          <h4 style={{ fontSize: 20 }}>Ways to close it</h4>
          <div className="list">
            {fixes.map((f) => (
              <button
                key={f.title}
                className="li"
                onClick={() =>
                  void f.apply().then((msg) => {
                    if (msg.to) navigate(msg.to);
                    else toast(msg.text, msg.undo ? { label: 'Undo', run: () => void msg.undo!() } : undefined);
                  })
                }
              >
                <span className="ic s">
                  <Icon name={f.icon} />
                </span>
                <div className="grow">
                  <span className="t">{f.title}</span>
                  <span className="s">{f.sub}</span>
                </div>
                <Icon name="chevron-right" width={18} />
              </button>
            ))}
          </div>
          <Link className="btn btn-primary btn-block" to="/plan">
            Try these in Plan
          </Link>
        </section>
      )}
    </div>
  );
}

function firstContribution(p: Projection, goalId: string) {
  return p.months.find((r) => (r.goalContrib[goalId] ?? 0) > 0)?.cycle.start;
}

interface Fix {
  icon: string;
  title: string;
  sub: string;
  apply: () => Promise<{ text: string; to?: string; undo?: () => Promise<unknown> }>;
}

/** Concrete, testable ways to get a goal back on track (spec §6 screen 5). */
function waysToClose(plan: PlanData, g: Goal, base: Projection): Fix[] {
  const gp = base.goals[g.id];
  if (!gp || gp.gap <= 0 || isDebt(g)) return [];
  const fixes: Fix[] = [];
  const save = (next: Goal) => async () => {
    await db.goals.put(next);
    return { text: `${g.name} updated.`, undo: () => db.goals.put(g) };
  };

  // 1. Push the date out until the projection reaches the target.
  for (let extra = 6; extra <= 36; extra += 6) {
    const date = addMonths(g.targetDate, extra);
    const trial = project({ ...plan, goals: plan.goals.map((x) => (x.id === g.id ? { ...x, targetDate: date } : x)) });
    const t = trial.goals[g.id];
    if (t && t.ratio >= 1) {
      fixes.push({ icon: 'calendar-clock', title: `Move it to ${fmtMonthYear(date)}`, sub: 'On track with today’s plan', apply: save({ ...g, targetDate: date }) });
      break;
    }
  }
  // 2. Raises after the card.
  const withRaise = project(plan, { raiseFromMar: 200_000 });
  const closes = (withRaise.goals[g.id]?.projected ?? 0) - gp.projected;
  if (closes > 0) {
    fixes.push({
      icon: 'trending-up',
      title: 'Send raises here after the card',
      sub: `Closes about ${formatRand(closes, { cents: false, round: 1000 })} if the raise is R2,000 net`,
      apply: async () => ({ text: '', to: '/plan?raiseFromMar=2000' }),
    });
  }
  // 3. Match the target to what the plan can do.
  const reachable = Math.floor(gp.projected / 1_000_000) * 1_000_000;
  if (reachable > 0) {
    fixes.push({ icon: 'target', title: `Set the target to ${formatRandWhole(reachable)}`, sub: 'On track with today’s plan', apply: save({ ...g, target: reachable }) });
  }
  return fixes;
}
