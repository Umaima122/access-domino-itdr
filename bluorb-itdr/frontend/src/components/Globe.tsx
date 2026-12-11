import { useEffect, useRef } from 'react';
import { geoEquirectangular, geoInterpolate, geoOrthographic, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import land110 from 'world-atlas/land-110m.json';

/* Decorative network globe and world map. They are a conceptual backdrop:
   the dataset has no geographic information, so no point means a real place. */

type LL = [number, number];
let landCache: GeoPermissibleObjects | null = null;
let pointCache: LL[] | null = null;

function land(): GeoPermissibleObjects {
  if (!landCache) {
    const topo = land110 as unknown as Topology<{ land: GeometryCollection }>;
    landCache = feature(topo, topo.objects.land) as unknown as GeoPermissibleObjects;
  }
  return landCache;
}

/** Land sample points on a lon/lat grid, found by drawing the land once to a hidden canvas. */
function landPoints(step = 1.6): LL[] {
  if (pointCache) return pointCache;
  const W = 720;
  const H = 360;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const proj = geoEquirectangular().fitSize([W, H], { type: 'Sphere' });
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  geoPath(proj, ctx)(land());
  ctx.fill();
  const data = ctx.getImageData(0, 0, W, H).data;
  const pts: LL[] = [];
  for (let lat = -58; lat <= 80; lat += step) {
    const lonStep = step / Math.max(0.35, Math.cos((lat * Math.PI) / 180));
    for (let lon = -180; lon < 180; lon += lonStep) {
      const p = proj([lon, lat]);
      if (!p) continue;
      const i = (Math.floor(p[1]) * W + Math.floor(p[0])) * 4;
      if (data[i] > 128) pts.push([lon, lat]);
    }
  }
  pointCache = pts;
  return pts;
}

// deterministic pseudo random so the picture is stable between renders
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function useCanvas(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, deps: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const render = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      const ctx = canvas.getContext('2d')!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      draw(ctx, w, h);
    };
    render();
    const ro = new ResizeObserver(render);
    ro.observe(canvas);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

export function Globe({ nodes = 18 }: { nodes?: number }) {
  const ref = useCanvas(
    (ctx, w, h) => {
      const r = Math.min(w * 0.42, h * 1.05);
      const cx = w * 0.56;
      const cy = h * 0.98;
      const proj = geoOrthographic().scale(r).translate([cx, cy]).rotate([-25, -32, 0]).clipAngle(90);
      const path = geoPath(proj, ctx);

      // atmosphere
      const atm = ctx.createRadialGradient(cx, cy, r * 0.92, cx, cy, r * 1.22);
      atm.addColorStop(0, 'rgba(35,141,255,0.55)');
      atm.addColorStop(0.25, 'rgba(35,141,255,0.18)');
      atm.addColorStop(1, 'rgba(35,141,255,0)');
      ctx.fillStyle = atm;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.22, 0, Math.PI * 2);
      ctx.fill();

      // ocean
      const sea = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.5, r * 0.1, cx, cy, r);
      sea.addColorStop(0, '#0b2141');
      sea.addColorStop(1, '#030a16');
      ctx.fillStyle = sea;
      ctx.beginPath();
      path({ type: 'Sphere' });
      ctx.fill();

      // graticule-like rim light
      ctx.strokeStyle = 'rgba(95,178,255,0.9)';
      ctx.lineWidth = 1.2;
      ctx.shadowColor = '#238DFF';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      path({ type: 'Sphere' });
      ctx.stroke();
      ctx.shadowBlur = 0;

      // land fill + coast
      ctx.fillStyle = 'rgba(20,52,92,0.55)';
      ctx.beginPath();
      path(land());
      ctx.fill();
      ctx.strokeStyle = 'rgba(70,150,240,0.45)';
      ctx.lineWidth = 0.6;
      ctx.stroke();

      // land dots ("city lights")
      const rand = rng(7);
      const pts = landPoints();
      for (const p of pts) {
        const q = proj(p);
        if (!q) continue;
        // visible hemisphere test
        const d = geoDistance(p, [25, 32]);
        if (d > Math.PI / 2) continue;
        const gold = rand() < 0.08;
        ctx.fillStyle = gold ? 'rgba(240,180,90,0.85)' : `rgba(110,180,255,${0.25 + rand() * 0.45})`;
        ctx.fillRect(q[0], q[1], gold ? 1.6 : 1.1, gold ? 1.6 : 1.1);
      }

      // network arcs between random land points
      const hubs: LL[] = [];
      for (let i = 0; i < nodes; i++) {
        const p = pts[Math.floor(rand() * pts.length)];
        if (geoDistance(p, [25, 32]) < 1.25) hubs.push(p);
      }
      ctx.lineWidth = 1;
      for (let i = 0; i < hubs.length; i++) {
        const a = hubs[i];
        const b = hubs[(i * 7 + 3) % hubs.length];
        if (a === b) continue;
        const interp = geoInterpolate(a, b);
        ctx.beginPath();
        for (let t = 0; t <= 1.0001; t += 0.04) {
          const ll = interp(t);
          const q = proj(ll);
          if (!q) continue;
          // lift the arc above the surface
          const lift = Math.sin(Math.PI * t) * 0.08;
          const dx = q[0] - cx;
          const dy = q[1] - cy;
          const X = cx + dx * (1 + lift);
          const Y = cy + dy * (1 + lift);
          if (t === 0) ctx.moveTo(X, Y);
          else ctx.lineTo(X, Y);
        }
        const g = ctx.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, 'rgba(24,201,232,0.15)');
        g.addColorStop(0.5, 'rgba(95,178,255,0.75)');
        g.addColorStop(1, 'rgba(24,201,232,0.15)');
        ctx.strokeStyle = g;
        ctx.shadowColor = '#18C9E8';
        ctx.shadowBlur = 6;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      for (const hb of hubs) {
        const q = proj(hb);
        if (!q) continue;
        const gold = rand() < 0.3;
        ctx.fillStyle = gold ? '#E6B45D' : '#9fd2ff';
        ctx.shadowColor = gold ? '#F0A34A' : '#238DFF';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(q[0], q[1], 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    },
    [nodes],
  );
  return <canvas ref={ref} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} aria-hidden="true" />;
}

