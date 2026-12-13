// Wires everything together.
import { createStore, loadSettings, defaultSettings, SYNTH_PRESETS } from './state.js';
import { Renderer } from './render.js';
import { hitTest } from './hittest.js';
import { voiceZone, centerFor } from './voicing.js';
import { AudioEngine } from './audio/engine.js';
import { together } from './modes/together.js';
import { strum } from './modes/strum.js';
import { flam } from './modes/flam.js';
import { arpeggiate, ArpClock } from './modes/arpeggiate.js';
import { attachPointer } from './input/pointer.js';
import { attachKeyboard } from './input/keyboard.js';
import { setupToolbar } from './ui/toolbar.js';
import { setupDrawer } from './ui/drawer.js';
import { Recorder } from './recorder.js';

const T = () => window.Tone;

// ---------- State ----------

const store = createStore(loadSettings());
const detectedInput =
  matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0 ? 'touch' : 'desktop';
const inputMode = () => store.get().inputMode ?? detectedInput;

const engine = new AudioEngine(store);
const arp = new ArpClock(engine, () => store.get());
const modeCtx = { engine, arp };

const active = new Map(); // source key -> zone (held by a pointer or key)
let hover = null;
let keyboard = null;
let recorder = null;

// ---------- Rendering ----------

const canvas = document.getElementById('grid');
const renderer = new Renderer(canvas, () => ({
  settings: store.get(),
  inputMode: inputMode(),
  hover,
  active,
  keyPatch: keyboard && inputMode() === 'desktop' ? keyboard.patch() : null,
}));
new ResizeObserver(() => renderer.resize()).observe(canvas);

engine.on((evt) => {
  const Draw = T().getDraw();
  if (evt.type === 'allOff') {
    Draw.cancel(0);
    renderer.clearLit();
    return;
  }
  if (!evt.v) return;
  // light up in time with the audio
  Draw.schedule(() => (evt.type === 'on' ? renderer.noteOn(evt.v) : renderer.noteOff(evt.v)), evt.time);
});

// ---------- Gestures ----------

function beginGesture(zone, { fromKeys = false } = {}) {
  const s = store.get();
  const notes = voiceZone(zone.verts, zone.pcs, centerFor(s.octave));
  switch (s.mode) {
    case 'strum':
      // keys can't drag, so they strum quickly instead
      return fromKeys
        ? flam(modeCtx, notes, { gapMs: 25 })
        : strum(modeCtx, notes, { threshold: (20 * renderer.layout.s) / 80 });
    case 'flam':
      return flam(modeCtx, notes, { gapMs: s.flamGap });
    case 'arpeggiate':
      return arpeggiate(modeCtx, notes);
    default:
      return together(modeCtx, notes);
  }
}

const hint = document.getElementById('unlock-hint');
let hintTimer = null;
function ensureAudio() {
  // If the browser hasn't let sound start within a second, say so plainly.
  if (!engine.started && !hintTimer) {
    hintTimer = setTimeout(() => {
      if (!engine.started) {
        hint.textContent = 'Tap again to turn on sound';
        hint.classList.remove('hidden');
      }
    }, 1000);
  }
  return engine.start().then(() => {
    clearTimeout(hintTimer);
    hint.classList.add('hidden');
  });
}

// Phones (Android Chrome, iOS Safari) only let a page start sound on certain events:
// a finger lifting, a click or a key, but not a finger touching down. Pointer input
// starts the engine on touch-down, so also ask the browser to resume audio on these
// events until it is running. A pending start then completes.
const kickAudio = () => {
  if (T().getContext().state === 'running') return;
  T().start().catch(() => {});
  ensureAudio().catch(() => {});
};
for (const type of ['pointerup', 'touchend', 'click', 'keydown']) {
  document.addEventListener(type, kickAudio, { capture: true, passive: true });
}

function setActive(key, zone) {
  if (zone) active.set(key, zone);
  else active.delete(key);
  renderer.requestDraw();
}

