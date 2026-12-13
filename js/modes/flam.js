// Flam: notes play low -> high, one after another, `gapMs` apart. All sustain until release.

export function flam(ctx, notes, { gapMs = 30 } = {}) {
  const t0 = ctx.engine.now();
  const times = notes.map((_, k) => t0 + (k * gapMs) / 1000);
  notes.forEach((n, k) => ctx.engine.hold(n.midi, times[k], n.v));
  let ended = false;
  return {
    move() {},
    end() {
      if (ended) return;
      ended = true;
      const t = ctx.engine.now();
      // never release a note before it has started
      notes.forEach((n, k) => ctx.engine.release(n.midi, Math.max(t, times[k] + 0.03), n.v));
    },
  };
}
