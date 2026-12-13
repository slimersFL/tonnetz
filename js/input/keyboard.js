// Computer-keyboard playing (desktop mode): every key plays a whole triad triangle.
//
// Each letter row is mapped to one row of triangles on the grid. Along a row the
// triangles alternate major (up) and minor (down), so neighbouring keys are chords
// that share two notes:
//
//   Q W E R T Y U I O P        (triangle row j0 + 2)
//   A S D F G H J K L ;        (triangle row j0 + 1)   by default  F = Am, G = C, H = Em
//   Z X C V B N M , . /        (triangle row j0)
//
// Key (column c, row r) -> triangle slot s = s0 + c - r in triangle row j0 + r, where
// an even slot 2i is the up (major) triangle at (i, j) and an odd slot 2i + 1 is the
// down (minor) triangle at (i, j). The "- r" keeps each key column roughly above the
// one below it on screen.
//
// Each key is its own chord, played with the current play mode (Strum plays a quick
// strum, since keys can't drag). Hold several keys to stack chords. Arrow keys move
// the patch; left/right move by a fifth so every key keeps its major/minor quality.
import { pcAt, triangleVerts, vkey } from '../tonnetz.js';

export const KEY_ROWS = [
  ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash'],
  ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon'],
  ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP'],
];
const LABELS = { Comma: ',', Period: '.', Slash: '/', Semicolon: ';' };
const label = (code) => LABELS[code] ?? code.replace('Key', '');

// Default origin puts C major (the up triangle at 0,0) on the G key.
export const DEFAULT_ORIGIN = { s0: -3, j0: -1 };

function floorDiv2(n) {
  return Math.floor(n / 2);
}

// Pure: the triangle a key plays, or null for keys that aren't mapped.
export function keyToTriangle(code, origin) {
  for (let r = 0; r < KEY_ROWS.length; r++) {
    const c = KEY_ROWS[r].indexOf(code);
    if (c < 0) continue;
    const s = origin.s0 + c - r;
    const odd = ((s % 2) + 2) % 2 === 1;
    return { type: odd ? 'down' : 'up', i: floorDiv2(s), j: origin.j0 + r };
  }
  return null;
}

// Pure: a hit-test style zone for a triangle, so it plays exactly like a tap on it.
export function triangleZone({ type, i, j }) {
  const verts = triangleVerts(type, i, j);
  return { kind: 'triangle', verts, pcs: verts.map(([a, b]) => pcAt(a, b)), id: `t:${type}:${vkey(i, j)}`, tri: { type, i, j } };
}

// Pure: centre of a triangle in lattice coordinates (for drawing its key cap).
export function triangleCentre({ type, i, j }) {
  const vs = triangleVerts(type, i, j);
  return [(vs[0][0] + vs[1][0] + vs[2][0]) / 3, (vs[0][1] + vs[1][1] + vs[2][1]) / 3];
}

export function attachKeyboard(app) {
  // app: { enabled(), beginGesture(zone, {fromKeys}), ensureAudio(), audioReady(),
  //        setActive(key, zone|null), redraw(), isOnScreen(i, j) }
  let origin = { ...DEFAULT_ORIGIN };
  const held = new Map(); // code -> { gesture, zone } (gesture null until audio is ready)

  const isTyping = (el) =>
    el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable);

  function start(code, zone) {
    const entry = held.get(code);
    if (!entry || entry.zone !== zone) return; // released or cancelled meanwhile
    entry.gesture = app.beginGesture(zone, { fromKeys: true });
    app.setActive(`key:${code}`, zone);
  }

  function stop(code) {
    const entry = held.get(code);
    if (!entry) return;
    held.delete(code);
    entry.gesture?.end();
    app.setActive(`key:${code}`, null);
  }

  function onKeyDown(e) {
    if (!app.enabled() || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
    if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      move(e.key);
      return;
    }
    const tri = keyToTriangle(e.code, origin);
    if (!tri) return;
    e.preventDefault();
    if (e.repeat || held.has(e.code)) return;
    const zone = triangleZone(tri);
    held.set(e.code, { gesture: null, zone });
    if (app.audioReady()) start(e.code, zone);
    else {
      // first key press unlocks audio; a quick tap still sounds briefly
      app.ensureAudio().then(() => {
        const wasReleased = !held.has(e.code);
        if (wasReleased) held.set(e.code, { gesture: null, zone });
        start(e.code, zone);
        if (wasReleased) setTimeout(() => stop(e.code), 150);
      });
    }
    app.redraw();
  }

  function onKeyUp(e) {
    if (!held.has(e.code)) return;
    stop(e.code);
    app.redraw();
  }

  function move(key) {
    const next = { ...origin };
    // left/right by a whole cell (two slots) so majors stay major
    if (key === 'ArrowLeft') next.s0 -= 2;
    if (key === 'ArrowRight') next.s0 += 2;
    // a row up also shifts half a cell right; alternate to stay roughly vertical
    if (key === 'ArrowUp') {
      next.j0 += 1;
      if (mod2(next.j0) === 0) next.s0 -= 2;
    }
    if (key === 'ArrowDown') {
      if (mod2(next.j0) === 0) next.s0 += 2;
      next.j0 -= 1;
    }
    // keep the middle of the patch (the G key) on screen
    const [ci, cj] = triangleCentre(keyToTriangle('KeyG', next));
    if (!app.isOnScreen(ci, cj)) return;
    origin = next;
    app.redraw();
  }

  // After an instrument/mode change: held keys go silent until pressed again.
  function cancelAll() {
    for (const code of [...held.keys()]) {
      held.get(code).gesture = null;
      held.delete(code);
      app.setActive(`key:${code}`, null);
    }
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => {
    for (const code of [...held.keys()]) stop(code);
    app.redraw();
  });

  return {
    patch() {
      const keys = [];
      KEY_ROWS.forEach((row) =>
        row.forEach((code) => {
          const tri = keyToTriangle(code, origin);
          const [i, j] = triangleCentre(tri);
          keys.push({ label: label(code), i, j, type: tri.type, down: held.has(code) });
        }),
      );
      return { keys };
    },
    cancelAll,
    get origin() {
      return { ...origin };
    },
  };
}

function mod2(n) {
  return ((n % 2) + 2) % 2;
}
