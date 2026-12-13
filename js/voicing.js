// Pitch class -> MIDI note, voice-led around a centre pitch. Pure.
import { mod } from './tonnetz.js';

export const DEFAULT_CENTER = 60; // middle C

export function centerFor(octaveShift = 0) {
  return DEFAULT_CENTER + 12 * octaveShift;
}

// The octave of pc that lands in [center - 6, center + 5].
export function voice(pc, center = DEFAULT_CENTER) {
  const low = center - 6;
  return low + mod(pc - low, 12);
}

// Voices a zone's vertices. Returns [{ midi, v }] sorted low -> high,
// where v is the vertex key ("i,j") the note came from.
export function voiceZone(verts, pcs, center = DEFAULT_CENTER) {
  return verts
    .map(([i, j], k) => ({ midi: voice(pcs[k], center), v: `${i},${j}` }))
    .sort((a, b) => a.midi - b.midi);
}

// Repeats notes in the octaves above (span 1 = as is).
export function expandOctaves(notes, span = 1) {
  const out = [];
  for (let o = 0; o < span; o++) {
    for (const n of notes) out.push({ ...n, midi: n.midi + 12 * o });
  }
  return out.sort((a, b) => a.midi - b.midi);
}
