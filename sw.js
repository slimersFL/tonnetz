// Service worker: makes the site work offline after the first visit.
//
// Cache-first for the app's own files. When you change any file and publish, bump
// CACHE_VERSION so visitors get the new version (the old cache is deleted on activate).

const CACHE_VERSION = 'tonnetz-v2';

// Paths are relative to this file, so the site works under /<repo-name>/ on GitHub Pages.
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'vendor/tone.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'js/main.js',
  'js/state.js',
  'js/tonnetz.js',
  'js/hittest.js',
  'js/voicing.js',
  'js/render.js',
  'js/recorder.js',
  'js/audio/engine.js',
  'js/audio/instruments.js',
  'js/modes/together.js',
  'js/modes/strum.js',
  'js/modes/flam.js',
  'js/modes/arpeggiate.js',
  'js/input/pointer.js',
  'js/input/keyboard.js',
  'js/ui/toolbar.js',
  'js/ui/drawer.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tonnetz-') && k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(
      (hit) =>
        hit ||
        fetch(req)
          .then((res) => {
            // keep a copy of anything else from this site (e.g. files added later)
            if (res.ok && res.type === 'basic') {
              const copy = res.clone();
              caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
            }
            return res;
          })
          .catch(() => (req.mode === 'navigate' ? caches.match('index.html') : Response.error())),
    ),
  );
});
