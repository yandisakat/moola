import { useId } from 'react';
import { formatRand, formatRandShort } from '../domain/money';
import type { Cents } from '../domain/types';

export interface Series {
  key: string;
  label: string;
  color: string;
  values: (Cents | null)[];
  dashed?: boolean;
  width?: number;
}

/**
 * Small dependency-free SVG line chart sized to its container via viewBox.
 * A data table (visually hidden) carries the same numbers for screen readers.
 */
export function LineChart({
  series,
  xLabels,
  height = 260,
  target,
  marker,
  summary,
}: {
  series: Series[];
  xLabels: string[];
  height?: number;
  target?: { value: Cents; label: string };
  marker?: { index: number; label: string };
  summary: string;
}) {
  const id = useId();
  const W = 640;
  const H = height;
  const L = 44;
  const B = 22;
  const T = 10;
  const n = xLabels.length;
  const all = series.flatMap((s) => s.values.filter((v): v is number => v != null));
  const maxV = Math.max(1, target?.value ?? 0, ...all);
  const step = niceStep(maxV / 3);
  const top = Math.ceil(maxV / step) * step;
  const x = (i: number) => L + (n <= 1 ? 0 : (i / (n - 1)) * (W - L - 8));
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const labelEvery = Math.max(1, Math.ceil(n / 6));

  const path = (vals: (number | null)[]) => {
    let d = '';
    let pen = false;
    vals.forEach((v, i) => {
      if (v == null) {
        pen = false;
        return;
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)} `;
      pen = true;
    });
    return d.trim();
  };

  return (
    <figure style={{ margin: 0 }}>
      <div className="lg" aria-hidden="true">
        {series.map((s) => (
          <span key={s.key} style={{ color: s.color }}>
            <u className={s.dashed ? 'dash' : ''} style={s.dashed ? undefined : { background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-labelledby={`${id}-s`}>
        <title id={`${id}-s`}>{summary}</title>
        <g fontSize="11" fill="var(--muted)" fontFamily="var(--font-body)">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={L} x2={W} y1={y(t)} y2={y(t)} stroke="var(--rule)" />
              <text x={0} y={y(t) + 4}>
                {formatRandShort(t)}
              </text>
            </g>
          ))}
          {xLabels.map((lab, i) =>
            i % labelEvery === 0 || i === n - 1 ? (
              <text key={i} x={x(i)} y={H - 4} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>
                {lab}
              </text>
            ) : null,
          )}
        </g>
        {target && (
          <g>
            <line x1={L} x2={W} y1={y(target.value)} y2={y(target.value)} stroke="var(--fill-a2)" strokeWidth="2" strokeDasharray="6 6" />
            <text x={L} y={y(target.value) - 6} fontSize="11" fill="var(--muted)">
              {target.label}
            </text>
          </g>
        )}
        {series.map((s) => (
          <path
            key={s.key}
            d={path(s.values)}
            fill="none"
            stroke={s.color}
            strokeWidth={s.width ?? (s.dashed ? 3 : 4)}
            strokeDasharray={s.dashed ? '6 6' : undefined}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {marker && series[0] && series[0].values[marker.index] != null && (
          <g>
            <circle cx={x(marker.index)} cy={y(series[0].values[marker.index]!)} r="7" fill={series[0].color} />
            <g transform={`translate(${Math.min(x(marker.index) + 8, W - 150)} ${y(series[0].values[marker.index]!) - 46})`}>
              <rect width={marker.label.length * 7 + 28} height="30" rx="15" fill="var(--color-text)" />
              <text x="14" y="20" fontSize="13" fontWeight="600" fill="var(--color-bg)">
                {marker.label}
              </text>
            </g>
          </g>
        )}
      </svg>
      <table className="sr-only">
        <caption>{summary}</caption>
        <thead>
          <tr>
            <th>Month</th>
            {series.map((s) => (
              <th key={s.key}>{s.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {xLabels.map((lab, i) => (
            <tr key={i}>
              <td>{lab}</td>
              {series.map((s) => (
                <td key={s.key}>{s.values[i] == null ? '' : formatRand(s.values[i]!, { cents: false })}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function niceStep(raw: number): number {
  const pow = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}
