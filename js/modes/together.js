// Together: every note of the zone sounds at once and is held until release.
// A gesture is { move(dx, dy), end() }. `notes` are [{ midi, v }] sorted low -> high.

export function together(ctx, notes) {
  const t = ctx.engine.now();
  for (const n of notes) ctx.engine.hold(n.midi, t, n.v);
  let ended = false;
  return {
    move() {},
    end() {
      if (ended) return;
      ended = true;
      const t2 = ctx.engine.now();
      for (const n of notes) ctx.engine.release(n.midi, t2, n.v);
    },
  };
}
