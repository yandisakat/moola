import { useMemo } from 'react';
import { useModel } from '../app/useModel';
import { db } from '../db/db';
import { fmtMonthShortYear } from '../domain/dates';
import { planTotals } from '../domain/engine';
import { formatRand, formatRandWhole } from '../domain/money';
import {
  ASSET_KIND_LABEL,
  ASSET_KINDS,
  assetValue,
  emergencyMonths,
  netWorth,
  projectNetWorth,
} from '../domain/assets';
import { netWorthCopy } from '../domain/tone';
import type { Asset } from '../domain/types';
import { Chip, Empty, PaceBar } from '../ui/components';
import { EntityEditor } from '../ui/EntityEditor';
import { Icon } from '../ui/Icon';
import { LineChart, type Series } from '../ui/LineChart';

const KIND_OPTIONS = ASSET_KINDS.map((k) => ({ value: k, label: ASSET_KIND_LABEL[k] }));

const KIND_ICON: Record<string, string> = {
  cash: 'banknote',
  investment: 'trending-up',
  retirement: 'piggy-bank',
  property: 'house',
  vehicle: 'car',
  other: 'wallet',
};

/** Months of cover, as a phrase rather than a bare number. */
function coverLabel(months: number): string {
  if (!Number.isFinite(months)) return 'No fixed costs to cover';
  if (months < 0.5) return 'Under half a month of fixed costs';
  if (months < 1) return 'About three weeks of fixed costs';
  const rounded = Math.round(months * 10) / 10;
  return `${rounded} ${rounded === 1 ? 'month' : 'months'} of fixed costs`;
}

