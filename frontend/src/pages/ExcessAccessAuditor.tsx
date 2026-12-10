import { Fragment, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Download, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useModel } from '../engine/EngineContext';
import { ConsoleOut, Note, PageHead, Panel } from '../components/ui';
import { downloadText, toCsv } from '../lib/format';

export default function ExcessAccessAuditor() {
  const { model } = useModel();
  const { snap } = model;
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [onlyExcess, setOnlyExcess] = useState(false);
  const [sortKey, setSortKey] = useState<'count' | 'id'>('count');
  const initial = params.get('account');
  const [sel, setSel] = useState<number | null>(() => (initial ? model.byId.get(initial)?.idx ?? null : snap.excess.find((x) => x.count > 0)?.idx ?? null));

  const rows = useMemo(() => {
    const k = q.trim().toLowerCase();
    return snap.excess
      .map((x) => ({ x, e: snap.entities[x.idx] }))
      .filter(({ x, e }) => (!onlyExcess || x.count > 0) && (!k || e.id.toLowerCase().includes(k) || e.name.toLowerCase().includes(k)))
      .sort((a, b) => (sortKey === 'count' ? b.x.count - a.x.count || a.e.id.localeCompare(b.e.id) : a.e.id.localeCompare(b.e.id)));
  }, [snap, q, onlyExcess, sortKey]);

  const detail = sel !== null ? model.excessOf.get(sel) : undefined;
  const acct = sel !== null ? snap.entities[sel] : null;
  const needs = sel !== null ? model.needsOf.get(sel) ?? [] : [];
  const totalExcess = snap.excess.reduce((a, x) => a + x.count, 0);

  const exportCsv = () => {
    const data: (string | number)[][] = [['account_id', 'account_name', 'target_id', 'target_name', 'status']];
    for (const x of snap.excess) {
      const e = snap.entities[x.idx];
      x.ok.forEach((t) => data.push([e.id, e.name, t, model.byId.get(t)?.name ?? '', 'OK']));
      x.excess.forEach((t) => data.push([e.id, e.name, t, model.byId.get(t)?.name ?? '', 'EXCESS ACCESS']));
    }
    downloadText('excess_access.csv', toCsv(data), 'text/csv');
  };

  const chain = (target: string) => {
    const path = detail?.chains?.[target] ?? [];
    return (
      <div className="chain" style={{ marginTop: 6 }}>
        {path.map((idx, i) => (
          <Fragment key={idx}>
            {i > 0 && <ArrowRight size={12} className="muted" />}
            <span className="mono" style={{ fontSize: 12 }}>
              {snap.entities[idx].id}
              <span className="muted"> {snap.entities[idx].name}</span>
            </span>
          </Fragment>
        ))}
      </div>
    );
  };

  return (
    <>
      <PageHead
        kicker="04 · ITDR audit"
        title="Excess Access Auditor"
        actions={
          <button className="btn" onClick={exportCsv}>
            <Download size={14} /> Export CSV
          </button>
        }
      >
        A protected resource or endpoint counts as excess access when an account can reach it (directly or through nested groups) but needs.txt does not list it for that account.
      </PageHead>

      <div className="grid g-3">
        <Panel>
          <div className="section-label">Accounts audited</div>
          <div style={{ fontSize: 28, fontWeight: 600 }}>{snap.excess.length}</div>
        </Panel>
        <Panel>
          <div className="section-label">Accounts with excess access</div>
          <div style={{ fontSize: 28, fontWeight: 600, color: 'var(--accent-amber)' }}>{snap.excess.filter((x) => x.count > 0).length}</div>
        </Panel>
        <Panel>
          <div className="section-label">Excess targets in total</div>
          <div style={{ fontSize: 28, fontWeight: 600, color: 'var(--accent-red)' }}>{totalExcess}</div>
        </Panel>
      </div>

      <div className="grid g-side">
        <Panel
          title="Audit Table"
          right={
            <div className="row" style={{ gap: 8 }}>
              <input className="input" placeholder="Search account" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 160 }} aria-label="Search account" />
              <span className={`chip ${onlyExcess ? 'on' : ''}`} onClick={() => setOnlyExcess((o) => !o)} role="checkbox" aria-checked={onlyExcess} tabIndex={0}>
                Only flagged
              </span>
              <select className="select" value={sortKey} onChange={(e) => setSortKey(e.target.value as 'count' | 'id')} aria-label="Sort">
                <option value="count">Sort: excess count</option>
                <option value="id">Sort: account id</option>
              </select>
            </div>
          }
          bodyClass="flush"
        >
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Name</th>
                  <th>Reachable protected</th>
                  <th>Required (needs.txt)</th>
                  <th className="num">Excess</th>
                  <th className="num">Risk contribution</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ x, e }) => (
                  <tr key={x.idx} className={`clickable ${sel === x.idx ? 'sel' : ''}`} onClick={() => {
                    setSel(x.idx);
                    params.set('account', e.id);
                    setParams(params, { replace: true });
                  }}>
                    <td className="mono">{e.id}</td>
                    <td>{e.name}</td>
                    <td className="mono">{[...x.ok, ...x.excess].join(', ') || '—'}</td>
                    <td className="mono">{(model.needsOf.get(x.idx) ?? []).map((t) => snap.entities[t].id).join(', ') || '—'}</td>
                    <td className="num mono" style={{ color: x.count ? 'var(--accent-red)' : undefined }}>
                      {x.count}
                    </td>
                    <td className="num mono">{x.count} × 5 = {x.count * 5}</td>
                    <td>{x.count ? <span className="tag red">EXCESS ACCESS</span> : <span className="tag teal">CLEAN</span>}</td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="empty">
                      No accounts match.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Account Detail">
          {acct && detail ? (
            <div className="fade-in" key={acct.idx}>
              <div style={{ fontSize: 18, fontWeight: 600 }}>
                {acct.name} <span className="mono muted">{acct.id}</span>
              </div>
              <div className="muted" style={{ marginBottom: 12 }}>
                {detail.count} excess target(s) · contributes {detail.count * 5} risk points
              </div>

              <div className="section-label">Required (needs.txt)</div>
              {needs.length === 0 && <div className="muted">Nothing listed.</div>}
              {needs.map((t) => (
                <div key={t} className="list-row">
                  <CheckCircle2 size={14} color="var(--status-healthy)" />
                  <span className="mono">{snap.entities[t].id}</span>
                  <span>{snap.entities[t].name}</span>
                  {!snap.entities[t].protected && <span className="tag" style={{ marginLeft: 'auto' }}>not protected</span>}
                </div>
              ))}

              <div className="section-label" style={{ marginTop: 14, color: 'var(--status-healthy)' }}>
                Legitimate required access
              </div>
              {detail.ok.length === 0 && <div className="muted">No reachable protected target is in needs.</div>}
              {detail.ok.map((t) => (
                <div key={t} className="list-row" style={{ display: 'block' }}>
                  <div className="row">
                    <ShieldCheck size={14} color="var(--status-healthy)" />
                    <span className="mono">{t}</span>
                    <span>{model.byId.get(t)?.name}</span>
                    <span className="tag teal" style={{ marginLeft: 'auto' }}>OK</span>
                  </div>
                  {chain(t)}
                </div>
              ))}

              <div className="section-label" style={{ marginTop: 14, color: 'var(--accent-red)' }}>
                Excess access
              </div>
              {detail.excess.length === 0 && <div className="muted">None. This account only reaches what it needs.</div>}
              {detail.excess.map((t) => (
                <div key={t} className="list-row" style={{ display: 'block' }}>
                  <div className="row">
                    <ShieldAlert size={14} color="var(--accent-red)" />
                    <span className="mono">{t}</span>
                    <span>{model.byId.get(t)?.name}</span>
                    <span className="tag red" style={{ marginLeft: 'auto' }}>EXCESS</span>
                  </div>
                  <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                    Reachable, but not in this account&apos;s needs. Reached through:
                  </div>
                  {chain(t)}
                </div>
              ))}
            </div>
          ) : (
            <div className="empty">Select an account in the table.</div>
          )}
        </Panel>
      </div>

      <Note>
        Reachability is a full BFS scan (it does not stop at the first target, unlike the attack-path BFS). Following CONTAINS edges means that reaching a container also reaches what it contains.
      </Note>
      <ConsoleOut title="generateExcessAccessReport(printIt = true)" text={snap.console.excess} />
    </>
  );
}
