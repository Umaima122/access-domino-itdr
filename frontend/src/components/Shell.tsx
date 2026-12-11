import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle, BarChart3, Bell, CalendarDays, FileText, GitFork, Home, LayoutDashboard, Menu, Monitor, Search, Shield, SlidersHorizontal, Skull, Star, TerminalSquare, User, Waypoints,
} from 'lucide-react';
import { useEngine } from '../engine/EngineContext';
import { Emblem, Logo } from './ui';
import { minutesToTime, TYPE_COLOR } from '../lib/format';

export const NAV = [
  { to: '/dashboard', label: 'Command Center', icon: Home },
  { to: '/access-graph', label: 'Access Graph', icon: GitFork },
  { to: '/attack-paths', label: 'Attack Path Analysis', icon: Waypoints },
  { to: '/excess-access', label: 'Excess Access Auditor', icon: Shield },
  { to: '/simulation', label: 'What-If Simulation', icon: SlidersHorizontal },
  { to: '/threat-detection', label: 'Threat Detection', icon: AlertTriangle },
  { to: '/endpoint-detection', label: 'Endpoint Detection', icon: Monitor },
  { to: '/risk-intelligence', label: 'Risk Intelligence', icon: BarChart3 },
  { to: '/watchlist', label: 'Watchlist', icon: Star },
  { to: '/reports', label: 'Reports', icon: FileText },
  { to: '/attack-simulation', label: 'Attack Simulation', icon: Skull },
];

/** GUI | CLI switch. Remembers the last GUI page so switching back returns there. */
let lastGuiPath = '/dashboard';
function ModeToggle() {
  const loc = useLocation();
  const nav = useNavigate();
  const cli = loc.pathname === '/cli';
  if (!cli) lastGuiPath = loc.pathname + loc.search;
  useEffect(() => {
    // Ctrl + ` switches mode from anywhere
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === '`') {
        e.preventDefault();
        nav(cli ? lastGuiPath : '/cli');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cli, nav]);
  return (
    <div className="mode-toggle" role="group" aria-label="Interface mode" title="Switch between the website (GUI) and the C++ text menu (CLI). Shortcut: Ctrl + `">
      <button className={cli ? '' : 'on'} onClick={() => nav(lastGuiPath)} aria-pressed={!cli}>
        <LayoutDashboard size={13} /> GUI
      </button>
      <button className={cli ? 'on' : ''} onClick={() => nav('/cli')} aria-pressed={cli}>
        <TerminalSquare size={13} /> CLI
      </button>
    </div>
  );
}

function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  const d = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const t = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return (
    <span className="top-chip top-hide-sm">
      <CalendarDays size={15} />
      {d} • {t}
    </span>
  );
}

type Hit = { kind: 'entity' | 'alert' | 'page'; label: string; sub: string; go: string; color: string };

