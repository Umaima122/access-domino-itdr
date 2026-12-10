import { useMemo, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, AlertTriangle, ArrowRight, Bell, BarChart3, FileText, GitFork, Layers, Monitor, Shield, Star, User, Users } from 'lucide-react';
import { useModel } from '../engine/EngineContext';
import { Globe, WorldMap } from '../components/Globe';
import GraphView, { GraphLegend } from '../components/GraphView';
import { Donut, LineChart } from '../components/Charts';
import { Panel, SevBadge } from '../components/ui';
import { minutesToTime, SEVERITY_COLOR, SEVERITY_ORDER, TYPE_COLOR, WATCHLIST_THRESHOLD, isProtectedTarget } from '../lib/format';
import type { Severity } from '../engine/types';

export default function CommandCenter() {
  const { model } = useModel();
  const nav = useNavigate();
  const { snap } = model;
  // graph highlight only after a click; the inspector starts on the highest-risk account
  const [selected, setSelected] = useState<number | null>(null);
  const [inspect, setInspect] = useState<number | null>(() => model.byId.get(snap.risk[0]?.id ?? '')?.idx ?? null);
  const pick = (idx: number | null) => {
    setSelected(idx);
    if (idx !== null) setInspect(idx);
  };

  const totalExcess = snap.excess.reduce((a, x) => a + x.count, 0);
  const accountsWithExcess = snap.excess.filter((x) => x.count > 0).length;
  const sevCount = (s: Severity) => snap.alerts.filter((a) => a.severity === s).length;
  const clean = model.accounts.length - snap.watchlist.length;
  const posture = model.accounts.length ? clean / model.accounts.length : 1;
  const highest = SEVERITY_ORDER.find((s) => sevCount(s) > 0) ?? null;

  const tiles = [
    { icon: Layers, val: snap.entities.length, label: 'Total Entities', ctx: `${snap.permissions.length} permission edges`, c: '#238DFF', go: '/access-graph' },
    { icon: User, val: model.accounts.length, label: 'Accounts', ctx: `${snap.events.length} logged events`, c: '#9475ED', go: '/risk-intelligence' },
    { icon: Shield, val: model.protectedTargets.length, label: 'Protected Targets', ctx: 'resources + endpoints', c: '#18C9E8', go: '/attack-paths' },
    { icon: AlertTriangle, val: totalExcess, label: 'Excess Access', ctx: `${accountsWithExcess} account(s) affected`, c: '#F0A34A', go: '/excess-access' },
    { icon: Bell, val: snap.alerts.length, label: 'Security Alerts', ctx: `${sevCount('CRITICAL')} critical · ${sevCount('HIGH')} high`, c: '#F04456', go: '/threat-detection' },
    { icon: Star, val: snap.watchlist.length, label: 'Watchlist', ctx: `score ≥ ${WATCHLIST_THRESHOLD}`, c: '#E6B45D', go: '/watchlist' },
  ];

  // events per hour (actual timestamps from events.txt)
  const perHour = useMemo(() => {
    const h = Array.from({ length: 24 }, () => 0);
    snap.events.forEach((e) => h[Math.floor(e.minutes / 60)]++);
    return h;
  }, [snap.events]);
  const markers = useMemo(() => {
    const seen = new Map<number, Severity>();
    snap.alerts.forEach((a) => {
      const hr = Math.floor(a.minutes / 60);
      const cur = seen.get(hr);
      if (!cur || SEVERITY_ORDER.indexOf(a.severity) < SEVERITY_ORDER.indexOf(cur)) seen.set(hr, a.severity);
    });
    return [...seen.entries()].map(([index, s]) => ({ index, color: SEVERITY_COLOR[s] }));
  }, [snap.alerts]);

  const recentAlerts = [...snap.alerts].sort((a, b) => b.minutes - a.minutes).slice(0, 5);
  const recentEvents = [...snap.events].sort((a, b) => b.minutes - a.minutes).slice(0, 5);
  const sel = inspect !== null ? snap.entities[inspect] : null;
  const selRisk = sel ? model.riskOf.get(sel.id) : undefined;
  const directPerms = sel ? snap.permissions.filter((p) => p.from === sel.idx).length : 0;
  const maxRisk = Math.max(1, ...snap.risk.map((r) => r.score));

  const endpoints = snap.entities.filter((e) => e.type === 'ENDPOINT');
  const activeEndpoints = endpoints.filter((e) => snap.events.some((ev) => ev.target === e.idx)).length;
  const procExec = snap.events.filter((ev) => ev.action === 'PROCESS_EXEC' && snap.entities[ev.target].type === 'ENDPOINT').length;
  const edrAlerts = snap.alerts.filter((a) => a.rule === 'UNAUTHORIZED_PROCESS').length;

  return (
    <>
      {/* Hero */}
      <section style={{ position: 'relative', height: 190, margin: '-20px calc(-1 * var(--pad)) -6px', overflow: 'hidden' }}>
        <Globe />
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, #040913 0%, rgba(4,9,19,0.85) 28%, rgba(4,9,19,0) 60%)' }} />
        <div className="fade-in" style={{ position: 'relative', padding: '30px var(--pad)' }}>
          <div className="serif" style={{ fontSize: 24, color: 'var(--text-secondary)' }}>
            Welcome back,
          </div>
          <div className="serif hero-title" style={{ fontWeight: 600, letterSpacing: '0.04em', lineHeight: 1.05, textShadow: '0 0 30px rgba(35,141,255,0.35)', background: 'linear-gradient(180deg,#f3f8ff,#bcd7f7)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>
            ACCESS DOMINO
          </div>
          <div style={{ marginTop: 10, letterSpacing: '0.42em', fontSize: 12.5, color: 'var(--text-secondary)', fontFamily: 'var(--font-tech)' }}>MONITOR • DETECT • RESPOND</div>
        </div>
      </section>

      {/* Tiles */}
      <div className="tiles">
        {tiles.map((t) => (
          <button key={t.label} className="tile fade-in" style={{ '--tile-accent': t.c } as CSSProperties} onClick={() => nav(t.go)}>
            <span className="tile-icon">
              <t.icon size={30} strokeWidth={1.5} />
            </span>
            <span>
              <div className="tile-val">{t.val}</div>
              <div className="tile-label">{t.label}</div>
              <div className="tile-ctx" style={{ color: t.c }}>
                {t.ctx}
              </div>
            </span>
          </button>
        ))}
      </div>

      {/* Row 3 */}
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,2.3fr) minmax(0,2.9fr) minmax(0,2.1fr)' }} data-row="r3">
        <Panel
          title="Security Posture Overview"
          icon={<Shield size={17} />}
          right={
            <span className="tag" style={{ color: snap.watchlist.length ? 'var(--accent-amber)' : 'var(--status-healthy)', borderColor: 'currentColor' }}>
              ● {snap.watchlist.length ? 'Attention' : 'Healthy'}
            </span>
          }
        >
          <div className="row" style={{ gap: 20, alignItems: 'center' }}>
            <Donut value={posture} label={`${Math.round(posture * 100)}%`} sub="accounts below threshold" size={150} />
            <div style={{ flex: 1, borderLeft: '1px solid var(--border-primary)', paddingLeft: 18 }}>
              <div className="section-label">Alerts by severity</div>
              {SEVERITY_ORDER.slice()
                .reverse()
                .map((s) => (
                  <div key={s} className="row" style={{ justifyContent: 'space-between', padding: '4px 0' }}>
                    <span className="row" style={{ gap: 9 }}>
                      <span className="dot" style={{ background: SEVERITY_COLOR[s], width: 10, height: 10 }} />
                      <span className="secondary">{s[0] + s.slice(1).toLowerCase()}</span>
                    </span>
                    <span className="mono">{sevCount(s)}</span>
                  </div>
                ))}
            </div>
          </div>
          <div className="muted" style={{ fontSize: 11.5, marginTop: 8 }}>
            Score = accounts with combined risk below {WATCHLIST_THRESHOLD} ÷ all accounts ({clean}/{model.accounts.length}).
          </div>
        </Panel>

        <Panel title="Activity Timeline (24 h)" icon={<Activity size={17} />} right={<span className="muted" style={{ fontSize: 11.5 }}>events per hour · ● alert</span>}>
          <LineChart
            points={perHour.map((y, i) => ({ x: `${String(i).padStart(2, '0')}:00`, y, tip: 'events' }))}
            xLabels={(i) => (i % 3 === 0 ? `${String(i).padStart(2, '0')}h` : null)}
            markers={markers}
            height={200}
            yLabel="Events per hour"
          />
        </Panel>

        <Panel title="Recent Alerts" icon={<Bell size={17} />} right={<button className="link" onClick={() => nav('/threat-detection')}>View All <ArrowRight size={13} /></button>}>
          {recentAlerts.map((a, i) => (
            <div key={i} className="list-row" style={{ cursor: 'pointer' }} onClick={() => nav(`/threat-detection?alert=${snap.alerts.indexOf(a)}`)}>
              <span className="dot" style={{ background: SEVERITY_COLOR[a.severity] }} />
              <span className="mono muted" style={{ width: 40 }}>
                {minutesToTime(a.minutes)}
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 500, fontSize: 12.5 }}>{a.rule.replace(/_/g, ' ')}</div>
                <div className="muted" style={{ fontSize: 11.5 }}>
                  {a.accountId} ({model.byId.get(a.accountId)?.name})
                </div>
              </span>
              <SevBadge s={a.severity} />
            </div>
          ))}
        </Panel>
      </div>

      {/* Row 4 */}
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,4.4fr) minmax(0,1.6fr) minmax(0,2.1fr)' }} data-row="r4">
        <Panel title="Identity & Access Graph" icon={<GitFork size={17} />} right={<button className="link" onClick={() => nav('/access-graph')}>Open workspace <ArrowRight size={13} /></button>} bodyClass="flush">
          <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr' }}>
            <div style={{ padding: '18px 0 0 18px' }}>
              <GraphLegend vertical />
            </div>
            <GraphView entities={snap.entities} permissions={snap.permissions} height={330} selected={selected} onSelect={pick} layout="organic" compact />
          </div>
        </Panel>

        <Panel title="Selected Entity" icon={<User size={16} />}>
          {sel ? (
            <div className="fade-in" key={sel.idx}>
              <div className="row" style={{ gap: 12, marginBottom: 14 }}>
                <span style={{ width: 48, height: 48, borderRadius: '50%', display: 'grid', placeItems: 'center', background: `radial-gradient(circle, ${TYPE_COLOR[sel.type]}55, transparent 70%)`, border: `1.5px solid ${TYPE_COLOR[sel.type]}` }}>
                  {sel.type === 'ACCOUNT' ? <User size={22} /> : sel.type === 'GROUP' ? <Users size={22} /> : sel.type === 'ENDPOINT' ? <Monitor size={22} /> : <FileText size={22} />}
                </span>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 16 }}>{sel.name}</div>
                  <div className="mono muted">({sel.id})</div>
                </div>
              </div>
              <dl className="kv">
                <dt>Type:</dt>
                <dd>{sel.type}</dd>
                <dt>Protected:</dt>
                <dd style={{ color: isProtectedTarget(sel) ? 'var(--accent-red)' : undefined }}>{sel.protected ? 'YES' : 'NO'}</dd>
                {sel.type === 'ACCOUNT' && (
                  <>
                    <dt>Risk Score:</dt>
                    <dd style={{ color: 'var(--accent-amber)' }}>{selRisk?.score ?? 0}</dd>
                    <dt>Excess Access:</dt>
                    <dd style={{ color: 'var(--accent-amber)' }}>{model.excessOf.get(sel.idx)?.count ?? 0}</dd>
                    <dt>Alerts:</dt>
                    <dd>{model.alertsOf.get(sel.id)?.length ?? 0}</dd>
                  </>
                )}
                <dt>Permissions:</dt>
                <dd style={{ color: 'var(--accent-amber)' }}>{directPerms}</dd>
              </dl>
              <button className="btn small" style={{ marginTop: 16, width: '100%', justifyContent: 'center' }} onClick={() => nav(`/access-graph?focus=${sel.id}`)}>
                View Details <ArrowRight size={13} />
              </button>
            </div>
          ) : (
            <div className="empty">Click a node in the graph.</div>
          )}
        </Panel>

        <Panel title="Top 5 Risky Accounts" icon={<BarChart3 size={16} />} right={<button className="link" onClick={() => nav('/risk-intelligence')}>View All <ArrowRight size={13} /></button>}>
          {snap.risk.slice(0, 5).map((r, i) => {
            const c = r.score >= 25 ? '#F04456' : r.score >= WATCHLIST_THRESHOLD ? '#EF8446' : r.score >= 3 ? '#20C9AD' : '#5f7fa8';
            return (
              <div key={r.id} style={{ display: 'grid', gridTemplateColumns: '18px 70px 1fr 30px', gap: 10, alignItems: 'center', padding: '9px 0', cursor: 'pointer' }} onClick={() => pick(model.byId.get(r.id)?.idx ?? null)}>
                <span className="mono muted">{i + 1}</span>
                <span>{r.name}</span>
                <div className="bar">
                  <i style={{ width: `${(r.score / maxRisk) * 100}%`, background: c, boxShadow: `0 0 8px ${c}` }} />
                </div>
                <span className="mono" style={{ textAlign: 'right' }}>
                  {r.score}
                </span>
              </div>
            );
          })}
        </Panel>
      </div>

      {/* Row 5 */}
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,2.4fr) minmax(0,2.1fr) minmax(0,3fr)' }} data-row="r5">
        <Panel title="Recent Security Events" icon={<FileText size={16} />} right={<button className="link" onClick={() => nav('/endpoint-detection')}>View All <ArrowRight size={13} /></button>}>
          {recentEvents.map((e, i) => (
            <div key={i} className="row" style={{ padding: '6px 0', borderLeft: `3px solid ${e.result === 'DENIED' ? '#F04456' : e.action === 'PROCESS_EXEC' ? '#F0A34A' : '#238DFF'}`, paddingLeft: 10, marginBottom: 4 }}>
              <span className="mono muted" style={{ width: 42 }}>
                {e.time}
              </span>
              <span style={{ flex: 1 }}>
                {e.action} → {snap.entities[e.target].name}
              </span>
              <span className={`tag ${e.result === 'DENIED' ? 'red' : ''}`}>{e.result}</span>
              <span className="secondary" style={{ width: 52, textAlign: 'right' }}>
                {snap.entities[e.account].name}
              </span>
            </div>
          ))}
        </Panel>

        <Panel title="Endpoint Activity" icon={<Monitor size={16} />} right={<button className="link" onClick={() => nav('/endpoint-detection')}>View All <ArrowRight size={13} /></button>}>
          {[
            { l: 'Active Endpoints', v: activeEndpoints, max: endpoints.length, c: '#238DFF', sub: `of ${endpoints.length}` },
            { l: 'Process Executions', v: procExec, max: Math.max(procExec, 1), c: '#F0A34A', sub: 'PROCESS_EXEC' },
            { l: 'EDR Alerts', v: edrAlerts, max: Math.max(edrAlerts, 1), c: '#F04456', sub: 'UNAUTHORIZED_PROCESS' },
          ].map((r) => (
            <div key={r.l} style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 28px', gap: 12, alignItems: 'center', padding: '9px 0' }}>
              <span>
                {r.l}
                <div className="muted mono" style={{ fontSize: 10.5 }}>
                  {r.sub}
                </div>
              </span>
              <div className="bar">
                <i style={{ width: `${(r.v / r.max) * 100}%`, background: r.c, boxShadow: `0 0 8px ${r.c}` }} />
              </div>
              <span className="mono" style={{ textAlign: 'right' }}>
                {r.v}
              </span>
            </div>
          ))}
        </Panel>

        <section className="panel" style={{ display: 'grid', gridTemplateColumns: '1fr 190px', overflow: 'hidden', minHeight: 170 }}>
          <div style={{ position: 'relative' }}>
            <WorldMap hot={Math.min(8, snap.alerts.length)} />
            <span className="muted" style={{ position: 'absolute', left: 10, bottom: 6, fontSize: 10.5 }}>
              conceptual network view · dataset has no locations
            </span>
          </div>
          <div style={{ borderLeft: '1px solid var(--border-primary)', padding: '20px 18px' }}>
            <div style={{ fontWeight: 600 }}>Threat Level</div>
            <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: '0.04em', color: highest ? SEVERITY_COLOR[highest] : 'var(--status-healthy)', textShadow: '0 0 18px currentColor', marginTop: 4 }}>{highest ?? 'LOW'}</div>
            <div className="secondary" style={{ fontSize: 12 }}>
              Highest severity among {snap.alerts.length} alert(s) raised by the rule engine.
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