function geoDistance(a: LL, b: LL) {
  const toR = Math.PI / 180;
  const [l1, p1] = [a[0] * toR, a[1] * toR];
  const [l2, p2] = [b[0] * toR, b[1] * toR];
  return Math.acos(Math.min(1, Math.sin(p1) * Math.sin(p2) + Math.cos(p1) * Math.cos(p2) * Math.cos(l1 - l2)));
}

export function WorldMap({ hot = 6 }: { hot?: number }) {
  const ref = useCanvas(
    (ctx, w, h) => {
      const proj = geoEquirectangular().fitExtent(
        [
          [4, 4],
          [w - 4, h - 4],
        ],
        { type: 'Polygon', coordinates: [[[-170, -58], [180, -58], [180, 80], [-170, 80], [-170, -58]]] } as GeoPermissibleObjects,
      );
      const rand = rng(11);
      const pts = landPoints(2.2);
      for (const p of pts) {
        const q = proj(p);
        if (!q) continue;
        ctx.fillStyle = `rgba(60,130,230,${0.25 + rand() * 0.35})`;
        ctx.fillRect(q[0], q[1], 1.4, 1.4);
      }
      for (let i = 0; i < hot; i++) {
        const p = pts[Math.floor(rand() * pts.length)];
        const q = proj(p);
        if (!q) continue;
        const g = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], 12);
        g.addColorStop(0, 'rgba(240,163,74,0.9)');
        g.addColorStop(1, 'rgba(240,163,74,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(q[0], q[1], 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffd59a';
        ctx.fillRect(q[0] - 1, q[1] - 1, 2, 2);
      }
    },
    [hot],
  );
  return <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-hidden="true" />;
}
