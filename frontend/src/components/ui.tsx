import { useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, Info, Terminal } from 'lucide-react';
import type { Entity, Severity } from '../engine/types';
import { SEVERITY_COLOR, TYPE_COLOR } from '../lib/format';

export function Logo({ size = 40 }: { size?: number }) {
  // BluOrb mark: a glowing blue sphere with an orbit ring and a scan arc.
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <radialGradient id="orb-core" cx="0.38" cy="0.34" r="0.7">
          <stop offset="0" stopColor="#bfe6ff" />
          <stop offset="0.35" stopColor="#4aa8ff" />
          <stop offset="0.8" stopColor="#1557c9" />
          <stop offset="1" stopColor="#0b2f78" />
        </radialGradient>
        <linearGradient id="orb-ring" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#18C9E8" stopOpacity="0.2" />
          <stop offset="0.5" stopColor="#18C9E8" />
          <stop offset="1" stopColor="#18C9E8" stopOpacity="0.2" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="19" fill="url(#orb-core)" />
      <ellipse cx="32" cy="32" rx="19" ry="6.5" fill="none" stroke="#9fd6ff" strokeOpacity="0.35" strokeWidth="1" />
      <path d="M32 13 C24 20 24 44 32 51" fill="none" stroke="#9fd6ff" strokeOpacity="0.3" strokeWidth="1" />
      <ellipse cx="32" cy="32" rx="29" ry="10" fill="none" stroke="url(#orb-ring)" strokeWidth="2" transform="rotate(-24 32 32)" />
      <circle cx="56.5" cy="22" r="2.6" fill="#18C9E8" />
      <ellipse cx="25" cy="24" rx="5" ry="3" fill="#ffffff" opacity="0.45" transform="rotate(-30 25 24)" />
    </svg>
  );
}

/** Abstract institutional emblem (not an official crest). */
export function Emblem({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="28" fill="none" stroke="#2a6fbd" strokeWidth="1.6" />
      <circle cx="32" cy="32" r="22" fill="none" stroke="#1d4f86" strokeWidth="1" strokeDasharray="2 3" />
      <path d="M20 42 L32 16 L44 42" fill="none" stroke="#4aa3ff" strokeWidth="2" />
      <path d="M24 34 H40" stroke="#4aa3ff" strokeWidth="1.6" />
      <path d="M14 44 C22 50 42 50 50 44" fill="none" stroke="#e6b45d" strokeWidth="1.4" opacity="0.8" />
    </svg>
  );
}

export function Panel({
  title,
  icon,
  right,
  children,
  className = '',
  bodyClass = '',
  style,
}: {
  title?: ReactNode;
  icon?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClass?: string;
  style?: CSSProperties;
}) {
  return (
    <section className={`panel ${className}`} style={style}>
      {title && (
        <div className="panel-head">
          <h3>
            {icon}
            {title}
          </h3>
          {right && <div className="right">{right}</div>}
        </div>
      )}
      <div className={`panel-body ${bodyClass}`}>{children}</div>
    </section>
  );
}

export function PageHead({ kicker, title, children, actions }: { kicker: string; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-head fade-in">
      <div>
        <div className="kicker">{kicker}</div>
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function SevBadge({ s }: { s: Severity }) {
  return (
    <span className="sev" style={{ color: SEVERITY_COLOR[s] }}>
      {s}
    </span>
  );
}

export function TypeTag({ e }: { e: Entity }) {
  const cls = e.type === 'ACCOUNT' ? 'blue' : e.type === 'GROUP' ? 'violet' : e.type === 'RESOURCE' ? 'teal' : 'gold';
  return <span className={`tag ${cls}`}>{e.type}</span>;
}

export function EntityChip({ e, onClick }: { e: Entity; onClick?: () => void }) {
  return (
    <span className="hop" style={{ '--hop-c': TYPE_COLOR[e.type], cursor: onClick ? 'pointer' : undefined } as CSSProperties} onClick={onClick}>
      <span className="dot" style={{ background: TYPE_COLOR[e.type] }} />
      <span className="mono">{e.id}</span>
      <span>{e.name}</span>
      {e.protected && <span className="tag red">PROTECTED</span>}
    </span>
  );
}

/** Shows text printed by the team's C++ functions, captured by the bridge. */
export function ConsoleOut({ title, text, defaultOpen = false }: { title: string; text: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="panel" style={{ overflow: 'hidden' }}>
      <button className="console-head" style={{ width: '100%', background: 'none', border: 0, cursor: 'pointer' }} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <Terminal size={13} />
        <span>
          C++ OUTPUT <b>{title}</b>
        </span>
        <span style={{ marginLeft: 'auto' }}>{open ? 'hide' : 'show'}</span>
      </button>
      {open && <pre className="console">{text.trimEnd() || '(no output)'}</pre>}
    </div>
  );
}

export function Note({ children, gold = false }: { children: ReactNode; gold?: boolean }) {
  return (
    <div className={`note ${gold ? 'gold' : ''}`}>
      <Info size={15} />
      <div>{children}</div>
    </div>
  );
}

export function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const w = max > 0 ? Math.max(2, (value / max) * 100) : 0;
  return (
    <div className="bar">
      <i style={{ width: `${w}%`, background: color, boxShadow: `0 0 8px ${color}` }} />
    </div>
  );
}

export function useSort<T>(rows: T[], initial: { key: keyof T; dir: 1 | -1 } | null) {
  const [sort, setSort] = useState(initial);
  const sorted = sort
    ? [...rows].sort((a, b) => {
        const x = a[sort.key];
        const y = b[sort.key];
        if (typeof x === 'number' && typeof y === 'number') return (x - y) * sort.dir;
        return String(x).localeCompare(String(y)) * sort.dir;
      })
    : rows;
  const head = (key: keyof T, label: string, cls = '') => (
    <th
      className={`sortable ${cls}`}
      onClick={() => setSort((s) => (s && s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }))}
      aria-sort={sort?.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}
    >
      {label}
      {sort?.key === key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
    </th>
  );
  return { sorted, head, sort, setSort };
}
