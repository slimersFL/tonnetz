// Settings drawer + generic two-way binding for any element with data-key.

const FORMATS = {
  s: (v) => (v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(2)} s`),
  ms: (v) => `${Math.round(v)} ms`,
  hz: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)} kHz` : `${Math.round(v)} Hz`),
  q: (v) => v.toFixed(1),
  pct: (v) => `${Math.round(v)}%`,
  pct1: (v) => `${Math.round(v * 100)}%`,
  bpm: (v) => `${Math.round(v)} bpm`,
  cents: (v) => `${Math.round(v)} ¢`,
  voices: (v) => (v === 1 ? 'off' : `${v} voices`),
  oct: (v) => (v > 0 ? `+${v}` : `${v}`),
};

// Binds every [data-key] control inside `root` to the store, both ways.
export function bindControls(root, store) {
  const controls = [...root.querySelectorAll('[data-key]')];
  const outputs = [...root.querySelectorAll('output[data-for]')];

  const read = (el) => {
    if (el.type === 'checkbox') return el.checked;
    if (el.type === 'range' || el.dataset.type === 'number') return Number(el.value);
    return el.value;
  };
  const write = (el, v) => {
    if (el.type === 'checkbox') el.checked = !!v;
    else el.value = String(v);
  };

  for (const el of controls) {
    el.addEventListener(el.type === 'range' ? 'input' : 'change', () => store.set(el.dataset.key, read(el)));
  }

  function sync() {
    for (const el of controls) {
      const v = store.value(el.dataset.key);
      if (v !== undefined && read(el) !== v) write(el, v);
    }
    for (const o of outputs) {
      const v = store.value(o.dataset.for);
      const f = FORMATS[o.dataset.format];
      o.textContent = f ? f(v) : String(v);
    }
  }
  sync();
  store.subscribe(sync);
  return { sync };
}

export function setupDrawer(store, { onReset } = {}) {
  const drawer = document.getElementById('drawer');
  const scrim = document.getElementById('scrim');
  const openBtn = document.getElementById('settings-btn');
  const closeBtn = document.getElementById('drawer-close');

  bindControls(drawer, store);

  // Contextual sections: data-when="instrument=synth" etc.
  const contextual = [...drawer.querySelectorAll('[data-when]')];
  const updateContext = () => {
    for (const sec of contextual) {
      const [k, v] = sec.dataset.when.split('=');
      sec.hidden = String(store.value(k)) !== v;
    }
  };
  updateContext();
  store.subscribe(updateContext);

  const isOpen = () => drawer.classList.contains('open');
  function open() {
    drawer.classList.add('open');
    drawer.removeAttribute('inert');
    drawer.setAttribute('aria-hidden', 'false');
    scrim.hidden = false;
    openBtn.setAttribute('aria-expanded', 'true');
    closeBtn.focus({ preventScroll: true });
  }
  function close() {
    drawer.classList.remove('open');
    drawer.setAttribute('inert', '');
    drawer.setAttribute('aria-hidden', 'true');
    scrim.hidden = true;
    openBtn.setAttribute('aria-expanded', 'false');
  }
  openBtn.addEventListener('click', () => (isOpen() ? close() : open()));
  closeBtn.addEventListener('click', close);
  scrim.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) close();
  });
  document.getElementById('reset-btn').addEventListener('click', () => onReset?.());

  return { open, close, isOpen };
}
