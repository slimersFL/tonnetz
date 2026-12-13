// Arpeggiate: cycles a zone's notes until release. All arpeggios share one clock
// (Tone.Transport) so several held triangles stay in rhythm together; a new arpeggio
// starts on the next subdivision. Points just sustain.
import { together } from './together.js';
import { expandOctaves } from '../voicing.js';

const T = () => window.Tone;

// Pure: the note order for one cycle.
export function buildSequence(notes, pattern) {
  if (notes.length <= 1) return notes.slice();
  switch (pattern) {
    case 'down':
      return [...notes].reverse();
    case 'updown':
      return [...notes, ...notes.slice(1, -1).reverse()];
    default:
      return notes.slice(); // 'up', and the pool for 'random'
  }
}

// Pure: next index for 'random', never repeating the previous note.
export function randomIndex(len, last, rand = Math.random) {
  if (len <= 1) return 0;
  let k = Math.floor(rand() * (len - 1));
  if (k >= last && last >= 0) k++;
  return k;
}

export class ArpClock {
  constructor(engine, getSettings) {
    this.engine = engine;
    this.getSettings = getSettings;
    this.arps = new Set();
    this.eventId = null;
    this.rate = null;
  }

  get running() {
    return this.eventId !== null;
  }

  add(notes) {
    const arp = { notes, step: 0, last: -1 };
    this.arps.add(arp);
    if (!this.running) this.start();
    return arp;
  }

  remove(arp) {
    this.arps.delete(arp);
    if (this.arps.size === 0) this.stop();
  }

  tick(time) {
    const { pattern, span, rate } = this.getSettings().arp;
    const dur = T().Time(rate).toSeconds() * 0.85;
    for (const arp of this.arps) {
      const pool = expandOctaves(arp.notes, span);
      const seq = buildSequence(pool, pattern);
      let n;
      if (pattern === 'random') {
        arp.last = randomIndex(seq.length, arp.last);
        n = seq[arp.last];
      } else {
        n = seq[arp.step % seq.length];
      }
      arp.step++;
      this.engine.blip(n.midi, time, dur, n.v);
    }
  }

  start() {
    const Tone = T();
    const { bpm, rate } = this.getSettings().arp;
    const transport = Tone.getTransport();
    transport.bpm.value = bpm;
    this.rate = rate;
    this.eventId = transport.scheduleRepeat((time) => this.tick(time), rate, 0);
    transport.start('+0.01');
  }

  stop() {
    if (!this.running) return;
    const transport = T().getTransport();
    transport.clear(this.eventId);
    transport.stop();
    this.eventId = null;
  }

  // Live changes from the drawer.
  updateSettings() {
    const { bpm, rate } = this.getSettings().arp;
    T().getTransport().bpm.value = bpm;
    if (this.running && rate !== this.rate) {
      this.stop();
      this.start();
    }
  }

  clear() {
    this.arps.clear();
    this.stop();
  }
}

export function arpeggiate(ctx, notes) {
  if (notes.length === 1) return together(ctx, notes);
  const arp = ctx.arp.add(notes);
  let ended = false;
  return {
    move() {},
    end() {
      if (ended) return;
      ended = true;
      ctx.arp.remove(arp);
    },
  };
}
