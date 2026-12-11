import { useEffect, useRef, useState } from 'react';
import cytoscape, { type Core, type ElementDefinition } from 'cytoscape';
import { Maximize2, Minus, Plus, RotateCcw } from 'lucide-react';
import type { Entity, EntityType, Permission, PermType } from '../engine/types';
import { TYPE_COLOR } from '../lib/format';

const ICON: Record<EntityType | 'SHIELD', string> = {
  ACCOUNT: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
  GROUP: '<circle cx="9" cy="8" r="3.4"/><circle cx="17" cy="9" r="2.6"/><path d="M2.5 20c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5"/><path d="M15.5 13.6c3 .2 5.5 2.6 5.5 5.9"/>',
  RESOURCE: '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13"/><path d="M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
  ENDPOINT: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>',
  SHIELD: '<path d="M12 2.5l8 3v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10v-6z"/><path d="M8.5 12l2.4 2.4 4.6-4.8"/>',
};
function iconUri(kind: EntityType | 'SHIELD', color: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICON[kind]}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export interface GraphProps {
  entities: Entity[];
  permissions: Permission[];
  height?: number | string;
  selected?: number | null;
  onSelect?: (idx: number | null) => void;
  /** node indices to emphasise (others fade) */
  focusNodes?: number[] | null;
  /** edges to emphasise as "from-to" keys */
  focusEdges?: string[] | null;
  /** edge drawn as removed (what-if) */
  removedEdge?: string | null;
  types?: Set<EntityType>;
  rels?: Set<PermType>;
  layout?: 'layered' | 'organic';
  showEdgeLabels?: boolean;
  controls?: boolean;
  compact?: boolean;
}

export const edgeKey = (a: number, b: number) => `${a}-${b}`;

/** Column per node: accounts, then groups by nesting depth, then targets. */
function layered(entities: Entity[], perms: Permission[], w: number, h: number) {
  const col = new Map<number, number>();
  const out = new Map<number, number[]>();
  perms.forEach((p) => out.set(p.from, [...(out.get(p.from) ?? []), p.to]));
  entities.forEach((e) => e.type === 'ACCOUNT' && col.set(e.idx, 0));
  // groups: shortest distance from any account through groups
  const queue = entities.filter((e) => e.type === 'ACCOUNT').map((e) => e.idx);
  const dist = new Map<number, number>(queue.map((i) => [i, 0]));
  while (queue.length) {
    const u = queue.shift()!;
    for (const v of out.get(u) ?? []) {
      if (entities[v].type !== 'GROUP' || dist.has(v)) continue;
      dist.set(v, dist.get(u)! + 1);
      queue.push(v);
    }
  }
  let maxG = 1;
  entities.forEach((e) => {
    if (e.type === 'GROUP') {
      const d = dist.get(e.idx) ?? 1;
      col.set(e.idx, d);
      maxG = Math.max(maxG, d);
    }
  });
  entities.forEach((e) => {
    if (e.type === 'RESOURCE' || e.type === 'ENDPOINT') col.set(e.idx, maxG + 1);
  });
  // something contained in a target goes one column further
  perms.forEach((p) => {
    if (p.type === 'CONTAINS') col.set(p.to, Math.max(col.get(p.to) ?? 0, (col.get(p.from) ?? 0) + 1));
  });
  const cols = Math.max(...col.values()) + 1;
  const byCol: number[][] = Array.from({ length: cols }, () => []);
  entities.forEach((e) => byCol[col.get(e.idx) ?? 0].push(e.idx));
  const pos = new Map<number, { x: number; y: number }>();
  byCol.forEach((list, c) => {
    list.forEach((idx, k) => {
      const x = (w * (c + 0.5)) / cols;
      const y = (h * (k + 0.5)) / list.length + (c % 2 ? 10 : -10);
      pos.set(idx, { x, y });
    });
  });
  return pos;
}

