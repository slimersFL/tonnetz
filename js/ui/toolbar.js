// Top bar: instrument and mode menus, desktop/touch toggle, record/play buttons.
import { bindControls } from './drawer.js';

export function setupToolbar(store, { inputMode, onRecord, onPlay }) {
  const bar = document.querySelector('.topbar');
  bindControls(bar, store);

  const segButtons = [...bar.querySelectorAll('[data-input]')];
  segButtons.forEach((b) =>
    b.addEventListener('click', () => {
      store.set('inputMode', b.dataset.input);
      b.blur();
    }),
  );
  const syncSeg = () => {
    const m = inputMode();
    segButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.input === m)));
  };
  syncSeg();
  store.subscribe(syncSeg);

  // Menus shouldn't keep keyboard focus after a choice, so letter keys go back to playing.
  bar.querySelectorAll('select').forEach((sel) => sel.addEventListener('change', () => sel.blur()));

  const rec = document.getElementById('rec-btn');
  const play = document.getElementById('play-btn');
  rec.addEventListener('click', () => {
    onRecord?.();
    rec.blur();
  });
  play.addEventListener('click', () => {
    onPlay?.();
    play.blur();
  });

  return {
    setRecording(on) {
      rec.setAttribute('aria-pressed', String(on));
      rec.title = on ? 'Stop recording' : 'Record';
    },
    setPlaying(on) {
      play.setAttribute('aria-pressed', String(on));
      play.title = on ? 'Stop playback' : 'Play recording';
    },
    setCanPlay(can) {
      play.disabled = !can;
    },
  };
}
