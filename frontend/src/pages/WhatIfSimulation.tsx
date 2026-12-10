import { useMemo, useState } from 'react';
import { CheckCircle2, FlaskConical, RotateCcw, Scissors, Sparkles } from 'lucide-react';
import { useModel } from '../engine/EngineContext';
import GraphView, { edgeKey } from '../components/GraphView';
import { ConsoleOut, Note, PageHead, Panel } from '../components/ui';
import type { AttackPath, WhatIfResult } from '../engine/types';

type Status = 'BROKEN' | 'REROUTED' | 'UNCHANGED' | 'NONE';

function pathStatus(before?: AttackPath, after?: AttackPath): Status {
  // same comparison as whatIfSimulation() in excess_access.cpp
  if (!before?.found) return 'NONE';
  if (!after?.found) return 'BROKEN';
  const same = before.path.length === after.path.length && before.path.every((v, i) => v === after.path[i]);
  return same ? 'UNCHANGED' : 'REROUTED';
}

function summarise(r: WhatIfResult) {
  const accounts = r.before.excess.map((b) => {
    const a = r.after.excess.find((x) => x.idx === b.idx)!;
    const pb = r.before.paths.find((p) => p.idx === b.idx);
    const pa = r.after.paths.find((p) => p.idx === b.idx);
    return { idx: b.idx, before: b.count, after: a.count, removed: b.excess.filter((t) => !a.excess.includes(t)), status: pathStatus(pb, pa), pb, pa };
  });
  const totalBefore = accounts.reduce((s, a) => s + a.before, 0);
  const totalAfter = accounts.reduce((s, a) => s + a.after, 0);
  const broken = accounts.filter((a) => a.status === 'BROKEN').length;
  const rerouted = accounts.filter((a) => a.status === 'REROUTED').length;
  const affected = accounts.filter((a) => a.before !== a.after || a.status === 'BROKEN' || a.status === 'REROUTED');
  return { accounts, totalBefore, totalAfter, broken, rerouted, affected };
}

