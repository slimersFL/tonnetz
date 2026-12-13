import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyToTriangle, triangleZone, triangleCentre, DEFAULT_ORIGIN, KEY_ROWS } from '../js/input/keyboard.js';
import { chordName, triangleChord } from '../js/tonnetz.js';

const tri = (code, origin = DEFAULT_ORIGIN) => keyToTriangle(code, origin);
const name = (code, origin) => {
  const t = tri(code, origin);
  return chordName(t.type, t.i, t.j);
};

test('every mapped key plays a triad triangle', () => {
  for (const row of KEY_ROWS) {
    for (const code of row) {
      const z = triangleZone(tri(code));
      assert.equal(z.kind, 'triangle');
      assert.equal(z.verts.length, 3);
      assert.equal(new Set(z.pcs).size, 3);
    }
  }
  assert.equal(tri('Digit1'), null);
  assert.equal(tri('Space'), null);
});

test('default layout: F = Am, G = C, H = Em around middle C', () => {
  assert.deepEqual(tri('KeyG'), { type: 'up', i: 0, j: 0 });
  assert.equal(name('KeyD'), 'F');
  assert.equal(name('KeyF'), 'Am');
  assert.equal(name('KeyG'), 'C');
  assert.equal(name('KeyH'), 'Em');
  assert.equal(name('KeyJ'), 'G');
});

test('along each row, keys alternate major and minor and neighbours share two notes', () => {
  for (const row of KEY_ROWS) {
    for (let c = 0; c < row.length - 1; c++) {
      const a = tri(row[c]);
      const b = tri(row[c + 1]);
      assert.notEqual(a.type, b.type);
      const pa = new Set(triangleChord(a.type, a.i, a.j).pcs);
      const shared = triangleChord(b.type, b.i, b.j).pcs.filter((p) => pa.has(p));
      assert.equal(shared.length, 2, `${row[c]} / ${row[c + 1]}`);
    }
  }
});

test('rows stack upward and key columns line up on screen', () => {
  const x = (code) => {
    const [i, j] = triangleCentre(tri(code));
    return i + j / 2;
  };
  for (let c = 0; c < 10; c++) {
    const [z, a, q] = KEY_ROWS.map((row) => tri(row[c]));
    assert.equal(a.j, z.j + 1);
    assert.equal(q.j, z.j + 2);
    // within a fraction of a cell of each other
    assert.ok(Math.abs(x(KEY_ROWS[1][c]) - x(KEY_ROWS[0][c])) < 0.25);
    assert.ok(Math.abs(x(KEY_ROWS[2][c]) - x(KEY_ROWS[1][c])) < 0.25);
  }
});

test('moving the patch left/right keeps each key major or minor', () => {
  const moved = { ...DEFAULT_ORIGIN, s0: DEFAULT_ORIGIN.s0 + 2 };
  assert.equal(tri('KeyG', moved).type, 'up');
  assert.equal(name('KeyG', moved), 'G'); // a fifth up from C
  assert.equal(name('KeyH', moved), 'Bm');
});
