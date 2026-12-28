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
  './art/start-dance-break-tall.jpg?v=1',
  './style.css',
  './manifest.json',
  './register-sw.js',
  './saved-data-migrations.js',
  './engine/math.js',
  './engine/shapes.js',
  './engine/glb.js',
  './engine/renderer.js',
  './engine/rig.js',
  './engine/camera.js',
  './engine/qr.js',
  './engine/qr-read.js',
  './game/storage.js',
  './game/avatar-data.js',
  './game/avatar.js',
  './game/paint.js',
  './game/piece-fit.js',
  './game/fingers.js',
  './game/arm-room.js',
  './game/character.js',
  './game/swing.js',
  './game/wardrobe.js',
  './game/dancers.js',
  './characters/library.json',
  './characters/dancer.glb?v=4',
  './characters/dancer.zones.png?v=2',
  './wardrobe/library.json',
  './wardrobe/space-buns.glb?v=2',
  './wardrobe/braided-ponytail.glb?v=1',
  './wardrobe/varsity-jacket.glb?v=1',
  './wardrobe/flash-tee.glb?v=1',
  './wardrobe/dance-trousers.glb?v=2',
  './wardrobe/cargo-trousers.glb?v=1',
  './wardrobe/high-tops.glb?v=1',
  './content/shared.js',
  './game/looks.js',
  './game/lighting-data.js',
  './game/lights.js',
  './game/stage-setup.js',
  './game/stage.js',
  './game/test-poses.js',
  './game/head-track.js',
  './game/retarget.js',
  './game/moves.js',
  './game/routines.js',
  './game/cues.js',
  './game/shots.js',
  './game/dances.js',
  './game/dance-ui.js',
  './game/dance-dancer.js',
  './editors/dev-menu.js',
  './game/zip.js',
  './game/backup.js',
  './game/backup-ui.js',
  './content/dances.json',
  './game/project.js',
  './game/link.js',
  './game/qr-scan.js',
  './game/link-files.js',
  './game/audio-align.js',
  './game/calibrate.js',
  './game/fusion.js',
  './game/duo.js',
  './calibration-sheet.html',
  './editors/pair-editor.js',
  './game/tracker.js',
  './game/db.js',
  './game/takes.js',
  './game/bvh.js',
  './game/video-process.js',
  './game/foot-lock.js',
  './game/beat.js',
  './game/songs.js',
  './game/music.js',
  './game/travel.js',
  './game/live.js',
  './game/face.js',
  './game/games.js',
  './game/puppet-game.js',
  './game/publish.js',
  './editors/publish-ui.js',
  './game/main.js',
  './editors/icons.js',
  './editors/ui-kit.js',
  './editors/ask.js',
  './game/dance-care.js',
  './game/cam.js',
  './editors/deck.js',
  './editors/editor-shell.js',
  './editors/move-picker.js',
  './editors/light-cards.js',
  './editors/shot-cards.js',
  './editors/dressing.js',
  './editors/avatar-editor.js',
  './editors/clips.js',
  './editors/library-editor.js',
  './editors/capture-editor.js',
  './editors/lighting-editor.js',
  './editors/songs-editor.js',
  './editors/timeline.js',
  './editors/cue-sheets.js',
  './editors/routine-editor.js',
  './music/library.json',
  './music/seize-the-day.mp3',
  './icon3-180.png',
  './icon3-192.png',
  './icon3-512.png',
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

// Music and video ask for parts of a file ("Range" requests) so they can seek.
// iPhone won't play media answered with the whole file, so answer with just
// the part asked for, from the cached copy (fetching the whole file once).
async function rangeResponse(req) {
  const url = req.url;
  let full = await caches.match(url, { ignoreSearch: false });
  if (!full) {
    const res = await fetch(url);
    if (!res.ok) return res;
    const c = await caches.open(CACHE);
    await c.put(url, res.clone());
    full = res;
  }
  const buf = await full.arrayBuffer();
  const size = buf.byteLength;
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  let start = m && m[1] ? Number(m[1]) : 0;
  let end = m && m[2] ? Number(m[2]) : size - 1;
  if (m && !m[1] && m[2]) {
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  }
  end = Math.min(end, size - 1);
  if (!(start <= end) || start >= size) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': full.headers.get('Content-Type') || 'application/octet-stream',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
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
    // Cache-first for art and audio; parts of files for seeking.
    event.respondWith(req.headers.has('range') ? rangeResponse(req) : cacheFirst(req));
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
