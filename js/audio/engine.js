// Audio engine: Tone setup, effects chain, ref-counted held notes, events for
// the renderer and recorder.
//
// Signal chain: instrument -> reverb -> master volume -> speakers.

import { createInstrument } from './instruments.js';

const T = () => window.Tone;

export class AudioEngine {
  constructor(store) {
    this.store = store;
    this.started = false;
    this.starting = null;
    this.instrument = null;
    this.held = new Map(); // midi -> { count, handle }
    this.listeners = new Set();
  }

  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(evt) {
    for (const fn of this.listeners) fn(evt);
  }

  now() {
    return T().now();
  }

  // Must be called from inside a user gesture (browsers block audio until then).
  start() {
    if (this.started) return Promise.resolve();
    if (this.starting) return this.starting;
    const Tone = T();
    Tone.getContext().lookAhead = 0.02; // low latency for live playing
    this.starting = Tone.start()
      .then(() => {
        const s = this.store.get();
        this.master = new Tone.Volume(percentToDb(s.volume)).toDestination();
        this.reverb = new Tone.Reverb({ decay: 2.8, preDelay: 0.01, wet: s.reverb / 100 }).connect(this.master);
        this.setInstrument(s.instrument);
        return this.instrument.ready; // instant for synth/piano; the guitar takes a moment
      })
      .then(() => {
        this.started = true;
        // Build the guitar in the background so the first switch to it is instant.
        setTimeout(() => this.prepare('guitar'), 800);
      });
    return this.starting;
  }

  prepare(name) {
    this.cache ??= new Map();
    if (!this.cache.has(name)) this.cache.set(name, createInstrument(name, this.reverb, this.store.get()));
  }

  // Instruments are created once and kept, so switching back is instant (the guitar
  // needs a moment to set up the first time).
  setInstrument(name) {
    if (!this.reverb) return;
    this.releaseAll();
    this.cache ??= new Map();
    let inst = this.cache.get(name);
    if (!inst) {
      inst = createInstrument(name, this.reverb, this.store.get());
      this.cache.set(name, inst);
    } else {
      inst.update(this.store.get());
    }
    this.instrument = inst;
    // Until the instrument is ready, notes are queued and played the moment it is.
    this.pending = [];
    this.instrumentReady = false;
    inst.ready.then(() => {
      if (this.instrument !== inst) return;
      this.instrumentReady = true;
      const now = this.now();
      for (const fn of this.pending.splice(0)) fn(now);
    });
  }

  updateSettings(path, s) {
    if (!this.started) return;
    if (path === 'volume' || path === '*') this.master.volume.rampTo(percentToDb(s.volume), 0.05);
    if (path === 'reverb' || path === '*') this.reverb.wet.rampTo(s.reverb / 100, 0.05);
    if (path === '*' && this.instrument?.name !== s.instrument) this.setInstrument(s.instrument);
    if (path.startsWith('synth') || path === '*') this.instrument?.update(s);
  }

  // Held notes are ref-counted: a note held by two fingers sounds once and stops
  // when the last one lets go. `v` is the vertex key the note came from (for visuals).
  // Runs fn(time) now, or as soon as the current instrument is ready.
  _play(fn, time) {
    if (this.instrumentReady) fn(time);
    else this.pending.push((now) => fn(Math.max(now, time)));
  }

  hold(midi, time = this.now(), v = null, src = 'live') {
    if (!this.started) return;
    const e = this.held.get(midi);
    if (e) {
      e.count++;
    } else {
      const entry = { count: 1, handle: null };
      this.held.set(midi, entry);
      const inst = this.instrument;
      this._play((t) => (entry.handle = inst.noteOn(midi, t)), time);
    }
    this.emit({ type: 'on', midi, time, v, src });
  }

  release(midi, time = this.now(), v = null, src = 'live') {
    if (!this.started) return;
    const e = this.held.get(midi);
    if (!e) return;
    e.count--;
    if (e.count <= 0) {
      const inst = this.instrument;
      this._play((t) => inst.noteOff(e.handle, t), time);
      this.held.delete(midi);
    }
    this.emit({ type: 'off', midi, time, v, src });
  }

  // A short note on its own voice (arpeggios). Not ref-counted.
  blip(midi, time, duration, v = null, src = 'live') {
    if (!this.started) return;
    const inst = this.instrument;
    this._play((t) => inst.blip(midi, t, duration), time);
    this.emit({ type: 'on', midi, time, v, src });
    this.emit({ type: 'off', midi, time: time + duration, v, src });
  }

  releaseAll() {
    if (!this.started) return;
    this.instrument?.releaseAll(this.now());
    this.pending = [];
    this.held.clear();
    this.emit({ type: 'allOff', time: this.now() });
  }

  heldNotes() {
    return [...this.held.entries()].map(([midi, e]) => ({ midi, count: e.count })).sort((a, b) => a.midi - b.midi);
  }
}

export function percentToDb(p) {
  if (p <= 0) return -Infinity;
  return 20 * Math.log10(p / 100);
}
