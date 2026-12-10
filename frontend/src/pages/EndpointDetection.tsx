import { useMemo, useState } from 'react';
import { Cpu, Monitor, ShieldAlert, Timer } from 'lucide-react';
import { useModel } from '../engine/EngineContext';
import { Note, PageHead, Panel, SevBadge } from '../components/ui';
import { minutesToTime, SEVERITY_COLOR } from '../lib/format';

export default function EndpointDetection() {
  const { model } = useModel();
  const { snap } = model;
  const endpoints = snap.entities.filter((e) => e.type === 'ENDPOINT');
  const [sel, setSel] = useState<number | 'ALL'>('ALL');
  const [onlyProc, setOnlyProc] = useState(false);

  const edrAlerts = snap.alerts.filter((a) => a.rule === 'UNAUTHORIZED_PROCESS');
  const isFlagged = (account: number, minutes: number) => edrAlerts.some((a) => a.accountId === snap.entities[account].id && a.minutes === minutes);

  const telemetry = useMemo(
    () =>
      snap.events.filter((e) => snap.entities[e.target].type === 'ENDPOINT').filter((e) => sel === 'ALL' || e.target === sel).filter((e) => !onlyProc || e.action === 'PROCESS_EXEC'),
    [snap, sel, onlyProc],
  );

  const inventory = endpoints.map((ep) => {
    const evs = snap.events.filter((e) => e.target === ep.idx);
    const accounts = [...new Set(evs.map((e) => snap.entities[e.account].id))];
    const proc = evs.filter((e) => e.action === 'PROCESS_EXEC');
    const alerts = edrAlerts.filter((a) => a.details.includes(ep.id));
    const reachers = snap.excess.filter((x) => x.ok.includes(ep.id) || x.excess.includes(ep.id)).map((x) => x.id);
    const controllers = snap.permissions.filter((p) => p.to === ep.idx).map((p) => snap.entities[p.from].id);
    return { ep, evs, accounts, proc, alerts, reachers, controllers };
  });
  const totalProc = snap.events.filter((e) => e.action === 'PROCESS_EXEC' && snap.entities[e.target].type === 'ENDPOINT').length;

  return (
    <>
      <PageHead kicker="07 · EDR telemetry" title="Endpoint Detection & Response">
        Endpoint activity comes from the simulated event log (events.txt). PROCESS_EXEC events on ENDPOINT entities trigger the UNAUTHORIZED_PROCESS rule. No real devices or agents are monitored.
      </PageHead>

      <div className="grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0,1fr))' }} data-row="edr">
        {[
          { l: 'Endpoints', v: endpoints.length, c: '#F0A34A', i: Monitor },
          { l: 'Endpoint events', v: snap.events.filter((e) => snap.entities[e.target].type === 'ENDPOINT').length, c: '#238DFF', i: Timer },
          { l: 'Process executions', v: totalProc, c: '#E6B14E', i: Cpu },
          { l: 'EDR alerts', v: edrAlerts.length, c: '#F04456', i: ShieldAlert },
        ].map((t) => (
          <Panel key={t.l}>
            <div className="row" style={{ gap: 14 }}>
              <t.i size={26} color={t.c} style={{ filter: `drop-shadow(0 0 6px ${t.c})` }} />
              <div>
                <div style={{ fontSize: 26, fontWeight: 600 }}>{t.v}</div>
                <div className="secondary">{t.l}</div>
              </div>
            </div>
          </Panel>
        ))}
      </div>

      <Panel title="Endpoint Inventory" icon={<Monitor size={16} />} bodyClass="flush">
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Endpoint</th>
                <th>Name</th>
                <th>Protected</th>
                <th>Direct permissions from</th>
                <th>Accounts that can reach it</th>
                <th>Accounts seen in events</th>
                <th className="num">Events</th>
                <th className="num">Processes</th>
                <th>EDR alerts</th>
              </tr>
            </thead>
            <tbody>
              {inventory.map((r) => (
                <tr key={r.ep.idx} className={`clickable ${sel === r.ep.idx ? 'sel' : ''}`} onClick={() => setSel(sel === r.ep.idx ? 'ALL' : r.ep.idx)}>
                  <td className="mono">{r.ep.id}</td>
                  <td>{r.ep.name}</td>
                  <td>{r.ep.protected ? <span className="tag red">PROTECTED</span> : <span className="tag">no</span>}</td>
                  <td className="mono">{r.controllers.join(', ') || '—'}</td>
                  <td className="mono">{r.reachers.join(', ') || '—'}</td>
                  <td className="mono">{r.accounts.join(', ') || '—'}</td>
                  <td className="num mono">{r.evs.length}</td>
                  <td className="num mono" style={{ color: r.proc.length ? 'var(--accent-amber)' : undefined }}>
                    {r.proc.length}
                  </td>
                  <td>{r.alerts.length ? <SevBadge s="HIGH" /> : <span className="muted">none</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Activity Timeline (24 h)" icon={<Timer size={16} />}>
        <div style={{ position: 'relative', height: 30 + endpoints.length * 34 }}>
          {[0, 4, 8, 12, 16, 20, 24].map((h) => (
            <div key={h} style={{ position: 'absolute', left: `calc(120px + (100% - 130px) * ${h / 24})`, top: 0, bottom: 0, borderLeft: '1px dashed rgba(120,160,210,0.12)' }}>
              <span className="mono muted" style={{ fontSize: 10, position: 'absolute', top: 0, left: 4 }}>
                {String(h).padStart(2, '0')}:00
              </span>
            </div>
          ))}
          {endpoints.map((ep, row) => (
            <div key={ep.idx} style={{ position: 'absolute', left: 0, right: 0, top: 24 + row * 34, height: 28 }}>
              <span className="mono" style={{ position: 'absolute', left: 0, top: 5, fontSize: 12 }}>
                {ep.id} <span className="muted">{ep.name.slice(0, 9)}</span>
              </span>
              <div style={{ position: 'absolute', left: 120, right: 10, top: 13, height: 1, background: 'var(--border-primary)' }} />
              {snap.events
                .filter((e) => e.target === ep.idx)
                .map((e, k) => {
                  const flagged = isFlagged(e.account, e.minutes);
                  const c = flagged ? SEVERITY_COLOR.HIGH : e.result === 'DENIED' ? '#F04456' : '#238DFF';
                  return (
                    <span
                      key={k}
                      title={`${e.time} ${snap.entities[e.account].id} ${e.action} ${e.result}`}
                      style={{ position: 'absolute', left: `calc(120px + (100% - 130px) * ${e.minutes / 1440})`, top: 6, width: 14, height: 14, marginLeft: -7, borderRadius: e.action === 'PROCESS_EXEC' ? 2 : '50%', background: c, boxShadow: `0 0 10px ${c}` }}
                    />
                  );
                })}
            </div>
          ))}
        </div>
        <div className="row wrap muted" style={{ gap: 16, fontSize: 12, marginTop: 6 }}>
          <span className="row" style={{ gap: 6 }}>
            <span className="dot" style={{ background: '#238DFF' }} /> event
          </span>
          <span className="row" style={{ gap: 6 }}>
            <span style={{ width: 9, height: 9, background: SEVERITY_COLOR.HIGH, borderRadius: 2 }} /> process execution (flagged)
          </span>
        </div>
      </Panel>

      <Panel
        title={`Telemetry ${sel === 'ALL' ? '(all endpoints)' : `(${snap.entities[sel].id})`}`}
        icon={<Cpu size={16} />}
        right={
          <div className="row" style={{ gap: 8 }}>
            <span className={`chip ${onlyProc ? 'on' : ''}`} onClick={() => setOnlyProc((o) => !o)} role="checkbox" aria-checked={onlyProc} tabIndex={0}>
              PROCESS_EXEC only
            </span>
            {sel !== 'ALL' && (
              <button className="btn small" onClick={() => setSel('ALL')}>
                Show all
              </button>
            )}
          </div>
        }
        bodyClass="flush"
      >
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Time</th>
                <th>Account</th>
                <th>Endpoint</th>
                <th>Action</th>
                <th>Result</th>
                <th>Detection</th>
              </tr>
            </thead>
            <tbody>
              {telemetry.map((e, k) => {
                const flagged = isFlagged(e.account, e.minutes);
                return (
                  <tr key={k}>
                    <td className="mono">{e.time}</td>
                    <td>
                      <span className="mono">{snap.entities[e.account].id}</span> {snap.entities[e.account].name}
                    </td>
                    <td>
                      <span className="mono">{snap.entities[e.target].id}</span> {snap.entities[e.target].name}
                    </td>
                    <td className="mono">{e.action}</td>
                    <td>
                      <span className={`tag ${e.result === 'DENIED' ? 'red' : ''}`}>{e.result}</span>
                    </td>
                    <td>{flagged ? <span className="tag red">UNAUTHORIZED_PROCESS</span> : <span className="muted">—</span>}</td>
                  </tr>
                );
              })}
              {telemetry.length === 0 && (
                <tr>
                  <td colSpan={6} className="empty">
                    No endpoint events for this selection.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="EDR alerts">
        {edrAlerts.length === 0 && <div className="muted">No EDR alerts.</div>}
        {edrAlerts.map((a, i) => (
          <div key={i} className="list-row">
            <SevBadge s={a.severity} />
            <span className="mono">{minutesToTime(a.minutes)}</span>
            <span className="mono">{a.accountId}</span>
            <span className="secondary">{a.details}</span>
          </div>
        ))}
      </Panel>
      <Note>This is simulated EDR telemetry for a university project. The tool does not inspect real Windows or Linux processes.</Note>
    </>
  );
}
