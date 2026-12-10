// TypeScript mirror of the JSON produced by engine/wasm_bridge.cpp.
// Field meanings follow the structs in itdr.h.

export type EntityType = 'ACCOUNT' | 'GROUP' | 'RESOURCE' | 'ENDPOINT';
export type PermType = 'READ' | 'EDIT' | 'MEMBER_OF' | 'CONTROLS' | 'CONTAINS';
export type ActionType = 'LOGIN' | 'READ' | 'EDIT' | 'ADD_MEMBER' | 'GRANT' | 'PROCESS_EXEC';
export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

/** struct Entity (idx = position in entities vector = row in permMatrix) */
export interface Entity {
  idx: number;
  id: string;
  name: string;
  type: EntityType;
  protected: boolean;
}

/** struct Permission: a directed edge from -> to (entity indices) */
export interface Permission {
  from: number;
  to: number;
  type: PermType;
}

/** struct Need: account legitimately needs target (entity indices) */
export interface Need {
  account: number;
  target: number;
}

/** struct Event (sorted by time by loadData) */
export interface EngineEvent {
  minutes: number;
  time: string;
  account: number;
  action: ActionType;
  target: number;
  result: 'ALLOWED' | 'DENIED';
}

/** struct Rule */
export interface Rule {
  name: string;
  param1: number;
  param2: number;
}

/** findAttackPath result for one account */
export interface AttackPath {
  idx: number;
  found: boolean;
  path: number[];
}

/** generateExcessAccessReport result for one account */
export interface ExcessRow {
  idx: number;
  id: string;
  count: number;
  ok: string[];
  excess: string[];
  chains?: Record<string, number[]>;
}

/** struct Alert (already sorted by sortAlerts) */
export interface Alert {
  accountId: string;
  rule: string;
  severity: Severity;
  minutes: number;
  details: string;
}

/** struct RiskRow */
export interface RiskRow {
  id: string;
  name: string;
  excess: number;
  alertPoints: number;
  score: number;
}

export interface Snapshot {
  ok: true;
  entities: Entity[];
  permissions: Permission[];
  needs: Need[];
  events: EngineEvent[];
  rules: Rule[];
  paths: AttackPath[];
  excess: ExcessRow[];
  alerts: Alert[];
  heatmap: number[][];
  risk: RiskRow[];
  watchlist: RiskRow[];
  console: { paths: string; excess: string; alerts: string; heatmap: string; risk: string };
}

export interface PathResult {
  ok: boolean;
  error?: string;
  idx: number;
  isAccount: boolean;
  found: boolean;
  path: number[];
  console: string;
}

export interface PermsResult {
  ok: boolean;
  idx: number;
  console: string;
}

export interface WhatIfState {
  excess: ExcessRow[];
  paths: AttackPath[];
}

export interface WhatIfResult {
  ok: boolean;
  error?: string;
  from: number;
  to: number;
  restored: boolean;
  before: WhatIfState;
  after: WhatIfState;
  console: string;
}

export interface SearchStep {
  low: number;
  high: number;
  mid: number;
  midId: string;
  result: -1 | 0 | 1;
}

export interface SearchResult {
  ok: boolean;
  error?: string;
  id: string;
  position: number;
  watchlist: RiskRow[];
  steps: SearchStep[];
}

export interface ReportResult {
  ok: boolean;
  report: string;
  watchlist: string;
  console: string;
}
