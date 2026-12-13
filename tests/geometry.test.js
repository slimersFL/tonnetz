import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pcAt, triangleChord, chordName, triangleVerts, makeLayout, toScreen, toLattice,
  containingTriangle, visibleTriangles, mod,
} from '../js/tonnetz.js';
import { hitTest } from '../js/hittest.js';
import { voice, voiceZone, expandOctaves, centerFor } from '../js/voicing.js';

test('axes: right is a fifth, up-right a major third, up-left down a minor third', () => {
  for (let i = -5; i <= 5; i++) {
    for (let j = -5; j <= 5; j++) {
      assert.equal(pcAt(i + 1, j), mod(pcAt(i, j) + 7, 12));
      assert.equal(pcAt(i, j + 1), mod(pcAt(i, j) + 4, 12));
      assert.equal(pcAt(i - 1, j + 1), mod(pcAt(i, j) - 3, 12));
    }
  }
  assert.equal(pcAt(0, 0), 0); // C at origin
});

test('every up triangle is a major triad and every down triangle a minor triad', () => {
  for (let i = -6; i <= 6; i++) {
    for (let j = -6; j <= 6; j++) {
      for (const type of ['up', 'down']) {
        const verts = triangleVerts(type, i, j).map(([a, b]) => pcAt(a, b)).sort((a, b) => a - b);
        const chord = triangleChord(type, i, j);
        assert.deepEqual([...chord.pcs].sort((a, b) => a - b), verts, `${type} ${i},${j}`);
        const third = mod(chord.pcs[1] - chord.root, 12);
        assert.equal(third, type === 'up' ? 4 : 3);
        assert.equal(mod(chord.pcs[2] - chord.root, 12), 7);
      }
    }
  }
  assert.equal(chordName('up', 0, 0), 'C');
  assert.equal(chordName('down', 0, 0), 'Em'); // E G B
  assert.equal(chordName('down', -1, 0), 'Am'); // A C E (shares C and E with C major)
  assert.equal(chordName('up', -3, 0, true), 'E♭');
  assert.equal(chordName('up', -3, 0, false), 'D♯');
});

test('screen <-> lattice round-trip', () => {
  const L = makeLayout(1000, 700, 80);
  for (const [i, j] of [[0, 0], [3, -2], [-4, 5]]) {
    const p = toScreen(i, j, L);
    const q = toLattice(p.x, p.y, L);
    assert.ok(Math.abs(q.i - i) < 1e-9 && Math.abs(q.j - j) < 1e-9);
  }
  assert.deepEqual(toScreen(0, 0, L), { x: 500, y: 350 });
});

test('containing triangle', () => {
  assert.equal(containingTriangle(0.2, 0.2).type, 'up');
  assert.equal(containingTriangle(0.7, 0.7).type, 'down');
  assert.deepEqual(containingTriangle(-0.5, 1.2), { type: 'up', i: -1, j: 1 });
});

test('hit test: vertex, edge, centroid', () => {
  const L = makeLayout(1000, 700, 100);
  const p = toScreen(1, 0, L);
  assert.equal(hitTest(p.x + 3, p.y - 3, L, 'desktop').kind, 'point');
  assert.equal(hitTest(p.x + 3, p.y - 3, L, 'desktop').id, 'p:1,0');

  // midpoint of edge (0,0)-(1,0) is on the bottom edge of the up triangle
  const a = toScreen(0, 0, L);
  const mid = { x: (a.x + p.x) / 2, y: a.y };
  const e = hitTest(mid.x, mid.y - 2, L, 'desktop');
  assert.equal(e.kind, 'edge');
  assert.equal(e.id, 'e:0,0|1,0');

  // centroid of up triangle (0,0)
  const c = toScreen(1 / 3, 1 / 3, L);
  const t = hitTest(c.x, c.y, L, 'desktop');
  assert.equal(t.kind, 'triangle');
  assert.equal(t.id, 't:up:0,0');
  assert.deepEqual([...t.pcs].sort((x, y) => x - y), [0, 4, 7]);

  // centroid of down triangle (0,0)
  const d = toScreen(2 / 3, 2 / 3, L);
  assert.equal(hitTest(d.x, d.y, L, 'desktop').id, 't:down:0,0');
});

test('hit test: touch zones are larger than desktop zones', () => {
  const L = makeLayout(1000, 700, 100);
  const p = toScreen(0, 0, L);
  // 21px from the vertex: outside desktop radius (18), inside touch radius (24)
  assert.equal(hitTest(p.x + 21, p.y, L, 'desktop').kind, 'edge');
  assert.equal(hitTest(p.x + 21, p.y, L, 'touch').kind, 'point');
  // 8.5px off an edge midpoint: outside desktop band (7), inside touch band (10)
  const q = toScreen(1, 0, L);
  const mx = (p.x + q.x) / 2;
  assert.equal(hitTest(mx, p.y - 8.5, L, 'desktop').kind, 'triangle');
  assert.equal(hitTest(mx, p.y - 8.5, L, 'touch').kind, 'edge');
});

test('hit test covers every pixel with a sensible zone', () => {
  const L = makeLayout(400, 300, 60);
  for (let x = 0; x < 400; x += 7) {
    for (let y = 0; y < 300; y += 7) {
      const h = hitTest(x, y, L, 'touch');
      const n = { point: 1, edge: 2, triangle: 3 }[h.kind];
      assert.equal(h.verts.length, n);
      assert.equal(h.pcs.length, n);
    }
  }
});

test('voicing stays within [center-6, center+5]', () => {
  for (let pc = 0; pc < 12; pc++) {
    const m = voice(pc, 60);
    assert.ok(m >= 54 && m <= 65);
    assert.equal(mod(m, 12), pc);
  }
  assert.equal(voice(0, centerFor(1)), 72);
  assert.equal(voice(0, centerFor(-2)), 36);
});

test('neighbouring triads keep shared notes on the same pitch', () => {
  // C major and A minor share C and E
  const cmaj = voiceZone(triangleVerts('up', 0, 0), triangleVerts('up', 0, 0).map(([i, j]) => pcAt(i, j)));
  const amin = voiceZone(triangleVerts('down', -1, 0), triangleVerts('down', -1, 0).map(([i, j]) => pcAt(i, j)));
  const shared = cmaj.map((n) => n.midi).filter((m) => amin.some((a) => a.midi === m));
  assert.equal(shared.length, 2);
  assert.deepEqual(cmaj.map((n) => n.midi), [55, 60, 64]);
});

test('expandOctaves', () => {
  const notes = [{ midi: 60 }, { midi: 64 }];
  assert.deepEqual(expandOctaves(notes, 2).map((n) => n.midi), [60, 64, 72, 76]);
  assert.deepEqual(expandOctaves(notes, 1).map((n) => n.midi), [60, 64]);
});

test('visible triangles cover the canvas corners', () => {
  const L = makeLayout(800, 600, 80);
  const tris = visibleTriangles(L);
  for (const [x, y] of [[0, 0], [799, 0], [0, 599], [799, 599]]) {
    const { i, j } = toLattice(x, y, L);
    const t = containingTriangle(i, j);
    assert.ok(tris.some((v) => v.type === t.type && v.i === t.i && v.j === t.j), `corner ${x},${y}`);
  }
});
