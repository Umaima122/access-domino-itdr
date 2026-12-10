import { useState } from 'react';
import { Download, Search, Star } from 'lucide-react';
import { useModel } from '../engine/EngineContext';
import { Note, PageHead, Panel } from '../components/ui';
import { WATCHLIST_THRESHOLD, downloadText } from '../lib/format';
import type { SearchResult } from '../engine/types';

export default function Watchlist() {
  const { model, engine } = useModel();
  const { snap } = model;
  const [q, setQ] = useState('');
  const [res, setRes] = useState<SearchResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [filter, setFilter] = useState('');

  const run = (v = q) => {
    if (!v.trim()) {
      setErr('Enter an account id or name.');
      setRes(null);
      return;
    }
    const r = engine.search(v); // binarySearchWatchlist() in risk_report.cpp
    if (!r.ok) {
      setErr(r.error ?? 'Not found');
      setRes(null);
      return;
    }
    setErr(null);
    setRes(r);
    setStep(r.steps.length ? 1 : 0);
  };

  const cur = res && step > 0 ? res.steps[step - 1] : null;
  const wl = res?.watchlist ?? snap.watchlist;
  const shown = snap.watchlist.filter((w) => !filter.trim() || w.id.toLowerCase().includes(filter.toLowerCase()) || w.name.toLowerCase().includes(filter.toLowerCase()));

  const exportFile = () => {
    const rep = engine.report(); // the C++ code writes watchlist.txt; we return that file
    downloadText('watchlist.txt', rep.watchlist);
  };

  return (
    <>
      <PageHead
        kicker="09 · Watchlist"
        title="Watchlist"
        actions={
          <button className="btn" onClick={exportFile}>
            <Download size={14} /> Download watchlist.txt
          </button>
        }
      >
        Accounts whose combined risk is {WATCHLIST_THRESHOLD} or more. The list is sorted by account id with an insertion sort so that a binary search can look accounts up.
      </PageHead>

      <div className="grid g-side">
        <Panel
          title={`Watchlisted accounts (${snap.watchlist.length})`}
          icon={<Star size={16} />}
          right={<input className="input" placeholder="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ width: 140 }} aria-label="Filter watchlist" />}
          bodyClass="flush"
        >
          <table className="data">
            <thead>
              <tr>
                <th className="num">Index</th>
                <th>Account ID</th>
                <th>Name</th>
                <th className="num">Risk score</th>
                <th className="num">Excess</th>
                <th className="num">Alert pts</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((w) => (
                <tr key={w.id} className="clickable" onClick={() => {
                  setQ(w.id);
                  run(w.id);
                }}>
                  <td className="num mono muted">{snap.watchlist.indexOf(w)}</td>
                  <td className="mono">{w.id}</td>
                  <td>{w.name}</td>
                  <td className="num mono" style={{ color: 'var(--accent-red)', fontWeight: 600 }}>
                    {w.score}
                  </td>
                  <td className="num mono">{w.excess}</td>
                  <td className="num mono">{w.alertPoints}</td>
                  <td>
                    <span className="tag red">WATCHLISTED</span>
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty">
                    {snap.watchlist.length ? 'No account matches the filter.' : 'No account has reached the threshold.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Panel>

        <Panel title="Binary Search Lookup" icon={<Search size={16} />}>
          <div className="row" style={{ gap: 6 }}>
            <input className="input" style={{ flex: 1 }} placeholder="Account id or name (e.g. eve, A02)" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && run()} aria-label="Account to look up" />
            <button className="btn primary" onClick={() => run()}>
              Search
            </button>
          </div>
          {err && <div style={{ color: 'var(--accent-red)', marginTop: 8 }}>{err}</div>}
          {res && (
            <div className="fade-in" key={res.id + res.steps.length} style={{ marginTop: 14 }}>
              <div style={{ fontWeight: 600, fontSize: 15, color: res.position >= 0 ? 'var(--accent-red)' : 'var(--status-healthy)' }}>
                {res.id} {res.position >= 0 ? `IS on the watchlist (index ${res.position})` : 'is NOT on the watchlist'}
              </div>
              <div className="muted">
                {res.steps.length} comparison(s) on a list of {res.watchlist.length}
              </div>
            </div>
          )}
        </Panel>
      </div>

      {res && (
        <Panel title="Step through the search" right={<span className="muted mono" style={{ fontSize: 11.5 }}>steps recorded by binarySearchWatchlist()</span>}>
          {res.steps.length === 0 ? (
            <div className="muted">The watchlist is empty, so the loop never ran (low 0 &gt; high −1).</div>
          ) : (
            <>
              <div className="row" style={{ gap: 6, marginBottom: 14 }}>
                {res.steps.map((_, i) => (
                  <button key={i} className={`btn small ${step === i + 1 ? 'primary' : ''}`} onClick={() => setStep(i + 1)}>
                    Step {i + 1}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {wl.map((w, i) => {
                  const inRange = cur ? i >= cur.low && i <= cur.high : true;
                  const isMid = cur?.mid === i;
                  const found = isMid && cur?.result === 0;
                  return (
                    <div key={w.id} style={{ textAlign: 'center', width: 96 }}>
                      <div className="mono muted" style={{ fontSize: 11 }}>
                        [{i}]
                      </div>
                      <div
                        style={{
                          padding: '14px 6px',
                          borderRadius: 4,
                          border: `1.5px solid ${found ? '#22C9A4' : isMid ? '#E6B45D' : inRange ? '#238DFF' : 'var(--border-subtle)'}`,
                          background: isMid ? 'rgba(230,180,93,0.12)' : inRange ? 'rgba(35,141,255,0.08)' : 'transparent',
                          opacity: inRange ? 1 : 0.35,
                          transition: 'all 0.25s',
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        {w.id}
                      </div>
                      <div className="mono" style={{ fontSize: 10.5, height: 14, color: 'var(--accent-gold)' }}>
                        {[cur?.low === i && 'low', isMid && 'mid', cur?.high === i && 'high'].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                  );
                })}
              </div>
              {cur && (
                <div className="console" style={{ marginTop: 12, borderRadius: 4, whiteSpace: 'pre-wrap' }}>
                  {`low = ${cur.low}, high = ${cur.high}, mid = ${cur.low} + (${cur.high} - ${cur.low}) / 2 = ${cur.mid}\n`}
                  {`compare watchlist[${cur.mid}].id = "${cur.midId}" with "${res.id}"\n`}
                  {cur.result === 0 ? '→ equal: found, return ' + cur.mid : cur.result === 1 ? `→ "${cur.midId}" < "${res.id}": search the right half (low = ${cur.mid + 1})` : `→ "${cur.midId}" > "${res.id}": search the left half (high = ${cur.mid - 1})`}
                  {step === res.steps.length && res.position < 0 ? '\n→ low > high: not found, return NOT_FOUND (-1)' : ''}
                </div>
              )}
            </>
          )}
        </Panel>
      )}
      <Note>Binary search halves the remaining range at every comparison, so a list of n accounts needs at most about log₂(n) + 1 comparisons.</Note>
    </>
  );
}
