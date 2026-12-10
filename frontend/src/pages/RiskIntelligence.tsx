import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BarChart3, Calculator, Layers } from 'lucide-react';
import { useModel } from '../engine/EngineContext';
import { StackedBars } from '../components/Charts';
import { Bar, ConsoleOut, Note, PageHead, Panel, SevBadge } from '../components/ui';
import { SEVERITY_COLOR, SEVERITY_ORDER, SEVERITY_POINTS, WATCHLIST_THRESHOLD, minutesToTime } from '../lib/format';

export default function RiskIntelligence() {
  const { model } = useModel();
  const { snap } = model;
  const [params, setParams] = useSearchParams();
  const [sel, setSel] = useState<string>(params.get('account') ?? snap.risk[0]?.id ?? '');
  const row = model.riskOf.get(sel);
  const alerts = model.alertsOf.get(sel) ?? [];
  const max = Math.max(1, ...snap.risk.map((r) => r.score));

  const pick = (id: string) => {
    setSel(id);
    params.set('account', id);
    setParams(params, { replace: true });
  };

  return (
    <>
      <PageHead kicker="08 · Scoring" title="Risk Intelligence">
        Combined Risk = (Excess Access Count × 5) + Alert Points, where LOW = 1, MEDIUM = 3, HIGH = 5 and CRITICAL = 10. Accounts scoring {WATCHLIST_THRESHOLD} or more go on the watchlist.
      </PageHead>

      <div className="grid g-side">
        <Panel title="Risk Ranking" icon={<BarChart3 size={16} />} right={<span className="muted" style={{ fontSize: 11.5 }}>sorted by buildRiskRows() · insertion sort</span>} bodyClass="flush">
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th className="num">Rank</th>
                  <th>Account</th>
                  <th>Name</th>
                  <th className="num">Excess</th>
                  <th className="num">Alert pts</th>
                  <th style={{ width: '24%' }}>Combined risk</th>
                  <th className="num">Score</th>
                  <th>Watchlist</th>
                </tr>
              </thead>
              <tbody>
                {snap.risk.map((r, i) => {
                  const c = r.score >= WATCHLIST_THRESHOLD ? (r.score >= 25 ? '#F04456' : '#EF8446') : '#20C9AD';
                  return (
                    <tr key={r.id} className={`clickable ${sel === r.id ? 'sel' : ''}`} onClick={() => pick(r.id)}>
                      <td className="num mono">{i + 1}</td>
                      <td className="mono">{r.id}</td>
                      <td>{r.name}</td>
                      <td className="num mono">{r.excess}</td>
                      <td className="num mono">{r.alertPoints}</td>
                      <td>
                        <Bar value={r.score} max={max} color={c} />
                      </td>
                      <td className="num mono" style={{ fontWeight: 600 }}>
                        {r.score}
                      </td>
                      <td>{r.score >= WATCHLIST_THRESHOLD ? <span className="tag red">YES</span> : <span className="tag teal">NO</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Score Breakdown" icon={<Calculator size={16} />}>
          {row ? (
            <div className="fade-in" key={row.id}>
              <div style={{ fontSize: 18, fontWeight: 600 }}>
                {row.name} <span className="mono muted">{row.id}</span>
              </div>
              <div className="divider" />
              <div className="mono" style={{ lineHeight: 2 }}>
                <div>
                  Excess access contribution: <b>{row.excess}</b> × 5 = <b style={{ color: 'var(--accent-amber)' }}>{row.excess * 5}</b>
                </div>
                <div>
                  Alert contribution: <b style={{ color: 'var(--accent-amber)' }}>{row.alertPoints}</b>
                </div>
                <div style={{ borderTop: '1px solid var(--border-primary)', marginTop: 4, paddingTop: 4, fontSize: 15 }}>
                  Combined risk: <b style={{ color: row.score >= WATCHLIST_THRESHOLD ? 'var(--accent-red)' : 'var(--status-healthy)' }}>{row.score}</b>
                  <span className="muted"> {row.score >= WATCHLIST_THRESHOLD ? `≥ ${WATCHLIST_THRESHOLD} → watchlist` : `< ${WATCHLIST_THRESHOLD} → not watchlisted`}</span>
                </div>
              </div>
              <div className="section-label" style={{ marginTop: 14 }}>
                Alerts counted ({alerts.length})
              </div>
              {alerts.length === 0 && <div className="muted">No alerts for this account.</div>}
              {alerts.map((a, i) => (
                <div key={i} className="list-row">
                  <SevBadge s={a.severity} />
                  <span className="mono muted">{minutesToTime(a.minutes)}</span>
                  <span style={{ flex: 1, fontSize: 12.5 }}>{a.rule}</span>
                  <span className="mono">+{SEVERITY_POINTS[a.severity]}</span>
                </div>
              ))}
              {alerts.length > 0 && (
                <div className="mono muted" style={{ textAlign: 'right', marginTop: 6 }}>
                  {alerts.map((a) => SEVERITY_POINTS[a.severity]).join(' + ')} = {row.alertPoints}
                </div>
              )}
            </div>
          ) : (
            <div className="empty">Select an account.</div>
          )}
        </Panel>
      </div>

      <div className="grid g-2">
        <Panel title="Where each score comes from" icon={<Layers size={16} />}>
          <StackedBars
            rows={snap.risk.map((r) => ({ label: `${r.id} ${r.name}`, values: [r.excess * 5, r.alertPoints] }))}
            series={[
              { name: 'Excess access × 5', color: '#F0A34A' },
              { name: 'Alert points', color: '#238DFF' },
            ]}
          />
        </Panel>
        <Panel title="Alert points by severity" icon={<Layers size={16} />}>
          <StackedBars
            rows={snap.risk.map((r) => {
              const al = model.alertsOf.get(r.id) ?? [];
              return { label: `${r.id} ${r.name}`, values: SEVERITY_ORDER.map((s) => al.filter((a) => a.severity === s).length * SEVERITY_POINTS[s]) };
            })}
            series={SEVERITY_ORDER.map((s) => ({ name: `${s} (${SEVERITY_POINTS[s]})`, color: SEVERITY_COLOR[s] }))}
          />
        </Panel>
      </div>
      <Note>The ranking and scores come from buildRiskRows() in risk_report.cpp. This page shows the same arithmetic so it can be checked by hand.</Note>
      <ConsoleOut title="rankRiskAndWatchlist()" text={snap.console.risk} />
    </>
  );
}
