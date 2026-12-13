// Tonnetz lattice math. Pure: no DOM, no audio.
//
// Lattice coordinates (i, j):
//   +i (right)     = up a perfect fifth (+7 semitones)
//   +j (up-right)  = up a major third  (+4 semitones)
//   (-i, +j) (up-left) = down a minor third (-3 semitones)
// Pitch class at (0, 0) is C; the layout puts (0, 0) at the centre of the canvas.

export const SQRT3_2 = Math.sqrt(3) / 2;

export const NOTE_NAMES_SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const NOTE_NAMES_FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

export function mod(a, n) {
  return ((a % n) + n) % n;
}

export function pcAt(i, j) {
  return mod(7 * i + 4 * j, 12);
}

export function noteName(pc, useFlats = false) {
  return (useFlats ? NOTE_NAMES_FLAT : NOTE_NAMES_SHARP)[mod(pc, 12)];
}

export function vkey(i, j) {
  return `${i},${j}`;
}

export function parseVkey(key) {
  const [i, j] = key.split(',').map(Number);
  return [i, j];
}

// Cell edge lengths in CSS pixels.
export const GRID_SIZES = { small: 56, medium: 80, large: 110 };
export const TOUCH_MIN_SIZE = 68;

export function cellSize(gridSize, inputMode) {
  const s = GRID_SIZES[gridSize] ?? GRID_SIZES.medium;
  return inputMode === 'touch' ? Math.max(s, TOUCH_MIN_SIZE) : s;
}

export function makeLayout(width, height, s) {
  return { width, height, s, cx: width / 2, cy: height / 2 };
}

export function toScreen(i, j, L) {
  return { x: L.cx + (i + j / 2) * L.s, y: L.cy - j * SQRT3_2 * L.s };
}

export function toLattice(x, y, L) {
  const j = (L.cy - y) / (SQRT3_2 * L.s);
  const i = (x - L.cx) / L.s - j / 2;
  return { i, j };
}

export function triangleVerts(type, i, j) {
  return type === 'up'
    ? [[i, j], [i + 1, j], [i, j + 1]]
    : [[i + 1, j], [i, j + 1], [i + 1, j + 1]];
}

// Which triangle contains a (fractional) lattice point.
export function containingTriangle(fi, fj) {
  const i = Math.floor(fi);
  const j = Math.floor(fj);
  const u = fi - i;
  const v = fj - j;
  return { type: u + v < 1 ? 'up' : 'down', i, j };
}

// Up triangles are major triads rooted at (i, j);
// down triangles are minor triads rooted at (i, j + 1).
export function triangleChord(type, i, j) {
  if (type === 'up') {
    const root = pcAt(i, j);
    return { root, quality: 'major', pcs: [root, mod(root + 4, 12), mod(root + 7, 12)] };
  }
  const root = pcAt(i, j + 1);
  return { root, quality: 'minor', pcs: [root, mod(root + 3, 12), mod(root + 7, 12)] };
}

export function chordName(type, i, j, useFlats = false) {
  const { root, quality } = triangleChord(type, i, j);
  return noteName(root, useFlats) + (quality === 'minor' ? 'm' : '');
}

// Every triangle that overlaps the canvas (with a one-cell margin).
export function visibleTriangles(L) {
  const h = SQRT3_2 * L.s;
  const jMin = Math.floor(-(L.height - L.cy) / h) - 1;
  const jMax = Math.ceil(L.cy / h) + 1;
  const out = [];
  for (let j = jMin; j <= jMax; j++) {
    const iMin = Math.floor(-L.cx / L.s - j / 2) - 2;
    const iMax = Math.ceil((L.width - L.cx) / L.s - j / 2) + 1;
    for (let i = iMin; i <= iMax; i++) {
      out.push({ type: 'up', i, j });
      out.push({ type: 'down', i, j });
    }
  }
  return out;
}

// Every lattice point within the canvas plus a margin.
export function visiblePoints(L) {
  const h = SQRT3_2 * L.s;
  const jMin = Math.floor(-(L.height - L.cy) / h) - 1;
  const jMax = Math.ceil(L.cy / h) + 1;
  const out = [];
  for (let j = jMin; j <= jMax; j++) {
    const iMin = Math.floor(-L.cx / L.s - j / 2) - 1;
    const iMax = Math.ceil((L.width - L.cx) / L.s - j / 2) + 1;
    for (let i = iMin; i <= iMax; i++) out.push([i, j]);
  }
  return out;
}
