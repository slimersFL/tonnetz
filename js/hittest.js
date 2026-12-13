// Point / edge / triangle detection. Pure: no DOM, no audio.
import { toLattice, toScreen, containingTriangle, triangleVerts, pcAt, vkey } from './tonnetz.js';

// Fractions of the cell edge length s.
export const HIT_SIZES = {
  desktop: { point: 0.18, edge: 0.07 },
  touch: { point: 0.24, edge: 0.1 },
};

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy);
}

// Returns { kind: 'point'|'edge'|'triangle', verts: [[i,j],...], pcs: [...], id, tri }.
export function hitTest(x, y, L, inputMode = 'desktop') {
  const sizes = HIT_SIZES[inputMode] ?? HIT_SIZES.desktop;
  const { i: fi, j: fj } = toLattice(x, y, L);
  const tri = containingTriangle(fi, fj);
  const verts = triangleVerts(tri.type, tri.i, tri.j);
  const pts = verts.map(([i, j]) => toScreen(i, j, L));

  // 1. Nearest vertex.
  let best = -1;
  let bestD = Infinity;
  pts.forEach((p, k) => {
    const d = Math.hypot(x - p.x, y - p.y);
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  });
  if (bestD <= sizes.point * L.s) {
    const [i, j] = verts[best];
    return { kind: 'point', verts: [[i, j]], pcs: [pcAt(i, j)], id: `p:${vkey(i, j)}`, tri };
  }

  // 2. Nearest edge.
  let bestE = -1;
  let bestED = Infinity;
  for (let k = 0; k < 3; k++) {
    const a = pts[k];
    const b = pts[(k + 1) % 3];
    const d = distToSegment(x, y, a.x, a.y, b.x, b.y);
    if (d < bestED) {
      bestED = d;
      bestE = k;
    }
  }
  if (bestED <= sizes.edge * L.s) {
    const ev = [verts[bestE], verts[(bestE + 1) % 3]].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return {
      kind: 'edge',
      verts: ev,
      pcs: ev.map(([i, j]) => pcAt(i, j)),
      id: `e:${vkey(...ev[0])}|${vkey(...ev[1])}`,
      tri,
    };
  }

  // 3. Triangle.
  return {
    kind: 'triangle',
    verts,
    pcs: verts.map(([i, j]) => pcAt(i, j)),
    id: `t:${tri.type}:${vkey(tri.i, tri.j)}`,
    tri,
  };
}