export function Worth() {
  const m = useModel();

  const nw = useMemo(() => (m ? netWorth(m.plan, m.today) : null), [m]);
  const forward = useMemo(() => (m ? projectNetWorth(m.plan, m.today, 36) : []), [m]);

  if (!m || !nw) return null;

  const assets = m.plan.assets ?? [];
  const fixedMonthly = planTotals(m.plan).fixed;
  const cover = emergencyMonths(nw.liquid, fixedMonthly);
  const copy = netWorthCopy(nw.net);
  const biggest = Math.max(nw.assets, nw.debts, 1);

  const series: Series[] = [
    { key: 'net', label: 'Net worth', color: 'var(--color-accent-2-600)', values: forward.map((p) => p.net) },
    { key: 'assets', label: 'What you own', color: 'var(--fill-n)', values: forward.map((p) => p.assets) },
    { key: 'debts', label: 'What you owe', color: 'var(--color-accent)', values: forward.map((p) => p.debts) },
  ];

  return (
    <div className="scr wide">
      <div className="top">
        <div className="t1">
          <span className="eyebrow">What you own, less what you owe</span>
          <h1>Worth</h1>
        </div>
        {nw.asOf && <Chip tone={nw.stale.length ? 'slight' : 'on'}>As of {fmtMonthShortYear(nw.asOf)}</Chip>}
      </div>

      <section className="blk" aria-labelledby="nw-h">
        <div className="bh">
          <div>
            <span className="kick">Net worth</span>
            <h3 id="nw-h">{copy.headline}</h3>
          </div>
        </div>
        <div className="bnums">
          <span className="num">
            <b>{formatRand(nw.net, { cents: false })}</b>
          </span>
        </div>
        {copy.detail && <p className="s13 muted">{copy.detail}</p>}
        {copy.suggestion && <p className="s13 muted">{copy.suggestion}</p>}
        <div className="lines">
          <div className="ln">
            <div className="lt">
              <span>What you own</span>
              <span className="num">{formatRand(nw.assets, { cents: false })}</span>
            </div>
            <PaceBar thin tone="" ratio={nw.assets / biggest} time={0} label="What you own" />
          </div>
          <div className="ln">
            <div className="lt">
              <span>What you owe</span>
              <span className="num">{formatRand(nw.debts, { cents: false })}</span>
            </div>
            <PaceBar thin tone="a" ratio={nw.debts / biggest} time={0} label="What you owe" />
          </div>
        </div>
      </section>

      <section className="blk" aria-labelledby="ef-h">
        <div className="bh">
          <div>
            <span className="kick">Safety net</span>
            <h3 id="ef-h">{coverLabel(cover)}</h3>
          </div>
          <Chip tone={cover >= 3 ? 'on' : cover >= 1 ? 'slight' : 'na'}>
            {formatRandWhole(nw.liquid)} within reach
          </Chip>
        </div>
        <p className="s13 muted">
          Cash and investments you could reach in a hurry, against {formatRandWhole(fixedMonthly)} of fixed costs a
          month. Three months is a common target, and most people get there a bit at a time.
        </p>
      </section>

      {nw.stale.length > 0 && (
        <div className="callout n">
          <Icon name="clock" />
          <div>
            <b>{nw.stale.length === 1 ? 'One value is' : `${nw.stale.length} values are`} getting old.</b>{' '}
            {nw.stale.map((s) => s.name).join(', ')} — worth a refresh so this number stays true.
          </div>
        </div>
      )}

      {assets.length > 0 && (
        <section className="blk" aria-labelledby="mix-h">
          <div className="bh">
            <div>
              <span className="kick">Mix</span>
              <h3 id="mix-h">Where it sits</h3>
            </div>
          </div>
          <div className="lines">
            {ASSET_KINDS.filter((k) => nw.byKind[k] > 0).map((k) => (
              <div className="ln" key={k}>
                <div className="lt">
                  <span>{ASSET_KIND_LABEL[k]}</span>
                  <span className="num">{formatRand(nw.byKind[k], { cents: false })}</span>
                </div>
                <PaceBar thin tone="" ratio={nw.assets ? nw.byKind[k] / nw.assets : 0} time={0} label={ASSET_KIND_LABEL[k]} />
              </div>
            ))}
          </div>
        </section>
      )}

      {forward.length > 1 && (
        <section aria-labelledby="fwd-h">
          <h3 id="fwd-h" style={{ marginBottom: 8 }}>
            If nothing changes
          </h3>
          <div className="chart">
            <LineChart
              series={series}
              xLabels={forward.map((p) => fmtMonthShortYear(p.date))}
              summary={`Net worth moves from ${formatRandWhole(forward[0]!.net)} to ${formatRandWhole(forward[forward.length - 1]!.net)} over three years, if each asset grows at its own rate and debts keep their minimum payments.`}
            />
          </div>
          <p className="foot">
            Straight-line arithmetic on today's figures — it does not know about your goals or a change of plan.
          </p>
        </section>
      )}

      <h3 style={{ marginTop: 8 }}>Things you own</h3>
      {assets.length === 0 && (
        <Empty icon="wallet">
          Nothing added yet. A savings pot, a retirement annuity or a car all count — add one and the number above
          starts meaning something.
        </Empty>
      )}
      <EntityEditor<Asset>
        table={db.assets}
        rows={assets}
        title="Asset"
        icon={(a) => KIND_ICON[a.kind] ?? 'wallet'}
        primary={(a) => a.name}
        secondary={(a) =>
          `${ASSET_KIND_LABEL[a.kind]}${a.accountId ? ' · follows an account' : ''}${
            a.annualGrowth ? ` · ${a.annualGrowth > 0 ? '+' : ''}${Math.round(a.annualGrowth * 100)}% a year` : ''
          }`
        }
        right={(a) => formatRand(assetValue(m.plan, a), { cents: false })}
        blank={() => ({ name: '', kind: 'cash', value: 0, valueDate: m.today })}
        fields={[
          { key: 'name', label: 'Name', type: 'text' },
          { key: 'kind', label: 'Kind', type: 'select', options: KIND_OPTIONS },
          { key: 'value', label: 'Value', type: 'money' },
          { key: 'valueDate', label: 'Value as of', type: 'date' },
          {
            key: 'accountId',
            label: 'Follow an account instead (its balance wins)',
            type: 'select',
            options: [{ value: '', label: 'No — use the value above' }, ...m.plan.accounts.map((a) => ({ value: a.id, label: a.name }))],
            full: true,
            optional: true,
          },
          { key: 'annualGrowth', label: 'Expected growth a year (negative if it loses value)', type: 'percent', optional: true, full: true },
          { key: 'liquid', label: 'Could you reach it in a hurry?', type: 'bool' },
          { key: 'notes', label: 'Notes', type: 'text', optional: true, full: true },
        ]}
      />
    </div>
  );
}