function GlobalSearch() {
  const { model } = useEngine();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const hits = useMemo<Hit[]>(() => {
    const k = q.trim().toLowerCase();
    if (!k || !model) return [];
    const out: Hit[] = [];
    for (const e of model.entities) {
      if (e.id.toLowerCase().includes(k) || e.name.toLowerCase().includes(k) || e.type.toLowerCase().includes(k)) {
        out.push({ kind: 'entity', label: `${e.id} · ${e.name}`, sub: e.type + (e.protected ? ' · PROTECTED' : ''), go: `/access-graph?focus=${e.id}`, color: TYPE_COLOR[e.type] });
      }
    }
    model.snap.alerts.forEach((a, i) => {
      const acc = model.byId.get(a.accountId);
      if (a.rule.toLowerCase().includes(k) || a.accountId.toLowerCase().includes(k) || (acc && acc.name.toLowerCase().includes(k)) || a.severity.toLowerCase().includes(k)) {
        out.push({ kind: 'alert', label: `${a.rule} · ${a.accountId}`, sub: `${a.severity} at ${minutesToTime(a.minutes)}`, go: `/threat-detection?alert=${i}`, color: '#F04456' });
      }
    });
    for (const n of NAV) {
      if (n.label.toLowerCase().includes(k)) out.push({ kind: 'page', label: n.label, sub: 'Page', go: n.to, color: '#238DFF' });
    }
    return out.slice(0, 14);
  }, [q, model]);

  const go = (h: Hit) => {
    nav(h.go);
    setQ('');
    setOpen(false);
  };

  return (
    <div className="search-wrap" ref={ref}>
      <Search size={15} />
      <input
        placeholder="Search entities, accounts, alerts or pages..."
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setHi(0);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setHi((h) => Math.min(h + 1, hits.length - 1));
          else if (e.key === 'ArrowUp') setHi((h) => Math.max(h - 1, 0));
          else if (e.key === 'Enter' && hits[hi]) go(hits[hi]);
          else if (e.key === 'Escape') setOpen(false);
        }}
        aria-label="Global search"
      />
      {open && q.trim() && (
        <div className="search-results" role="listbox">
          {hits.length === 0 && <div className="empty">No matches for "{q}"</div>}
          {hits.map((h, i) => (
            <button key={h.kind + h.label + i} className={i === hi ? 'hl' : ''} onMouseEnter={() => setHi(i)} onClick={() => go(h)} role="option" aria-selected={i === hi}>
              <span className="dot" style={{ background: h.color }} />
              <span style={{ flex: 1 }}>{h.label}</span>
              <span className="muted mono" style={{ fontSize: 11 }}>
                {h.sub}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Shell({ children }: { children: ReactNode }) {
  const { status, model } = useEngine();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  const alertCount = model?.snap.alerts.length ?? 0;

  return (
    <div className="app">
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Main navigation">
        <div className="brand">
          <Logo size={44} />
          <div className="brand-word">
            BLUORB
          </div>
        </div>
        <div className="brand-sub">
          Identity Threat Detection
          <br />& Response · EDR
        </div>
        <nav className="nav">
          {NAV.map((n, i) => (
            <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? 'active' : '')}>
              <span className="num">{String(i + 1).padStart(2, '0')}</span>
              <n.icon size={17} strokeWidth={1.6} />
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="side-status">
          <div className="row">
            <span className={`dot ${status.state === 'ready' ? 'live' : status.state === 'error' ? 'bad' : 'warn'}`} />
            <span style={{ color: status.state === 'ready' ? 'var(--status-healthy)' : 'var(--accent-amber)' }}>
              {status.state === 'ready' ? 'C++ Engine Online' : status.state === 'error' ? 'Engine Error' : 'Starting Engine'}
            </span>
          </div>
          <div className="muted" style={{ marginTop: 6 }}>Data loaded:</div>
          <div className="mono secondary">{model ? model.loadedAt.toLocaleString('en-GB') : '—'}</div>
        </div>
        <div className="uni">
          <Emblem size={42} />
          <div>
            Air University
            <br />
            Islamabad
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setOpen((o) => !o)} aria-label="Open navigation">
            <Menu size={16} />
          </button>
          <GlobalSearch />
          <div className="spacer" />
          <ModeToggle />
          <span className="top-sep" />
          <span className="top-chip" title={status.state === 'ready' ? 'The team’s C++ code is running in this browser as WebAssembly' : ''}>
            <span className={`dot ${status.state === 'ready' ? 'live' : status.state === 'error' ? 'bad' : 'warn'}`} />
            <span style={{ color: status.state === 'ready' ? 'var(--status-healthy)' : 'var(--accent-amber)', fontWeight: 600, letterSpacing: '0.04em' }}>
              {status.state === 'ready' ? 'C++ ENGINE · WASM' : status.state === 'error' ? 'ENGINE OFFLINE' : 'CONNECTING'}
            </span>
          </span>
          <span className="top-sep top-hide-sm" />
          <span className="top-chip top-hide-sm" title="Alerts raised by the rule engine">
            <Bell size={15} /> {alertCount} alerts
          </span>
          <span className="top-sep top-hide-sm" />
          <Clock />
          <span className="top-sep top-hide-sm" />
          <span className="top-chip">
            <span className="avatar">
              <User size={16} />
            </span>
            <span className="top-hide-sm" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
              UTQ
            </span>
          </span>
        </header>
        <main className="content" key={loc.pathname}>
          {children}
        </main>
      </div>
    </div>
  );
}
