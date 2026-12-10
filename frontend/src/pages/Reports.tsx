import { useMemo, useState, type ReactNode } from 'react';
import { Download, FileText, Printer, RefreshCw } from 'lucide-react';
import { useModel } from '../engine/EngineContext';
import { ConsoleOut, PageHead, Panel } from '../components/ui';
import { HEAT_COLS, HEAT_ROWS, SEVERITY_ORDER, WATCHLIST_THRESHOLD, downloadText, minutesToTime, toCsv } from '../lib/format';

const paper = {
  background: '#fbfcfe',
  color: '#111a27',
  borderRadius: 4,
  padding: '44px 52px',
  fontFamily: 'var(--font-sans)',
  fontSize: 13,
  lineHeight: 1.55,
  boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
} as const;

function H({ n, children }: { n: number; children: ReactNode }) {
  return (
    <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: 22, fontWeight: 600, color: '#0b2a4f', borderBottom: '1px solid #c9d6e6', paddingBottom: 4, margin: '28px 0 10px', breakAfter: 'avoid' }}>
      {n}. {children}
    </h2>
  );
}
function T({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, margin: '6px 0 4px' }}>
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h} style={{ textAlign: 'left', borderBottom: '1.5px solid #0b2a4f', padding: '5px 6px', fontWeight: 600 }}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((c, j) => (
              <td key={j} style={{ borderBottom: '1px solid #e1e8f1', padding: '4px 6px', fontFamily: typeof c === 'number' ? 'var(--font-mono)' : undefined }}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Reports() {
  const { model, engine } = useModel();
  const { snap } = model;
  const [gen, setGen] = useState(0);
  // exportReport() + rankRiskAndWatchlist() run in C++ and write their files
  const rep = useMemo(() => engine.report(), [engine, gen]);
  const [generatedAt, setGeneratedAt] = useState(new Date());

  const recs = useMemo(() => {
    const i = rep.report.indexOf('5. REMEDIATION RECOMMENDATIONS');
    if (i < 0) return [];
    return rep.report
      .slice(i)
      .split('\n')
      .slice(1)
      .map((l) => l.trim())
      .filter(Boolean);
  }, [rep]);

  const sev = (s: string) => snap.alerts.filter((a) => a.severity === s).length;
  const ent = (t: string) => snap.entities.filter((e) => e.type === t).length;
  const permCount = (t: string) => snap.permissions.filter((p) => p.type === t).length;
  const top = snap.risk[0];
  const edr = snap.alerts.filter((a) => a.rule === 'UNAUTHORIZED_PROCESS');

  const csv = (name: string, rows: (string | number | boolean)[][]) => downloadText(name, toCsv(rows), 'text/csv');

  return (
    <>
      <PageHead
        kicker="10 · Findings"
        title="Findings & Reports"
        actions={
          <>
            <button
              className="btn"
              onClick={() => {
                setGen((g) => g + 1);
                setGeneratedAt(new Date());
              }}
            >
              <RefreshCw size={14} /> Regenerate
            </button>
            <button className="btn primary" onClick={() => window.print()}>
              <Printer size={14} /> Print / Save as PDF
            </button>
          </>
        }
      >
        The report below is assembled from the same engine results shown on every other page. The plain-text version is the findings_report.txt file written by exportReport() in C++.
      </PageHead>

      <div className="grid g-side no-print-grid">
        <div className="print-area" style={paper}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '3px double #0b2a4f', paddingBottom: 14 }}>
            <div>
              <div style={{ fontFamily: 'var(--font-serif)', fontSize: 34, fontWeight: 600, letterSpacing: '0.06em', color: '#0b2a4f' }}>ACCESS DOMINO</div>
              <div style={{ letterSpacing: '0.2em', fontSize: 11, color: '#4a5f78' }}>ITDR & EDR · SECURITY ASSESSMENT REPORT</div>
            </div>
            <div style={{ textAlign: 'right', fontSize: 11.5, color: '#4a5f78' }}>
              CS-111 Programming Fundamentals
              <br />
              Air University, Islamabad
              <br />
              Generated {generatedAt.toLocaleString('en-GB')}
            </div>
          </div>

          <H n={1}>Executive Summary</H>
          <p>
            {model.accounts.length} accounts were analysed. {snap.excess.filter((x) => x.count > 0).length} of them can reach a total of {snap.excess.reduce((a, x) => a + x.count, 0)} protected targets they do not need. The rule engine raised {snap.alerts.length} alerts ({SEVERITY_ORDER.map((s) => `${sev(s)} ${s}`).join(', ')}). {snap.watchlist.length} account(s) reached the watchlist threshold of {WATCHLIST_THRESHOLD}
            {top ? `; the highest risk is ${top.id} (${top.name}) with a score of ${top.score}.` : '.'}
          </p>

          <H n={2}>Project Overview</H>
          <p>
            Access Domino models an organisation as a directed permission graph (a 50 × 50 adjacency matrix). It finds attack paths with Breadth-First Search, audits excess access against needs.txt, scans the event log with six detection rules (one of them an EDR rule), scores every account and keeps a watchlist. The engine is the team&apos;s C++ code, compiled to WebAssembly for this website.
          </p>

          <H n={3}>Entity Summary</H>
          <T head={['Type', 'Count', 'Protected']} rows={['ACCOUNT', 'GROUP', 'RESOURCE', 'ENDPOINT'].map((t) => [t, ent(t), snap.entities.filter((e) => e.type === t && e.protected).length])} />

          <H n={4}>Permission Relationship Summary</H>
          <T head={['Relationship', 'Edges']} rows={['MEMBER_OF', 'CONTROLS', 'READ', 'EDIT', 'CONTAINS'].map((t) => [t, permCount(t)])} />

          <H n={5}>Excess Access Findings</H>
          <T
            head={['Account', 'Name', 'Excess targets', 'Count']}
            rows={snap.excess.map((x) => [x.id, snap.entities[x.idx].name, x.excess.map((t) => `${t} ${model.byId.get(t)?.name}`).join(', ') || '—', x.count])}
          />

          <H n={6}>Attack Path Findings</H>
          <T
            head={['Account', 'Nearest protected target', 'Hops', 'Path']}
            rows={snap.paths.map((p) => {
              const e = snap.entities[p.idx];
              if (!p.found) return [e.id, '—', '—', 'no path'];
              const t = snap.entities[p.path[p.path.length - 1]];
              return [e.id, `${t.id} ${t.name}`, p.path.length - 1, p.path.map((i) => snap.entities[i].id).join(' → ')];
            })}
          />

          <H n={7}>Threat Detection Alerts</H>
          <T head={['#', 'Severity', 'Time', 'Account', 'Rule', 'Details']} rows={snap.alerts.map((a, i) => [i + 1, a.severity, minutesToTime(a.minutes), a.accountId, a.rule, a.details])} />

          <H n={8}>EDR Telemetry Summary</H>
          <p>
            {snap.events.filter((e) => snap.entities[e.target].type === 'ENDPOINT').length} events touched {ent('ENDPOINT')} endpoints. {snap.events.filter((e) => e.action === 'PROCESS_EXEC').length} were process executions, producing {edr.length} UNAUTHORIZED_PROCESS alert(s).
          </p>
          <T head={['Block', ...HEAT_COLS]} rows={snap.heatmap.map((r, i) => [HEAT_ROWS[i], ...r])} />

          <H n={9}>Risk Ranking</H>
          <T head={['Rank', 'Account', 'Name', 'Excess', 'Alert points', 'Score']} rows={snap.risk.map((r, i) => [i + 1, r.id, r.name, r.excess, r.alertPoints, r.score])} />

          <H n={10}>Watchlist</H>
          {snap.watchlist.length ? <T head={['Account', 'Name', 'Score']} rows={snap.watchlist.map((w) => [w.id, w.name, w.score])} /> : <p>No account reached the threshold.</p>}

          <H n={11}>Remediation Recommendations</H>
          <ol style={{ paddingLeft: 18 }}>
            {recs.map((r, i) => (
              <li key={i} style={{ marginBottom: 6 }}>
                {r.replace(/^\d+\.\s*/, '')}
              </li>
            ))}
          </ol>
          <div style={{ marginTop: 30, borderTop: '1px solid #c9d6e6', paddingTop: 8, fontSize: 11, color: '#4a5f78', display: 'flex', justifyContent: 'space-between' }}>
            <span>Access Domino · simulated data for a university project</span>
            <span>Team: Umaima Tabarak Qureshi (lead), Muhammad Moiz Nasir, Zark Saeed Khan Lodhi, Arooj Kashif, Amna Binte Fazal</span>
          </div>
        </div>

        <div className="stack no-print">
          <Panel title="Downloads" icon={<Download size={16} />}>
            <div className="stack" style={{ gap: 8 }}>
              <button className="btn" onClick={() => downloadText('findings_report.txt', rep.report)}>
                <FileText size={14} /> findings_report.txt (from C++)
              </button>
              <button className="btn" onClick={() => downloadText('watchlist.txt', rep.watchlist)}>
                <FileText size={14} /> watchlist.txt (from C++)
              </button>
              <button className="btn" onClick={() => csv('risk_ranking.csv', [['rank', 'id', 'name', 'excess', 'alert_points', 'score', 'watchlist'], ...snap.risk.map((r, i) => [i + 1, r.id, r.name, r.excess, r.alertPoints, r.score, r.score >= WATCHLIST_THRESHOLD])])}>
                risk_ranking.csv
              </button>
              <button className="btn" onClick={() => csv('alerts.csv', [['rank', 'severity', 'time', 'account', 'rule', 'details'], ...snap.alerts.map((a, i) => [i + 1, a.severity, minutesToTime(a.minutes), a.accountId, a.rule, a.details])])}>
                alerts.csv
              </button>
              <button
                className="btn"
                onClick={() =>
                  csv('excess_access.csv', [
                    ['account', 'target', 'status'],
                    ...snap.excess.flatMap((x) => [...x.ok.map((t) => [x.id, t, 'OK']), ...x.excess.map((t) => [x.id, t, 'EXCESS'])]),
                  ])
                }
              >
                excess_access.csv
              </button>
              <button className="btn" onClick={() => csv('events.csv', [['time', 'account', 'action', 'target', 'result'], ...snap.events.map((e) => [e.time, snap.entities[e.account].id, e.action, snap.entities[e.target].id, e.result])])}>
                events.csv
              </button>
              <button className="btn primary" onClick={() => window.print()}>
                <Printer size={14} /> Print / Save as PDF
              </button>
            </div>
          </Panel>
          <ConsoleOut title="findings_report.txt" text={rep.report} />
          <ConsoleOut title="exportReport() console" text={rep.console} />
        </div>
      </div>
    </>
  );
}
