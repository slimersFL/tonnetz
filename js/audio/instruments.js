// Instruments. Every instrument exposes the same small interface so that v2 can swap in
// sample-based guitar/piano without touching modes, input or recording:
//
//   noteOn(midi, time, velocity) -> handle
//   noteOff(handle, time)
//   blip(midi, time, duration, velocity)     // a short note with its own voice (arpeggios)
//   releaseAll(time)
//   update(settings)                         // live parameter changes
//   ready: Promise
//   dispose()
//
// Voices come from a fixed-size pool (24) so phones are protected; past that the oldest
// voice is stolen. Handles carry a generation number so a stolen voice is never
// released by its previous owner.

const T = () => window.Tone;
export const MAX_VOICES = 24;
export const GUITAR_VOICES = 12;
const GUITAR_DB = -7;

class VoicePool {
  constructor({ make, output, tail, size = MAX_VOICES }) {
    this.output = output;
    this.tail = tail; // () => seconds a voice keeps sounding after release
    this.voices = Array.from({ length: size }, () => ({ node: make(output), gen: 0, start: -Infinity, end: -Infinity }));
  }

  allocate(time) {
    let best = null;
    for (const v of this.voices) {
      if (v.end <= time && (!best || v.end < best.end)) best = v;
    }
    if (!best) {
      // steal the oldest
      best = this.voices.reduce((a, b) => (a.start <= b.start ? a : b));
    }
    best.gen++;
    // Tone requires each voice's start times to strictly increase.
    best.start = Math.max(time, best.start + 0.001);
    best.end = Infinity;
    return best;
  }

  noteOn(midi, time, velocity = 0.8) {
    const v = this.allocate(time);
    const freq = T().Frequency(midi, 'midi').toFrequency();
    v.node.triggerAttack(freq, v.start, velocity);
    return { voice: v, gen: v.gen };
  }

  noteOff(handle, time) {
    if (!handle || handle.voice.gen !== handle.gen) return; // voice was stolen
    handle.voice.node.triggerRelease(time);
    handle.voice.end = time + this.tail();
  }

  blip(midi, time, duration, velocity = 0.8) {
    const h = this.noteOn(midi, time, velocity);
    this.noteOff(h, time + duration);
  }

  releaseAll(time) {
    for (const v of this.voices) {
      if (v.end > time) {
        v.node.triggerRelease(time);
        v.gen++;
        v.end = time + this.tail();
      }
    }
  }

  set(params) {
    for (const v of this.voices) v.node.set(params);
  }

  dispose() {
    for (const v of this.voices) v.node.dispose();
  }
}

// ---------- Synth ----------

export function synthParams(s) {
  const type = s.voices > 1 ? `fat${s.wave}` : s.wave;
  const oscillator = s.voices > 1 ? { type, count: s.voices, spread: s.spread } : { type };
  return {
    oscillator,
    envelope: { attack: s.attack, decay: s.decay, sustain: s.sustain, release: s.release },
    filter: { type: 'lowpass', Q: s.resonance, rolloff: -24 },
    filterEnvelope: { attack: 0.001, decay: 0.01, sustain: 1, release: s.release, baseFrequency: s.cutoff, octaves: 0 },
  };
}

function createSynth(output, settings) {
  const Tone = T();
  let current = { ...settings.synth };
  const bus = new Tone.Gain(1).connect(output);
  const pool = new VoicePool({
    output: bus,
    tail: () => current.release + 0.1,
    make: (out) => {
      const node = new Tone.MonoSynth({ ...synthParams(current), volume: -14 });
      node.connect(out);
      return node;
    },
  });
  return {
    name: 'synth',
    ready: Promise.resolve(),
    noteOn: (m, t, v) => pool.noteOn(m, t, v),
    noteOff: (h, t) => pool.noteOff(h, t),
    blip: (m, t, d, v) => pool.blip(m, t, d, v),
    releaseAll: (t) => pool.releaseAll(t),
    update(next) {
      const s = next.synth;
      const changed = ['wave', 'voices', 'spread', 'attack', 'decay', 'sustain', 'release', 'cutoff', 'resonance']
        .some((k) => s[k] !== current[k]);
      if (!changed) return;
      const oscChanged = s.wave !== current.wave || s.voices !== current.voices;
      current = { ...s };
      const p = synthParams(current);
      if (!oscChanged) delete p.oscillator.type; // avoid restarting running oscillators
      pool.set(p);
    },
    dispose() {
      pool.dispose();
      bus.dispose();
    },
    _pool: pool,
  };
}

