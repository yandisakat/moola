import { BLOCK_LABEL, checkGuideline, GUIDELINE_BY_ID } from '../domain/guidelines';
import { formatRand, formatRandWhole } from '../domain/money';
import { verdictCopy } from '../domain/tone';
import type { Guideline, PlanData } from '../domain/types';
import { Chip, PaceBar } from './components';
import type { Tone } from './status';

/**
 * The plan measured against a budgeting guideline.
 *
 * Shows both bars on the same scale — what the plan does and what the rule
 * suggests — because the useful question is "how far apart are these?", not
 * "did I pass?". Tone follows `band.favourable` rather than the raw direction,
 * so saving less than suggested never reads as a win.
 */
export function GuidelineCard({ plan, guidelineId }: { plan: PlanData; guidelineId?: string }) {
  const guideline: Guideline | undefined = guidelineId ? GUIDELINE_BY_ID.get(guidelineId) : undefined;
  if (!guideline) return null;

  const check = checkGuideline(plan, guideline);
  if (check.income <= 0) {
    return (
      <section className="blk" aria-labelledby="gl-h">
        <div className="bh">
          <div>
            <span className="kick">Guideline</span>
            <h3 id="gl-h">{guideline.name}</h3>
          </div>
        </div>
        <p className="s13 muted">Add your income in Settings and this will compare your plan with the guideline.</p>
      </section>
    );
  }

  return (
    <section className="blk" aria-labelledby="gl-h">
      <div className="bh">
        <div>
          <span className="kick">Guideline</span>
          <h3 id="gl-h">{guideline.name}</h3>
        </div>
        <Chip tone={check.comfortable ? 'on' : 'slight'}>
          {check.comfortable ? 'Within the guide' : `${check.bands.filter((b) => !b.favourable).length} to look at`}
        </Chip>
      </div>
      <p className="s13 muted">{guideline.description}</p>

      <div className="lines">
        {check.bands.map((b) => {
          const copy = verdictCopy(b, BLOCK_LABEL[b.block]);
          const tone: Tone = b.verdict === 'within' ? 'on' : b.favourable ? 'on' : b.verdict === 'over' ? 'behind' : 'slight';
          return (
            <div className="ln" key={b.block}>
              <div className="lt">
                <span>{BLOCK_LABEL[b.block]}</span>
                <span className="num">
                  {formatRand(b.planned, { cents: false })}{' '}
                  <span className="muted">/ {formatRand(b.target, { cents: false })}</span>
                </span>
              </div>
              <PaceBar
                thin
                ratio={b.plannedShare}
                time={b.targetShare}
                label={`${BLOCK_LABEL[b.block]}: ${Math.round(b.plannedShare * 100)}% of income, guideline ${Math.round(b.targetShare * 100)}%`}
              />
              <div className="s13 muted" style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                <Chip tone={tone}>{Math.round(b.plannedShare * 100)}%</Chip>
                <span>{copy.suggestion ?? copy.detail}</span>
              </div>
            </div>
          );
        })}
      </div>

      {check.slackShare < 0 ? (
        <p className="s13 muted">
          The plan commits {formatRandWhole(Math.abs(Math.round(check.income * check.slackShare)))} a month more than
          it brings in. Worth finding before the cycle does it for you.
        </p>
      ) : (
        <p className="s13 muted">
          {formatRandWhole(Math.round(check.income * check.slackShare))} a month is unclaimed by any block — room to
          move, or to send at a goal.
        </p>
      )}
      <p className="foot">{guideline.source} A guide, not a rule: your own costs decide what fits.</p>
    </section>
  );
}
