import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finalizeTake } from '../js/recorder.js';

test('finalizeTake sorts, trims leading silence and closes held notes', () => {
  const raw = [
    { t: 2.5, type: 'off', midi: 60, v: '0,0' },
    { t: 1.0, type: 'on', midi: 60, v: '0,0' },
    { t: 3.0, type: 'on', midi: 64, v: '0,1' }, // still held when recording stopped
  ];
  const take = finalizeTake(raw, 4.0);
  assert.deepEqual(take.events.map((e) => [e.t, e.type, e.midi]), [
    [0, 'on', 60],
    [1.5, 'off', 60],
    [2, 'on', 64],
    [3, 'off', 64],
  ]);
  assert.equal(take.duration, 3);
});

test('empty take', () => {
  assert.deepEqual(finalizeTake([], 3), { duration: 0, events: [] });
});

test('an off and an on at the same instant: off first, so the note re-attacks', () => {
  const take = finalizeTake([
    { t: 1, type: 'on', midi: 60, v: 'a' },
    { t: 2, type: 'on', midi: 60, v: 'a' },
    { t: 2, type: 'off', midi: 60, v: 'a' },
    { t: 3, type: 'off', midi: 60, v: 'a' },
  ], 3);
  assert.deepEqual(take.events.map((e) => e.type), ['on', 'off', 'on', 'off']);
});
