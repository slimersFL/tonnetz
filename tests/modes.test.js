import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSequence, randomIndex } from '../js/modes/arpeggiate.js';
import { strum } from '../js/modes/strum.js';
import { flam } from '../js/modes/flam.js';
import { together } from '../js/modes/together.js';

const N = (...m) => m.map((midi) => ({ midi, v: String(midi) }));

function fakeEngine() {
  const log = [];
  let t = 10;
  return {
    log,
    now: () => t,
    advance: (dt) => (t += dt),
    hold: (midi, time) => log.push(['on', midi, +time.toFixed(4)]),
    release: (midi, time) => log.push(['off', midi, +time.toFixed(4)]),
  };
}

test('arp patterns', () => {
  const n = N(55, 60, 64);
  assert.deepEqual(buildSequence(n, 'up').map((x) => x.midi), [55, 60, 64]);
  assert.deepEqual(buildSequence(n, 'down').map((x) => x.midi), [64, 60, 55]);
  assert.deepEqual(buildSequence(n, 'updown').map((x) => x.midi), [55, 60, 64, 60]);
  assert.deepEqual(buildSequence(N(60, 64), 'updown').map((x) => x.midi), [60, 64]);
  assert.deepEqual(buildSequence(N(60), 'down').map((x) => x.midi), [60]);
});

test('random arp never repeats the previous note', () => {
  let last = -1;
  for (let k = 0; k < 500; k++) {
    const next = randomIndex(3, last);
    assert.ok(next >= 0 && next < 3);
    assert.notEqual(next, last);
    last = next;
  }
});

test('together holds and releases every note', () => {
  const engine = fakeEngine();
  const g = together({ engine }, N(55, 60, 64));
  g.end();
  g.end(); // idempotent
  assert.equal(engine.log.filter((e) => e[0] === 'on').length, 3);
  assert.equal(engine.log.filter((e) => e[0] === 'off').length, 3);
});

test('strum: silent on press, one note per threshold, direction from drag', () => {
  const engine = fakeEngine();
  const g = strum({ engine }, N(55, 60, 64), { threshold: 20 });
  assert.equal(engine.log.length, 0);
  g.move(0, 10);
  assert.equal(engine.log.length, 0);
  g.move(2, 21);
  assert.deepEqual(g.played, [55]); // down = low -> high
  g.move(2, 65);
  assert.deepEqual(g.played, [55, 60, 64]);
  g.end();
  assert.equal(engine.log.filter((e) => e[0] === 'off').length, 3);

  const up = strum({ engine: fakeEngine() }, N(55, 60, 64), { threshold: 20 });
  up.move(0, -45);
  assert.deepEqual(up.played, [64, 60]); // up = high -> low

  const left = strum({ engine: fakeEngine() }, N(55, 60, 64), { threshold: 20 });
  left.move(-61, 5);
  assert.deepEqual(left.played, [64, 60, 55]);

  const right = strum({ engine: fakeEngine() }, N(60, 64), { threshold: 20 });
  right.move(25, -3);
  assert.deepEqual(right.played, [60]);
});

test('strum: release before any drag plays nothing', () => {
  const engine = fakeEngine();
  strum({ engine }, N(55, 60, 64), { threshold: 20 }).end();
  assert.equal(engine.log.length, 0);
});

test('flam: low -> high with the gap; never released before it starts', () => {
  const engine = fakeEngine();
  const g = flam({ engine }, N(55, 60, 64), { gapMs: 100 });
  assert.deepEqual(engine.log, [['on', 55, 10], ['on', 60, 10.1], ['on', 64, 10.2]]);
  g.end(); // immediately
  const offs = engine.log.filter((e) => e[0] === 'off');
  assert.deepEqual(offs.map((e) => e[2]), [10.03, 10.13, 10.23]);
});