const pointer = attachPointer(canvas, {
  inputMode,
  mode: () => store.get().mode,
  hitTest: (x, y) => hitTest(x, y, renderer.layout, inputMode()),
  beginGesture: (zone) => beginGesture(zone),
  ensureAudio,
  audioReady: () => engine.started,
  setActive,
  setHover(zone) {
    if ((zone?.id ?? null) === (hover?.id ?? null)) return;
    hover = zone;
    renderer.requestDraw();
  },
});

keyboard = attachKeyboard({
  enabled: () => inputMode() === 'desktop',
  beginGesture,
  ensureAudio,
  audioReady: () => engine.started,
  setActive,
  redraw: () => renderer.requestDraw(),
  isOnScreen(i, j) {
    const L = renderer.layout;
    const x = L.cx + (i + j / 2) * L.s;
    const y = L.cy - (j * Math.sqrt(3) * L.s) / 2;
    return x > 0 && x < L.width && y > 0 && y < L.height;
  },
});

// Instrument or mode change: release everything; held fingers stay silent until lifted.
function releaseEverything() {
  pointer.cancelAll();
  keyboard?.cancelAll();
  arp.clear();
  engine.releaseAll();
  active.clear();
  renderer.requestDraw();
}

// ---------- Theme ----------

const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = store.get().theme;
  const resolved = t === 'system' ? (darkQuery.matches ? 'dark' : 'light') : t;
  document.documentElement.setAttribute('data-theme', resolved);
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', resolved === 'dark' ? '#1c1d21' : '#ffffff');
  renderer.refreshColors();
}
darkQuery.addEventListener('change', applyTheme);
applyTheme();

// ---------- Settings reactions ----------

let applyingPreset = false;
store.subscribe((path, value, s) => {
  if (path === 'instrument' || path === 'mode') {
    releaseEverything();
    if (path === 'instrument') engine.setInstrument(value);
    return;
  }
  if (path === 'synth.preset' && SYNTH_PRESETS[value]) {
    applyingPreset = true;
    for (const [k, v] of Object.entries(SYNTH_PRESETS[value])) store.set(`synth.${k}`, v);
    applyingPreset = false;
  } else if (path.startsWith('synth.') && !applyingPreset && s.synth.preset !== 'custom') {
    store.set('synth.preset', 'custom');
  }
  if (path.startsWith('synth') || path === 'volume' || path === 'reverb' || path === '*') {
    engine.updateSettings(path, s);
  }
  if (path.startsWith('arp')) arp.updateSettings();
  if (path === 'gridSize' || path === 'inputMode' || path === '*') renderer.resize();
  if (path === 'theme' || path === '*') applyTheme();
  renderer.requestDraw();
});
window.addEventListener('pagehide', () => store.flush());

// ---------- UI ----------

const toast = document.getElementById('toast');
let toastTimer;
function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
}

const toolbar = setupToolbar(store, {
  inputMode,
  onRecord: () => recorder?.toggleRecord(),
  onPlay: () => recorder?.togglePlay(),
});

recorder = new Recorder(engine, {
  ensureAudio,
  notify: showToast,
  onChange({ recording, playing, hasTake }) {
    toolbar.setRecording(recording);
    toolbar.setPlaying(playing);
    toolbar.setCanPlay(hasTake && !recording);
  },
});
toolbar.setCanPlay(recorder.hasTake);

setupDrawer(store, {
  onReset() {
    releaseEverything();
    store.replace(defaultSettings()); // engine.updateSettings('*') switches instrument if needed
    showToast('Settings reset');
  },
});

// Handle for debugging in the browser console (and the automated browser tests).
window.__tonnetz = { store, engine, arp, renderer, active, pointer, toolbar, beginGesture, inputMode, get recorder() { return recorder; }, get keyboard() { return keyboard; } };

// ---------- Offline (PWA) ----------

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {
      /* offline mode unavailable (e.g. private browsing); the site still works online */
    });
  });
}