export default function WhatIfSimulation() {
  const { model, engine } = useModel();
  const { snap } = model;
  const sources = useMemo(() => snap.entities.filter((e) => snap.permissions.some((p) => p.from === e.idx)), [snap]);
  const [from, setFrom] = useState<number>(() => model.byId.get('G01')?.idx ?? sources[0]?.idx ?? 0);
  const targets = snap.permissions.filter((p) => p.from === from);
  const [to, setTo] = useState<number>(() => targets[0]?.to ?? 0);
  const [result, setResult] = useState<WhatIfResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [best, setBest] = useState<{ from: number; to: number; drop: number; broken: number }[] | null>(null);

  const edge = snap.permissions.find((p) => p.from === from && p.to === to);
  const sum = result ? summarise(result) : null;

  const simulate = (f = from, t = to) => {
    const r = engine.whatIf(snap.entities[f].id, snap.entities[t].id); // runs whatIfSimulation() in C++
    if (!r.ok) {
      setError(r.error ?? 'Simulation failed.');
      setResult(null);
      return;
    }
    setError(null);
    setResult(r);
  };

  const findBest = () => {
    const rows = snap.permissions.map((p) => {
      const r = engine.whatIf(snap.entities[p.from].id, snap.entities[p.to].id);
      const s = summarise(r);
      return { from: p.from, to: p.to, drop: s.totalBefore - s.totalAfter, broken: s.broken };
    });
    rows.sort((a, b) => b.drop - a.drop || b.broken - a.broken);
    setBest(rows.slice(0, 6));
  };

  const pathsOf = (paths: AttackPath[], only: number[]) => {
    const nodes = new Set<number>();
    const edges: string[] = [];
    paths.filter((p) => only.includes(p.idx) && p.found).forEach((p) => {
      p.path.forEach((v, i) => {
        nodes.add(v);
        if (i) edges.push(edgeKey(p.path[i - 1], v));
      });
    });
    return { nodes: [...nodes], edges };
  };
  const affectedIdx = sum ? (sum.affected.length ? sum.affected.map((a) => a.idx) : model.accounts.map((a) => a.idx)) : [];
  const beforeFocus = result ? pathsOf(result.before.paths, affectedIdx) : null;
  const afterFocus = result ? pathsOf(result.after.paths, affectedIdx) : null;
  if (result && beforeFocus && afterFocus) {
    beforeFocus.nodes.push(result.from, result.to);
    afterFocus.nodes.push(result.from, result.to);
  }

  return (
    <>
      <PageHead kicker="05 · Remediation" title="What-If Simulation">
        Temporarily remove one permission edge, recalculate reachability and excess access, compare, then restore the matrix. The original data is never changed.
      </PageHead>

      <div className="grid g-side-l">
        <div className="stack">
          <Panel title="Remove a permission" icon={<Scissors size={16} />}>
            <div className="stack" style={{ gap: 12 }}>
              <div className="field">
                <label htmlFor="wi-edge">Pick an existing edge</label>
                <select
                  id="wi-edge"
                  className="select"
                  value={edgeKey(from, to)}
                  onChange={(e) => {
                    const [f, t] = e.target.value.split('-').map(Number);
                    setFrom(f);
                    setTo(t);
                  }}
                >
                  {snap.permissions.map((p) => (
                    <option key={edgeKey(p.from, p.to)} value={edgeKey(p.from, p.to)}>
                      {snap.entities[p.from].id} → {snap.entities[p.to].id} ({p.type})
                    </option>
                  ))}
                </select>
              </div>
              <div className="muted" style={{ textAlign: 'center', fontSize: 11 }}>or choose each side</div>
              <div className="field">
                <label htmlFor="wi-from">From entity</label>
                <select
                  id="wi-from"
                  className="select"
                  value={from}
                  onChange={(e) => {
                    const f = Number(e.target.value);
                    setFrom(f);
                    setTo(snap.permissions.find((p) => p.from === f)?.to ?? 0);
                  }}
                >
                  {sources.map((e) => (
                    <option key={e.idx} value={e.idx}>
                      {e.id} · {e.name} ({e.type})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="wi-to">To entity</label>
                <select id="wi-to" className="select" value={to} onChange={(e) => setTo(Number(e.target.value))}>
                  {targets.map((p) => (
                    <option key={p.to} value={p.to}>
                      {snap.entities[p.to].id} · {snap.entities[p.to].name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Relationship</label>
                <div className="tag" style={{ alignSelf: 'flex-start' }}>{edge?.type ?? '—'}</div>
              </div>
              {error && <div style={{ color: 'var(--accent-red)' }}>{error}</div>}
              <button className="btn primary" style={{ justifyContent: 'center' }} onClick={() => simulate()} disabled={!edge}>
                <FlaskConical size={15} /> SIMULATE PERMISSION REMOVAL
              </button>
              <button className="btn" style={{ justifyContent: 'center' }} onClick={() => { setResult(null); setError(null); }} disabled={!result}>
                <RotateCcw size={14} /> Reset simulation
              </button>
            </div>
          </Panel>

          <Panel title="Best single fix" icon={<Sparkles size={16} />}>
            <p className="secondary" style={{ marginTop: 0 }}>
              Runs the C++ what-if once for each of the {snap.permissions.length} edges and ranks them by how much excess access disappears.
            </p>
            <button className="btn" onClick={findBest}>
              Rank every edge
            </button>
            {best && (
              <table className="data" style={{ marginTop: 10 }}>
                <thead>
                  <tr>
                    <th>Edge</th>
                    <th className="num">Excess ↓</th>
                    <th className="num">Broken</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {best.map((b) => (
                    <tr key={edgeKey(b.from, b.to)}>
                      <td className="mono">
                        {snap.entities[b.from].id}→{snap.entities[b.to].id}
                      </td>
                      <td className="num mono" style={{ color: b.drop ? 'var(--status-healthy)' : undefined }}>
                        {b.drop}
                      </td>
                      <td className="num mono">{b.broken}</td>
                      <td>
                        <button
                          className="btn small"
                          onClick={() => {
                            setFrom(b.from);
                            setTo(b.to);
                            simulate(b.from, b.to);
                          }}
                        >
                          Run
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
        </div>

        <div className="stack">
          {!result && (
            <Panel>
              <div className="empty">
                Pick an edge and press <b>Simulate</b>. Try <span className="mono">G01 → G04</span>, the Helpdesk group that was nested inside ITAdmins by mistake.
              </div>
            </Panel>
          )}
          {result && sum && (
            <>
              <div className="grid g-3 fade-in" key={edgeKey(result.from, result.to)}>
                <Panel>
                  <div className="section-label">Total excess access</div>
                  <div style={{ fontSize: 26, fontWeight: 600 }}>
                    {sum.totalBefore} <span className="muted">→</span> <span style={{ color: sum.totalAfter < sum.totalBefore ? 'var(--status-healthy)' : undefined }}>{sum.totalAfter}</span>
                  </div>
                </Panel>
                <Panel>
                  <div className="section-label">Attack paths</div>
                  <div style={{ fontSize: 26, fontWeight: 600 }}>
                    <span style={{ color: sum.broken ? 'var(--status-healthy)' : undefined }}>{sum.broken}</span> broken · {sum.rerouted} rerouted
                  </div>
                </Panel>
                <Panel>
                  <div className="section-label">Original matrix</div>
                  <div className="row" style={{ fontSize: 15, fontWeight: 600, color: result.restored ? 'var(--status-healthy)' : 'var(--accent-red)' }}>
                    <CheckCircle2 size={18} /> {result.restored ? 'Restored (verified)' : 'NOT restored'}
                  </div>
                  <div className="muted mono" style={{ fontSize: 11 }}>
                    permMatrix[{snap.entities[result.from].id}][{snap.entities[result.to].id}] = 1
                  </div>
                </Panel>
              </div>

              <Note gold={sum.affected.length > 0}>
                {sum.affected.length > 0
                  ? `Removing ${snap.entities[result.from].id} → ${snap.entities[result.to].id} changed the reachable access of ${sum.affected.length} account(s): ${sum.affected.map((a) => snap.entities[a.idx].name).join(', ')}.`
                  : `Removing ${snap.entities[result.from].id} → ${snap.entities[result.to].id} does not change any account's excess access or attack path.`}
              </Note>

              <div className="grid g-2">
                <Panel title="ORIGINAL ACCESS STATE" bodyClass="flush">
                  <GraphView entities={snap.entities} permissions={snap.permissions} height={330} focusNodes={beforeFocus?.nodes} focusEdges={[...(beforeFocus?.edges ?? []), edgeKey(result.from, result.to)]} compact controls={false} />
                </Panel>
                <Panel title="SIMULATED ACCESS STATE" bodyClass="flush">
                  <GraphView entities={snap.entities} permissions={snap.permissions} height={330} focusNodes={afterFocus?.nodes} focusEdges={afterFocus?.edges} removedEdge={edgeKey(result.from, result.to)} compact controls={false} />
                </Panel>
              </div>

              <Panel title="Per-account comparison" bodyClass="flush">
                <div className="table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Account</th>
                        <th className="num">Excess before</th>
                        <th className="num">Excess after</th>
                        <th>Access removed</th>
                        <th>Path before</th>
                        <th>Path after</th>
                        <th>Attack path</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sum.accounts.map((a) => (
                        <tr key={a.idx} className={a.before !== a.after || a.status === 'BROKEN' || a.status === 'REROUTED' ? 'sel' : ''}>
                          <td>
                            <span className="mono">{snap.entities[a.idx].id}</span> {snap.entities[a.idx].name}
                          </td>
                          <td className="num mono">{a.before}</td>
                          <td className="num mono" style={{ color: a.after < a.before ? 'var(--status-healthy)' : undefined }}>
                            {a.after}
                          </td>
                          <td className="mono">{a.removed.join(', ') || '—'}</td>
                          <td className="mono muted">{a.pb?.found ? a.pb.path.map((i) => snap.entities[i].id).join('→') : '—'}</td>
                          <td className="mono muted">{a.pa?.found ? a.pa.path.map((i) => snap.entities[i].id).join('→') : '—'}</td>
                          <td>
                            <span className={`tag ${a.status === 'BROKEN' ? 'teal' : a.status === 'REROUTED' ? 'gold' : ''}`}>{a.status}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
              <ConsoleOut title="whatIfSimulation()" text={result.console} />
            </>
          )}
        </div>
      </div>
    </>
  );
}
