// Settings: defaults, a tiny change-notification store, localStorage persistence.

export const STORAGE_KEY = 'tonnetz.settings.v1';

export const SYNTH_PRESETS = {
  pad: { wave: 'sawtooth', voices: 3, spread: 20, attack: 0.6, decay: 0.5, sustain: 0.8, release: 1.5, cutoff: 1800, resonance: 1 },
  pluck: { wave: 'triangle', voices: 1, spread: 0, attack: 0.005, decay: 0.3, sustain: 0, release: 0.3, cutoff: 3500, resonance: 2 },
  lead: { wave: 'square', voices: 2, spread: 12, attack: 0.01, decay: 0.2, sustain: 0.7, release: 0.3, cutoff: 4000, resonance: 3 },
  bass: { wave: 'sawtooth', voices: 1, spread: 0, attack: 0.01, decay: 0.25, sustain: 0.6, release: 0.2, cutoff: 900, resonance: 4 },
};

export function defaultSettings() {
  return {
    instrument: 'synth', // synth | guitar | piano
    mode: 'together', // together | strum | flam | arpeggiate
    inputMode: null, // null = auto-detect; 'desktop' | 'touch'
    flamGap: 30, // ms
    arp: { bpm: 100, pattern: 'up', rate: '16n', span: 1 },
    synth: { preset: 'pad', ...SYNTH_PRESETS.pad },
    octave: 0,
    gridSize: 'medium',
    showChords: true,
    flats: false,
    volume: 80, // percent
    reverb: 25, // percent wet
    theme: 'system', // system | light | dark
  };
}

function isObj(v) {
  return v && typeof v === 'object' && !Array.isArray(v);
}

// Deep-merges saved values over defaults, keeping only keys the defaults know about
// and only values of the same type (so stale or corrupted storage can't break the app).
export function mergeSettings(defaults, saved) {
  if (!isObj(saved)) return structuredClone(defaults);
  const out = {};
  for (const [k, dv] of Object.entries(defaults)) {
    const sv = saved[k];
    if (isObj(dv)) out[k] = mergeSettings(dv, sv);
    else if (sv === undefined) out[k] = dv;
    else if (dv === null) out[k] = sv === null || typeof sv === 'string' ? sv : dv;
    else out[k] = typeof sv === typeof dv ? sv : dv;
  }
  return out;
}

export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function setPath(obj, path, value) {
  const keys = path.split('.');
  let o = obj;
  for (let n = 0; n < keys.length - 1; n++) o = o[keys[n]];
  o[keys.at(-1)] = value;
}

// Even reading `localStorage` can throw (blocked storage), so it's only touched inside try.
export function loadSettings(storage) {
  try {
    const raw = (storage ?? globalThis.localStorage)?.getItem(STORAGE_KEY);
    return mergeSettings(defaultSettings(), raw ? JSON.parse(raw) : null);
  } catch {
    return defaultSettings();
  }
}

export function saveSettings(settings, storage) {
  try {
    (storage ?? globalThis.localStorage)?.setItem(STORAGE_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

// Minimal store: set(path, value) notifies listeners with the changed path.
export function createStore(initial, { persist = true, storage } = {}) {
  let state = initial;
  const listeners = new Set();
  let saveTimer = null;
  const scheduleSave = () => {
    if (!persist) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveSettings(state, storage), 250);
  };
  return {
    get: () => state,
    value: (path) => getPath(state, path),
    set(path, value) {
      if (getPath(state, path) === value) return;
      setPath(state, path, value);
      listeners.forEach((fn) => fn(path, value, state));
      scheduleSave();
    },
    replace(next) {
      state = next;
      listeners.forEach((fn) => fn('*', null, state));
      scheduleSave();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    flush() {
      clearTimeout(saveTimer);
      if (persist) saveSettings(state, storage);
    },
  };
}
