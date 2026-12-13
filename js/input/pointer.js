// Pointer input (mouse, pen, touch) on the grid canvas.
//
// Desktop mode: one active pointer at a time; hover highlights; drag glides in Together.
// Touch mode: every pointer is an independent voice; no hover.

export function attachPointer(canvas, app) {
  // app: { inputMode(), mode(), hitTest(x, y), beginGesture(zone),
  //        ensureAudio() -> Promise, audioReady(), setActive(key, zone|null), setHover(zone|null) }
  const pointers = new Map(); // pointerId -> state

  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const key = (id) => `ptr:${id}`;

  function begin(id, p) {
    if (p.dead) return;
    p.zone = app.hitTest(p.x, p.y);
    p.gesture = app.beginGesture(p.zone);
    p.ox = p.x;
    p.oy = p.y;
    app.setActive(key(id), p.zone);
  }

  function finish(id, p) {
    p.gesture?.end();
    p.gesture = null;
    app.setActive(key(id), null);
    pointers.delete(id);
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (app.inputMode() === 'desktop' && pointers.size > 0) return; // single cursor
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointers can't be captured */
    }
    app.setHover(null);
    const { x, y } = pos(e);
    const p = { x, y, ox: x, oy: y, zone: null, gesture: null, up: false, dead: false };
    pointers.set(e.pointerId, p);

    if (app.audioReady()) {
      begin(e.pointerId, p);
      return;
    }
    // First press: unlock audio, then play this press's note.
    app.ensureAudio().then(() => {
      begin(e.pointerId, p);
      if (p.up) setTimeout(() => finish(e.pointerId, p), 180); // tap already lifted
    });
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) {
      if (app.inputMode() === 'desktop' && pointers.size === 0 && e.pointerType !== 'touch') {
        const { x, y } = pos(e);
        app.setHover(app.hitTest(x, y));
      }
      return;
    }
    const { x, y } = pos(e);
    p.x = x;
    p.y = y;
    if (p.dead || !p.gesture) return;
    if (app.mode() === 'together') {
      const z = app.hitTest(x, y);
      if (z.id !== p.zone.id) {
        // glide: release the old zone, play the new one
        p.gesture.end();
        begin(e.pointerId, p);
      }
    } else {
      p.gesture.move(x - p.ox, y - p.oy);
    }
  });

  const up = (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    p.up = true;
    if (!p.gesture && !p.dead) return; // waiting for audio unlock; finished after begin()
    finish(e.pointerId, p);
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('lostpointercapture', up);
  canvas.addEventListener('pointerleave', (e) => {
    if (!pointers.has(e.pointerId)) app.setHover(null);
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    // After an instrument/mode change: held pointers go silent until lifted;
    // the next press uses the new setting.
    cancelAll() {
      for (const [id, p] of pointers) {
        p.dead = true;
        p.gesture = null;
        app.setActive(key(id), null);
      }
    },
    count: () => pointers.size,
  };
}
