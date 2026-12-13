// Record & replay.
//
// A take is a list of note events { t, type: 'on'|'off', midi, v } captured at the note
// level (after play modes have run, so strums and arpeggios are recorded as played).
// Replay sends them back through the engine, so it uses the *current* instrument and
// settings. Playback uses its own small look-ahead scheduler on the audio clock rather
// than Tone.Transport, because the Transport is started and stopped by arpeggios.

export const TAKE_KEY = 'tonnetz.take.v1';
const MAX_EVENTS = 20000;
const LOOKAHEAD = 0.12; // seconds
const TICK_MS = 25;

// Pure: sorts events, closes notes still held when recording stopped, and trims the
// silence before the first note. Returns { duration, events }.
export function finalizeTake(raw, stopTime) {
  const events = raw
    .filter((e) => e.t <= stopTime + 5) // ignore far-future offs (shouldn't happen)
    .sort((a, b) => a.t - b.t || (a.type === 'off' ? -1 : 1));
  const open = new Map(); // `${midi}|${v}` -> count
  for (const e of events) {
    const k = `${e.midi}|${e.v}`;
    open.set(k, (open.get(k) ?? 0) + (e.type === 'on' ? 1 : -1));
  }
  const end = Math.max(stopTime, events.at(-1)?.t ?? 0);
  for (const [k, n] of open) {
    const [midi, v] = k.split('|');
    for (let c = 0; c < n; c++) events.push({ t: end, type: 'off', midi: Number(midi), v: v === 'null' ? null : v });
  }
  const firstOn = events.find((e) => e.type === 'on');
  if (!firstOn) return { duration: 0, events: [] };
  const shift = firstOn.t;
  const out = events.map((e) => ({ ...e, t: Math.max(0, +(e.t - shift).toFixed(4)) }));
  return { duration: Math.max(0, end - shift), events: out };
}

export class Recorder {
  constructor(engine, { ensureAudio, onChange, notify } = {}) {
    this.engine = engine;
    this.ensureAudio = ensureAudio;
    this.onChange = onChange ?? (() => {});
    this.notify = notify ?? (() => {});
    this.recording = false;
    this.playing = false;
    this.raw = [];
    this.take = loadTake();
    this.replayHeld = new Map(); // `${midi}|${v}` -> count

    engine.on((e) => {
      if (!this.recording || e.src !== 'live' || (e.type !== 'on' && e.type !== 'off')) return;
      if (this.raw.length >= MAX_EVENTS) return;
      this.raw.push({ t: e.time - this.t0, type: e.type, midi: e.midi, v: e.v });
    });
  }

  get hasTake() {
    return !!this.take && this.take.events.length > 0;
  }

  state() {
    return { recording: this.recording, playing: this.playing, hasTake: this.hasTake };
  }

  async toggleRecord() {
    if (this.recording) return this.stopRecording();
    await this.ensureAudio();
    if (this.playing) this.stopPlayback();
    this.raw = [];
    this.t0 = this.engine.now();
    this.recording = true;
    this.onChange(this.state());
  }

  stopRecording() {
    this.recording = false;
    const take = finalizeTake(this.raw, this.engine.now() - this.t0);
    this.raw = [];
    if (take.events.length) {
      this.take = take;
      saveTake(take);
      const notes = take.events.filter((e) => e.type === 'on').length;
      this.notify(`Recorded ${notes} note${notes === 1 ? '' : 's'}`);
    } else {
      this.notify('Nothing was recorded');
    }
    this.onChange(this.state());
  }

  async togglePlay() {
    if (this.playing) return this.stopPlayback();
    if (!this.hasTake || this.recording) return;
    await this.ensureAudio();
    this.playing = true;
    this.idx = 0;
    this.start = this.engine.now() + 0.08;
    this.timer = setInterval(() => this.pump(), TICK_MS);
    this.pump();
    this.onChange(this.state());
  }

  pump() {
    const { events, duration } = this.take;
    const horizon = this.engine.now() + LOOKAHEAD;
    while (this.idx < events.length && this.start + events[this.idx].t <= horizon) {
      const e = events[this.idx++];
      const time = Math.max(this.engine.now(), this.start + e.t);
      const k = `${e.midi}|${e.v}`;
      if (e.type === 'on') {
        this.replayHeld.set(k, (this.replayHeld.get(k) ?? 0) + 1);
        this.engine.hold(e.midi, time, e.v, 'replay');
      } else if (this.replayHeld.get(k) > 0) {
        this.replayHeld.set(k, this.replayHeld.get(k) - 1);
        this.engine.release(e.midi, time, e.v, 'replay');
      }
    }
    if (this.idx >= events.length && this.engine.now() > this.start + duration + 0.1) this.stopPlayback();
  }

  stopPlayback() {
    clearInterval(this.timer);
    this.timer = null;
    const now = this.engine.now();
    for (const [k, n] of this.replayHeld) {
      const [midi, v] = k.split('|');
      for (let c = 0; c < n; c++) this.engine.release(Number(midi), now, v === 'null' ? null : v, 'replay');
    }
    this.replayHeld.clear();
    this.playing = false;
    this.onChange(this.state());
  }
}

function loadTake() {
  try {
    const t = JSON.parse(localStorage.getItem(TAKE_KEY));
    return t && Array.isArray(t.events) ? t : null;
  } catch {
    return null;
  }
}

function saveTake(take) {
  try {
    localStorage.setItem(TAKE_KEY, JSON.stringify(take));
  } catch {
    /* storage full or blocked: the take still works until reload */
  }
}
