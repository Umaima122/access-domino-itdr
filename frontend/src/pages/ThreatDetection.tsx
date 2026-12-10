import { useMemo, useState, type CSSProperties } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Grid3x3, ListFilter, ScanSearch } from 'lucide-react';
import { useModel } from '../engine/EngineContext';
import { Heatmap } from '../components/Charts';
import { ConsoleOut, Note, PageHead, Panel, SevBadge } from '../components/ui';
import { HEAT_COLS, HEAT_ROWS, RULE_INFO, SEVERITY_COLOR, SEVERITY_ORDER, minutesToTime, downloadText, toCsv } from '../lib/format';
import type { Alert, EngineEvent, Severity } from '../engine/types';


export default function ThreatDetection() {
  const { model } = useModel();
  const { snap } = model;
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [sevs, setSevs] = useState<Set<Severity>>(new Set(SEVERITY_ORDER));
  const [rule, setRule] = useState(params.get('rule') ?? 'ALL');
  const [fromH, setFromH] = useState(0);
  const [toH, setToH] = useState(24);
  const [order, setOrder] = useState<'engine' | 'time'>('engine');
  const initial = params.get('alert');
  const [sel, setSel] = useState<number | null>(initial !== null ? Number(initial) : 0);

  const ruleOf = (name: string) => snap.rules.find((r) => r.name === name);

  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    let rows = snap.alerts
      .map((a, i) => ({ a, i }))
      .filter(({ a }) => sevs.has(a.severity))
      .filter(({ a }) => rule === 'ALL' || a.rule === rule)
      .filter(({ a }) => a.minutes >= fromH * 60 && a.minutes < toH * 60)
      .filter(({ a }) => {
        if (!k) return true;
        const acc = model.byId.get(a.accountId);
        return a.accountId.toLowerCase().includes(k) || (acc?.name.toLowerCase().includes(k) ?? false) || a.details.toLowerCase().includes(k);
      });
    if (order === 'time') rows = [...rows].sort((x, y) => x.a.minutes - y.a.minutes);
    return rows;
  }, [snap, q, sevs, rule, fromH, toH, order, model.byId]);

  const alert = sel !== null ? snap.alerts[sel] : undefined;

  const evidence = (a: Alert): EngineEvent[] => {
    const acc = model.byId.get(a.accountId);
    if (!acc) return [];
    const r = ruleOf(a.rule);
    const mine = snap.events.filter((e) => e.account === acc.idx);
    const win = (e: EngineEvent) => r && e.minutes <= a.minutes && e.minutes >= a.minutes - r.param2;
    switch (a.rule) {
      case 'REPEATED_DENIALS':
        return mine.filter((e) => e.result === 'DENIED' && win(e));
      case 'PERM_TAMPERING':
        return mine.filter((e) => (e.action === 'ADD_MEMBER' || e.action === 'GRANT') && win(e));
      case 'BURST':
        return mine.filter(win);
      case 'OFF_HOURS':
        return r ? mine.filter((e) => e.minutes < r.param1 * 60 || e.minutes >= r.param2 * 60) : [];
      default:
        return mine.filter((e) => e.minutes === a.minutes);
    }
  };

  const exportCsv = () =>
    downloadText(
      'alerts.csv',
      toCsv([['rank', 'severity', 'time', 'account', 'rule', 'details'], ...snap.alerts.map((a, i) => [i + 1, a.severity, minutesToTime(a.minutes), a.accountId, a.rule, a.details])]),
      'text/csv',
    );

  const acc = alert ? model.byId.get(alert.accountId) : undefined;
  const path = acc ? model.pathOf.get(acc.idx) : undefined;

  return (
    <>
      <PageHead
        kicker="06 · Rule engine"
        title="Threat Detection Center"
        actions={
          <button className="btn" onClick={exportCsv}>
            Export alerts CSV
          </button>
        }
      >
        Six rules from rules.txt are checked against every event in events.txt. Alerts are ordered by a hand-written insertion sort: CRITICAL first, then HIGH, MEDIUM and LOW, with ties broken by the earliest time.
      </PageHead>

      <div className="grid g-3">
        {Object.entries(RULE_INFO).map(([name, info]) => {
          const r = ruleOf(name);
          const n = snap.alerts.filter((a) => a.rule === name).length;
          const active = rule === name;
          return (
            <button
              key={name}
              className="panel"
              style={{ textAlign: 'left', padding: 14, cursor: 'pointer', borderColor: active ? SEVERITY_COLOR[info.severity] : undefined } as CSSProperties}
              onClick={() => {
                const next = active ? 'ALL' : name;
                setRule(next);
                if (next === 'ALL') params.delete('rule');
                else params.set('rule', next);
                setParams(params, { replace: true });
              }}
            >
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 600 }}>{info.title}</span>
                <SevBadge s={info.severity} />
              </div>
              <div className="mono muted" style={{ fontSize: 11, margin: '4px 0 6px' }}>
                {name}
                {r ? `, ${r.param1}, ${r.param2}` : ' (not in rules.txt)'}
              </div>
              <div className="secondary" style={{ fontSize: 12.5, minHeight: 36 }}>
                {r ? info.describe(r.param1, r.param2) : 'This rule is not enabled in rules.txt.'}
              </div>
              <div style={{ marginTop: 8, fontSize: 22, fontWeight: 600, color: n ? SEVERITY_COLOR[info.severity] : 'var(--text-muted)' }}>
                {n} <span style={{ fontSize: 12, fontWeight: 400 }} className="muted">alert(s)</span>
              </div>
            </button>
          );
        })}
      </div>

      <Panel title="Alert Workspace" icon={<ListFilter size={16} />}>
        <div className="row wrap" style={{ gap: 10 }}>
          <input className="input" placeholder="Search account or details" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 220 }} aria-label="Search alerts" />
          {SEVERITY_ORDER.map((s) => (
            <span
              key={s}
              className={`chip ${sevs.has(s) ? 'on' : ''}`}
              style={{ '--chip-c': SEVERITY_COLOR[s] } as CSSProperties}
              onClick={() => {
                const n = new Set(sevs);
                if (n.has(s)) n.delete(s);
                else n.add(s);
                setSevs(n);
              }}
              role="checkbox"
              aria-checked={sevs.has(s)}
              tabIndex={0}
            >
              <span className="sw" />
              {s}
            </span>
          ))}
          <select className="select" value={rule} onChange={(e) => setRule(e.target.value)} aria-label="Rule">
            <option value="ALL">All rules</option>
            {Object.keys(RULE_INFO).map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <span className="row" style={{ gap: 6 }}>
            <span className="muted">Time</span>
            <select className="select" value={fromH} onChange={(e) => setFromH(Number(e.target.value))} aria-label="From hour">
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, '0')}:00
                </option>
              ))}
            </select>
            <span className="muted">to</span>
            <select className="select" value={toH} onChange={(e) => setToH(Number(e.target.value))} aria-label="To hour">
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h + 1} value={h + 1}>
                  {h + 1 === 24 ? '24:00' : `${String(h + 1).padStart(2, '0')}:00`}
                </option>
              ))}
            </select>
          </span>
          <select className="select" value={order} onChange={(e) => setOrder(e.target.value as 'engine' | 'time')} aria-label="Order" style={{ marginLeft: 'auto' }}>
            <option value="engine">Order: C++ sortAlerts (severity, time)</option>
            <option value="time">Order: chronological</option>
          </select>
        </div>
      </Panel>

      <div className="grid g-side">
        <Panel title={`Alerts (${list.length} of ${snap.alerts.length})`} icon={<AlertTriangle size={16} />} bodyClass="flush">
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th className="num">#</th>
                  <th>Severity</th>
                  <th>Time</th>
                  <th>Account</th>
                  <th>Rule</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {list.map(({ a, i }) => (
                  <tr key={i} className={`clickable ${sel === i ? 'sel' : ''}`} onClick={() => setSel(i)}>
                    <td className="num mono muted">{i + 1}</td>
                    <td>
                      <SevBadge s={a.severity} />
                    </td>
                    <td className="mono">{minutesToTime(a.minutes)}</td>
                    <td>
                      <span className="mono">{a.accountId}</span> <span className="muted">{model.byId.get(a.accountId)?.name}</span>
                    </td>
                    <td className="mono" style={{ fontSize: 12 }}>
                      {a.rule}
                    </td>
                    <td className="secondary" style={{ fontSize: 12.5 }}>
                      {a.details}
                    </td>
                  </tr>
                ))}
                {list.length === 0 && (
                  <tr>
                    <td colSpan={6} className="empty">
                      No alerts match these filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Alert Detail" icon={<ScanSearch size={16} />}>
          {alert && acc ? (
            <div className="fade-in" key={sel}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <SevBadge s={alert.severity} />
                <span className="mono muted">#{(sel ?? 0) + 1} · {minutesToTime(alert.minutes)}</span>
              </div>
              <h3 style={{ margin: '12px 0 2px' }}>{RULE_INFO[alert.rule]?.title ?? alert.rule}</h3>
              <div className="mono muted" style={{ fontSize: 11.5 }}>
                {alert.rule}
              </div>
              <div className="divider" />
              <div className="section-label">Why it triggered</div>
              <div style={{ color: 'var(--text-technical)' }}>{alert.details}</div>
              {ruleOf(alert.rule) && (
                <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                  Rule: {RULE_INFO[alert.rule].describe(ruleOf(alert.rule)!.param1, ruleOf(alert.rule)!.param2)}
                </div>
              )}
              <div className="section-label" style={{ marginTop: 14 }}>
                Account
              </div>
              <div className="row">
                <span className="mono">{acc.id}</span> {acc.name}
                <button className="link" style={{ marginLeft: 'auto' }} onClick={() => nav(`/risk-intelligence?account=${acc.id}`)}>
                  Risk <ArrowRight size={12} />
                </button>
              </div>
              {alert.rule === 'PATH_PROBING' && path?.found && (
                <div style={{ marginTop: 10 }}>
                  <div className="section-label">Its BFS attack path</div>
                  <div className="mono" style={{ fontSize: 12 }}>
                    {path.path.map((i) => snap.entities[i].id).join(' → ')}
                  </div>
                </div>
              )}
              <div className="section-label" style={{ marginTop: 14 }}>
                Evidence from events.txt
              </div>
              <table className="data">
                <tbody>
                  {evidence(alert).map((e, k) => (
                    <tr key={k}>
                      <td className="mono">{e.time}</td>
                      <td className="mono" style={{ fontSize: 12 }}>
                        {e.action}
                      </td>
                      <td>{snap.entities[e.target].id}</td>
                      <td>
                        <span className={`tag ${e.result === 'DENIED' ? 'red' : ''}`}>{e.result}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">Select an alert.</div>
          )}
        </Panel>
      </div>

      <Panel title="Activity Heatmap (4-hour blocks)" icon={<Grid3x3 size={16} />} right={<span className="muted" style={{ fontSize: 11.5 }}>buildHeatmap() · int grid[6][6]</span>}>
        <Heatmap grid={snap.heatmap} rows={HEAT_ROWS} cols={HEAT_COLS} />
      </Panel>
      <Note>Every alert above was created by detectSuspiciousActivity() in detect.cpp and ordered by sortAlerts(). The page only filters and displays them.</Note>
      <div className="grid g-2">
        <ConsoleOut title="printAlerts()" text={snap.console.alerts} />
        <ConsoleOut title="printHeatmap()" text={snap.console.heatmap} />
      </div>
    </>
  );
}
