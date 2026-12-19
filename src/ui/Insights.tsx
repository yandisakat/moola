import { categoryName } from '../domain/categories';
import { formatRandWhole } from '../domain/money';
import type { InsightKind, SpendingInsight } from '../domain/engine';
import { Chip, Empty } from './components';
import { Icon } from './Icon';
import type { Tone } from './status';

const KIND: Record<InsightKind, { icon: string; tone: Tone; label: string }> = {
  weak_spot: { icon: 'circle-alert', tone: 'behind', label: 'Weak spot' },
  drift: { icon: 'trending-up', tone: 'slight', label: 'Creeping up' },
  win: { icon: 'circle-check', tone: 'on', label: 'Win' },
  opportunity: { icon: 'piggy-bank', tone: 'plan', label: 'Spare room' },
  unplanned: { icon: 'circle-help', tone: 'na', label: 'No budget line' },
};

/**
 * Weak spots, wins and drift across recent cycles.
 *
 * Wins are shown in the same list as problems, in the same visual weight, and
 * ranked by money rather than by severity — a list that only ever reports
 * faults stops being opened, which is the one outcome that makes a budget fail.
 */
export function Insights({ insights, cycles }: { insights: SpendingInsight[]; cycles: number }) {
  if (cycles < 2) {
    return (
      <Empty icon="clock">
        Patterns need a couple of finished cycles to compare. Import another statement and this fills in.
      </Empty>
    );
  }
  if (insights.length === 0) {
    return (
      <Empty icon="circle-check">
        Nothing is drifting across your last {cycles} cycles. That is a good place to be — it means the plan and real
        life agree.
      </Empty>
    );
  }

  return (
    <div className="list">
      {insights.map((i) => {
        const k = KIND[i.kind];
        const name = i.lineId ? i.name : categoryName(i.categoryIds[0]);
        return (
          <article key={i.id} className="li" style={{ alignItems: 'flex-start' }}>
            <span className={`ic ${i.kind === 'win' ? 's' : i.kind === 'weak_spot' ? 'a2' : 'n'}`}>
              <Icon name={k.icon} />
            </span>
            <div className="grow">
              <span className="t">{i.headline}</span>
              {i.detail && <span className="s">{i.detail}</span>}
              {i.suggestion && (
                <span className="s" style={{ marginTop: 4 }}>
                  {i.suggestion}
                </span>
              )}
              <span className="s13 muted" style={{ marginTop: 6, display: 'flex', gap: 8, alignItems: 'center' }}>
                <Chip tone={k.tone}>{k.label}</Chip>
                <span>
                  {i.amount < 0 ? `${formatRandWhole(-i.amount)} in hand` : `${formatRandWhole(i.amount)} a cycle`} ·{' '}
                  {name}
                </span>
              </span>
            </div>
          </article>
        );
      })}
    </div>
  );
}
