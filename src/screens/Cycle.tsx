import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useModel } from '../app/useModel';
import { addDays, daysInMonth, diffDays, fmtDayMonth, fmtMonthShortYear, iso, parts, startOfMonth } from '../domain/dates';
import { cycleActuals, spendingInsights, type BlockActual, type InsightPeriod, type LineActual } from '../domain/engine';
import { formatRand } from '../domain/money';
import { cycleFor } from '../domain/paycycle';
import { Chip, PaceBar, Segmented } from '../ui/components';
import { Insights } from '../ui/Insights';

/** Finished cycles to look back over for patterns. Four is two seasons of habit. */
const HISTORY_CYCLES = 4;

const BLOCK_META = {
  fixed: { kick: 'Fixed', title: 'Bills and debit orders' },
  variable: { kick: 'Variable', title: 'Day-to-day spending' },
  sinking: { kick: 'Sinking', title: 'Pots for lumpy costs' },
} as const;

export function Cycle() {
  const m = useModel();
  const [view, setView] = useState<'cycle' | 'month'>('cycle');
  const [open, setOpen] = useState<string>('variable');

  const range = useMemo(() => {
    if (!m) return null;
    if (view === 'cycle') return { from: m.cycle.start, to: m.cycle.end };
    const { y, m: mo } = parts(m.today);
    return { from: startOfMonth(m.today), to: iso(y, mo, daysInMonth(y, mo)) };
  }, [m, view]);

  const actuals = useMemo(
    () => (m && range ? cycleActuals(m.plan, m.transactions, range.from, range.to, m.today) : null),
    [m, range],
  );

  // The finished cycles behind this one, oldest first. The current cycle is
  // left out on purpose: a part-finished cycle is under budget on every line
  // and would read as a win on all of them.
  const history = useMemo<InsightPeriod[]>(() => {
    if (!m) return [];
    const out: InsightPeriod[] = [];
    let start = m.cycle.start;
    for (let i = 0; i < HISTORY_CYCLES; i++) {
      // The day before a cycle opens belongs to the cycle before it.
      const prev = cycleFor(addDays(start, -1), m.settings.paydayDay);
      if (prev.start >= start) break;
      out.unshift({ from: prev.start, to: prev.end, label: fmtMonthShortYear(prev.start) });
      start = prev.start;
    }
    // Only cycles we actually hold transactions for can say anything.
    const earliest = m.transactions.reduce<string | null>((a, t) => (!a || t.date < a ? t.date : a), null);
    return earliest ? out.filter((p) => p.to >= earliest) : [];
  }, [m]);

  const insights = useMemo(
    () => (m && history.length >= 2 ? spendingInsights(m.plan, m.transactions, history) : []),
    [m, history],
  );

  if (!m || !range || !actuals) return null;
  const day = diffDays(range.from, m.today) + 1;
  const len = diffDays(range.from, range.to) + 1;

  return (
    <div className="scr">
      <div className="top">
        <div className="t1">
          <span className="eyebrow">
            {fmtDayMonth(range.from)} – {fmtDayMonth(range.to)} · day {day} of {len}
          </span>
          <h1>This cycle</h1>
        </div>
      </div>
      <Segmented
        label="Period"
        value={view}
        onChange={setView}
        options={[
          { value: 'cycle', label: 'Pay cycle' },
          { value: 'month', label: 'Calendar month' },
        ]}
      />
      {actuals.blocks.map((b) => (
        <BlockCard
          key={b.block}
          b={b}
          open={open === b.block}
          onToggle={() => setOpen(open === b.block ? '' : b.block)}
          eatingOut={actuals.eatingOut}
          time={actuals.timeRatio}
        />
      ))}
      <p className="foot">The dark tick marks how far through the {view === 'cycle' ? 'cycle' : 'month'} you are.</p>

      <section aria-labelledby="pat-h" style={{ marginTop: 24 }}>
        <div className="bh" style={{ marginBottom: 8 }}>
          <div>
            <span className="kick">Patterns</span>
            <h3 id="pat-h">
              {history.length >= 2 ? `Across your last ${history.length} cycles` : 'Across your recent cycles'}
            </h3>
          </div>
        </div>
        <Insights insights={insights} cycles={history.length} />
      </section>
    </div>
  );
}

