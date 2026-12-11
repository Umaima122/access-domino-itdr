import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Engine } from './engine';
import type { Alert, AttackPath, Entity, ExcessRow, RiskRow, Snapshot } from './types';

/**
 * One shared model for every page. All numbers come from a single snapshot
 * produced by the C++ engine, so every page shows the same values.
 */
export interface Model {
  snap: Snapshot;
  entities: Entity[];
  byId: Map<string, Entity>;
  accounts: Entity[];
  pathOf: Map<number, AttackPath>;
  excessOf: Map<number, ExcessRow>;
  riskOf: Map<string, RiskRow>;
  alertsOf: Map<string, Alert[]>;
  onWatchlist: Set<string>;
  needsOf: Map<number, number[]>;
  protectedTargets: Entity[];
  loadedAt: Date;
}

type Status = { state: 'loading' } | { state: 'ready' } | { state: 'error'; message: string };

interface Ctx {
  status: Status;
  engine: Engine | null;
  model: Model | null;
  reload: () => void;
}

const EngineCtx = createContext<Ctx>({ status: { state: 'loading' }, engine: null, model: null, reload: () => undefined });

export function buildModel(snap: Snapshot): Model {
  const byId = new Map(snap.entities.map((e) => [e.id, e]));
  const alertsOf = new Map<string, Alert[]>();
  for (const a of snap.alerts) {
    const list = alertsOf.get(a.accountId) ?? [];
    list.push(a);
    alertsOf.set(a.accountId, list);
  }
  const needsOf = new Map<number, number[]>();
  for (const n of snap.needs) {
    const list = needsOf.get(n.account) ?? [];
    list.push(n.target);
    needsOf.set(n.account, list);
  }
  return {
    snap,
    entities: snap.entities,
    byId,
    accounts: snap.entities.filter((e) => e.type === 'ACCOUNT'),
    pathOf: new Map(snap.paths.map((p) => [p.idx, p])),
    excessOf: new Map(snap.excess.map((x) => [x.idx, x])),
    riskOf: new Map(snap.risk.map((r) => [r.id, r])),
    alertsOf,
    onWatchlist: new Set(snap.watchlist.map((w) => w.id)),
    needsOf,
    protectedTargets: snap.entities.filter((e) => e.protected && (e.type === 'RESOURCE' || e.type === 'ENDPOINT')),
    loadedAt: new Date(),
  };
}

export function EngineProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>({ state: 'loading' });
  const [engine, setEngine] = useState<Engine | null>(null);
  const [model, setModel] = useState<Model | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setStatus({ state: 'loading' });
    Engine.start(import.meta.env.BASE_URL)
      .then((e) => {
        if (cancelled) return;
        const snap = e.snapshot();
        setEngine(e);
        setModel(buildModel(snap));
        setStatus({ state: 'ready' });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setStatus({ state: 'error', message: err instanceof Error ? err.message : String(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const reload = useCallback(() => setAttempt((a) => a + 1), []);
  const value = useMemo(() => ({ status, engine, model, reload }), [status, engine, model, reload]);
  return <EngineCtx.Provider value={value}>{children}</EngineCtx.Provider>;
}

export function useEngine() {
  return useContext(EngineCtx);
}

/** For pages: only rendered once the engine is ready (see App.tsx). */
export function useModel(): { model: Model; engine: Engine } {
  const { model, engine } = useContext(EngineCtx);
  if (!model || !engine) throw new Error('Engine not ready');
  return { model, engine };
}