export default function GraphView({
  entities,
  permissions,
  height = 420,
  selected = null,
  onSelect,
  focusNodes = null,
  focusEdges = null,
  removedEdge = null,
  types,
  rels,
  layout = 'layered',
  showEdgeLabels = false,
  controls = true,
  compact = false,
}: GraphProps) {
  const box = useRef<HTMLDivElement>(null);
  const cy = useRef<Core | null>(null);
  const onSelectRef = useRef(onSelect);
  const [resetKey, setResetKey] = useState(0);
  onSelectRef.current = onSelect;

  // create once
  useEffect(() => {
    if (!box.current) return;
    const core = cytoscape({
      container: box.current,
      minZoom: 0.3,
      maxZoom: 3,
      wheelSensitivity: 0.25,
      boxSelectionEnabled: false,
      style: [
        {
          selector: 'node',
          style: {
            width: compact ? 30 : 36,
            height: compact ? 30 : 36,
            'background-color': 'data(bg)',
            'background-image': 'data(icon)',
            'background-width': '56%',
            'background-height': '56%',
            'border-width': 1.6,
            'border-color': 'data(color)',
            'underlay-color': 'data(color)',
            'underlay-opacity': 0.18,
            'underlay-padding': 6,
            'underlay-shape': 'ellipse',
            label: 'data(label)',
            color: '#A5B7CC',
            'font-family': 'Inter',
            'font-size': compact ? 9 : 10,
            'text-valign': 'bottom',
            'text-margin-y': 5,
            'text-wrap': 'wrap',
            'transition-property': 'opacity, underlay-opacity, border-width',
            'transition-duration': 250,
          },
        },
        { selector: 'node.protected', style: { 'border-color': '#F04456', 'underlay-color': '#F04456', 'underlay-opacity': 0.28 } },
        {
          selector: 'edge',
          style: {
            width: 1.2,
            'line-color': 'rgba(110,160,225,0.42)',
            'target-arrow-color': 'rgba(110,160,225,0.6)',
            'target-arrow-shape': 'triangle',
            'arrow-scale': 0.75,
            'curve-style': 'bezier',
            'font-size': 8,
            'font-family': 'IBM Plex Mono',
            color: '#70849B',
            'text-background-color': '#040913',
            'text-background-opacity': 0.85,
            'text-background-padding': '2px',
            'text-rotation': 'autorotate',
            'transition-property': 'line-color, width, opacity',
            'transition-duration': 250,
          },
        },
        { selector: 'edge.labels', style: { label: 'data(type)' } },
        { selector: '.faded', style: { opacity: 0.13 } },
        { selector: 'node.hl', style: { 'underlay-opacity': 0.55, 'border-width': 2.6, color: '#EAF2FC' } },
        {
          selector: 'edge.hl',
          style: { 'line-color': '#18C9E8', 'target-arrow-color': '#18C9E8', width: 2.6, label: 'data(type)', color: '#9fe8f5', 'z-index': 9 },
        },
        { selector: 'node.sel', style: { 'border-color': '#E6B45D', 'underlay-color': '#E6B45D', 'underlay-opacity': 0.5, 'border-width': 3 } },
        {
          selector: 'edge.removed',
          style: { 'line-color': '#F04456', 'target-arrow-color': '#F04456', 'line-style': 'dashed', width: 2.4, label: 'REMOVED', color: '#ff9aa5', opacity: 1 },
        },
      ],
    });
    core.on('tap', 'node', (ev) => onSelectRef.current?.(Number(ev.target.id())));
    core.on('tap', (ev) => {
      if (ev.target === core) onSelectRef.current?.(null);
    });
    core.on('mouseover', 'node', () => box.current && (box.current.style.cursor = 'pointer'));
    core.on('mouseout', 'node', () => box.current && (box.current.style.cursor = 'default'));
    cy.current = core;
    return () => {
      core.destroy();
      cy.current = null;
    };
  }, [compact]);

  // elements + layout
  useEffect(() => {
    const core = cy.current;
    if (!core || !box.current) return;
    const visible = entities.filter((e) => !types || types.has(e.type));
    const vis = new Set(visible.map((e) => e.idx));
    const w = Math.max(600, box.current.clientWidth);
    const h = Math.max(300, box.current.clientHeight);
    const pos = layered(entities, permissions, w, h);
    const els: ElementDefinition[] = [];
    for (const e of visible) {
      const color = TYPE_COLOR[e.type];
      const prot = e.protected && (e.type === 'RESOURCE' || e.type === 'ENDPOINT');
      els.push({
        group: 'nodes',
        data: {
          id: String(e.idx),
          label: compact ? e.name : `${e.name}\n${e.id}`,
          color,
          bg: '#0a1626',
          icon: iconUri(prot ? 'SHIELD' : e.type, prot ? '#F04456' : color),
        },
        classes: prot ? 'protected' : '',
        position: pos.get(e.idx),
      });
    }
    for (const p of permissions) {
      if (!vis.has(p.from) || !vis.has(p.to)) continue;
      if (rels && !rels.has(p.type)) continue;
      els.push({ group: 'edges', data: { id: edgeKey(p.from, p.to), source: String(p.from), target: String(p.to), type: p.type } });
    }
    core.elements().remove();
    core.add(els);
    if (layout === 'organic') {
      core.layout({ name: 'cose', animate: false, randomize: false, nodeRepulsion: () => 9000, idealEdgeLength: () => 90, padding: 30 }).run();
    } else {
      core.layout({ name: 'preset', padding: 24 }).run();
    }
    core.fit(undefined, 24);
  }, [entities, permissions, types, rels, layout, compact, resetKey]);

  // highlight classes
  useEffect(() => {
    const core = cy.current;
    if (!core) return;
    core.batch(() => {
      core.elements().removeClass('faded hl sel removed labels');
      if (showEdgeLabels) core.edges().addClass('labels');
      const fn = focusNodes ? new Set(focusNodes.map(String)) : null;
      const fe = focusEdges ? new Set(focusEdges) : null;
      if (selected !== null && selected !== undefined && !fn) {
        const n = core.getElementById(String(selected));
        if (n.nonempty()) {
          const hood = n.closedNeighborhood();
          core.elements().not(hood).addClass('faded');
          hood.addClass('hl');
        }
      }
      if (fn) {
        core.nodes().forEach((n) => {
          n.addClass(fn.has(n.id()) ? 'hl' : 'faded');
        });
        core.edges().forEach((e) => {
          e.addClass(fe && fe.has(e.id()) ? 'hl' : 'faded');
        });
      }
      if (selected !== null && selected !== undefined) core.getElementById(String(selected)).addClass('sel');
      if (removedEdge) core.getElementById(removedEdge).removeClass('faded hl').addClass('removed');
    });
  }, [selected, focusNodes, focusEdges, removedEdge, showEdgeLabels, entities, permissions, types, rels, layout, resetKey]);

  const zoom = (f: number) => {
    const core = cy.current;
    if (!core) return;
    core.zoom({ level: core.zoom() * f, renderedPosition: { x: core.width() / 2, y: core.height() / 2 } });
  };

  return (
    <div style={{ position: 'relative', height }}>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} role="img" aria-label="Identity and access graph" />
      {controls && (
        <div style={{ position: 'absolute', top: 8, right: 8, display: 'flex', gap: 6 }}>
          <button className="icon-btn" onClick={() => zoom(1.25)} title="Zoom in" aria-label="Zoom in">
            <Plus size={14} />
          </button>
          <button className="icon-btn" onClick={() => zoom(0.8)} title="Zoom out" aria-label="Zoom out">
            <Minus size={14} />
          </button>
          <button className="icon-btn" onClick={() => cy.current?.fit(undefined, 24)} title="Fit to view" aria-label="Fit to view">
            <Maximize2 size={14} />
          </button>
          <button
            className="icon-btn"
            onClick={() => {
              setResetKey((k) => k + 1);
              onSelectRef.current?.(null);
            }}
            title="Reset layout"
            aria-label="Reset layout"
          >
            <RotateCcw size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

export function GraphLegend({ vertical = false }: { vertical?: boolean }) {
  const items: [string, string][] = [
    ['Account', TYPE_COLOR.ACCOUNT],
    ['Group', TYPE_COLOR.GROUP],
    ['Resource', TYPE_COLOR.RESOURCE],
    ['Endpoint', TYPE_COLOR.ENDPOINT],
    ['Protected', '#F04456'],
  ];
  return (
    <div style={{ display: 'flex', flexDirection: vertical ? 'column' : 'row', gap: vertical ? 9 : 14, fontSize: 12.5, flexWrap: 'wrap' }}>
      {items.map(([n, c]) => (
        <span key={n} className="row" style={{ gap: 8 }}>
          <span className="dot" style={{ background: c, boxShadow: `0 0 8px ${c}`, width: 10, height: 10 }} />
          <span className="secondary">{n}</span>
        </span>
      ))}
    </div>
  );
}
