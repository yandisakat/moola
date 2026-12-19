import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { GoalStatus } from '../domain/types';
import { GOAL_STATUS, type Tone } from './status';
import { Icon } from './Icon';


export function Chip({ tone, icon, children }: { tone: Tone; icon?: string; children: ReactNode }) {
  return (
    <span className={`chip c-${tone}`}>
      {icon && <Icon name={icon} />}
      {children}
    </span>
  );
}


export function StatusChip({ status }: { status: GoalStatus }) {
  const s = GOAL_STATUS[status];
  return <Chip tone={s.tone}>{s.label}</Chip>;
}

/** Conic ring. `p` is 0–100. */
export function Ring({
  p,
  size,
  width = 8,
  tone = '',
  children,
  label,
}: {
  p: number;
  size: number;
  width?: number;
  tone?: string;
  children?: ReactNode;
  label?: string;
}) {
  const style = { '--p': Math.max(0, Math.min(100, p)), '--sz': `${size}px`, '--w': `${width}px` } as CSSProperties;
  if (!children) return <div className={`disc ${tone}`} style={style} role="img" aria-label={label} />;
  return (
    <div className="ringwrap" style={{ '--sz': `${size}px` } as CSSProperties} role="img" aria-label={label}>
      <div className={`disc ${tone}`} style={style} />
      <div className="lbl" aria-hidden="true">
        {children}
      </div>
    </div>
  );
}

/**
 * Cycle ring from the home screen: outer = cycle elapsed, inner = money spent.
 */
export function CycleRing({ day, length, spentShare }: { day: number; length: number; spentShare: number }) {
  const elapsed = (day / length) * 100;
  const spent = Math.min(100, spentShare * 100);
  return (
    <div
      className="ringwrap"
      style={{ '--sz': '92px' } as CSSProperties}
      role="img"
      aria-label={`Day ${day} of ${length}. ${Math.round(spent)}% of spending money used.`}
    >
      <div className="disc n" style={{ '--p': elapsed, '--sz': '92px', '--w': '7px' } as CSSProperties} />
      <div className={`disc ${spent > elapsed * 1.3 ? 'a2' : spent > elapsed ? 'a' : ''}`} style={{ '--p': spent, '--sz': '72px', '--w': '7px' } as CSSProperties} />
      <div className="lbl" aria-hidden="true">
        <b>{day}</b>of {length}
      </div>
    </div>
  );
}

/**
 * Pace bar: fill = share spent, tick = share of time elapsed.
 *
 * `tone` overrides the pace colouring for bars that are a proportion rather
 * than a race against a clock — a breakdown of what you own has no "behind",
 * and colouring it like an overspend would read as an alarm.
 */
export function PaceBar({
  ratio,
  time,
  thin,
  label,
  tone: toneOverride,
}: {
  ratio: number;
  time: number;
  thin?: boolean;
  label?: string;
  tone?: '' | 'a' | 'a2';
}) {
  const tone = toneOverride ?? (ratio >= 1 || ratio > time * 1.3 ? 'a2' : ratio > time ? 'a' : '');
  return (
    <div
      className={`pace${thin ? ' thin' : ''}`}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ratio * 100)}
      aria-label={label}
    >
      <i className={tone} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
      <b style={{ left: `${Math.min(100, time * 100)}%` }} />
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  const name = useId();
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.value} className="seg-opt">
          <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
          {o.label}
        </label>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" className="tog" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} />;
}

export function SwitchRow({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <div className="stack" style={{ gap: 2 }}>
      <div className="sw">
        <span className="b">{label}</span>
        <Toggle checked={checked} onChange={onChange} label={label} />
      </div>
      {hint && <span className="s13 muted">{hint}</span>}
    </div>
  );
}

export function BackBar({ to, label, right }: { to: string; label: string; right?: ReactNode }) {
  return (
    <div className="top" style={{ alignItems: 'center' }}>
      <div className="back">
        <Link className="btn btn-secondary btn-icon" to={to} aria-label={`Back to ${label}`}>
          <Icon name="chevron-left" />
        </Link>
        <span className="eyebrow">{label}</span>
      </div>
      {right}
    </div>
  );
}

export function Empty({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} />
      <div>{children}</div>
    </div>
  );
}

/** Bottom sheet using the native <dialog> (focus trap, Escape, backdrop for free). */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="sheet-body">
          <div className="sheet-head">
            <h3>{title}</h3>
            <button className="btn btn-secondary btn-icon" onClick={onClose} aria-label="Close">
              <Icon name="x" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function Field({ label, children, full }: { label: string; children: ReactNode; full?: boolean }) {
  return (
    <label className={`field${full ? ' full' : ''}`}>
      <span className="lab">{label}</span>
      {children}
    </label>
  );
}
