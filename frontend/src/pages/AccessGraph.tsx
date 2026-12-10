import { useMemo, useState, type CSSProperties } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, GitFork, Search } from 'lucide-react';
import { useModel } from '../engine/EngineContext';
import GraphView, { edgeKey, GraphLegend } from '../components/GraphView';
import { ConsoleOut, EntityChip, Note, PageHead, Panel, SevBadge, TypeTag } from '../components/ui';
import { TYPE_COLOR, minutesToTime } from '../lib/format';
import type { EntityType, PermType } from '../engine/types';

const TYPES: EntityType[] = ['ACCOUNT', 'GROUP', 'RESOURCE', 'ENDPOINT'];
const RELS: PermType[] = ['MEMBER_OF', 'CONTROLS', 'READ', 'EDIT', 'CONTAINS'];

export default function AccessGraph() {
  const { model, engine } = useModel();
  const { snap } = model;
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const focusId = params.get('focus');
  const [selected, setSelected] = useState<number | null>(() => (focusId ? model.byId.get(focusId)?.idx ?? null : null));
  const [types, setTypes] = useState<Set<EntityType>>(new Set(TYPES));
  const [rels, setRels] = useState<Set<PermType>>(new Set(RELS));
  const [layout, setLayout] = useState<'layered' | 'organic'>('layered');
  const [labels, setLabels] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const sel = selected !== null ? snap.entities[selected] : null;
  // printEntityPermissions() output from the C++ engine
  const permsOut = useMemo(() => (sel ? engine.perms(sel.id) : null), [sel, engine]);
  const outgoing = sel ? snap.permissions.filter((p) => p.from === sel.idx) : [];
  const incoming = sel ? snap.permissions.filter((p) => p.to === sel.idx) : [];

  // focus mode: everything reachable from / leading to the selected node
  const focus = useMemo(() => {
    if (!focusMode || !sel) return { nodes: null, edges: null };
    const nodes = new Set<number>([sel.idx]);
    const edges = new Set<string>();
    const walk = (start: number, dir: 'out' | 'in') => {
      const q2 = [start];
      const seen = new Set([start]);
      while (q2.length) {
        const u = q2.shift()!;
        for (const p of snap.permissions) {
          const [a, b] = dir === 'out' ? [p.from, p.to] : [p.to, p.from];
          if (a !== u || seen.has(b)) continue;
          seen.add(b);
          nodes.add(b);
          edges.add(edgeKey(p.from, p.to));
          q2.push(b);
        }
      }
    };
    walk(sel.idx, 'out');
    walk(sel.idx, 'in');
    return { nodes: [...nodes], edges: [...edges] };
  }, [focusMode, sel, snap.permissions]);

  const select = (idx: number | null) => {
    setSelected(idx);
    if (idx === null) params.delete('focus');
    else params.set('focus', snap.entities[idx].id);
    setParams(params, { replace: true });
  };

  const doSearch = () => {
    // same rule as the C++ findEntityIndex: exact id or name, case-insensitive
    if (!q.trim()) return;
    const r = engine.perms(q);
    if (!r.ok || r.idx < 0) setMsg(`No entity has the id or name "${q.trim()}".`);
    else {
      setMsg(null);
      select(r.idx);
    }
  };

  const toggle = <T,>(set: Set<T>, v: T, fn: (s: Set<T>) => void) => {
    const n = new Set(set);
    if (n.has(v)) n.delete(v);
    else n.add(v);
    fn(n);
  };

  return (
    <>
      <PageHead kicker="02 · Graph workspace" title="Access Graph">
        Every entity from entities.txt and every edge from permissions.txt, exactly as stored in the C++ permMatrix. Select a node to inspect its direct permissions.
      </PageHead>

      <Panel>
        <div className="row wrap" style={{ gap: 14 }}>
          <div className="row" style={{ gap: 6 }}>
            <input className="input" placeholder="Find by id or name (e.g. A01, alice)" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && doSearch()} style={{ width: 240 }} aria-label="Find entity" />
            <button className="btn" onClick={doSearch}>
              <Search size={14} /> Find
            </button>
          </div>
          <div className="row wrap" style={{ gap: 6 }}>
            {TYPES.map((t) => (
              <span key={t} className={`chip ${types.has(t) ? 'on' : ''}`} style={{ '--chip-c': TYPE_COLOR[t] } as CSSProperties} onClick={() => toggle(types, t, setTypes)} role="checkbox" aria-checked={types.has(t)} tabIndex={0}>
                <span className="sw" />
                {t}
              </span>
            ))}
          </div>
          <div className="row wrap" style={{ gap: 6 }}>
            {RELS.map((r) => (
              <span key={r} className={`chip ${rels.has(r) ? 'on' : ''}`} onClick={() => toggle(rels, r, setRels)} role="checkbox" aria-checked={rels.has(r)} tabIndex={0}>
                {r}
              </span>
            ))}
          </div>
          <div className="row" style={{ gap: 6, marginLeft: 'auto' }}>
            <select className="select" value={layout} onChange={(e) => setLayout(e.target.value as 'layered' | 'organic')} aria-label="Layout">
              <option value="layered">Layered layout</option>
              <option value="organic">Organic layout</option>
            </select>
            <span className={`chip ${labels ? 'on' : ''}`} onClick={() => setLabels((l) => !l)} role="checkbox" aria-checked={labels} tabIndex={0}>
              Edge labels
            </span>
            <span className={`chip ${focusMode ? 'on' : ''}`} onClick={() => setFocusMode((f) => !f)} role="checkbox" aria-checked={focusMode} tabIndex={0} title="Show only what the selected node can reach and what reaches it">
              Focus mode
            </span>
          </div>
        </div>
        {msg && <div style={{ color: 'var(--accent-red)', marginTop: 8 }}>{msg}</div>}
      </Panel>

      <div className="grid g-side">
        <Panel title="Identity & Access Graph" icon={<GitFork size={17} />} right={<GraphLegend />} bodyClass="flush">
          <GraphView
            entities={snap.entities}
            permissions={snap.permissions}
            height={620}
            selected={selected}
            onSelect={select}
            types={types}
            rels={rels}
            layout={layout}
            showEdgeLabels={labels}
            focusNodes={focus.nodes}
            focusEdges={focus.edges}
          />
        </Panel>

        <div className="stack">
          <Panel title="Entity Inspector">
            {sel ? (
              <div className="fade-in" key={sel.idx}>
                <EntityChip e={sel} />
                <dl className="kv" style={{ marginTop: 14 }}>
                  <dt>Entity ID</dt>
                  <dd>{sel.id}</dd>
                  <dt>Matrix index</dt>
                  <dd>{sel.idx}</dd>
                  <dt>Type</dt>
                  <dd>
                    <TypeTag e={sel} />
                  </dd>
                  {sel.type === 'ACCOUNT' && (
                    <>
                      <dt>Risk score</dt>
                      <dd>{model.riskOf.get(sel.id)?.score ?? 0}</dd>
                      <dt>Excess access</dt>
                      <dd>{model.excessOf.get(sel.idx)?.count ?? 0}</dd>
                    </>
                  )}
                </dl>
                <div className="divider" />
                <div className="section-label">
                  <ArrowUpRight size={12} /> Outgoing ({outgoing.length})
                </div>
                {outgoing.length === 0 && <div className="muted">No outgoing permissions.</div>}
                {outgoing.map((p) => (
                  <div key={p.to} className="list-row" style={{ cursor: 'pointer' }} onClick={() => select(p.to)}>
                    <span className="tag">{p.type}</span>
                    <span className="mono">{snap.entities[p.to].id}</span>
                    <span>{snap.entities[p.to].name}</span>
                    {snap.entities[p.to].protected && <span className="tag red" style={{ marginLeft: 'auto' }}>PROTECTED TARGET</span>}
                  </div>
                ))}
                <div className="section-label" style={{ marginTop: 12 }}>
                  <ArrowDownLeft size={12} /> Incoming ({incoming.length})
                </div>
                {incoming.length === 0 && <div className="muted">Nothing points to this entity.</div>}
                {incoming.map((p) => (
                  <div key={p.from} className="list-row" style={{ cursor: 'pointer' }} onClick={() => select(p.from)}>
                    <span className="mono">{snap.entities[p.from].id}</span>
                    <span>{snap.entities[p.from].name}</span>
                    <span className="tag" style={{ marginLeft: 'auto' }}>
                      {p.type}
                    </span>
                  </div>
                ))}
                {sel.type === 'ACCOUNT' && (
                  <>
                    <div className="section-label" style={{ marginTop: 12 }}>
                      Related alerts
                    </div>
                    {(model.alertsOf.get(sel.id) ?? []).map((a, i) => (
                      <div key={i} className="list-row" style={{ cursor: 'pointer' }} onClick={() => nav(`/threat-detection?alert=${snap.alerts.indexOf(a)}`)}>
                        <SevBadge s={a.severity} />
                        <span className="mono muted">{minutesToTime(a.minutes)}</span>
                        <span>{a.rule}</span>
                      </div>
                    ))}
                    {!(model.alertsOf.get(sel.id) ?? []).length && <div className="muted">No alerts.</div>}
                    <div className="row wrap" style={{ marginTop: 12 }}>
                      <button className="btn small" onClick={() => nav(`/attack-paths?account=${sel.id}`)}>
                        Attack path
                      </button>
                      <button className="btn small" onClick={() => nav(`/excess-access?account=${sel.id}`)}>
                        Excess audit
                      </button>
                      <button className="btn small" onClick={() => nav(`/risk-intelligence?account=${sel.id}`)}>
                        Risk breakdown
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="empty">Select a node, or search by id or name.</div>
            )}
          </Panel>
          {permsOut && <ConsoleOut title="printEntityPermissions()" text={permsOut.console} defaultOpen />}
          <Note>The graph is directed. An arrow A → B means row A, column B of permMatrix is 1.</Note>
        </div>
      </div>
    </>
  );
}
