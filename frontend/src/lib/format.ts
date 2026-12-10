import type { Entity, Severity } from '../engine/types';

export const SEVERITY_ORDER: Severity[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
/** Alert points used by the C++ risk formula (risk_report.cpp). */
export const SEVERITY_POINTS: Record<Severity, number> = { LOW: 1, MEDIUM: 3, HIGH: 5, CRITICAL: 10 };
export const WATCHLIST_THRESHOLD = 10;

export const SEVERITY_COLOR: Record<Severity, string> = {
  CRITICAL: 'var(--status-critical)',
  HIGH: 'var(--status-high)',
  MEDIUM: 'var(--status-medium)',
  LOW: 'var(--status-low)',
};

export const TYPE_COLOR: Record<string, string> = {
  ACCOUNT: '#238DFF',
  GROUP: '#9475ED',
  RESOURCE: '#20C9AD',
  ENDPOINT: '#F0A34A',
};

export const RULE_INFO: Record<string, { severity: Severity; title: string; describe: (p1: number, p2: number) => string }> = {
  REPEATED_DENIALS: {
    severity: 'HIGH',
    title: 'Repeated Denials',
    describe: (p1, p2) => `${p1} or more DENIED attempts by one account within ${p2} minutes (sliding window).`,
  },
  OFF_HOURS: {
    severity: 'LOW',
    title: 'Off-Hours Activity',
    describe: (p1, p2) => `Activity outside the allowed hours ${pad(p1)}:00 to ${pad(p2)}:00. One alert per account.`,
  },
  PERM_TAMPERING: {
    severity: 'CRITICAL',
    title: 'Permission Tampering',
    describe: (p1, p2) => `${p1} or more ADD_MEMBER or GRANT attempts within ${p2} minutes.`,
  },
  PATH_PROBING: {
    severity: 'HIGH',
    title: 'Path Probing',
    describe: () => 'The account touches an intermediate entity on its own BFS attack path.',
  },
  BURST: {
    severity: 'MEDIUM',
    title: 'Activity Burst',
    describe: (p1, p2) => `${p1} or more events by one account within ${p2} minutes.`,
  },
  UNAUTHORIZED_PROCESS: {
    severity: 'HIGH',
    title: 'Unauthorized Process (EDR)',
    describe: () => 'A PROCESS_EXEC event on an ENDPOINT entity.',
  },
};

export function pad(n: number) {
  return n < 10 ? `0${n}` : String(n);
}

export function minutesToTime(m: number) {
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

export function entityLabel(e: Entity | undefined) {
  return e ? `${e.id} · ${e.name}` : '—';
}

export function isProtectedTarget(e: Entity) {
  return e.protected && (e.type === 'RESOURCE' || e.type === 'ENDPOINT');
}

export function downloadText(filename: string, text: string, mime = 'text/plain') {
  const safe = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safe;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function toCsv(rows: (string | number | boolean)[][]) {
  return rows
    .map((r) =>
      r
        .map((c) => {
          const s = String(c);
          // neutralise spreadsheet formulas and quote when needed
          const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
          return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
        })
        .join(','),
    )
    .join('\n');
}

/** Row and column labels of the buildHeatmap() grid in detect.cpp. */
export const HEAT_ROWS = ['00:00–03:59', '04:00–07:59', '08:00–11:59', '12:00–15:59', '16:00–19:59', '20:00–23:59'];
export const HEAT_COLS = ['LOGIN', 'READ', 'EDIT', 'ADD_MEMBER', 'GRANT', 'PROCESS_EXEC'];