// ---------- Piano (FM approximation) ----------

function createPiano(output) {
  const Tone = T();
  const tone = new Tone.Filter({ type: 'lowpass', frequency: 5200, Q: 0.5 }).connect(output);
  const pool = new VoicePool({
    output: tone,
    tail: () => 0.8,
    make: (out) => {
      const node = new Tone.FMSynth({
        harmonicity: 1,
        modulationIndex: 3.2,
        oscillator: { type: 'sine' },
        modulation: { type: 'sine' },
        envelope: { attack: 0.002, decay: 2.6, sustain: 0, release: 0.7 },
        // brightness falls as the modulation envelope decays
        modulationEnvelope: { attack: 0.002, decay: 0.45, sustain: 0.12, release: 0.5 },
        volume: -12,
      });
      node.connect(out);
      return node;
    },
  });
  return {
    name: 'piano',
    ready: Promise.resolve(),
    noteOn: (m, t, v) => pool.noteOn(m, t, v),
    noteOff: (h, t) => pool.noteOff(h, t),
    blip: (m, t, d, v) => pool.blip(m, t, d + 0.25, v), // let short notes ring a little
    releaseAll: (t) => pool.releaseAll(t),
    update() {},
    dispose() {
      pool.dispose();
      tone.dispose();
    },
    _pool: pool,
  };
}

// ---------- Guitar (plucked string) ----------

function createGuitar(output) {
  const Tone = T();
  const lowpass = new Tone.Filter({ type: 'lowpass', frequency: 3400, Q: 0.4 }).connect(output);
  const body = new Tone.Filter({ type: 'peaking', frequency: 210, Q: 1.1, gain: 5 }).connect(lowpass);
  // Each plucked string runs a small always-on audio worklet, so the guitar gets a
  // smaller pool than the other instruments (6 strings x 2 is plenty).
  const pool = new VoicePool({
    size: GUITAR_VOICES,
    output: body,
    tail: () => 0.6,
    make: (out) => {
      const node = new Tone.PluckSynth({ attackNoise: 1.4, dampening: 3600, resonance: 0.975, release: 0.5, volume: GUITAR_DB });
      node.connect(out);
      return node;
    },
  });
  return {
    name: 'guitar',
    // Each plucked string's filter is an AudioWorklet that finishes setting up
    // asynchronously; a note played before then is silent.
    ready: whenWorkletsBuilt(pool).then(() => primeVoices(pool, GUITAR_DB)),
    noteOn: (m, t) => pool.noteOn(m, t),
    noteOff: (h, t) => pool.noteOff(h, t),
    blip: (m, t, d) => pool.blip(m, t, d + 0.3),
    releaseAll: (t) => pool.releaseAll(t),
    update() {},
    dispose() {
      pool.dispose();
      body.dispose();
      lowpass.dispose();
    },
    _pool: pool,
  };
}

// Resolves once every voice's comb-filter worklet node exists. Relies on a private field
// of the pinned Tone.js version; if that field ever disappears it falls back to a short wait.
function whenWorkletsBuilt(pool) {
  const comb = (v) => v.node._lfcf?._combFilter;
  if (!pool.voices.every((v) => comb(v))) {
    return new Promise((r) => setTimeout(r, 250));
  }
  return new Promise((resolve) => {
    const started = performance.now();
    const poll = () => {
      const done = pool.voices.every((v) => comb(v)?._worklet);
      // a short settle: the audio thread needs a moment after the nodes exist
      if (done || performance.now() - started > 3000) setTimeout(resolve, 250);
      else setTimeout(poll, 10);
    };
    poll();
  });
}

// Plays every voice once, silently. In testing, the first pluck on a fresh string was
// sometimes lost (about 3 in 8 times); after one silent pluck it never was.
function primeVoices(pool, db) {
  const t = T().now();
  for (const v of pool.voices) {
    v.node.volume.setValueAtTime(-Infinity, t);
    v.node.triggerAttack(110, t);
    v.node.triggerRelease(t + 0.05);
    v.node.volume.setValueAtTime(db, t + 0.3);
    v.start = t;
    v.end = t + 0.3;
  }
  return new Promise((r) => setTimeout(r, 350));
}

export function createInstrument(name, output, settings) {
  switch (name) {
    case 'piano':
      return createPiano(output, settings);
    case 'guitar':
      return createGuitar(output, settings);
    default:
      return createSynth(output, settings);
  }
}
