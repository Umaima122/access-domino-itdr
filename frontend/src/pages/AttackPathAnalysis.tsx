import { Fragment, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDown, Crosshair, Play, ShieldAlert, Waypoints } from 'lucide-react';
import { useModel } from '../engine/EngineContext';
import GraphView, { edgeKey } from '../components/GraphView';
import { ConsoleOut, EntityChip, Note, PageHead, Panel } from '../components/ui';
import { TYPE_COLOR } from '../lib/format';
import type { PathResult } from '../engine/types';

export default function AttackPathAnalysis() {
  const { model, engine } = useModel();
  const { snap } = model;
  const [params, setParams] = useSearchParams();
  const [input, setInput] = useState(params.get('account') ?? model.accounts[0]?.id ?? '');
  const [result, setResult] = useState<PathResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(0);

  const run = (who: string) => {
    const w = who.trim();
    if (!w) {
      setError('Enter an account id or name.');
      setResult(null);
      return;
    }
    const r = engine.path(w); // Zark's findAttackPath() via the bridge
    if (!r.ok) {
      setError(r.error ?? 'Invalid entity.');
      setResult(null);
      return;
    }
    setError(null);
    setResult(r);
    setShown(0);
    params.set('account', snap.entities[r.idx].id);
    setParams(params, { replace: true });
  };

  useEffect(() => {
    run(input);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // reveal hops one by one
  useEffect(() => {
    if (!result?.found) return;
    if (shown >= result.path.length) return;
    const t = setTimeout(() => setShown((s) => s + 1), shown === 0 ? 100 : 320);
    return () => clearTimeout(t);
  }, [result, shown]);

  const permType = (a: number, b: number) => snap.permissions.find((p) => p.from === a && p.to === b)?.type ?? '?';
  const visiblePath = useMemo(() => (result?.found ? result.path.slice(0, shown) : []), [result, shown]);
  const focusEdges = useMemo(() => visiblePath.slice(1).map((v, i) => edgeKey(visiblePath[i], v)), [visiblePath]);
  const target = result?.found ? snap.entities[result.path[result.path.length - 1]] : null;
  const start = result ? snap.entities[result.idx] : null;

  return (
    <>
      <PageHead kicker="03 · Breadth-First Search" title="Attack Path Analysis">
        Starting from an account, BFS explores the permission graph level by level and stops at the first protected resource or endpoint, so the path it finds has the fewest hops.
      </PageHead>

      <div className="grid g-side-l">
        <div className="stack">
          <Panel title="Source Account" icon={<Crosshair size={16} />}>
            <div className="row" style={{ gap: 6 }}>
              <input className="input" style={{ flex: 1 }} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && run(input)} placeholder="Account id or name" aria-label="Account id or name" />
              <button className="btn primary" onClick={() => run(input)}>
                <Play size={14} /> Analyze
              </button>
            </div>
            {error && <div style={{ color: 'var(--accent-red)', marginTop: 8, fontSize: 12.5 }}>{error}</div>}
            <div className="divider" />
            <div className="section-label">All accounts</div>
            {model.accounts.map((a) => {
              const p = model.pathOf.get(a.idx);
              const active = result?.idx === a.idx;
              return (
                <button
                  key={a.idx}
                  className="list-row"
                  style={{ width: '100%', background: active ? 'rgba(35,141,255,0.12)' : 'transparent', border: 0, borderBottom: '1px solid var(--border-subtle)', cursor: 'pointer', textAlign: 'left', padding: '9px 8px', borderRadius: 3 }}
                  onClick={() => {
                    setInput(a.id);
                    run(a.id);
                  }}
                >
                  <span className="dot" style={{ background: TYPE_COLOR.ACCOUNT }} />
                  <span className="mono">{a.id}</span>
                  <span style={{ flex: 1 }}>{a.name}</span>
                  {p?.found ? (
                    <span className="tag red">
                      {p.path.length - 1} hop{p.path.length - 1 === 1 ? '' : 's'} → {snap.entities[p.path[p.path.length - 1]].id}
                    </span>
                  ) : (
                    <span className="tag teal">no path</span>
                  )}
                </button>
              );
            })}
          </Panel>
          <Note>
            BFS uses a <span className="mono">std::queue&lt;int&gt;</span>, a <span className="mono">visited[]</span> array and a <span className="mono">parent[]</span> array. The path is rebuilt by following <span className="mono">parent[]</span> back from the target, then reversed.
          </Note>
        </div>

        <div className="stack">
          <Panel title="Path Result" icon={<Waypoints size={17} />} right={result && (result.found ? <span className="tag red">PATH FOUND</span> : result.isAccount ? <span className="tag teal">NO PATH</span> : <span className="tag gold">NOT AN ACCOUNT</span>)}>
            {!result && <div className="empty">Choose an account and press Analyze.</div>}
            {result && !result.isAccount && start && (
              <div className="note gold">
                <ShieldAlert size={15} />
                {start.id} ({start.name}) is a {start.type}. findAttackPath() only starts from an ACCOUNT.
              </div>
            )}
            {result && result.isAccount && !result.found && start && <div className="note">No protected resource or endpoint can be reached from {start.id} ({start.name}).</div>}
            {result?.found && target && start && (
              <div className="fade-in" key={result.idx}>
                <div className="row wrap" style={{ gap: 24, marginBottom: 16 }}>
                  <div>
                    <div className="section-label">Hops</div>
                    <div style={{ fontSize: 30, fontWeight: 600 }}>{result.path.length - 1}</div>
                  </div>
                  <div>
                    <div className="section-label">From</div>
                    <div>
                      <span className="mono">{start.id}</span> {start.name}
                    </div>
                  </div>
                  <div>
                    <div className="section-label">Nearest protected target</div>
                    <div style={{ color: 'var(--accent-red)' }}>
                      <span className="mono">{target.id}</span> {target.name} <span className="tag red">{target.type}</span>
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                  {result.path.map((idx, i) => (
                    <Fragment key={idx}>
                      {i > 0 && (
                        <div className="arrow" style={{ opacity: i < shown ? 1 : 0.15, marginLeft: 22, flexDirection: 'row', gap: 8, transition: 'opacity 0.3s' }}>
                          <ArrowDown size={14} color="#18C9E8" />
                          <span className="tag" style={{ color: '#9fe8f5' }}>
                            {permType(result.path[i - 1], idx)}
                          </span>
                        </div>
                      )}
                      <div style={{ opacity: i < shown ? 1 : 0.15, transition: 'opacity 0.3s', '--x': 0 } as CSSProperties}>
                        <span className="mono muted" style={{ marginRight: 8 }}>
                          {i === 0 ? 'START' : `HOP ${i}`}
                        </span>
                        <EntityChip e={snap.entities[idx]} />
                      </div>
                    </Fragment>
                  ))}
                </div>
              </div>
            )}
          </Panel>

          <Panel title="Path on the graph" bodyClass="flush">
            <GraphView
              entities={snap.entities}
              permissions={snap.permissions}
              height={380}
              selected={result?.idx ?? null}
              focusNodes={result?.found ? visiblePath : result ? [result.idx] : null}
              focusEdges={focusEdges}
              compact
            />
          </Panel>
          {result && <ConsoleOut title="findAttackPath(printIt = true)" text={result.console} defaultOpen />}
        </div>
      </div>
    </>
  );
}
