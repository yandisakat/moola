import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useModel } from '../app/useModel';
import { db } from '../db/db';
import { setKV } from '../db/repo';
import { addMonths, fmtMonthShortYear, fmtMonthYear } from '../domain/dates';
import { compareScenario, planTotals, project, type Scenario } from '../domain/engine';
import { formatRand, formatRandWhole } from '../domain/money';
import type { Cents, PlanData } from '../domain/types';
import { Segmented, SwitchRow } from '../ui/components';
import { GuidelineCard } from '../ui/Guideline';
import { LineChart, type Series } from '../ui/LineChart';
import { useToast } from '../ui/toast';

const GOAL_COLORS = ['var(--color-accent-2-600)', 'var(--color-accent-2-400)', 'var(--fill-n)', 'var(--fill-a)'];

export function Plan() {
  const m = useModel();
  const toast = useToast();
  const [params] = useSearchParams();
  const [horizon, setHorizon] = useState<'2027' | '2029'>('2029');
  const [s, setS] = useState<Scenario>(() => {
    const r = Number(params.get('raiseFromMar'));
    return r ? { raiseFromMar: r * 100 } : {};
  });

  const base = useMemo(() => (m ? planDefaults(m.plan) : null), [m]);
  const scen = useMemo(() => (m ? project(m.plan, s) : null), [m, s]);
  const rows = useMemo(() => (m ? compareScenario(m.plan, s) : []), [m, s]);
  if (!m || !scen || !base) return null;

  const end = horizon === '2027' ? '2027-12-01' : m.plan.projection.endMonth;
  const months = m.projection.months.filter((r) => r.month <= end);
  const scenMonths = scen.months.filter((r) => r.month <= end);
  const changed = Object.values(s).some((v) => v !== undefined);
  const chartGoals = m.plan.goals.filter((g) => g.kind === 'save').slice(1, 4);
  const clearIdx = months.findIndex((r) => r.cardBalance <= 0);

  const series: Series[] = [
    { key: 'card', label: 'Card balance', color: 'var(--color-accent)', values: months.map((r) => (r.cardBalance > 0 || months.indexOf(r) <= clearIdx ? r.cardBalance : null)) },
    ...chartGoals.map((g, i) => ({
      key: g.id,
      label: g.name,
      color: GOAL_COLORS[i]!,
      values: months.map((r) => ((r.goalBalances[g.id] ?? 0) > 0 ? r.goalBalances[g.id]! : null)),
    })),
    ...(changed
      ? [{ key: 'scen', label: 'Scenario card', color: 'var(--plan)', dashed: true, values: scenMonths.map((r, i, arr) => (r.cardBalance > 0 || (arr[i - 1]?.cardBalance ?? 1) > 0 ? r.cardBalance : null)) }]
      : []),
  ];

  const set = (patch: Scenario) => setS((prev) => ({ ...prev, ...patch }));

  const saveAsPlan = async () => {
    const saved: string[] = [];
    if (s.ceremoniesTotal != null) {
      const g = m.plan.goals.find((x) => /ceremon/i.test(x.name));
      if (g) {
        await db.goals.put({ ...g, target: s.ceremoniesTotal });
        saved.push('ceremonies');
      }
    }
    if (s.trainer != null) {
      const l = m.plan.budgetLines.find((x) => x.categoryIds.includes('personal-trainer'));
      if (l) {
        await db.budgetLines.put({ ...l, planned: s.trainer });
        saved.push('trainer');
      }
    }
    if (s.cardRate != null || s.medicationCoveredFrom) {
      const p = { ...m.plan.projection };
      if (s.cardRate != null) p.cardRate = s.cardRate;
      if (s.medicationCoveredFrom) {
        p.pens = p.pens.filter((x) => x.date < s.medicationCoveredFrom!);
        if (p.penOngoing) p.penOngoing = { ...p.penOngoing, until: s.medicationCoveredFrom };
      }
      await setKV('projection', p);
      saved.push(s.cardRate != null ? 'card rate' : 'medication cover');
    }
    setS({});
    const skipped = [s.raiseFromDec || s.raiseFromMar ? 'raises' : '', s.variable != null ? 'spending' : ''].filter(Boolean);
    toast(
      `Saved ${saved.join(', ') || 'nothing'}.${skipped.length ? ` Set ${skipped.join(' and ')} in Settings once they're confirmed.` : ''}`,
    );
  };

  return (
    <div className="scr wide">
      <div className="top">
        <div className="t1">
          <span className="eyebrow">
            {fmtMonthYear(m.plan.projection.startMonth)} – {fmtMonthYear(end)} · card at {(m.plan.projection.cardRate * 100).toFixed(1)}% a month
          </span>
          <h1>Plan</h1>
        </div>
        <Segmented label="Horizon" value={horizon} onChange={setHorizon} options={[{ value: '2027', label: '2027' }, { value: '2029', label: `To ${end.slice(0, 4)}` }]} />
      </div>
      <div className="plan-grid">
        <div className="stack" style={{ gap: 20, minWidth: 0 }}>
          <div className="chart">
            <LineChart
              series={series}
              xLabels={months.map((r) => fmtMonthShortYear(r.month))}
              marker={m.projection.cardClear && clearIdx >= 0 ? { index: clearIdx, label: `Card clears ${fmtMonthShortYear(m.projection.cardClear)}` } : undefined}
              summary={`Card balance falls from ${formatRandWhole(m.plan.projection.cardStart)} to zero by ${m.projection.cardClear ? fmtMonthYear(m.projection.cardClear) : 'after the horizon'}; savings goals rise after that.`}
            />
          </div>
          <GuidelineCard plan={m.plan} guidelineId={m.settings.guidelineId} />
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">What changes</th>
                  <th scope="col">Base plan</th>
                  <th scope="col">Scenario</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td>{r.label}</td>
                    <td className={r.better === 'base' ? 'better' : ''}>{r.base.text}</td>
                    <td className={r.better === 'scenario' ? 'better' : r.better === 'base' ? 'worse' : ''}>{r.scenario.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <aside className="panel" aria-label="Scenario">
          <div>
            <span className="kick" style={{ color: 'var(--plan-ink)' }}>
              Scenario
            </span>
            <h3 style={{ fontSize: 25, marginTop: 4 }}>What if…</h3>
          </div>
          <Choice
            label="Ceremonies total"
            value={s.ceremoniesTotal ?? base.ceremonies}
            options={[2_000_000, 2_400_000]}
            onChange={(v) => set({ ceremoniesTotal: v === base.ceremonies ? undefined : v })}
          />
          <SwitchRow
            label="Medication covered"
            checked={!!s.medicationCoveredFrom}
            onChange={(on) => set({ medicationCoveredFrom: on ? '2027-05-01' : undefined })}
            hint={s.medicationCoveredFrom ? `From ${fmtMonthYear(s.medicationCoveredFrom)}` : 'Medical aid pays for pens'}
          />
          {s.medicationCoveredFrom && (
            <label className="field">
              <span className="lab">Covered from</span>
              <input className="input" type="month" value={s.medicationCoveredFrom.slice(0, 7)} min={m.today.slice(0, 7)} onChange={(e) => e.target.value && set({ medicationCoveredFrom: `${e.target.value}-01` })} />
            </label>
          )}
          <Slider label="Raise from December" suffix=" a month" value={s.raiseFromDec ?? 0} max={1_000_000} step={50_000} onChange={(v) => set({ raiseFromDec: v || undefined })} />
          <Slider label="Raise from March" suffix=" a month" value={s.raiseFromMar ?? 0} max={1_000_000} step={50_000} onChange={(v) => set({ raiseFromMar: v || undefined })} />
          <Choice label="Trainer" value={s.trainer ?? base.trainer} options={[0, 80_000, 160_000]} onChange={(v) => set({ trainer: v === base.trainer ? undefined : v })} />
          <Slider label="Variable spending" value={s.variable ?? base.variable} min={300_000} max={900_000} step={10_000} onChange={(v) => set({ variable: v === base.variable ? undefined : v })} />
          <Slider
            label="Extra one-off income"
            value={s.extraIncome?.[0]?.amount ?? 0}
            max={2_000_000}
            step={50_000}
            onChange={(v) => set({ extraIncome: v ? [{ date: addMonths(m.today, 1), amount: v }] : undefined })}
          />
          <label className="ctl">
            <span className="lt">
              <span>Card interest</span>
              <span className="num">{((s.cardRate ?? base.rate) * 100).toFixed(1)}% a month</span>
            </span>
            <input
              type="range"
              min={0}
              max={40}
              step={1}
              value={Math.round((s.cardRate ?? base.rate) * 1000)}
              style={{ '--fill': `${((s.cardRate ?? base.rate) * 1000 * 100) / 40}%` } as React.CSSProperties}
              onChange={(e) => set({ cardRate: +e.target.value / 1000 === base.rate ? undefined : +e.target.value / 1000 })}
            />
          </label>
          <div className="row" style={{ marginTop: 'auto' }}>
            <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setS({})} disabled={!changed}>
              Reset
            </button>
            <button className="btn btn-primary" style={{ flex: 1.4 }} onClick={() => void saveAsPlan()} disabled={!changed}>
              Save as plan
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}

function planDefaults(plan: PlanData) {
  const t = planTotals(plan);
  return {
    ceremonies: plan.goals.find((g) => /ceremon/i.test(g.name))?.target ?? 2_000_000,
    trainer: plan.budgetLines.find((l) => l.categoryIds.includes('personal-trainer'))?.planned ?? 0,
    variable: t.variable,
    rate: plan.projection.cardRate,
  };
}

function Choice({ label, value, options, onChange }: { label: string; value: Cents; options: Cents[]; onChange: (v: Cents) => void }) {
  const opts = options.includes(value) ? options : [...options, value];
  return (
    <div className="ctl">
      <div className="lt">
        <span>{label}</span>
        <span className="num">{formatRandWhole(value)}</span>
      </div>
      <Segmented label={label} value={String(value)} onChange={(v) => onChange(Number(v))} options={opts.map((o) => ({ value: String(o), label: formatRand(o, { cents: false }) }))} />
    </div>
  );
}

function Slider({ label, value, min = 0, max, step, suffix = '', onChange }: { label: string; value: Cents; min?: number; max: number; step: number; suffix?: string; onChange: (v: Cents) => void }) {
  return (
    <label className="ctl">
      <span className="lt">
        <span>{label}</span>
        <span className="num">
          {formatRandWhole(value)}
          {suffix}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
