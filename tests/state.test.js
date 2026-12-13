import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultSettings, mergeSettings, loadSettings, saveSettings, createStore, STORAGE_KEY } from '../js/state.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v) };
};
const blocked = {
  getItem() { throw new Error('blocked'); },
  setItem() { throw new Error('blocked'); },
};

test('merge keeps known keys, right types, nested defaults', () => {
  const d = defaultSettings();
  const m = mergeSettings(d, { volume: 40, bogus: 1, arp: { bpm: 'fast', span: 3 }, synth: null, inputMode: 'touch' });
  assert.equal(m.volume, 40);
  assert.equal(m.bogus, undefined);
  assert.equal(m.arp.bpm, 100); // wrong type -> default
  assert.equal(m.arp.span, 3);
  assert.deepEqual(m.synth, d.synth);
  assert.equal(m.inputMode, 'touch');
});

test('load/save round trip; corrupted or blocked storage falls back to defaults', () => {
  const st = memStorage();
  const s = defaultSettings();
  s.reverb = 55;
  assert.equal(saveSettings(s, st), true);
  assert.equal(loadSettings(st).reverb, 55);
  st.setItem(STORAGE_KEY, '{not json');
  assert.deepEqual(loadSettings(st), defaultSettings());
  assert.deepEqual(loadSettings(blocked), defaultSettings());
  assert.equal(saveSettings(s, blocked), false);
});

test('store notifies with the changed path and skips no-op sets', () => {
  const store = createStore(defaultSettings(), { persist: false });
  const seen = [];
  store.subscribe((p, v) => seen.push([p, v]));
  store.set('arp.bpm', 120);
  store.set('arp.bpm', 120);
  store.set('mode', 'flam');
  assert.deepEqual(seen, [['arp.bpm', 120], ['mode', 'flam']]);
  assert.equal(store.value('arp.bpm'), 120);
});
