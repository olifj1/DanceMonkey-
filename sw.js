// Service worker: offline support for the installed app.
//
// Keep this cache name unless every cached file must be thrown away:
// changing it deletes all cached files on every device and forces a full
// re-download. Code (HTML/JS/CSS/JSON) is network-first, so updates arrive
// without changing it. Images and audio are cache-first by exact URL, so a
// changed picture or song needs a new file name or ?v= instead.
const CACHE = 'dancemonkey-runtime-v1';

const CORE_SHELL = [
  './',
  './index.html',
  './play.html',
  './style.css',
  './manifest.json',
  './register-sw.js',
  './saved-data-migrations.js',
  './engine/math.js',
  './engine/shapes.js',
  './engine/renderer.js',
  './engine/rig.js',
  './engine/camera.js',
  './game/storage.js',
  './game/avatar-data.js',
  './game/avatar.js',
  './game/test-poses.js',
  './game/main.js',
  './editors/editor-shell.js',
  './editors/avatar-editor.js',
  './icon-192.png',
  './icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.allSettled(CORE_SHELL.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('dancemonkey-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const isMedia = (url) => /\.(png|jpe?g|webp|gif|svg|mp3|m4a|aac|wav|ogg|glb)$/i.test(url.pathname);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (isMedia(url)) {
    // Cache-first for art and audio.
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
            return res;
          })
      )
    );
    return;
  }

  // Network-first for code and pages, falling back to the cache offline.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('./index.html')))
  );
});
