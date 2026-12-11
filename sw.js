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
  './game/lighting-data.js',
  './game/stage.js',
  './game/test-poses.js',
  './game/retarget.js',
  './game/tracker.js',
  './game/takes.js',
  './game/bvh.js',
  './game/video-process.js',
  './game/travel.js',
  './game/live.js',
  './game/face.js',
  './game/games.js',
  './game/catch-game.js',
  './game/face-game.js',
  './game/main.js',
  './editors/ui-kit.js',
  './editors/editor-shell.js',
  './editors/avatar-editor.js',
  './editors/capture-editor.js',
  './editors/lighting-editor.js',
  './icon2-192.png',
  './icon2-512.png',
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

// The camera tracker's code and models come from their official hosts with a
// pinned version in the address, so a cached copy never goes stale.
const isTrackerFile = (url) =>
  (url.hostname === 'cdn.jsdelivr.net' && url.pathname.startsWith('/npm/@mediapipe/tasks-vision@')) ||
  (url.hostname === 'storage.googleapis.com' && url.pathname.startsWith('/mediapipe-models/'));

function cacheFirst(req) {
  return caches.match(req).then(
    (hit) =>
      hit ||
      fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    if (isTrackerFile(url)) event.respondWith(cacheFirst(req));
    return;
  }

  if (isMedia(url)) {
    // Cache-first for art and audio.
    event.respondWith(cacheFirst(req));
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
