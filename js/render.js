// Canvas drawing: grid, labels, highlights, note pulses, keyboard patch.
import {
  makeLayout, toScreen, visibleTriangles, visiblePoints, triangleVerts,
  chordName, noteName, pcAt, cellSize, vkey,
} from './tonnetz.js';

const PULSE_MS = 380;

function readColors() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name) => cs.getPropertyValue(name).trim();
  return {
    bg: v('--grid-bg'),
    line: v('--grid-line'),
    major: v('--tri-major'),
    minor: v('--tri-minor'),
    point: v('--point'),
    pointStroke: v('--point-stroke'),
    text: v('--text'),
    faint: v('--text-faint'),
    accent: v('--accent'),
    accentSoft: v('--accent-soft'),
    accentText: v('--accent-text'),
    hover: v('--hover'),
    key: v('--key-bg'),
    keyText: v('--key-text'),
  };
}

export class Renderer {
  constructor(canvas, view) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.view = view; // () => { settings, inputMode, hover, active: Map, keyPatch }
    this.layout = makeLayout(1, 1, 80);
    this.colors = readColors();
    this.lit = new Map(); // vertex key -> { count, t }
    this.pending = false;
    this.resize();
  }

  refreshColors() {
    this.colors = readColors();
    this.requestDraw();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.dpr = dpr;
    const { settings, inputMode } = this.view();
    this.layout = makeLayout(w, h, cellSize(settings.gridSize, inputMode));
    this.requestDraw();
  }

  noteOn(v) {
    const e = this.lit.get(v) ?? { count: 0, t: 0 };
    e.count++;
    e.t = performance.now();
    this.lit.set(v, e);
    this.requestDraw();
  }

  noteOff(v) {
    const e = this.lit.get(v);
    if (!e) return;
    e.count = Math.max(0, e.count - 1);
    this.requestDraw();
  }

  clearLit() {
    this.lit.clear();
    this.requestDraw();
  }

  requestDraw() {
    if (this.pending) return;
    this.pending = true;
    requestAnimationFrame(() => {
      this.pending = false;
      const animating = this.draw();
      if (animating) this.requestDraw();
    });
  }

  // Returns true while a pulse animation is still running.
  draw() {
    const { ctx, layout: L, colors: C } = this;
    const { settings, hover, active, keyPatch } = this.view();
    const s = L.s;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, L.width, L.height);

    const tris = visibleTriangles(L);
    const pt = (i, j) => toScreen(i, j, L);
    const triPath = (type, i, j) => {
      const [a, b, c] = triangleVerts(type, i, j).map(([x, y]) => pt(x, y));
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.closePath();
    };

    // Triangle tints.
    for (const t of tris) {
      triPath(t.type, t.i, t.j);
      ctx.fillStyle = t.type === 'up' ? C.major : C.minor;
      ctx.fill();
    }

    // Edges.
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const [i, j] of visiblePoints(L)) {
      const a = pt(i, j);
      for (const [di, dj] of [[1, 0], [0, 1], [-1, 1]]) {
        const b = pt(i + di, j + dj);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
    }
    ctx.stroke();

    // Hover and active zones.
    const zoneFill = (zone, fill, stroke, width) => {
      if (zone.kind === 'triangle') {
        triPath(zone.tri.type, zone.tri.i, zone.tri.j);
        ctx.fillStyle = fill;
        ctx.fill();
      } else if (zone.kind === 'edge') {
        const [a, b] = zone.verts.map(([x, y]) => pt(x, y));
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      // points are drawn in the point pass
    };
    const activeIds = new Set([...active.values()].map((z) => z.id));
    if (hover && !activeIds.has(hover.id)) zoneFill(hover, C.hover, C.hover, s * 0.09);
    for (const zone of active.values()) zoneFill(zone, C.accentSoft, C.accent, s * 0.09);

    // Chord names.
    if (settings.showChords) {
      ctx.fillStyle = C.faint;
      ctx.font = `500 ${Math.round(s * 0.15)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const t of tris) {
        const [a, b, c] = triangleVerts(t.type, t.i, t.j).map(([x, y]) => pt(x, y));
        const cx = (a.x + b.x + c.x) / 3;
        const cy = (a.y + b.y + c.y) / 3;
        if (cx < -s || cx > L.width + s || cy < -s || cy > L.height + s) continue;
        ctx.fillText(chordName(t.type, t.i, t.j, settings.flats), cx, cy);
      }
    }

    // Points.
    const now = performance.now();
    let animating = false;
    const hoverPoint = hover?.kind === 'point' && !activeIds.has(hover.id) ? hover.id.slice(2) : null;
    const activePoints = new Set();
    for (const z of active.values()) if (z.kind === 'point') activePoints.add(vkey(...z.verts[0]));
    const r = s * 0.17;
    ctx.font = `600 ${Math.round(s * 0.19)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [i, j] of visiblePoints(L)) {
      const p = pt(i, j);
      if (p.x < -r || p.x > L.width + r || p.y < -r || p.y > L.height + r) continue;
      const k = vkey(i, j);
      const lit = this.lit.get(k);
      const on = (lit && lit.count > 0) || activePoints.has(k);
      // pulse ring
      if (lit) {
        const age = now - lit.t;
        if (age < PULSE_MS) {
          animating = true;
          const f = age / PULSE_MS;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r * (1 + 0.9 * f), 0, Math.PI * 2);
          ctx.strokeStyle = C.accent;
          ctx.globalAlpha = 1 - f;
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.globalAlpha = 1;
        } else if (lit.count === 0) {
          this.lit.delete(k);
        }
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = on ? C.accent : k === hoverPoint ? C.hover : C.point;
      ctx.fill();
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = on ? C.accent : C.pointStroke;
      ctx.stroke();
      ctx.fillStyle = on ? C.accentText : C.text;
      ctx.fillText(noteName(pcAt(i, j), settings.flats), p.x, p.y + 0.5);
    }

    // Computer-keyboard patch: a small key cap inside each mapped triangle, between the
    // chord name and the triangle's point (above the name in an up triangle, below it in
    // a down one), so neighbouring caps never sit side by side across an edge.
    if (keyPatch) {
      const ks = Math.max(15, s * 0.19);
      ctx.font = `600 ${Math.round(ks * 0.68)}px ${FONT}`;
      for (const key of keyPatch.keys) {
        const p = pt(key.i, key.j);
        const x = p.x;
        const y = p.y + (key.type === 'down' ? 1 : -1) * Math.max(s * 0.17, ks * 0.85);
        ctx.fillStyle = key.down ? C.accent : C.key;
        roundRect(ctx, x - ks / 2, y - ks / 2, ks, ks, 3);
        ctx.fill();
        ctx.fillStyle = key.down ? C.accentText : C.keyText;
        ctx.fillText(key.label, x, y + 0.5);
      }
    }
    return animating;
  }
}

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

function roundRect(ctx, x, y, w, h, rad) {
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}