function blockChip(b: BlockActual) {
  if (b.block === 'fixed') {
    const paid = b.lines.filter((l) => l.actual >= l.line.planned * 0.95).length;
    return b.status === 'over' ? <Chip tone="slight">Above plan</Chip> : <Chip tone="on">{paid} of {b.lines.length} paid</Chip>;
  }
  if (b.block === 'sinking') return b.actual >= b.planned ? <Chip tone="on">All funded</Chip> : <Chip tone="na">{formatRand(b.planned - b.actual, { cents: false })} to fund</Chip>;
  switch (b.status) {
    case 'over':
    case 'ahead':
      return <Chip tone="behind">Ahead of pace</Chip>;
    case 'on_pace':
      return <Chip tone="slight">On pace</Chip>;
    default:
      return <Chip tone="on">Under pace</Chip>;
  }
}

function BlockCard({
  b,
  open,
  onToggle,
  eatingOut,
  time,
}: {
  b: BlockActual;
  open: boolean;
  onToggle: () => void;
  eatingOut: { restaurants: number; takeaways: number; total: number; planned: number };
  time: number;
}) {
  const meta = BLOCK_META[b.block];
  const id = `blk-${b.block}`;
  // Fixed payments aren't spent evenly; compare them to the whole cycle instead of the time tick.
  const tick = b.block === 'variable' ? time : 1;
  return (
    <section className="blk" aria-labelledby={`${id}-h`}>
      <div className="bh">
        <button onClick={onToggle} aria-expanded={open} aria-controls={id}>
          <span className="kick">{meta.kick}</span>
          <h3 id={`${id}-h`}>{meta.title}</h3>
        </button>
        {blockChip(b)}
      </div>
      <div className="bnums">
        <span className="num">
          <b>{formatRand(b.actual, { cents: false, round: 1 })}</b> <span className="muted">of {formatRand(b.planned, { cents: false, round: 1 })}</span>
        </span>
        <span className="s13 muted">{b.txCount} transactions</span>
      </div>
      <PaceBar ratio={b.planned ? b.actual / b.planned : 0} time={tick} label={`${meta.title}: ${Math.round((b.actual / (b.planned || 1)) * 100)}% of plan`} />
      {open && (
        <div className="lines" id={id}>
          {b.lines.map((l) =>
            l.line.displayGroup === 'Eating out' ? (
              <EatingOut key={l.line.id} l={l} e={eatingOut} time={tick} />
            ) : (
              <Line key={l.line.id} l={l} time={tick} />
            ),
          )}
          <Link className="btn btn-ghost" style={{ alignSelf: 'flex-start' }} to="/transactions?range=cycle">
            See all {b.txCount} transactions
          </Link>
        </div>
      )}
    </section>
  );
}

function Line({ l, time }: { l: LineActual; time: number }) {
  const cat = l.line.categoryIds[0];
  return (
    <div className="ln">
      <Link className="lt" to={cat ? `/transactions?category=${cat}` : '/transactions'} style={{ textDecoration: 'none', color: 'inherit' }}>
        <span>{l.line.name}</span>
        <span className="num">
          {formatRand(l.actual, { cents: true })} <span className="muted">/ {formatRand(l.line.planned)}</span>
        </span>
      </Link>
      <PaceBar thin ratio={l.paceRatio} time={time} label={`${l.line.name} pace`} />
    </div>
  );
}

function EatingOut({ l, e, time }: { l: LineActual; e: { restaurants: number; takeaways: number; total: number }; time: number }) {
  return (
    <>
      <div className="ln sum">
        <div className="lt">
          <span>Eating out</span>
          <span className="num b">
            {formatRand(e.total, { cents: true })} <span className="muted">/ {formatRand(l.line.planned)}</span>
          </span>
        </div>
        <PaceBar thin ratio={l.paceRatio} time={time} label="Eating out pace" />
      </div>
      <Link className="ln sub" to="/transactions?category=restaurants" style={{ textDecoration: 'none', color: 'inherit' }}>
        <div className="lt">
          <span>Restaurants</span>
          <span className="num">{formatRand(e.restaurants, { cents: true })}</span>
        </div>
      </Link>
      <Link className="ln sub" to="/transactions?category=takeaways" style={{ textDecoration: 'none', color: 'inherit' }}>
        <div className="lt">
          <span>Takeaways</span>
          <span className="num">{formatRand(e.takeaways, { cents: true })}</span>
        </div>
      </Link>
    </>
  );
}
