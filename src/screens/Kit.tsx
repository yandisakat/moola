import { useState } from 'react';
import { BackBar, Chip, CycleRing, PaceBar, Ring, Segmented, Toggle } from '../ui/components';
import { Icon } from '../ui/Icon';

/** Every component in one place (designs: "build this first as the /kit route"). */
export function Kit() {
  const [on, setOn] = useState(true);
  const [seg, setSeg] = useState<'on' | 'off'>('on');
  return (
    <div className="scr">
      <BackBar to="/settings/appearance" label="Appearance" />
      <h1>UI kit</h1>
      <section className="sec">
        <span className="kick">Palette</span>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {['--color-bg', '--color-surface', '--color-text', '--color-accent', '--color-accent-2', '--tint-a', '--tint-s', '--plan'].map((v) => (
            <div key={v} style={{ width: 64 }} className="s13 muted">
              <i style={{ display: 'block', height: 44, borderRadius: 16, background: `var(${v})`, boxShadow: 'var(--edge)' }} />
              {v.replace('--', '')}
            </div>
          ))}
        </div>
      </section>
      <section className="sec">
        <span className="kick">Type</span>
        <div className="big">R1,950</div>
        <h1>Screen title</h1>
        <h4>Card title</h4>
        <p>Body copy in Figtree. Plain words, rands with an R.</p>
        <span className="kick">Kicker label</span>
      </section>
      <section className="sec">
        <span className="kick">Buttons</span>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button className="btn btn-primary">Primary</button>
          <button className="btn btn-secondary">Secondary</button>
          <button className="btn btn-ghost">Ghost</button>
          <button className="btn btn-secondary btn-icon" aria-label="Add">
            <Icon name="plus" />
          </button>
          <button className="btn btn-primary" disabled>
            Disabled
          </button>
        </div>
      </section>
      <section className="sec">
        <span className="kick">Status chips</span>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <Chip tone="on">On track</Chip>
          <Chip tone="slight">Slightly behind</Chip>
          <Chip tone="behind">Behind</Chip>
          <Chip tone="na">Not affordable yet</Chip>
          <Chip tone="on" icon="circle-check">
            Paid
          </Chip>
          <Chip tone="behind" icon="circle-alert">
            Bounced
          </Chip>
          <Chip tone="out">1 of 3</Chip>
        </div>
      </section>
      <section className="sec">
        <span className="kick">Pace bars · tick = time elapsed</span>
        <PaceBar ratio={0.28} time={0.33} />
        <PaceBar ratio={0.52} time={0.33} />
        <PaceBar ratio={1} time={0.33} />
      </section>
      <section className="sec">
        <span className="kick">Rings and toggles</span>
        <div className="row" style={{ gap: 18, flexWrap: 'wrap' }}>
          <CycleRing day={12} length={33} spentShare={0.8} />
          <Ring p={51} size={64} width={6}>
            <b>51%</b>
          </Ring>
          <Toggle checked={on} onChange={setOn} label="Example toggle" />
          <Segmented label="Example" value={seg} onChange={setSeg} options={[{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]} />
        </div>
      </section>
      <section className="sec">
        <span className="kick">Alert</span>
        <div className="alert">
          <span className="ic a">
            <Icon name="utensils" />
          </span>
          <div className="what">Eating out is R2,250 with 3 weeks left.</div>
          <div className="why">At this pace the card clears 9 days later.</div>
          <div className="acts">
            <button className="btn btn-primary">Pause until payday</button>
          </div>
        </div>
      </section>
      <section className="sec">
        <span className="kick">List row and field</span>
        <div className="list">
          <div className="li">
            <span className="ic">
              <Icon name="fuel" />
            </span>
            <div className="grow">
              <span className="t">Engen</span>
              <span className="s">Fuel · GoTyme</span>
            </div>
            <div className="r">−R500.00</div>
          </div>
          <div className="li xfer">
            <span className="ic">
              <Icon name="link" />
            </span>
            <div className="grow">
              <span className="t">To GoalSave</span>
              <span className="s">Own transfer</span>
            </div>
            <div className="r">−R200.00</div>
          </div>
        </div>
        <label className="field">
          <span className="lab">Amount</span>
          <input className="input" defaultValue="R1,450" />
        </label>
      </section>
    </div>
  );
}
