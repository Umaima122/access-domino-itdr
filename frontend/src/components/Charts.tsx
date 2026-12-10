import { useState } from 'react';

/* Small hand-built SVG charts that share the design tokens. */

export function Donut({
  value,
  size = 150,
  stroke = 12,
  label,
  sub,
}: {
  value: number; // 0..1
  size?: number;
  stroke?: number;
  label: string;
  sub: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${label} ${sub}`}>
      <defs>
        <linearGradient id="donut-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#18C9E8" />
          <stop offset="1" stopColor="#238DFF" />
        </linearGradient>
        <filter id="donut-glow">
          <feGaussianBlur stdDeviation="3" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(35,141,255,0.12)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="url(#donut-g)"
        strokeWidth={stroke}
        strokeDasharray={`${c * value} ${c}`}
        strokeLinecap="butt"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        filter="url(#donut-glow)"
        style={{ transition: 'stroke-dasharray 0.8s ease' }}
      />
      <text x="50%" y="47%" textAnchor="middle" fill="#EAF2FC" fontSize={size * 0.22} fontWeight={600} fontFamily="Inter">
        {label}
      </text>
      <text x="50%" y="62%" textAnchor="middle" fill="#A5B7CC" fontSize={11} fontFamily="Inter">
        {sub}
      </text>
    </svg>
  );
}

/** Line chart with hover tooltip. */
export function LineChart({
  points,
  height = 170,
  color = '#238DFF',
  yLabel,
  xLabels,
  markers = [],
}: {
  points: { x: string; y: number; tip?: string }[];
  height?: number;
  color?: string;
  yLabel?: string;
  xLabels?: (i: number) => string | null;
  markers?: { index: number; color: string }[];
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = height;
  const L = 34;
  const R = 12;
  const T = 12;
  const B = 24;
  const maxY = Math.max(1, ...points.map((p) => p.y));
  const niceMax = Math.ceil(maxY / 2) * 2;
  const x = (i: number) => L + (i * (W - L - R)) / Math.max(1, points.length - 1);
  const y = (v: number) => T + (1 - v / niceMax) * (H - T - B);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  const area = `${path} L${x(points.length - 1)},${H - B} L${x(0)},${H - B} Z`;
  const ticks = [0, niceMax / 2, niceMax];
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" onMouseLeave={() => setHover(null)} role="img" aria-label={yLabel}>
        <defs>
          <linearGradient id="lc-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0.28" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="rgba(120,160,210,0.12)" />
            <text x={L - 8} y={y(t) + 4} fill="#70849B" fontSize="10.5" textAnchor="end" fontFamily="IBM Plex Mono">
              {t}
            </text>
          </g>
        ))}
        {points.map((p, i) => {
          const lbl = xLabels ? xLabels(i) : p.x;
          return lbl ? (
            <text key={i} x={x(i)} y={H - 6} fill="#70849B" fontSize="10.5" textAnchor="middle" fontFamily="IBM Plex Mono">
              {lbl}
            </text>
          ) : null;
        })}
        <path d={area} fill="url(#lc-fill)" />
        <path d={path} fill="none" stroke={color} strokeWidth="2" style={{ filter: `drop-shadow(0 0 4px ${color})` }} vectorEffect="non-scaling-stroke" />
        {markers.map((m, k) => (
          <circle key={k} cx={x(m.index)} cy={y(points[m.index].y)} r="4.5" fill={m.color} stroke="#040913" strokeWidth="1.5" />
        ))}
        {points.map((_, i) => (
          <rect key={i} x={x(i) - (W - L - R) / points.length / 2} y={T} width={(W - L - R) / points.length} height={H - T - B} fill="transparent" onMouseEnter={() => setHover(i)} />
        ))}
        {hover !== null && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="rgba(24,201,232,0.4)" strokeDasharray="3 3" />
            <circle cx={x(hover)} cy={y(points[hover].y)} r="4" fill={color} stroke="#EAF2FC" strokeWidth="1.5" />
          </g>
        )}
      </svg>
      {hover !== null && (
        <div
          style={{
            position: 'absolute',
            left: `${(x(hover) / W) * 100}%`,
            top: 0,
            transform: 'translate(-50%, -6px)',
            background: '#0C1B2D',
            border: '1px solid #203D5A',
            borderRadius: 4,
            padding: '5px 9px',
            fontSize: 12,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          <span className="mono">{points[hover].x}</span> · <b>{points[hover].y}</b> {points[hover].tip ?? ''}
        </div>
      )}
    </div>
  );
}

/** Horizontal stacked bars (one row per item). */
export function StackedBars({
  rows,
  series,
}: {
  rows: { label: string; values: number[] }[];
  series: { name: string; color: string }[];
}) {
  const max = Math.max(1, ...rows.map((r) => r.values.reduce((a, b) => a + b, 0)));
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row wrap" style={{ gap: 14, fontSize: 12 }}>
        {series.map((s) => (
          <span key={s.name} className="row" style={{ gap: 6 }}>
            <span className="dot" style={{ background: s.color }} />
            <span className="secondary">{s.name}</span>
          </span>
        ))}
      </div>
      {rows.map((r) => {
        const total = r.values.reduce((a, b) => a + b, 0);
        return (
          <div key={r.label} style={{ display: 'grid', gridTemplateColumns: '90px 1fr 40px', gap: 10, alignItems: 'center' }}>
            <span className="mono" style={{ fontSize: 12 }}>
              {r.label}
            </span>
            <div style={{ display: 'flex', height: 14, background: 'rgba(255,255,255,0.04)', borderRadius: 2, overflow: 'hidden' }} title={r.values.map((v, i) => `${series[i].name}: ${v}`).join('  ')}>
              {r.values.map((v, i) => (
                <div key={i} style={{ width: `${(v / max) * 100}%`, background: series[i].color, opacity: 0.9, transition: 'width 0.6s' }} />
              ))}
            </div>
            <span className="mono num" style={{ textAlign: 'right' }}>
              {total}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** The 2-D heatmap from buildHeatmap(): rows = 4-hour blocks, columns = actions. */
export function Heatmap({ grid, rows, cols }: { grid: number[][]; rows: string[]; cols: string[] }) {
  const max = Math.max(1, ...grid.flat());
  return (
    <div className="table-wrap">
      <table className="data" style={{ minWidth: 560 }}>
        <thead>
          <tr>
            <th>Block</th>
            {cols.map((c) => (
              <th key={c} className="num">
                {c}
              </th>
            ))}
            <th className="num">Total</th>
          </tr>
        </thead>
        <tbody>
          {grid.map((r, i) => (
            <tr key={rows[i]}>
              <td className="mono">{rows[i]}</td>
              {r.map((v, j) => {
                const a = v / max;
                return (
                  <td key={j} className="num" style={{ padding: 4 }}>
                    <div
                      title={`${rows[i]} · ${cols[j]}: ${v}`}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 3,
                        textAlign: 'center',
                        fontFamily: 'IBM Plex Mono',
                        background: v ? `rgba(35, 141, 255, ${0.12 + a * 0.6})` : 'rgba(255,255,255,0.025)',
                        boxShadow: v ? `0 0 ${6 + a * 10}px rgba(24,201,232,${a * 0.35})` : 'none',
                        color: v ? '#EAF2FC' : '#3c5068',
                      }}
                    >
                      {v}
                    </div>
                  </td>
                );
              })}
              <td className="num mono">{r.reduce((a, b) => a + b, 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
