// Strum: pressing does nothing yet. Each `threshold` px of drag plays the next note,
// which then sustains. Down or right = low -> high; up or left = high -> low.
// The axis that has moved further decides the direction, which is then fixed.
import { together } from './together.js';

export function strum(ctx, notes, { threshold = 20 } = {}) {
  if (notes.length === 1) return together(ctx, notes);
  let order = null;
  let axis = null;
  const played = [];
  let ended = false;
  return {
    move(dx, dy) {
      if (ended) return;
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      if (!order) {
        if (Math.max(ax, ay) < threshold) return;
        axis = ax > ay ? 'x' : 'y';
        const forward = axis === 'x' ? dx > 0 : dy > 0;
        order = forward ? notes : [...notes].reverse();
      }
      const d = axis === 'x' ? ax : ay;
      const count = Math.min(order.length, Math.floor(d / threshold));
      while (played.length < count) {
        const n = order[played.length];
        ctx.engine.hold(n.midi, ctx.engine.now(), n.v);
        played.push(n);
      }
    },
    end() {
      if (ended) return;
      ended = true;
      const t = ctx.engine.now();
      for (const n of played) ctx.engine.release(n.midi, t, n.v);
    },
    get played() {
      return played.map((n) => n.midi);
    },
  };
}
