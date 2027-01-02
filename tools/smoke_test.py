"""Headless check: serves the repo, opens each page with service workers
blocked, fails on page errors, console errors or 404s, and saves screenshots.
Not iPhone acceptance — always test on the phone too.

Usage: python3 tools/smoke_test.py [screenshot folder]
"""

import functools, http.server, json, os, re, shutil, subprocess, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, '.screenshots')
os.makedirs(OUT, exist_ok=True)

class Quiet(http.server.SimpleHTTPRequestHandler):
    """Serves files, answering Range requests like GitHub Pages does (media needs them to seek)."""
    def log_message(self, *a): pass

    def send_head(self):
        rng = self.headers.get('Range')
        path = self.translate_path(self.path)
        if not rng or not os.path.isfile(path):
            return super().send_head()
        size = os.path.getsize(path)
        a, _, b = rng.replace('bytes=', '').partition('-')
        start = int(a) if a else max(0, size - int(b))
        end = min(int(b), size - 1) if (a and b) else size - 1
        f = open(path, 'rb')
        f.seek(start)
        self.send_response(206)
        self.send_header('Content-Type', self.guess_type(path))
        self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.send_header('Content-Length', str(end - start + 1))
        self.send_header('Accept-Ranges', 'bytes')
        self.end_headers()
        self._left = end - start + 1
        return f

    def copyfile(self, source, outputfile):
        left = getattr(self, '_left', None)
        if left is None:
            return super().copyfile(source, outputfile)
        while left > 0:
            chunk = source.read(min(65536, left))
            if not chunk:
                break
            outputfile.write(chunk)
            left -= len(chunk)
        self._left = None

srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{srv.server_port}/'

PAGES = [
    ('home', 'index.html', 'home', (844, 390)),
    ('home-portrait', 'index.html', 'home', (390, 844)),
    ('dance', 'play.html?mode=dance', 'dance', (390, 844)),
    ('dance-landscape', 'play.html?mode=dance', 'dance', (844, 390)),
    ('backup', 'play.html?mode=dance', 'backup', (390, 844)),
    ('publish', 'index.html', 'publish', (390, 844)),
    ('play-landscape', 'play.html?mode=play', None, (844, 390)),
    ('make-landscape', 'play.html?mode=make', 'tap', (844, 390)),
    ('make-portrait', 'play.html?mode=make', None, (390, 844)),
    ('dancer', 'play.html?mode=make', 'dancer', (390, 844)),
    ('dressing', 'play.html?mode=dance', 'dressing', (390, 844)),
    ('dressing-landscape', 'play.html?mode=dancer', None, (844, 390)),
    ('capture-landscape', 'play.html?mode=make', 'capture', (844, 390)),
    ('take-playing', 'play.html?mode=make', 'take', (844, 390)),
    ('lighting-landscape', 'play.html?mode=make', 'lighting', (844, 390)),
    ('lighting-portrait', 'play.html?mode=make', 'lighting', (390, 844)),
    ('capturing-view', 'play.html?mode=make', 'capturing', (844, 390)),
    ('previous-avatar', 'play.html?mode=make', 'previous', (844, 390)),
    ('bvh-import', 'play.html?mode=make', 'import', (844, 390)),
    ('puppet', 'play.html?mode=game', 'puppet', (844, 390)),
    ('puppet-portrait', 'play.html?mode=game', 'puppet', (390, 844)),
    ('face-round', 'play.html?mode=game', 'face', (390, 844)),
    ('video-import', 'play.html?mode=make', 'video', (844, 390)),
    ('music-play', 'play.html?mode=play', 'music', (844, 390)),
    ('songs-tab', 'play.html?mode=make', 'songs', (844, 390)),
    ('songs-portrait', 'play.html?mode=make', 'songs', (390, 844)),
    ('projects', 'play.html?mode=make', 'projects', (390, 844)),
    ('clips', 'play.html?mode=make', 'clips', (844, 390)),
    ('make-move', 'play.html?mode=play', 'make-move', (390, 844)),
    ('make-move-landscape', 'play.html?mode=play', 'make-move', (844, 390)),
    ('maker-round', 'play.html?mode=library', 'maker-round', (414, 896)),
    ('simple', 'play.html?mode=library', 'simple', (390, 844)),
    ('simple-landscape', 'play.html?mode=library', 'simple', (844, 390)),
    ('undo', 'play.html?mode=play', 'undo', (390, 844)),
    ('undo-landscape', 'play.html?mode=play', 'undo', (844, 390)),
    ('from-the-start', 'play.html?mode=play', 'from-the-start', (414, 896)),
    ('joins', 'play.html?mode=play', 'joins', (390, 844)),
    ('joins-landscape', 'play.html?mode=play', 'joins', (844, 390)),
    ('same-view', 'play.html?mode=make', 'same-view', (414, 896)),
    ('routine-path', 'play.html?mode=play', 'routine-path', (390, 844)),
    ('routine-path-landscape', 'play.html?mode=play', 'routine-path', (844, 390)),
    ('capture-alone', 'play.html?mode=dance', 'capture-alone', (390, 844)),
    ('capture-alone-landscape', 'play.html?mode=dance', 'capture-alone', (844, 390)),
    ('clip-record', 'play.html?mode=make', 'clip-record', (390, 844)),
    ('pairing', 'play.html?mode=make', 'pairing', (390, 844)),
    ('duo', 'play.html?mode=make', 'duo', (390, 844)),
    ('lineup', 'play.html?mode=make', 'lineup', (390, 844)),
    ('calibration-sheet', 'calibration-sheet.html', 'sheet', (390, 844)),
    ('fusion', 'play.html?mode=make', 'fusion', (390, 844)),
    ('routines-landscape', 'play.html?mode=make', 'routines', (844, 390)),
    ('routines-portrait', 'play.html?mode=make', 'routines-look', (390, 844)),
    ('routine-play', 'play.html?mode=play', 'routine-play', (844, 390)),
]
# Made-up face readings that satisfy a target (for feeding the face game without a camera).
FACE_FEED = '''(id) => {
  const t = DM.Face.TARGETS.find((x) => x.id === id);
  const blend = {};
  let matrix = null;
  for (const [name, min, max] of t.match[0]) {
    if (name === 'headTurnLeft') matrix = Array.from(DM.Math.m4.fromRT(DM.Math.q.axisAngle([0, 1, 0], 0.5), [0, 0, 0]));
    else if (name === 'headTurnRight') matrix = Array.from(DM.Math.m4.fromRT(DM.Math.q.axisAngle([0, 1, 0], -0.5), [0, 0, 0]));
    else if (name === 'headTiltUp') matrix = Array.from(DM.Math.m4.fromRT(DM.Math.q.axisAngle([1, 0, 0], -0.5), [0, 0, 0]));
    else blend[name] = max !== undefined && min === 0 ? 0 : Math.min(1, min + 0.25);
  }
  return { blend, matrix };
}'''
# The camera tracker downloads from these hosts; the test machine is offline,
# so failures to reach them are expected here and checked separately.
TRACKER_HOSTS = ('cdn.jsdelivr.net', 'storage.googleapis.com', 'dynamically imported module')
def put_on(page, name):
    # The arrows, until what she wears there has this name.
    for _ in range(12):
        if page.locator('.wear-name strong').text_content() == name:
            return
        page.get_by_role('button', name='The next one').click()
        page.wait_for_timeout(700)
    raise AssertionError(f'{name} is not among the things to wear')

def expected(msg):
    return any(h in msg for h in TRACKER_HOSTS)
problems = []
with sync_playwright() as p:
    browser = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
                                      '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
                                      '--disable-features=WebRtcHideLocalIpsWithMdns'])
    only = [x for x in os.environ.get('ONLY', '').split(',') if x]  # ONLY=fusion,duo runs just those pages
    for name, path, action, size in PAGES:
        if only and name not in only:
            continue
        ctx = browser.new_context(viewport={'width': size[0], 'height': size[1]}, service_workers='block', device_scale_factor=2)
        page = ctx.new_page()
        # What is folded away is open in the checks, but for the ones of the folding itself.
        if action != 'simple':
            page.add_init_script("window.addEventListener('DOMContentLoaded', () => window.DM && DM.UI && DM.UI.fold.open('settings', 'loop', 'path', 'hands', 'feet', 'block-path', 'block-settings', 'block-join', 'block-position', 'block-swap', 'cue-blend', 'block-clips', 'clip', 'tracking', 'lamps', 'lamp-place', 'song-beat', 'take', 'fit'))")
        page.on('pageerror', lambda e, n=name: problems.append(f'{n}: page error {e}'))
        page.on('console', lambda m, n=name: m.type == 'error' and not expected(m.text + str(m.location)) and problems.append(f'{n}: console {m.text}'))
        page.on('response', lambda r, n=name: r.status >= 400 and not expected(r.url) and problems.append(f'{n}: {r.status} {r.url}'))
        page.route('**/*', lambda route: route.abort() if expected(route.request.url) else route.continue_())
        page.goto(base + path)
        page.wait_for_timeout(1200)
        if action == 'lighting':
            # The Lighting tab frames the lamps; tapping one opens it; edits are saved.
            page.evaluate("DM.Library.open('lights')")
            page.wait_for_timeout(1500)
            page.evaluate("DM.App.selectLight('spot.L')")
            page.wait_for_timeout(300)
            title = page.locator('#sheet-title').all_text_contents()
            print(f'{name}: light page ->', title)
            if title != ['Spotlight (left)']:
                problems.append(f'{name}: light page did not open: {title}')
            # Sliders: brightness, beam, soft edge, then the lamp's left / right.
            page.locator('#sheet-body input[type=range]').nth(3).evaluate(
                "el => { el.value = 3.5; el.dispatchEvent(new Event('input')); }")
            page.wait_for_timeout(600)
            page.reload()
            page.wait_for_timeout(1500)
            xs = page.evaluate("DM.App.lighting.lights.map(l => l.pos[0])")
            print(f'{name}: lamp x after moving left lamp ->', xs)
            if not (abs(xs[0] - 3.5) < 0.06 and abs(xs[1] + 3.5) < 0.06):  # left lamp moved, right mirrored
                problems.append(f'{name}: mirrored lamp move not saved: {xs}')
            page.evaluate("localStorage.clear()")
            page.reload()
            page.wait_for_timeout(1500)
            page.evaluate("DM.App.selectLight('spot.L')")
            page.wait_for_timeout(1200)
        if action == 'previous':
            # A shape avatar saved before the redesign is kept aside, and the new one starts.
            page.evaluate('''() => {
                localStorage.setItem('dancemonkey.avatar.v1', JSON.stringify({ version: 1, parts: [
                    { id: 'head', name: 'Head', group: 'Body', bone: 'head', kind: 'blob', colour: '#ff0000', rx: 0.15, ry: 0.16, rz: 0.15, at: [0, 0.13, 0], show: true },
                    { id: 'skirt', name: 'Skirt', group: 'Clothes', bone: 'hips', kind: 'flare', colour: '#ff6fae', rTop: 0.15, rBottom: 0.25, length: 0.22, at: [0, 0.02, 0], show: true }
                ] }));
            }''')
            page.reload()
            page.wait_for_timeout(1000)
            first = page.evaluate("[!DM.App.parts.some((p) => p.id === 'skirt'), DM.App.parts.find((p) => p.id === 'head').colour, !!localStorage.getItem('dancemonkey.avatar.previous.v1')]")
            print(f'{name}: after redesign (no skirt, new head colour, previous kept) ->', first)
            if first[0] is not True or first[1] == '#ff0000' or first[2] is not True:
                problems.append(f'{name}: redesign switch-over wrong: {first}')
            page.evaluate("localStorage.clear()")
        if action == 'import':
            # Import the CMU sample as a take, then dance it in Play.
            page.evaluate("DM.Library.open('clips')")
            page.wait_for_timeout(200)
            page.locator('input.clip-input').set_input_files(os.path.join(ROOT, 'tools', 'fixtures', 'cmu_60_01_start.bvh'))
            page.wait_for_timeout(1500)
            info = page.get_by_text('Imported').all_text_contents()
            print(f'{name}: import ->', info)
            if not info:
                problems.append(f'{name}: BVH import did not finish')
            page.locator('.take-row .row-trail .btn').first.click()
            page.wait_for_timeout(1500)
            state = page.evaluate("[DM.App.state.mode, DM.App.state.clip && DM.App.state.clip.source, DM.App.state.playing, DM.Sheet.isOpen('take')]")
            print(f'{name}: dancing in its sheet (mode, source, playing, sheet) ->', state)
            if state != ['make', 'bvh', True, True]:
                problems.append(f'{name}: imported take did not dance: {state}')
            # Its file says 120 frames a second but it was captured at 60: imported at its real speed. Then kept slower,
            # with a block that uses it still beginning at the same pose; and put back.
            now = "(async () => { const t = (await DM.Takes.list())[0], b = DM.Project.active().blocks.find((x) => x.moveId === 'take:' + t.id); return [+t.duration.toFixed(1), t.speed, t.roam, +DM.App.state.clip.duration.toFixed(1), DM.App.state.speed, b.takeFrom]; })()"
            page.evaluate('''async () => { const t = (await DM.Takes.list())[0];
                DM.Routines.placeTake(DM.Project.active(), await DM.Takes.get(t.id), 8, 12, { bpm: 120, takeFrom: 2 }); }''')
            kept = [page.evaluate(now)]
            keep = page.locator('#sheet-body').get_by_role('button', name='Always play')
            hidden = keep.count()
            page.locator('#sheet-body .seg button', has_text='½ speed').click()
            page.screenshot(path=os.path.join(OUT, f'{name}-keep.png'))
            keep.click()
            page.wait_for_timeout(900)
            kept.append(page.evaluate(now))
            page.screenshot(path=os.path.join(OUT, f'{name}-kept.png'))
            page.locator('#sheet-body').get_by_role('button', name='Back to how it came').click()
            page.wait_for_timeout(900)
            kept.append(page.evaluate(now))
            print(f'{name}: real speed, kept at half, back ->', kept, hidden)
            if kept != [[8, 1, 1, 8, 1, 2], [15.9, 0.5, 1, 15.9, 1, 4], [8, 1, 1, 8, 1, 2]] or hidden:
                problems.append(f'{name}: changing a clip wrong: {kept} {hidden}')
        if action == 'puppet':
            # Straight into the one game. Frames are pushed by hand: the dancer copies them like a mirror, and the
            # middle of the stage is set once all of you has been seen for a moment. Then the camera won't start
            # (none here): it says so and can be started again.
            st = page.evaluate('''async () => {
                const wait = (ms) => new Promise((r) => setTimeout(r, ms));
                const shown = (id) => document.getElementById(id).offsetHeight > 0;
                const tabs = document.querySelector('.deck-nav').offsetHeight;
                const before = [shown('puppet-go'), shown('puppet-stop'), DM.App.state.game, tabs];
                let handlers = null, centred = 0;
                const [start, recentre] = [DM.Live.start, DM.Live.recentre];
                DM.Live.start = async (o) => { handlers = o; };
                DM.Live.recentre = () => (centred += 1);
                document.getElementById('puppet-go').click();
                await wait(50);
                const pose = DM.TestPoses.testDance(1.0);
                const image = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
                const feet = image.map((p, i) => (i > 26 ? { ...p, visibility: 0.1 } : p));
                handlers.onFrame({ pose, image: feet, t: 10 });
                const said = document.getElementById('game-status').textContent;
                for (const t of [11, 11.5, 12.1, 12.5]) handlers.onFrame({ pose, image, t });
                await wait(300);
                const on = [said, document.getElementById('game-status').textContent, centred, DM.App.state.pose, DM.App.state.liveMirror, shown('puppet-stop'), shown('game-pip')];
                Object.assign(DM.Live, { start, recentre });
                return [before, on];
            }''')
            print(f'{name}: puppet ->', st)
            if st != [[True, False, 'puppet', 0], ['Step back so I can see your feet', '', 1, 'live', True, True, True]]:
                problems.append(f'{name}: puppet wrong: {st}')
            page.wait_for_timeout(600)
            page.screenshot(path=os.path.join(OUT, f'{name}-on.png'))
            page.click('#puppet-stop')
            page.wait_for_timeout(300)
            if page.evaluate("[DM.App.state.pose, document.getElementById('puppet-go').offsetHeight > 0]") != ['stand', True]:
                problems.append(f'{name}: Stop did not stop')
            page.click('#puppet-go')
            page.wait_for_function("document.getElementById('puppet-go').offsetHeight > 0 && document.getElementById('game-status').textContent", timeout=20000)
            print(f'{name}: no camera ->', page.inner_text('#game-status'))
        if action == 'face':
            # Not in the app for now (game/face-game.js), but kept working: loaded here, then played without a camera.
            page.add_script_tag(url='game/face-game.js')
            page.evaluate("DM.App.setGame('face')")
            page.wait_for_timeout(400)
            vis = page.evaluate("[document.getElementById('face-ui').hidden, document.getElementById('puppet-ui').hidden, DM.App.state.liveMirror, DM.App.state.pose]")
            print(f'{name}: face game (face hidden, puppet hidden, mirror, pose) ->', vis)
            if vis != [False, True, True, 'face']:
                problems.append(f'{name}: face game not set up: {vis}')
            page.evaluate("DM.FaceGame.startWithoutCamera()")
            for _ in range(3):
                tid = page.evaluate("DM.FaceGame.targetId()")
                feed = page.evaluate(f"({FACE_FEED})('{tid}')")
                # Feed until this face scores (game time can run slower than real time headless).
                for _ in range(40):
                    page.evaluate("([b, m]) => DM.FaceGame.feed(b, m)", [feed['blend'], feed['matrix']])
                    page.wait_for_timeout(80)
                    if page.evaluate("DM.FaceGame.targetId()") != tid:
                        break
            st = page.evaluate("DM.FaceGame.state()")
            print(f'{name}: after copying three faces ->', st)
            if st['score'] < 25:
                problems.append(f'{name}: matching faces did not score: {st}')
            busy = page.evaluate("document.body.classList.contains('game-busy')")
            if not busy:
                problems.append(f'{name}: tabs should hide during a round')
        if action == 'video':
            # Processing two videos in a row: the tracker is kept between them and refuses
            # timestamps that go backwards (the bug that made the second video fail).
            twice = page.evaluate('''async () => {
                const real = DM.Tracker.landmarker;
                const fake = { lastStamp: 0, detectForVideo(v, ms) {
                    if (ms <= fake.seen) throw new Error('timestamps must rise');
                    fake.seen = ms;
                    return { worldLandmarks: [[]], landmarks: [[]] };
                }, seen: 0 };
                DM.Tracker.landmarker = async () => fake;
                try {
                    const blob = await (await fetch('tools/fixtures/test-clip.webm')).blob();
                    const a = await DM.VideoProcess.track(blob, {});
                    const b = await DM.VideoProcess.track(blob, {});
                    return [a.frames.length > 5, b.frames.length === a.frames.length, b.frames.every((f) => f.world)];
                } catch (err) {
                    return String(err.message || err);
                } finally {
                    DM.Tracker.landmarker = real;
                }
            }''')
            print(f'{name}: two videos in a row (first, second, every frame read) ->', twice)
            if twice != [True, True, True]:
                problems.append(f'{name}: the second video fails: {twice}')
            # The frame-by-frame loop really seeks through a video (a stand-in tracker finds nobody).
            n = page.evaluate('''async () => {
                const blob = await (await fetch('tools/fixtures/test-clip.webm')).blob();
                const out = await DM.VideoProcess.track(blob, { detector: () => null });
                return [out.frames.length, Math.round(out.aspect * 100)];
            }''')
            print(f'{name}: frames tracked in a 2 s video, aspect x100 ->', n)
            if not (55 <= n[0] <= 61 and n[1] == 133):
                problems.append(f'{name}: video frames not walked through: {n}')
            # Importing a video offline: the video is kept and listed to process later.
            page.evaluate("DM.Library.open('clips')")
            page.wait_for_timeout(200)
            page.locator('input.clip-input').set_input_files(os.path.join(ROOT, 'tools', 'fixtures', 'test-clip.webm'))
            page.wait_for_timeout(2500)
            info = page.locator('#deck-body .clip-done:visible').all_text_contents()
            kept = [t for t in info if 'safe in the Library' in t and 'Try again' in t]
            wide = page.locator('#deck-body .clip-done:visible .clip-words').bounding_box()['width']
            if wide < 200:
                problems.append(f'{name}: the message is squashed: {wide}')
            page.screenshot(path=os.path.join(OUT, f'{name}-trouble.png'))
            print(f'{name}: after importing offline ->', kept)
            if not kept:
                problems.append(f'{name}: no “safe in the Library” card: {info}')
            waiting = page.get_by_text('not processed').count()
            if waiting != 1:
                problems.append(f'{name}: expected the video listed as not processed, saw {waiting}')
            # Worked out with a stand-in tracker that sees a dance, while the page is left and come back to: then again, as the same
            # clip, still in its routine, with the name it was given.
            page.evaluate('''() => {
                const { v3, m4 } = DM.Math, skel = DM.App.skel, LM = DM.Retarget.LM;
                window.realTracker = DM.Tracker.landmarker;
                let n = 0;
                DM.Tracker.landmarker = async () => ({ lastStamp: 0, detectForVideo() {
                    if (++n === 20) { // the phone is locked for a moment, and has taken the tracker away
                        Object.defineProperty(document, 'hidden', { value: true, configurable: true });
                        setTimeout(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }, 500);
                        throw new Error('gone');
                    }
                    const p = DM.TestPoses.testDance(n / 15), mats = DM.Rig.worldMatrices(skel, p);
                    const at = (b, o = [0, 0, 0]) => m4.point(mats[skel.index[b]], o);
                    const pts = Array.from({ length: 33 }, () => at('head', [0, 0.13, 0.1]));
                    for (const s of ['L', 'R']) for (const [k, b, o] of [['shoulder', 'upperArm'], ['elbow', 'lowerArm'], ['wrist', 'hand'], ['index', 'hand', [s === 'L' ? 0.09 : -0.09, 0, 0.02]], ['pinky', 'hand', [s === 'L' ? 0.09 : -0.09, 0, -0.02]], ['hip', 'upperLeg'], ['knee', 'lowerLeg'], ['ankle', 'foot'], ['heel', 'foot', [0, -0.06, -0.04]], ['toe', 'foot', [0, -0.06, 0.14]]]) pts[LM[k + s]] = at(`${b}.${s}`, o);
                    const c = v3.scale(v3.add(pts[LM.hipL], pts[LM.hipR]), 0.5);
                    return { worldLandmarks: [pts.map((q) => ({ x: q[0] - c[0], y: c[1] - q[1], z: c[2] - q[2], visibility: 0.95 }))],
                        landmarks: [pts.map((q) => ({ x: 0.5 + 0.816 * q[0] / (2.2 - q[2]), y: 0.5 - 1.088 * (q[1] - 0.8) / (2.2 - q[2]), z: 0, visibility: 0.95 }))] };
                } });
            }''')
            card = page.locator('#deck-body .clip-done:visible')
            card.get_by_role('button', name='Try again').click()
            card.get_by_role('button', name='Watch').wait_for(timeout=60000)
            page.wait_for_timeout(400)
            page.screenshot(path=os.path.join(OUT, f'{name}-done.png'))
            page.locator('.clip-name').click()
            page.locator('.ask input').fill('My clip')
            page.locator('.ask .btn.primary').click()
            page.wait_for_timeout(500)
            same = page.evaluate('''async () => {
                const [a] = await DM.Takes.list();
                const r = DM.Project.create('With a clip', 'builtin.seize-the-day');
                r.blocks.push({ moveId: `take:${a.id}`, beat: 0, beats: 4, takeFrom: 0, bpm: 120 });
                const [v] = await DM.Takes.listVideos();
                await DM.CaptureEditor.processVideo((await DM.Takes.getVideo(v.id)).blob, 'x', { videoId: v.id });
                const list = await DM.Takes.list();
                const out = [list.length, list[0].id === a.id, list[0].name, list[0].fit, DM.Routines.usesTake(a.id).includes('With a clip')];
                DM.Project.remove(r.id);
                await DM.Takes.save({ ...(await DM.Takes.get(a.id)), id: 'gone', videoId: null });
                await DM.Takes.remove('gone');
                DM.Tracker.landmarker = window.realTracker;
                return out;
            }''')
            print(f'{name}: worked out again ->', same)
            if same != [1, True, 'My clip', 2, True]:
                problems.append(f'{name}: a clip worked out again wrong: {same}')
            page.evaluate("DM.App.emit('takes')")
            # A processed video take shows its extra buttons; deleting the video keeps the dance.
            ok = page.evaluate('''async () => {
                const vids = await DM.Takes.listVideos();
                const rec = new DM.Takes.Recorder(DM.App.skel, { source: 'video', model: 'heavy' });
                for (let i = 0; i <= 30; i++) rec.add(i / 30, DM.TestPoses.testDance(i / 15), []);
                const take = rec.toTake('Filmed');
                await DM.Takes.attachVideo(take, vids[0].id);
                DM.App.emit('takes');
                // Wait for the list to redraw (slow in the test browser), then open the take's sheet.
                const sel = `.take-row[data-take="${take.id}"]`;
                for (let i = 0; i < 30 && !document.querySelector(sel); i++) await new Promise((r) => setTimeout(r, 100));
                document.querySelector(sel).click();
                for (let i = 0; i < 30 && !document.querySelector('.take-extra'); i++) await new Promise((r) => setTimeout(r, 100));
                const extra = document.querySelectorAll('.take-extra').length;
                DM.Sheet.close();
                await DM.Takes.removeVideo(vids[0].id);
                const after = await DM.Takes.get(take.id);
                return [extra, !!after, after && after.videoId, (await DM.Takes.listVideos()).length];
            }''')
            print(f'{name}: extra buttons, take kept, videoId, videos left ->', ok)
            if ok != [1, True, None, 0]:
                problems.append(f'{name}: video take handling wrong: {ok}')
            page.evaluate("DM.App.emit('takes')")
            page.wait_for_timeout(400)
        if action == 'music':
            # The studio opens on the Routine; ▶ plays its song and the dance follows the beat.
            page.wait_for_timeout(1500)
            page.click('#tl-play')
            page.wait_for_timeout(800)
            # Jump the music to 30 s: the dance's beat must jump with it (about beat 59).
            page.evaluate("DM.Music.seek(30)")
            page.wait_for_timeout(800)
            st = page.evaluate('''() => {
                const s = DM.App.state;
                const pos = DM.Beat.position(s.song.bpm, s.song.offset, DM.Music.time());
                return [s.songId, DM.Music.playing(), Math.abs(pos.beat - s.beat) < 0.5 && s.beat > 55, DM.Deck.isOpen('routines')];
            }''')
            print(f'{name}: song, playing, dance on the beat, on the Routine ->', st)
            if st != ['builtin.seize-the-day', True, True, True]:
                problems.append(f'{name}: music not driving the dance: {st}')
            # A take recorded to the song plays in step with it, in its sheet in the Library.
            page.evaluate('''async () => {
                const rec = new DM.Takes.Recorder(DM.App.skel);
                for (let i = 0; i <= 120; i++) rec.add(i / 30, DM.TestPoses.testDance(i / 15), []);
                const take = rec.toTake('To the music');
                take.song = { id: 'builtin.seize-the-day', start: 20 };
                await DM.Takes.save(take);
                DM.Library.open('clips');
            }''')
            page.wait_for_timeout(800)
            page.locator('.take-row .row-trail .btn').first.click()
            page.wait_for_timeout(1500)
            sync = page.evaluate("[DM.Music.playing(), Math.abs(DM.Music.time() - 20 - DM.App.state.time) < 0.3, DM.Music.time() > 20, DM.App.state.mode]")
            print(f'{name}: take in step with its song ->', sync)
            if sync != [True, True, True, 'make']:
                problems.append(f'{name}: take not in step with its song: {sync}')
            # Closing its sheet stops it.
            page.click('#sheet-close')
            page.wait_for_timeout(400)
            if page.evaluate("DM.Music.playing()"):
                problems.append(f'{name}: closing the take should stop the music')
            # A routine set to No music plays without it.
            page.locator('.deck-tab[data-screen="routines"]').click()
            page.wait_for_timeout(1200)
            page.click('#routine-name')
            page.wait_for_timeout(400)
            page.get_by_role('button', name='No music', exact=True).click()
            page.wait_for_timeout(1200)
            page.click('#tl-play')
            page.wait_for_timeout(600)
            quiet = page.evaluate("[DM.Music.playing(), DM.RoutineEditor.playing(), DM.App.state.songId]")
            print(f'{name}: no music (music playing, routine playing, song) ->', quiet)
            if quiet != [False, True, None]:
                problems.append(f'{name}: No music should play the routine without music: {quiet}')
        if action == 'songs':
            page.evaluate("DM.Library.open('songs')")
            page.wait_for_timeout(600)
            page.locator('.row[data-song]').first.click()
            page.wait_for_timeout(500)
            title = page.locator('#sheet-title').all_text_contents()
            page.get_by_role('button', name='+1', exact=True).click()
            page.wait_for_timeout(500)
            page.reload()
            page.wait_for_timeout(1200)
            bpm = page.evaluate("DM.Songs.get('builtin.seize-the-day').then(s => s.bpm)")
            print(f'{name}: song page {title}, tempo after +1 and reload ->', bpm)
            if title != ['Seize The Day'] or bpm != 121:
                problems.append(f'{name}: tempo nudge not saved: {title} {bpm}')
            page.evaluate("DM.Songs.resetBuiltIn('builtin.seize-the-day')")
            # Import a 100 BPM test song: its beat is found.
            page.evaluate("DM.Library.open('songs')")
            page.wait_for_timeout(600)
            page.locator('input[type=file][accept="audio/*"]').set_input_files(os.path.join(ROOT, 'tools', 'fixtures', 'test-100bpm.mp3'))
            page.wait_for_timeout(3000)
            found = page.evaluate("DM.Songs.list().then(l => l.filter(s => !s.builtIn).map(s => [s.name, s.bpm]))")
            print(f'{name}: imported ->', found)
            if not found or abs(found[0][1] - 100) > 0.5:
                problems.append(f'{name}: imported song beat wrong: {found}')
            # Preview: the dots count, and the dancer stands: this is for listening.
            page.locator('.song-play').click()
            page.wait_for_timeout(1500)
            dots = page.evaluate("[DM.Music.playing(), document.querySelectorAll('.beat-dot.on').length, document.querySelector('.beat-label').textContent, DM.App.state.pose]")
            print(f'{name}: preview (playing, dots lit, label) ->', dots)
            if not (dots[0] and dots[1] == 1 and dots[2].startswith('Bar') and dots[3] == 'stand'):
                problems.append(f'{name}: preview not counting the beat: {dots}')
        if action in ('routines', 'routines-look'):
            page.evaluate("DM.Editors.open('routines')")
            page.wait_for_timeout(2500)
            st = page.evaluate('''async () => {
                const r = DM.RoutineEditor.routine();
                const song = DM.App.state.song;
                const peaks = song ? await DM.Songs.peaks(song) : null;
                const box = document.getElementById('tl-canvas').getBoundingClientRect();
                return [document.getElementById('tl-canvas').isConnected, box.width > 300 && box.height > 90,
                        r.name, r.blocks.length > 10, song && song.id, !!peaks && peaks.data.length > 3000,
                        DM.App.state.dance === 'routine:' + r.id, DM.Moves.list().length];
            }''')
            print(f'{name}: timeline shown, sized, routine, blocks, song, waveform, dancing it, moves ->', st)
            if st != [True, True, 'Demo routine', True, 'builtin.seize-the-day', True, True, 14]:
                problems.append(f'{name}: Routines tab not set up: {st}')
            # Scrub on the bar numbers: the beat and the music follow.
            box = page.locator('#tl-canvas').bounding_box()
            page.mouse.click(box['x'] + box['width'] * 0.6, box['y'] + 9)
            page.wait_for_timeout(300)
            sc = page.evaluate('''() => {
                const tl = DM.RoutineEditor.timeline, s = DM.App.state;
                const want = tl.beatAt(tl.width * 0.6);
                return [Math.abs(s.beat - want) < 0.2, Math.abs(DM.Music.time() - (s.song.offset + s.beat * 60 / s.song.bpm)) < 0.15];
            }''')
            print(f'{name}: scrub (beat, music) ->', sc)
            if sc != [True, True]:
                problems.append(f'{name}: scrubbing did not move the beat and music: {sc}')
            # Play: the music runs and the dance follows it.
            page.click('#tl-play')
            page.wait_for_timeout(1200)
            pl = page.evaluate('''() => { const s = DM.App.state; const pos = DM.Beat.position(s.song.bpm, s.song.offset, DM.Music.time());
                return [DM.Music.playing(), DM.RoutineEditor.playing(), Math.abs(pos.beat - s.beat) < 0.5]; }''')
            print(f'{name}: play (music, playing, on the beat) ->', pl)
            if pl != [True, True, True]:
                problems.append(f'{name}: timeline play not working: {pl}')
            if action == 'routines':
                page.click('#tl-play')
                # Moves carrying on from each other: off in a routine from before, turned on and off in its sheet; on in a new one.
                carry = [page.evaluate("DM.Project.active().travel || null")]
                page.click('#routine-name')
                page.wait_for_timeout(400)
                page.locator('#sheet-body label', has_text='Moves carry on').click()
                page.wait_for_timeout(300)
                page.screenshot(path=os.path.join(OUT, f'{name}-carry.png'))
                carry.append(page.evaluate("DM.Project.active().travel || null"))
                page.locator('#sheet-body label', has_text='Moves carry on').click()
                carry.append(page.evaluate("DM.Project.active().travel || null"))
                page.click('#sheet-close')
                page.wait_for_timeout(400)
                print(f'{name}: carrying on (before, on, off) ->', carry)
                if carry != [None, 'carry', None]:
                    problems.append(f'{name}: carrying on wrong: {carry}')
                # Travel lines: those round the playhead, all of them, off, and round again (kept), and none when only watching.
                lines = [page.evaluate("DM.TravelLines.shown() > 0 && DM.TravelLines.shown() <= 3 && DM.Project.active().blocks.length > 3")]
                for _ in range(3):
                    page.click('#tl-travel')
                    page.wait_for_timeout(300)
                    page.screenshot(path=os.path.join(OUT, f'{name}-lines-{_}.png'))
                    lines += [page.evaluate("DM.TravelLines.shown() === DM.Project.active().blocks.length || DM.TravelLines.shown()"), page.evaluate("JSON.parse(localStorage.getItem('dancemonkey.play.v1')).travel")]
                page.click('#tl-edit')
                page.wait_for_timeout(500)
                lines.append(page.evaluate("DM.TravelLines.shown()"))
                page.click('#tl-edit')
                page.wait_for_timeout(500)
                print(f'{name}: travel lines (near, all, off, near, watching) ->', lines)
                if lines[:5] != [True, True, 'all', 0, 'off'] or lines[5] not in (2, 3) or lines[6:] != ['near', 0]:
                    problems.append(f'{name}: travel lines wrong: {lines}')
                # A new routine from the routine sheet; add a move from the moves sheet; it's saved.
                page.evaluate("DM.Project.create('Fresh', 'builtin.seize-the-day')")
                page.wait_for_timeout(1000)
                page.click('#routine-name')
                page.wait_for_timeout(300)
                page.get_by_role('button', name='Rename', exact=True).click()
                page.keyboard.type('Test routine')
                page.keyboard.press('Enter')
                page.wait_for_timeout(300)
                page.click('#sheet-close')
                page.wait_for_timeout(1200)
                page.click('#add-move')
                page.wait_for_timeout(300)
                page.locator('#sheet-body .tile[data-move="test.robot"]').click()
                page.wait_for_timeout(300)
                page.click('#add-at-playhead')
                page.wait_for_timeout(500)
                # Tap the block: it's chosen (no sheet yet). Tap it again: its sheet opens.
                box = page.locator('#tl-canvas').bounding_box()
                xy = page.evaluate("(() => { const tl = DM.RoutineEditor.timeline; return [tl.xOf(1), tl.trackTop() + 25]; })()")
                page.mouse.click(box['x'] + xy[0], box['y'] + xy[1])
                page.wait_for_timeout(400)
                chosen = page.evaluate("[!!DM.RoutineEditor.selected(), DM.Sheet.isOpen()]")
                if chosen != [True, False]:
                    problems.append(f'{name}: a first tap should only choose the block: {chosen}')
                page.mouse.click(box['x'] + xy[0], box['y'] + xy[1])
                page.wait_for_timeout(500)
                title = page.locator('#sheet-title').all_text_contents()
                page.get_by_role('button', name='4 bars', exact=True).click()
                page.wait_for_timeout(200)
                page.locator('[data-fold=block-mirror] .switch').click()
                page.wait_for_timeout(200)
                page.click('#sheet-close')
                page.wait_for_timeout(300)
                # Drag it two bars along.
                xy2 = page.evaluate("(() => { const tl = DM.RoutineEditor.timeline; return [tl.xOf(4), tl.xOf(12), tl.trackTop() + 25]; })()")
                page.mouse.move(box['x'] + xy2[0], box['y'] + xy2[2])
                page.mouse.down()
                page.mouse.move(box['x'] + xy2[0] + 20, box['y'] + xy2[2], steps=3)
                page.mouse.move(box['x'] + xy2[1], box['y'] + xy2[2], steps=6)
                page.mouse.up()
                page.wait_for_timeout(300)
                page.reload()
                page.wait_for_timeout(1500)
                saved = page.evaluate("(() => { const r = DM.Routines.current(); return [r.name, r.blocks.map(b => [b.moveId, b.beat, b.beats, b.mirror])]; })()")
                print(f'{name}: block page {title}; saved after reload ->', saved)
                if title != ['Robot'] or saved != ['Test routine', [['test.robot', 8, 16, True]]]:
                    problems.append(f'{name}: placing / editing a block went wrong: {title} {saved}')
                # The lights track, under the moves: tap it, add lights at the playhead, stretch them, swap how they start; the
                # stage follows the playhead, a deleted light stays in the dance, and it is all there after a reload.
                on_track = '''([id, beat]) => { const t = DM.RoutineEditor.timeline, b = t.canvas.getBoundingClientRect(), r = t.rows().find((x) => x.id === id); return r ? [b.x + t.xOf(beat), b.y + r.top + r.h / 2] : null; }'''
                stage = "[DM.App.renderer.lighting.amb.map((v) => +v.toFixed(3)).join(), DM.App.ringColour().map((v) => +v.toFixed(2)).join()]"
                own = page.evaluate(stage)
                page.evaluate("DM.Lights.add('Mine', Object.assign(DM.Lights.lighting('violet'), { ambient: 0.9, ring: '#ffffff' }))")
                page.mouse.click(*page.evaluate(on_track, ['lights', 2]))
                page.wait_for_timeout(200)
                for beat, light in ((4, 'Sunset'), (12, 'Mine')):
                    page.evaluate("(b) => DM.RoutineEditor.timeline.o.onScrub(b)", beat)
                    if page.locator('#block-done').count():
                        page.click('#block-done')
                    page.click('#add-cue')
                    page.locator('#sheet-body .outfit', has_text=light).click()
                    page.wait_for_timeout(300)
                page.mouse.click(*page.evaluate(on_track, ['lights', 6]))
                page.wait_for_timeout(200)
                x, y = page.evaluate(on_track, ['lights', 12])
                page.mouse.move(x - 10, y)
                page.mouse.down()
                page.mouse.move(page.evaluate(on_track, ['lights', 8])[0], y, steps=5)
                page.mouse.up()
                page.mouse.click(*page.evaluate(on_track, ['lights', 6]))
                page.wait_for_timeout(300)
                page.get_by_role('button', name='Cut', exact=True).click()
                page.click('#sheet-close')
                seen = []
                for beat in (2, 6, 10, 14):
                    page.evaluate("(b) => DM.RoutineEditor.timeline.o.onScrub(b)", beat)
                    page.wait_for_timeout(250)
                    seen.append(page.evaluate(stage))
                page.evaluate("DM.Lights.remove(DM.Lights.list().find((l) => l.name === 'Mine').id)")
                page.reload()
                page.wait_for_timeout(1500)
                kept = page.evaluate("DM.Routines.current().lights.map((b) => [b.id, b.name || '', b.beat, b.beats, b.fade, !!b.lighting])")
                moves = page.evaluate("DM.Routines.current().blocks.length")
                lit = [seen[0] == own, seen[2] == own, len({str(x) for x in seen}) == 3, seen[3][1]]
                print(f'{name}: lights along the song ->', lit, kept)
                if lit != [True, True, True, '0.85,0.85,0.85'] or kept != [['sunset', '', 4, 4, 0, False], [None, 'Mine', 12, 8, 1, True]] or moves != 1:
                    problems.append(f'{name}: the lights track went wrong: {lit} {kept} {moves} {seen} {own}')
                # The camera track: a ready-made camera, then a view framed by hand and saved from the same sheet. Dance cam plays them;
                # moving the view is still Free cam.
                cam = "(() => { const c = DM.App.camera; return [+c.yaw.toFixed(2), +c.dist.toFixed(2), DM.Cam.isFree()]; })()"
                page.mouse.click(*page.evaluate(on_track, ['cams', 2]))
                page.wait_for_timeout(200)
                page.click('#add-cue')
                page.locator('#sheet-body .outfit', has_text='Close up').click()
                page.wait_for_timeout(300)
                page.evaluate("DM.RoutineEditor.timeline.o.onScrub(8)")
                page.click('#block-done')
                page.click('#add-cue')
                page.wait_for_timeout(300)
                page.mouse.move(150, 150)
                page.mouse.down()
                page.mouse.move(230, 150, steps=5)
                page.mouse.up()
                mine = page.evaluate(cam)
                page.get_by_role('button', name='Use the view I see now').click()
                page.keyboard.type('Swoosh')
                page.keyboard.press('Enter')
                page.wait_for_timeout(300)
                views = []
                for beat in (2, 10, 20):
                    page.evaluate("(b) => DM.RoutineEditor.timeline.o.onScrub(b)", beat)
                    page.wait_for_timeout(250)
                    views.append(page.evaluate(cam))
                cams = [mine[2], views[0], views[1] == [mine[0], mine[1], False], views[2][0]]
                page.mouse.move(150, 150)
                page.mouse.down()
                page.mouse.move(100, 150, steps=5)
                page.mouse.up()
                cams.append(page.evaluate(cam)[2])
                page.evaluate("DM.App.setMode('dance')")
                page.wait_for_timeout(1000)
                page.evaluate("(id) => DM.DanceUI.openDance(DM.Routines.get(id))", page.evaluate("DM.Routines.list().find((r) => r.name === 'Test routine').id"))
                page.wait_for_timeout(700)
                cams.append(page.evaluate(cam)[0])  # the player looks through them too
                page.evaluate("DM.App.setMode('library'); DM.Library.open('cameras')")
                page.wait_for_timeout(400)
                page.locator('.outfit', has_text='Swoosh').click()
                page.wait_for_timeout(300)
                bars = page.evaluate("[...document.querySelectorAll('.deck-bar *')].every((n) => n.getBoundingClientRect().right <= innerWidth + 1)")
                page.evaluate("DM.Library.open('lights')")
                bars = bars and page.evaluate("[...document.querySelectorAll('.deck-bar *')].every((n) => n.getBoundingClientRect().right <= innerWidth + 1)")
                page.evaluate("DM.Library.open('cameras')")
                page.get_by_role('button', name='Circles').click()
                page.wait_for_timeout(1200)
                cams += [page.evaluate("DM.Shots.list().slice(-1)[0].how"), page.evaluate(cam)[0] != mine[0], bars]
                print(f'{name}: cameras along the song ->', cams)
                if cams != [True, [0.15, 1.75, False], True, 0, True, 0.15, 'circle', True, True]:
                    problems.append(f'{name}: the camera track went wrong: {cams} {mine} {views}')
                page.evaluate("DM.App.setMode('make'); DM.Editors.open('routines')")
                page.wait_for_timeout(1000)
                # Leave it showing the demo for the screenshot.
                page.evaluate("DM.Project.open(DM.Routines.list().find((r) => r.name === 'Demo routine').id)")
                page.wait_for_timeout(2000)
                page.evaluate("DM.RoutineEditor.timeline.show(20)")
                page.wait_for_timeout(300)
        if action == 'routine-play':
            # The view button cycles: deck → mini (the bar and timeline in a low strip) → full screen → deck.
            page.wait_for_timeout(800)
            normal = page.evaluate("document.getElementById('stage').clientHeight * document.getElementById('stage').clientWidth")
            page.click('#theatre-toggle')
            page.wait_for_timeout(500)
            page.click('#tl-play')
            page.wait_for_timeout(500)
            page.evaluate("DM.Music.seek(20)")
            page.wait_for_timeout(800)
            mini = page.evaluate('''(normal) => { const s = DM.App.state; const pos = DM.Beat.position(s.song.bpm, s.song.offset, DM.Music.time());
                const vis = (id) => { const n = document.querySelector(id); return !!n && n.getClientRects().length > 0; };
                const stage = document.getElementById('stage');
                return [vis('#tl-canvas'), vis('.deck-nav'), vis('.tl-foot'), stage.clientHeight * stage.clientWidth > normal, stage.clientWidth === innerWidth,
                        DM.Music.playing(), Math.abs(pos.beat - s.beat) < 0.5]; }''', normal)
            print(f'{name}: mini view (timeline, tabs, foot, bigger, full width, music, on the beat) ->', mini)
            if mini != [True, False, False, True, True, True, True]:
                problems.append(f'{name}: mini view wrong: {mini}')
            # Next / previous move (paused, so the playhead stays where it lands).
            page.click('#tl-play')
            page.wait_for_timeout(200)
            page.click('#tl-next')
            page.wait_for_timeout(300)
            nx = page.evaluate('''() => { const b = DM.App.state.beat; return DM.RoutineEditor.routine().blocks.some((x) => Math.abs(x.beat - b) < 0.3); }''')
            page.click('#tl-prev')
            page.wait_for_timeout(300)
            pv = page.evaluate('''() => { const b = DM.App.state.beat; return DM.RoutineEditor.routine().blocks.some((x) => Math.abs(x.beat - b) < 0.3); }''')
            # Loop: the move under the playhead; playing past its end goes back to its start.
            page.click('#tl-play')
            page.wait_for_timeout(300)
            page.click('#tl-loop')
            page.wait_for_timeout(300)
            lp = page.evaluate('''async () => {
                const l = DM.RoutineEditor.loop();
                const s = DM.App.state;
                const t = s.song.offset + (l.to - 0.3) * 60 / s.song.bpm;
                DM.Music.seek(t);
                await new Promise((r) => setTimeout(r, 1200));
                return [l.on, l.to > l.from, s.beat >= l.from && s.beat < l.to, DM.Music.playing()];
            }''')
            print(f'{name}: next lands on a move, previous lands on a move, loop (on, range, looped back, playing) ->', nx, pv, lp)
            # The loop is exact: played from memory, every pass the same length by the sound's own clock, slower too.
            ex = page.evaluate('''async () => {
                const M = DM.Music, l = DM.RoutineEditor.loop(), spb = 60 / DM.App.state.song.bpm;
                const wait = (ms) => new Promise((r) => setTimeout(r, ms));
                const until = async (fn, ms = 15000) => { const t0 = performance.now(); while (!fn() && performance.now() - t0 < ms) await wait(5); return !!fn(); };
                // Average length of a few passes, in seconds.
                const passes = async (n) => {
                    let last = M.time(), first = 0, count = -1;
                    const from = DM.App.state.song.offset + l.from * spb;
                    while (count < n) {
                        await wait(3);
                        const t = M.time();
                        if (t < last - 0.5) { count += 1; const w = performance.now() - ((t - from) * 1000) / DM.App.state.speed; if (!count) first = w; last = t; if (count === n) return (w - first) / 1000 / n; }
                        last = t;
                    }
                };
                l.from = 8; l.to = 12;
                await wait(400);
                DM.Music.seek(DM.App.state.song.offset + 8 * spb);
                const out = [await until(() => M.looping())];
                out.push(Math.abs(await passes(3) - 2) < 0.02);
                DM.App.setSpeed(0.5);
                await wait(300);
                out.push(await until(() => M.looping()), Math.abs(await passes(2) - 4) < 0.03);
                DM.App.setSpeed(1);
                await wait(300);
                out.push(await until(() => M.looping()));
                return out;
            }''')
            page.click('#tl-play')
            page.wait_for_timeout(200)
            stopped = page.evaluate("[DM.Music.playing(), DM.Music.looping(), DM.Music.time()]")
            page.click('#tl-play')
            page.wait_for_timeout(500)
            again = page.evaluate("[DM.Music.playing(), DM.Music.looping(), DM.App.state.beat >= 8 && DM.App.state.beat < 12]")
            page.click('#tl-loop')
            page.wait_for_timeout(2500)
            off = page.evaluate("[DM.Music.playing(), DM.Music.looping(), DM.RoutineEditor.playing(), DM.App.state.beat > 12]")
            page.click('#tl-play')
            page.wait_for_timeout(100)
            page.evaluate("DM.App.state.beat = 0; DM.Music.seek(0)")
            page.click('#tl-loop')
            page.click('#tl-play')
            page.wait_for_timeout(400)
            print(f'{name}: an exact loop (on, length, slower, its length, back), paused, on again, off ->', ex, stopped[:2], again, off)
            if ex != [True] * 5 or stopped[:2] != [False, False] or not all(again) or off != [True, False, True, True]:
                problems.append(f'{name}: exact loop wrong: {ex} {stopped} {again} {off}')
            if not (nx and pv) or lp != [True, True, True, True]:
                problems.append(f'{name}: next / previous / loop wrong: {nx} {pv} {lp}')
            # Drag the loop's end one bar further along the bar numbers.
            box = page.locator('#tl-canvas').bounding_box()
            xs = page.evaluate("(() => { const tl = DM.RoutineEditor.timeline, l = DM.RoutineEditor.loop(); return [tl.xOf(l.to), tl.xOf(l.to + 4), l.to]; })()")
            if 0 < xs[0] < box['width'] - 10 and xs[1] < box['width']:
                page.mouse.move(box['x'] + xs[0], box['y'] + 10)
                page.mouse.down()
                page.mouse.move(box['x'] + (xs[0] + xs[1]) / 2, box['y'] + 10, steps=3)
                page.mouse.move(box['x'] + xs[1], box['y'] + 10, steps=3)
                page.mouse.up()
                page.wait_for_timeout(200)
                to = page.evaluate("DM.RoutineEditor.loop().to")
                print(f'{name}: loop end dragged a bar ->', xs[2], '->', to)
                if to != xs[2] + 4:
                    problems.append(f'{name}: dragging the loop end should move it a bar: {xs[2]} -> {to}')
            page.click('#tl-loop')
            page.click('#theatre-toggle')
            page.wait_for_timeout(400)
            st = page.evaluate('''() => [getComputedStyle(document.getElementById('deck')).display,
                document.getElementById('stage').clientWidth === innerWidth && document.getElementById('stage').clientHeight === innerHeight, DM.Music.playing()]''')
            print(f'{name}: full screen (deck, stage fills, music) ->', st)
            if st != ['none', True, True]:
                problems.append(f'{name}: full screen wrong: {st}')
            # Back to the deck; dragging across the blocks slides along the routine (nothing moves).
            page.click('#theatre-toggle')
            page.wait_for_timeout(400)
            page.click('#tl-play')
            box = page.locator('#tl-canvas').bounding_box()
            before = page.evaluate("[DM.RoutineEditor.timeline.start, JSON.stringify(DM.RoutineEditor.routine().blocks)]")
            y = box['y'] + page.evaluate("DM.RoutineEditor.timeline.trackTop() + 25")
            page.mouse.move(box['x'] + box['width'] * 0.7, y)
            page.mouse.down()
            page.mouse.move(box['x'] + box['width'] * 0.5, y, steps=4)
            page.mouse.move(box['x'] + box['width'] * 0.2, y, steps=4)
            page.mouse.up()
            page.wait_for_timeout(300)
            after = page.evaluate("[DM.RoutineEditor.timeline.start, JSON.stringify(DM.RoutineEditor.routine().blocks), !!DM.RoutineEditor.selected(), DM.Sheet.isOpen()]")
            slid = [after[0] > before[0] + 2, after[1] == before[1], after[2], after[3]]
            print(f'{name}: drag on blocks (slid along, blocks unchanged, chosen, sheet) ->', slid)
            if slid != [True, True, False, False]:
                problems.append(f'{name}: dragging across blocks should slide the view: {slid}')
        if action == 'projects':
            # A new project with no song: Songs says so; Use gives it a song; Capture records to it and lists its takes first.
            page.wait_for_timeout(800)
            page.evaluate("DM.Project.create('Second project', null); DM.Library.open('songs')")
            page.wait_for_timeout(800)
            hint = page.locator('#deck-body').inner_text()
            page.locator('.use-song').first.click()
            page.wait_for_timeout(500)
            song = page.evaluate("DM.Project.active().songId")
            page.evaluate('''async () => {
                const rec = new DM.Takes.Recorder(DM.App.skel);
                for (let i = 0; i <= 40; i++) rec.add(i / 30, DM.TestPoses.testDance(i / 15), []);
                const a = rec.toTake('Old take'); await DM.Takes.save(a);
                const b = rec.toTake('Project take'); b.projectId = DM.Project.id(); await DM.Takes.save(b);
                DM.Library.open('clips');
            }''')
            page.wait_for_timeout(900)
            order = page.evaluate("[...document.querySelectorAll('.takes > *')].map(n => n.classList.contains('section-title') ? '#' + n.textContent : (n.querySelector('.row-title') || {}).textContent)")
            page.evaluate("DM.Editors.open('capture')")
            page.wait_for_timeout(300)
            page.click('[aria-label="Camera settings"]')
            page.wait_for_timeout(500)
            music = page.locator('#sheet-body').inner_text()
            print(f'{name}: no-song hint, song after Use, takes order, music choice ->', 'no song yet' in hint, song, order, 'Seize The Day' in music)
            if 'no song yet' not in hint or song != 'builtin.seize-the-day' or order[:4] != ['#Second project', 'Project take', '#Other clips', 'Old take'] or 'Seize The Day' not in music:
                problems.append(f'{name}: projects wrong: {song} {order}')
        if action == 'clips':
            # A clip recorded over bars 3–4 goes into the routine as a take block; a second take
            # replaces it and keeps the first; the block sheet lists both; Watch it loops and plays it.
            page.wait_for_timeout(800)
            res = page.evaluate('''async () => {
                const r = DM.Project.active();
                const song = await DM.Project.song();
                const range = DM.Project.range({ mode: 'clip', bars: 2 }, { beat: 9.5, loop: null });
                const times = DM.Project.times(range, song);
                const make = async (name) => {
                    const rec = new DM.Takes.Recorder(DM.App.skel);
                    for (let i = 0; i <= 150; i++) rec.add(i / 30, DM.TestPoses.testDance(i / 15), []);
                    const t = rec.toTake(name);
                    t.song = { id: song.id, start: times.start };
                    t.clip = range;
                    t.projectId = r.id;
                    await DM.Takes.save(t);
                    DM.Routines.placeTake(r, t, range.from, range.to, { bpm: song.bpm, takeFrom: 0 });
                    return t;
                };
                const a = await make('Clip one');
                const b = await make('Clip two');
                DM.Routines.save();
                DM.App.emit('routines');
                DM.Editors.open('routines');
                const block = r.blocks.find((x) => x.moveId === 'take:' + b.id);
                const pose = DM.Routines.sample(r, range.from + 1);
                return { range, start: times.start > 0, block: !!block, alts: block && block.alts, a: a.id, pose: !!(pose && pose.rot && pose.root) };
            }''')
            page.wait_for_timeout(600)
            page.evaluate("DM.RoutineEditor.timeline.opts && 0")
            page.evaluate('''() => { const r = DM.Project.active(); const b = r.blocks.find((x) => String(x.moveId).startsWith('take:')); DM.RoutineEditor.timeline.reveal(b.beat); }''')
            sheet = page.evaluate('''async () => {
                await DM.Routines.loadTakes(DM.Project.active());
                const b = DM.Project.active().blocks.find((x) => String(x.moveId).startsWith('take:'));
                DM.RoutineEditor.openBlock(b);
                await new Promise((ok) => setTimeout(ok, 500));
                return [document.querySelector('#sheet-title') ? document.querySelector('#sheet-title').textContent : '', document.querySelectorAll('.take-alts .row').length];
            }''')
            page.screenshot(path=os.path.join(OUT, f'{name}-sheet.png'))
            page.evaluate("DM.Sheet.close()")
            page.evaluate("DM.RoutineEditor.showRange(8, 16)")
            page.wait_for_timeout(1200)
            watch = page.evaluate("[DM.RoutineEditor.playing(), JSON.stringify(DM.RoutineEditor.loop()), DM.App.state.beat >= 7.9 && DM.App.state.beat < 16]")
            print(f'{name}: range, placed, alts, pose, sheet, watching ->', res['range'], res['block'], res['alts'], res['pose'], sheet, watch)
            ok = (res['range'] == {'from': 8, 'to': 16} and res['block'] and res['alts'] == [res['a']] and res['pose']
                  and sheet[0] == 'Clip two' and sheet[1] == 2 and watch[0] and '"from":8' in watch[1] and watch[2])
            if not ok:
                problems.append(f'{name}: clips wrong: {res} {sheet} {watch}')
        if action == 'undo':
            # Undo and redo on every screen that changes something, and nothing that slides without meaning to.
            page.wait_for_timeout(800)
            page.evaluate("DM.RoutineEditor.setEditing(true)")
            page.wait_for_timeout(600)
            class Press: # the one in view: the open page's, or the bar's
                def __init__(self, label):
                    self.label = label
                def at(self):
                    return page.locator(f'''{'#sheet' if page.evaluate("DM.Sheet.isOpen()") else '.deck-bar'} .undo button[aria-label="{self.label}"]''')
                def click(self):
                    self.at().click()
            undo, redo = Press('Undo'), Press('Redo')
            blocks = "DM.Routines.current().blocks.length"
            n = page.evaluate(blocks)
            steps = [undo.at().is_disabled(), redo.at().is_visible()]
            page.evaluate("DM.RoutineEditor.openBlock(DM.Routines.current().blocks[1])")
            page.wait_for_timeout(500)
            page.locator('#sheet-body .chip', has_text='4 bars').click()
            page.locator('[data-fold=block-mirror] .switch').click()
            page.locator('#sheet-body').get_by_role('button', name='Delete').click()
            page.wait_for_timeout(700)
            one = "(() => { const b = DM.Routines.current().blocks[1]; return [b.beats, !!b.mirror]; })()"
            steps.append(page.evaluate(blocks) - n)
            for _ in range(3):
                undo.click()
                steps.append([page.evaluate(blocks) - n, page.evaluate(one)])
            steps.append(undo.at().is_disabled())
            page.wait_for_timeout(200)
            page.screenshot(path=os.path.join(OUT, f'{name}-redo.png'))
            redo.click()
            page.wait_for_timeout(300)
            steps.append(page.evaluate(one))
            undo.click()
            page.wait_for_timeout(300)
            print(f'{name}: a routine ->', steps)
            if steps != [True, False, -1, [0, [16, True]], [0, [16, False]], [0, [8, False]], True, [16, False]]:
                problems.append(f'{name}: undo in a routine wrong: {steps}')
            # Its lights: a finger down the page changes nothing, one across a slider does; its dancer.
            page.evaluate("DM.Library.open('lights')")
            page.wait_for_timeout(500)
            page.evaluate("DM.App.selectLight(DM.App.lighting.lights[0].id)")
            page.wait_for_timeout(500)
            bright = "DM.App.lighting.lights[0].brightness"
            was = page.evaluate(bright)
            slide = page.locator('#sheet-body .slide').first
            slide.scroll_into_view_if_needed()
            page.wait_for_timeout(300)
            r = slide.bounding_box()
            x, y = r['x'] + r['width'] * 0.8, r['y'] + r['height'] / 2
            page.mouse.click(x, y)
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x + 2, y + 40, steps=5)
            page.mouse.move(x - 60, y + 60, steps=5)
            page.mouse.up()
            lights = [page.evaluate(bright) == was]
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x - 60, y, steps=5)
            page.mouse.up()
            page.wait_for_timeout(600)
            lights.append(page.evaluate(bright) < was - 0.1)
            undo.click()
            page.wait_for_timeout(500)
            lights += [page.evaluate(bright) == was, page.evaluate("!!DM.Project.active().lighting"), page.evaluate("DM.Sheet.isOpen('light')")]
            page.click('#sheet-close')
            page.evaluate("DM.Deck.open('avatar')")
            page.wait_for_timeout(900)
            hair = "DM.Wardrobe.dressed().colours.hair || null"
            was = page.evaluate(hair)
            page.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true })), DM.Wardrobe.setColour('hair', '#2563eb')")
            page.wait_for_timeout(900)
            page.screenshot(path=os.path.join(OUT, f'{name}-dancer.png'))
            undo.click()
            page.wait_for_timeout(900)
            lights += [page.evaluate(hair) == was, page.evaluate("!!DM.Project.active().dancer")]
            redo.click()
            page.wait_for_timeout(900)
            lights.append(page.evaluate(hair))
            undo.click()
            page.wait_for_timeout(500)
            page.screenshot(path=os.path.join(OUT, f'{name}-dancer-redo.png'))
            print(f'{name}: lights and the dancer ->', lights)
            if lights != [True, True, True, False, True, True, False, '#2563eb']:
                problems.append(f'{name}: undo of lights or the dancer wrong: {lights}')
            # Make a move: undone, and not left by accident.
            page.evaluate('''async () => { const r = new DM.Takes.Recorder(DM.App.skel, { source: 'bvh' });
                for (let i = 0; i <= 300; i++) { const p = DM.Moves.pose(DM.Moves.get('test.robot'), i / 15); p.root[0] += i / 300; r.add(i / 30, p, []); }
                await DM.Takes.save(r.toTake('Along')); await DM.MoveMaker.open((await DM.Takes.list())[0]); }''')
            page.wait_for_timeout(900)
            state = "(() => { const m = DM.MoveMaker.state(); return m && [m.beats, +m.start.toFixed(2), m.centre]; })()"
            first = page.evaluate(state)
            page.locator('#clip-strip').evaluate("(e) => e.scrollIntoView({ block: 'center' })")
            page.wait_for_timeout(300)
            strip = page.locator('#clip-strip').bounding_box()
            y = strip['y'] + 70
            for tap in (False, True):
                if tap:
                    page.mouse.click(strip['x'] + strip['width'] * 0.85, y)
                page.mouse.move(strip['x'] + strip['width'] * 0.85, y)
                page.mouse.down()
                page.mouse.move(strip['x'] + strip['width'] * 0.6, y, steps=5)
                page.mouse.up()
                if not tap:
                    made = [page.evaluate(state) == first]
            made.append(page.evaluate(state)[1] > first[1])
            page.click('#maker-centre')
            page.wait_for_timeout(300)
            page.click('#sheet-close')
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, f'{name}-leave.png'))
            page.locator('.ask').get_by_role('button', name='Cancel').click()
            made.append(page.evaluate(state)[2])
            undo.click()
            undo.click()
            page.wait_for_timeout(300)
            made.append(page.evaluate(state) == first)
            page.click('#sheet-close')
            page.wait_for_timeout(400)
            made += [page.locator('.ask').count(), page.evaluate(state)]
            print(f'{name}: making a move ->', made)
            if made != [True, True, True, True, 0, None]:
                problems.append(f'{name}: undo while making a move wrong: {made}')
        if action == 'simple':
            # Make a move as it first is: one Loop switch, everything else folded away, and no explanations but behind an “i”.
            page.wait_for_timeout(800)
            page.evaluate('''async () => { const { q } = DM.Math, r = new DM.Takes.Recorder(DM.App.skel, { source: 'bvh' });
                for (let i = 0; i <= 300; i++) { const p = DM.Moves.pose(DM.Moves.get('test.robot'), i / 15); p.root[0] += i / 300; p.rot.hips = q.mul(q.axisAngle([0, 1, 0], i / 190), p.rot.hips || q.ident()); r.add(i / 30, p, []); }
                await DM.Takes.save(r.toTake('Turning'));
                await DM.MoveMaker.open((await DM.Takes.list())[0]); }''')
            page.wait_for_timeout(900)
            page.screenshot(path=os.path.join(OUT, f'{name}-closed.png'))
            page.locator('[data-fold=path]').evaluate("(e) => e.scrollIntoView({ block: 'end' })")
            page.screenshot(path=os.path.join(OUT, f'{name}-lines.png'))
            how = "(() => { const m = DM.MoveMaker.state(), a = m.shaped.real(0).root, z = m.shaped.real(m.beats - 1e-4).root; return [m.repeats, !!m.path.join, Math.hypot(z[0] - a[0], z[2] - a[2]) < 0.02]; })()"
            loop = [page.evaluate(how)]
            looks = page.evaluate("[document.querySelectorAll('#sheet-body .hint').length, [...document.querySelectorAll('#sheet-body .fold-btn:not(:disabled)')].map((b) => b.textContent).join(), document.querySelectorAll('#sheet-body .fold.open').length]")
            # Every line laid out the same: switches, “i”s and arrows each under one another.
            lines = page.evaluate("[...document.querySelectorAll('#sheet-body .fold-head')].map((h) => [h.querySelector('.bare'), h.querySelector('.info'), h.querySelector('.fold-arrow')].map((n) => n && Math.round(n.getBoundingClientRect().right)).concat(getComputedStyle(h.querySelector('.fold-btn')).fontWeight, getComputedStyle(h).height))")
            for k in range(5):
                if len({str(x[k]) for x in lines if x[k] is not None}) != 1:
                    problems.append(f'{name}: the lines of the move editor differ: {lines}')
            order = page.evaluate("[...document.querySelector('#sheet-body').children].map((n) => n.dataset.fold || n.className)")
            if order[0] != 'maker-top' or [x for x in order if x in ('settings', 'loop', 'centre', 'path')] != ['settings', 'loop', 'centre', 'path'] or not page.evaluate("!!document.querySelector('#sheet-body > :last-child > [data-fold=feet]')"):
                problems.append(f'{name}: the move editor in another order: {order}')
            page.click('[data-fold=loop] .info')
            page.wait_for_timeout(200)
            page.screenshot(path=os.path.join(OUT, f'{name}-about.png'))
            about = [page.locator('.ask h2').inner_text(), page.evaluate(how)[0]] # asking about it doesn't switch it
            page.locator('.ask .btn').click()
            page.click('#maker-loop')
            page.wait_for_timeout(300)
            loop.append(page.evaluate(how))
            # Kept so when another part of the clip is chosen, and with Undo it is as it was.
            page.evaluate("DM.UI.fold.open('settings'); DM.Sheet.render()")
            for _ in range(8):
                page.get_by_label('One frame later').click()
            page.wait_for_timeout(700)
            loop.append(page.evaluate(how))
            page.locator('[data-fold=loop] .fold-arrow').click()
            page.wait_for_timeout(600)
            page.screenshot(path=os.path.join(OUT, f'{name}-options.png'))
            opened = page.evaluate("document.querySelectorAll('[data-fold=loop] .fold-body .info').length")
            page.click('#maker-loop')
            page.wait_for_timeout(700)
            loop.append(page.evaluate(how))
            filmed = page.evaluate("DM.PathShape.changed(DM.MoveMaker.state().path)")
            page.evaluate("DM.Undo.undo()")
            page.wait_for_timeout(300)
            loop.append(page.evaluate(how))
            print(f'{name}: looping ->', loop, looks, about, opened, filmed)
            on, off = [True, True, True], [False, False, False]
            if loop != [off, on, on, off, on] or looks != [0, 'Settings,Loop,Path,Hands,Feet', 0] or about != ['Loop', False] or opened != 3 or filmed:
                problems.append(f'{name}: the Loop switch or what is folded away wrong')
            # The playing bar: to the end (still), to the start, and watched slower without changing the move.
            bar = "(() => { const m = DM.MoveMaker.state(); return [m.playing, +(DM.App.state.beat - m.songBeat).toFixed(1), DM.App.state.speed, m.bpm]; })()"
            page.click('#maker-play') if not page.evaluate(bar)[0] else None
            page.wait_for_timeout(500)
            bpm, beats = page.evaluate("[DM.MoveMaker.state().bpm, DM.MoveMaker.state().beats]")
            page.get_by_role('button', name='Go to the end').click()
            went = [page.evaluate(bar)]
            page.get_by_role('button', name='Go to the start').click()
            went.append(page.evaluate(bar))
            page.click('#maker-watch')
            page.click('#maker-watch')
            page.click('#maker-play')
            page.wait_for_timeout(1500)
            a = page.evaluate("[DM.App.state.beat, performance.now(), DM.MoveMaker.state().song.bpm]")
            page.wait_for_timeout(1000)
            z = page.evaluate("[DM.App.state.beat, performance.now()]")
            pace = ((z[0] - a[0] + beats) % beats) / ((z[1] - a[1]) / 60000 * a[2])
            went.append(page.evaluate(bar)[2:])
            print(f'{name}: the playing bar ->', went, round(pace, 2))
            if went != [[False, beats, 1, bpm], [False, 0, 1, bpm], [0.5, bpm]] or not 0.35 < pace < 0.65:
                problems.append(f'{name}: the playing bar wrong')
            page.evaluate("DM.Sheet.close()")
            if page.evaluate("DM.App.state.speed") != 1:
                problems.append(f'{name}: the watching speed stayed after making a move')
            # Hands, on the clip's own page: switched on, one part changed, kept with it; a move starts with the clip's way, can be
            # undone, and keeps its own.
            page.evaluate("DM.Library.open('clips')")
            page.wait_for_timeout(500)
            page.locator('.take-row').first.click()
            page.wait_for_function("DM.Sheet.isOpen('take')")
            page.click('#sheet-body #hands-on')
            page.locator('[data-fold=hands] .fold-arrow').click()
            page.locator('#hands-wrist .chip', has_text='Halfway').click()
            page.wait_for_timeout(600)
            page.locator('[data-fold=hands]').evaluate("(e) => e.scrollIntoView({ block: 'end' })")
            page.wait_for_timeout(200)
            page.screenshot(path=os.path.join(OUT, f'{name}-hands.png'))
            hands = page.evaluate("async () => { const t = (await DM.Takes.list())[0]; return [t.hands, (await DM.Takes.get(t.id)).hands.wrist, !!DM.Takes.sample(DM.App.state.clip, 1).rot['index1.L']]; }")
            # Feet, the same way: on, one part changed, kept; the move starts with them and keeps its own.
            page.click('#sheet-body #feet-on')
            page.locator('[data-fold=feet] .fold-arrow').click()
            page.locator('#feet-flat .chip', has_text='Halfway').click()
            page.wait_for_timeout(900)
            page.locator('[data-fold=feet]').evaluate("(e) => e.scrollIntoView({ block: 'end' })")
            page.wait_for_timeout(200)
            page.screenshot(path=os.path.join(OUT, f'{name}-feet.png'))
            feet = page.evaluate("async () => { const t = (await DM.Takes.list())[0]; return [t.feet, (await DM.Takes.get(t.id)).feet.flat, t.hands.wrist, page_legs()]; function page_legs() { const c = DM.App.state.clip; return JSON.stringify(DM.Takes.sample(c, 1).rot['foot.L']) !== JSON.stringify(DM.Takes.sample({ ...c, feet: null }, 1).rot['foot.L']); } }")
            page.evaluate("async () => DM.MoveMaker.open((await DM.Takes.list())[0])")
            page.wait_for_function("DM.MoveMaker.state() && DM.Sheet.isOpen('make-move')")
            page.wait_for_timeout(600)
            still = "(() => { const f = DM.MoveMaker.state().feet; return f && f.flat; })()"
            feet.append(page.evaluate(still))
            page.click('#sheet-body #feet-on')
            page.wait_for_timeout(600)
            feet.append(page.evaluate(still))
            page.evaluate("DM.Undo.undo()")
            page.wait_for_timeout(300)
            feet.append(page.evaluate(still))
            way = "(() => { const h = DM.MoveMaker.state().hands; return h && h.wrist; })()"
            hands.append(page.evaluate(way))
            page.click('#sheet-body #hands-on')
            page.wait_for_timeout(600)
            hands.append(page.evaluate(way))
            page.evaluate("DM.Undo.undo()")
            page.wait_for_timeout(300)
            hands += [page.evaluate(way), page.evaluate("document.querySelector('#hands-on input').checked")]
            page.click('#maker-save')
            page.keyboard.type('Handy')
            page.keyboard.press('Enter')
            page.wait_for_function("DM.MyMoves.list().some((x) => /Handy/.test(x.name))")
            hands.append(page.evaluate("(() => { const id = DM.MyMoves.list().find((x) => /Handy/.test(x.name)).id; return [DM.MyMoves.record(id).hands.wrist, DM.MyMoves.json(id).hands.wrist, !!DM.Moves.get(id).make(1).rot['index1.L']]; })()"))
            feet.append(page.evaluate("(() => { const id = DM.MyMoves.list().find((x) => /Handy/.test(x.name)).id; return [DM.MyMoves.record(id).feet.flat, DM.MyMoves.json(id).feet.flat]; })()"))
            print(f'{name}: feet ->', feet)
            if feet != [{'hold': 1, 'still': 0.5, 'flat': 0.5}, 0.5, 0.5, True, 0.5, None, 0.5, [0.5, 0.5]]:
                problems.append(f'{name}: feet wrong: {feet}')
            page.mouse.click(5, 5)
            page.evaluate("DM.Sheet.close()")
            print(f'{name}: hands ->', hands)
            if hands != [{'wrist': 0.5, 'curl': 1, 'point': 1}, 0.5, True, 0.5, None, 0.5, True, [0.5, 0.5, True]]:
                problems.append(f'{name}: hands wrong: {hands}')
            # Every “i” in the app’s own pages opens its card.
            for tab in ['moves', 'clips', 'songs', 'lights', 'cameras']:
                page.evaluate("(t) => DM.Library.open(t)", tab)
                page.wait_for_timeout(700)
                page.screenshot(path=os.path.join(OUT, f'{name}-{tab}.png'))
                n = page.locator('#deck-body .info').count() or page.locator('.deck .info').count()
                if not n:
                    problems.append(f'{name}: nothing tells about {tab}')
        if action == 'maker-round':
            # In the Library on its own. Songs: playing and stopping one, and going to another tab, never moves the dancer.
            page.wait_for_timeout(800)
            page.evaluate("DM.Library.open('songs')")
            page.wait_for_timeout(600)
            now = "[DM.Music.playing(), DM.App.state.pose]"
            page.locator('button[aria-label="Play Seize The Day"]').click()
            page.wait_for_timeout(900)
            songs = [page.evaluate(now)]
            page.evaluate("DM.Library.open('cameras')")
            page.wait_for_timeout(500)
            songs.append(page.evaluate(now))
            if songs != [[True, 'stand'], [False, 'stand']]:
                problems.append(f'{name}: listening to a song wrong: {songs}')
            # A move going round: the phone taking the exact loop's sound away leaves the music playing and going round.
            page.evaluate('''async () => { const r = new DM.Takes.Recorder(DM.App.skel, { source: 'bvh' });
                for (let i = 0; i <= 300; i++) { const p = DM.Moves.pose(DM.Moves.get('test.robot'), i / 15); p.root[0] += i / 300; r.add(i / 30, p, []); }
                await DM.Takes.save(r.toTake('Along'));
                const make = AudioContext.prototype.createBufferSource;
                AudioContext.prototype.createBufferSource = function () { window.ctx = this; return make.call(this); };
                await DM.MoveMaker.open((await DM.Takes.list())[0]); }''')
            page.wait_for_function("DM.Music.looping()", timeout=20000)
            # The exact loop turned off the moment it takes over: the browser tells of the ordinary player's pause later, when it plays again.
            late = page.evaluate('''async () => { const m = DM.MoveMaker.state(), at = (b) => m.song.offset + (b * 60) / m.song.bpm, range = [at(m.songBeat), at(m.songBeat + m.beats)];
                const heard = []; DM.Music.on((what) => heard.push(what));
                DM.Music.setRange();
                await new Promise((r) => setTimeout(r, 300));
                heard.length = 0;
                const pause = HTMLMediaElement.prototype.pause;
                let hit = false;
                HTMLMediaElement.prototype.pause = function () { HTMLMediaElement.prototype.pause = pause; hit = true; pause.call(this); queueMicrotask(() => DM.Music.setRange()); };
                DM.Music.setRange(...range);
                for (let i = 0; i < 100 && !hit; i++) await new Promise((r) => setTimeout(r, 100));
                await new Promise((r) => setTimeout(r, 400));
                const out = [hit, heard.includes('pause'), DM.Music.playing()];
                DM.Music.setRange(...range);
                return out; }''')
            print(f'{name}: the loop off as it starts ->', late)
            if late != [True, False, True]:
                problems.append(f'{name}: turning the loop off as it starts stops the music: {late}')
            page.wait_for_function("DM.Music.looping()", timeout=20000)
            page.evaluate("ctx.suspend()")
            page.wait_for_timeout(400)
            sound = [page.evaluate("[DM.Music.playing(), DM.Music.looping()]")]
            seen = []
            for _ in range(24):
                page.wait_for_timeout(250)
                seen.append(page.evaluate("DM.App.state.beat - DM.MoveMaker.state().songBeat"))
            sound += [page.evaluate("DM.Music.playing()"), any(b < a - 3 for a, b in zip(seen, seen[1:])), -0.2 < min(seen) and max(seen) < 8.8, any('taken away' in x for x in page.evaluate("DM.Music.log()"))]
            print(f'{name}: the loop taken away ->', sound)
            if sound != [[True, False], True, True, True, True]:
                problems.append(f'{name}: the music stops with the exact loop: {sound} {seen}')
            # A clip that turns: the way back can be chosen, goes with Undo, and shows on the clip with the blend.
            page.evaluate('''async () => { DM.Sheet.close(); const { q } = DM.Math, r = new DM.Takes.Recorder(DM.App.skel, { source: 'bvh' });
                for (let i = 0; i <= 300; i++) { const p = DM.Moves.pose(DM.Moves.get('test.robot'), i / 15); p.rot.hips = q.mul(q.axisAngle([0, 1, 0], i / 190), p.rot.hips || q.ident()); r.add(i / 30, p, []); }
                await DM.Takes.save(r.toTake('Turning'));
                await DM.MoveMaker.open((await DM.Takes.list()).find((t) => t.name === 'Turning')); DM.MoveMaker.state().bpm = 120; document.querySelector('.maker-speed .btn').click(); }''')
            page.click('#maker-loop')
            page.wait_for_timeout(600)
            page.locator('#maker-way').scroll_into_view_if_needed()
            lean = "(() => { const m = DM.MoveMaker.state(); return [m.way, Math.sign(m.plan.round.seen), m.blend]; })()"
            way = [page.evaluate(lean)]
            page.locator('#maker-way .chip', has_text='Left').click()
            page.wait_for_timeout(700)
            way.append(page.evaluate(lean))
            page.locator('#maker-way .chip', has_text='Right').click()
            page.wait_for_timeout(700)
            way.append(page.evaluate(lean))
            page.screenshot(path=os.path.join(OUT, f'{name}-way.png'))
            page.evaluate("DM.Undo.undo()")
            page.wait_for_timeout(300)
            way.append(page.evaluate(lean))
            kept = page.evaluate("(() => { const m = DM.MoveMaker.state(); const from = DM.ClipMove.source(m.take, m); return [from.way, DM.ClipMove.again(from, m.take).way]; })()")
            page.locator('#clip-strip').scroll_into_view_if_needed()
            page.wait_for_timeout(200)
            page.screenshot(path=os.path.join(OUT, f'{name}-strip.png'))
            print(f'{name}: which way round ->', way, kept)
            if way[0][0] is not None or way[0][2] != 2 or way[1][:2] != ['left', -1] or way[2][:2] != ['right', 1] or way[3][:2] != ['left', -1] or kept != ['left', 'left']:
                problems.append(f'{name}: choosing which way to turn wrong: {way} {kept}')
            page.evaluate("DM.Sheet.close()")
            page.evaluate("(async () => DM.MoveMaker.open((await DM.Takes.list()).find((t) => t.name === 'Along')))()")
            page.wait_for_timeout(800)
            # A finger scrolling over the pad isn't a tap.
            page.locator('.tap-pad').scroll_into_view_if_needed()
            page.evaluate('''() => { const p = document.querySelector('.tap-pad'); const f = (t, y) => p.dispatchEvent(new PointerEvent(t, { pointerId: 5, clientX: 200, clientY: y, bubbles: true }));
                f('pointerdown', 700); f('pointermove', 690); f('pointercancel', 660); f('pointerdown', 700); f('pointerup', 640); }''')
            taps = [page.evaluate("DM.MoveMaker.state().tapping")]
            page.locator('.tap-pad').click()
            taps.append(page.evaluate("DM.MoveMaker.state().tapping"))
            page.click('#maker-loop')
            # Joined up: it dances back to where it began; and a longer blend.
            page.click('#maker-play')
            page.locator('#sheet-body .chip', has_text='2 beats').first.scroll_into_view_if_needed()
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, f'{name}-blend.png'))
            page.locator('#sheet-body .chip', has_text='2 beats').first.click()
            far = "(() => { const m = DM.MoveMaker.state(), a = m.shaped.real(0).root, z = m.shaped.real(m.beats - 1e-4).root; return +Math.hypot(z[0] - a[0], z[2] - a[2]).toFixed(1); })()"
            join = page.locator('.switch', has_text='Finish where it starts')
            join.click() # Loop has turned it on
            page.wait_for_timeout(300)
            round_ = [page.evaluate(far), page.evaluate("DM.MoveMaker.state().blend")]
            join.click()
            page.wait_for_timeout(400)
            page.screenshot(path=os.path.join(OUT, f'{name}-joined.png'))
            round_ += [page.evaluate(far), 0]
            page.click('#maker-save')
            page.locator('.ask input').fill('Round')
            page.locator('.ask .btn.primary').click()
            page.wait_for_timeout(800)
            round_.append(page.evaluate("(() => { const m = DM.MyMoves.record(DM.MyMoves.list()[0].id), t = DM.Moves.get(m.id).travel; return [m.blend, m.from.blend, Math.hypot(...t.step) < 0.01, t.blend]; })()"))
            print(f'{name}: scrolled over, tapped ->', taps, ' going round ->', round_)
            if taps != [False, True] or not round_[0] > 0.2 or round_[1:] != [2, 0, 0, [2, 2, True, 2]]:
                problems.append(f'{name}: tapping or going round wrong: {taps} {round_}')
        if action == 'from-the-start':
            # Lights at the very start are on from the first sound and drawn from there; and a routine's usual lights and camera, chosen on
            # its page, kept, undone.
            page.wait_for_timeout(1000)
            page.evaluate('''() => { const r = DM.Routines.create('Begins', 'builtin.seize-the-day'); r.look = 'sunset'; r.blocks = [{ moveId: 'test.robot', beat: 0, beats: 32, mirror: false }];
                r.lights = [{ id: 'ocean', beat: 0, beats: 8, fade: 1 }]; DM.Routines.save(); DM.Routines.setCurrent(r.id); DM.App.emit('project'); DM.Deck.open('routines'); DM.RoutineEditor.setEditing(true); }''')
            page.wait_for_timeout(1500)
            light = "(() => { const c = DM.Cues.lightsAt(DM.Project.active(), DM.App.state.beat); return JSON.stringify(c && c.lighting()) === JSON.stringify(DM.Lights.lighting('ocean')); })()"
            got = [page.evaluate("DM.App.state.beat < -0.5"), page.evaluate(light)]
            tl = "DM.RoutineEditor.timeline"
            page.evaluate(f"{tl}.o.onTrack('lights', null)")
            page.wait_for_timeout(300)
            got.append(page.evaluate(f"(() => {{ const t = {tl}, b = t.blockAt(t.xOf(-0.5), 'lights'); return !!b && b.id === 'ocean'; }})()"))
            page.screenshot(path=os.path.join(OUT, f'{name}-timeline.png'))
            page.click('#routine-name')
            says = lambda: page.locator('#sheet-body #usual-lights .row-meta, #sheet-body #usual-cams .row-meta').all_text_contents()
            names = [says()]
            page.screenshot(path=os.path.join(OUT, f'{name}-page.png'))
            page.click('#usual-cams')
            page.wait_for_timeout(400)
            page.locator('#sheet-body .outfit', has_text='Side').click()
            page.wait_for_timeout(600)
            got += [page.evaluate("DM.Project.active().cam.id"), page.evaluate("+DM.App.camera.yaw.toFixed(1)")]
            page.evaluate("DM.Sheet.close()")
            page.click('#routine-name')
            page.click('#usual-lights')
            page.wait_for_timeout(400)
            page.locator('#sheet-body .outfit[data-card=violet]').click()
            page.wait_for_timeout(600)
            page.screenshot(path=os.path.join(OUT, f'{name}-usual.png'))
            got.append(page.evaluate("DM.App.ringColour().map((v) => v.toFixed(2)).join()"))
            page.evaluate("DM.Sheet.close()")
            page.wait_for_timeout(300)
            got[-1] = got[-1] != page.evaluate("DM.App.ringColour().map((v) => v.toFixed(2)).join()")
            page.click('#routine-name')
            names.append(says())
            got.append(page.evaluate("DM.Project.active().look"))
            page.evaluate("DM.Undo.undo()")
            page.evaluate("DM.Undo.undo()")
            page.wait_for_timeout(400)
            got += [page.evaluate("DM.Project.active().look"), page.evaluate("DM.Project.active().cam || null")]
            print(f'{name}: from the first sound, usual ->', got, names)
            if got != [True, True, True, 'side', 1.3, True, 'violet', 'sunset', None] or names[0][1] != 'Front' or names[1][1] != 'Side' or names[0][0] == names[1][0]:
                problems.append(f'{name}: lights or cameras from the start wrong: {got} {names}')
        if action == 'joins':
            # How one move comes out of the one before: measured, danced, a beat chosen, the feet kept still, undone, the loop back as it was. Moves from the sample clip, as the player makes them.
            page.wait_for_timeout(1000)
            page.evaluate('''async () => { const text = await (await fetch('tools/fixtures/cmu_60_01_start.bvh')).text();
                const take = DM.BVH.toTake(DM.BVH.parse(text), DM.App.skel, 'cmu_60_01.bvh'); const ids = [];
                for (const start of [0.3, 2, 3.8]) ids.push(await DM.MyMoves.add({ ...DM.ClipMove.bake(take, { start, bpm: 130, beats: 8, repeats: true, centre: true, blend: 2 }, 'x'), name: 'Step ' + (ids.length + 1), feet: DM.Feet.USUAL }));
                const r = DM.Routines.create('Joined', 'builtin.seize-the-day');
                r.blocks = [0, 1, 2, 1, 0].map((k, i) => ({ moveId: ids[k], beat: i * 8, beats: 8, mirror: false }));
                DM.Routines.save(); DM.Routines.setCurrent(r.id); DM.App.emit('project'); DM.Deck.open('routines'); DM.RoutineEditor.setEditing(true); }''')
            page.wait_for_timeout(1500)
            # One move's page: lines that fold, and its own join.
            slides = lambda: page.evaluate("(() => { const r = DM.Project.active(); return [1, 2, 3, 4].map((i) => +DM.Joins.at(r, i).toFixed(2)); })()")
            page.evaluate("DM.UI.fold.close(); DM.RoutineEditor.openBlock(DM.Project.active().blocks[2])")
            page.wait_for_timeout(700)
            lines = page.locator('#sheet-body .fold-btn').all_text_contents()
            page.screenshot(path=os.path.join(OUT, f'{name}-page.png'))
            page.locator('[data-fold=block-join] .fold-btn').click()
            page.wait_for_function("[...document.querySelectorAll('.beat-pick .slides, #join-next .slides')].every((n) => n.textContent !== '…')")
            picks = page.locator('.beat-pick .slides').all_text_contents()
            page.screenshot(path=os.path.join(OUT, f'{name}-opened.png'))
            seen = [slides()]
            best = page.evaluate("[...Array(8).keys()].map((k) => [DM.Joins.at(DM.Project.active(), 2, { begin: k }), k]).sort((a, b) => a[0] - b[0])[0][1]")
            best = best or 3
            page.locator(f'.beat-pick[data-beat="{best + 1}"]').click()
            page.wait_for_timeout(1200)
            # Choosing a beat doesn't play it: the dancer stands where the move begins. Then played, from the playhead.
            still = page.evaluate("[DM.RoutineEditor.playing(), DM.App.state.beat]")
            page.screenshot(path=os.path.join(OUT, f'{name}-chosen.png'))
            page.click('#join-play')
            page.wait_for_timeout(900)
            dances = page.evaluate("[DM.RoutineEditor.playing(), JSON.stringify(DM.RoutineEditor.loop()), DM.App.state.beat >= 11.9 && DM.App.state.beat <= 20.1]")
            begins = [page.evaluate("DM.Project.active().blocks.map((b) => b.begin ?? null)")]
            seen.append(slides())
            page.screenshot(path=os.path.join(OUT, f'{name}-join.png'))
            page.click('#join-still')
            page.wait_for_timeout(500)
            seen.append(slides())
            page.wait_for_timeout(300)
            page.click('#join-play')
            page.wait_for_timeout(200)
            dances.append(page.evaluate("DM.RoutineEditor.playing()"))
            # Its window: the playhead dragged by the numbers; the move slid along, only once it was tapped; back where it was.
            page.locator('#join-strip').scroll_into_view_if_needed()
            strip = page.locator('#join-strip').bounding_box()
            x = lambda t: strip['x'] + 13 + (t + 4) * (strip['width'] - 26) / 8
            now = "[DM.Project.active().blocks[2].begin ?? 0, +DM.App.state.beat.toFixed(1), DM.RoutineEditor.playing()]"
            def drag(a, b, y):
                page.mouse.move(x(a), strip['y'] + y)
                page.mouse.down()
                page.mouse.move(x(b), strip['y'] + y, steps=8)
                page.mouse.up()
                page.wait_for_timeout(150)
                return page.evaluate(now)
            page.evaluate("DM.App.state.beat = 19")
            page.wait_for_timeout(100)
            window = [still, drag(-3, -2, 9), drag(2, 0, 120)]
            page.mouse.click(x(2), strip['y'] + 120)
            window += [drag(2, 0, 120), drag(1.5, 3.5, 120)]
            # Its curve: each end dragged, a quarter of a beat at a time; back to the usual.
            curve = []
            length = "[DM.Project.active().blocks[2].blend ?? null, document.querySelector('.join-long').textContent, DM.RoutineEditor.playing()]"
            drag(0.5, 2, 37)
            curve.append(page.evaluate(length))
            drag(0, -1, 125)
            curve.append(page.evaluate(length))
            page.wait_for_timeout(400)
            page.screenshot(path=os.path.join(OUT, f'{name}-long.png'))
            page.locator('.join-length').scroll_into_view_if_needed()
            page.screenshot(path=os.path.join(OUT, f'{name}-length.png'))
            page.click('#join-usual')
            curve.append(page.evaluate(length))
            print(f'{name}: curve ->', curve)
            if curve != [[[0, 2], '2 beats after', False], [[1, 2], '1 before, 2 after', False], [None, '½ beat after', False]]:
                problems.append(f'{name}: the transition wrong: {curve}')
            page.locator('#join-strip').scroll_into_view_if_needed()
            page.screenshot(path=os.path.join(OUT, f'{name}-window.png'))
            page.click('#join-on')
            page.click('#join-on')
            page.click('#join-back')
            window.append(page.evaluate(now)[0])
            page.click('#join-speed')
            window.append(page.evaluate("DM.App.state.speed"))
            print(f'{name}: window ->', window)
            if window != [[False, 16.5], [best, 14, False], [best, 14, False], [(best + 2) % 8, 16.5, False], [best, 16.5, False], (best + 1) % 8, 0.75]:
                problems.append(f"{name}: the join's window wrong: {window}")
            page.wait_for_timeout(500)
            for _ in range(12):
                if page.evaluate("(({ begin, hold }) => begin === undefined && !hold)(DM.Project.active().blocks[2])"):
                    break
                page.evaluate("DM.Undo.undo()")
            page.wait_for_timeout(300)
            begins.append(page.evaluate("JSON.stringify(DM.Project.active().blocks[2])"))
            page.evaluate("DM.Sheet.close()")
            page.wait_for_timeout(500)
            dances.append(page.evaluate("[DM.RoutineEditor.loop().on, DM.RoutineEditor.playing(), DM.App.state.speed]"))
            print(f'{name}: lines, slides (before, beat, still), dancing, beats ->', lines, picks, seen, dances, begins)
            if lines != ['Settings', 'Join', 'Mirror', 'Position', 'Path', 'Add/Swap'] or len(picks) != 8:
                problems.append(f"{name}: the move's page wrong: {lines} {picks}")
            if seen[1][0] != seen[0][0] or seen[2][0] != seen[0][0] or seen[1][3] != seen[0][3] or seen[1][1] == seen[0][1] or seen[2][1] > 2:
                problems.append(f'{name}: a join changed another: {seen}')
            if dances != [True, '{"on":true,"from":12,"to":20}', True, False, [False, False, 1]] or begins[0] != [None, None, best, None, None] or 'begin' in begins[1] or 'hold' in begins[1]:
                problems.append(f'{name}: the join wrong: {dances} {begins}')
            # An empty space: tapped, filled. And a block dragged over the others into one, back again with Earlier.
            page.evaluate('''() => { const r = DM.Project.active(); r.blocks[2].beat = 24; r.blocks[3].beat = 32; r.blocks[4].beat = 40; r.blocks.pop(); DM.Routines.save(); DM.App.emit('routines');
                DM.RoutineEditor.timeline.o.onSelect(null); DM.RoutineEditor.timeline.ppb = 7; DM.RoutineEditor.timeline.start = -1; DM.RoutineEditor.timeline.redraw(); }''')
            page.wait_for_timeout(300)
            box = page.locator('#tl-canvas').bounding_box()
            spot = lambda beat: (box['x'] + page.evaluate(f"DM.RoutineEditor.timeline.xOf({beat})"), box['y'] + page.evaluate("(() => { const r = DM.RoutineEditor.timeline.rows()[0]; return r.top + r.h / 2; })()"))
            where = lambda: page.evaluate("DM.Project.active().blocks.map((b) => [b.beat, b.beats])")
            page.mouse.click(*spot(20))
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, f'{name}-space.png'))
            page.click('#add-move')
            page.wait_for_timeout(500)
            page.locator('#sheet-body .tile', has_text='Step 1').click()
            page.wait_for_timeout(300)
            page.click('#add-at-playhead')
            page.wait_for_timeout(500)
            put = [where()]
            page.evaluate("(() => { const r = DM.Project.active(); r.blocks.splice(2, 1); DM.Routines.save(); DM.App.emit('routines'); DM.RoutineEditor.timeline.start = -1; DM.RoutineEditor.timeline.redraw(); })()")
            page.wait_for_timeout(200)
            page.mouse.click(*spot(4))
            page.wait_for_timeout(200)
            start = spot(4)
            page.mouse.move(*start)
            page.mouse.down()
            for beat in (8, 14, 19, 20):
                page.mouse.move(*spot(beat), steps=3)
            page.mouse.up()
            page.wait_for_timeout(300)
            put.append(where())
            put.append(page.evaluate("DM.RoutineEditor.selected() === DM.Project.active().blocks[1]"))
            page.click('#edit-block')
            page.evaluate("DM.UI.fold.open('block-settings'); DM.Sheet.render()")
            page.locator('#sheet-body').get_by_role('button', name='Earlier').click()
            page.wait_for_timeout(300)
            put.append(where())
            print(f'{name}: a space filled, dragged over, earlier ->', put)
            if put != [[[0, 8], [8, 8], [16, 8], [24, 8], [32, 8]], [[8, 8], [16, 8], [24, 8], [32, 8]], True, [[0, 8], [8, 8], [24, 8], [32, 8]]]:
                problems.append(f'{name}: the empty space or dragging over others wrong: {put}')
        if action == 'same-view':
            # All of the dancer is as big, and in the same place, on every screen, whichever way the phone is held and however it
            # got there: how much of the picture is free above the hair and below the toes.
            free = '''() => { const c = DM.App.camera, h = DM.App.body().tall(), m = c.matrices(1).viewProj, [x, , z] = c.target;
                const at = (y, out) => { const p = [x + Math.sin(c.yaw) * out, y, z + Math.cos(c.yaw) * out]; return (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / (m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]); };
                return [+((1 - at(h, 0)) / 2).toFixed(3), +((1 + at(0, 0.17)) / 2).toFixed(3)]; }'''
            page.wait_for_timeout(1500)
            page.evaluate('''() => { const r = DM.Routines.create('View', 'builtin.seize-the-day'); r.blocks = [{ moveId: 'test.robot', beat: 0, beats: 64, mirror: false }];
                DM.Routines.save(); DM.Routines.setCurrent(r.id); DM.App.emit('project'); DM.Deck.open('routines'); DM.RoutineEditor.setEditing(false); }''')
            page.wait_for_timeout(1500)
            goes = {
                'watching': "DM.Deck.open('routines'), DM.RoutineEditor.setEditing(false)",
                'changing': "DM.RoutineEditor.setEditing(true)",
                'library': "DM.Deck.open('library'), DM.Library.open('moves')",
                'capture': "DM.Deck.open('capture')",
                'slowly in': "(DM.Routines.current().cams = [{ id: 'in', beat: 0, beats: 64, fade: 0 }], DM.Deck.open('routines'), DM.RoutineEditor.setEditing(false), DM.Music.seek(0), DM.App.state.beat = -1)",
                'all round': "(DM.Routines.current().cams = [{ id: 'round', beat: 0, beats: 64, fade: 0 }])",
                'library alone': "(DM.Routines.current().cams = [], DM.App.setMode('library'))",
            }
            seen = {}
            for k, go in goes.items():
                page.evaluate(f'() => {{ {go}; }}')
                page.wait_for_timeout(2200)
                for turn in ((896, 414), (414, 896)):
                    page.set_viewport_size({'width': turn[0], 'height': turn[1]})
                    page.wait_for_timeout(2200)
                    seen[f"{k} {'wide' if turn[0] > turn[1] else 'tall'}"] = page.evaluate(free)
                    page.screenshot(path=os.path.join(OUT, f"{name}-{k.replace(' ', '-')}-{'wide' if turn[0] > turn[1] else 'tall'}.png"))
            print(f'{name}: free above and below ->', seen)
            if any(abs(a - 0.19) > 0.012 or abs(b - 0.13) > 0.012 for a, b in seen.values()):
                problems.append(f'{name}: the dancer is not the same everywhere: {seen}')
        if action == 'routine-path':
            # Where the moves of a routine go, changed on the floor: an end dragged, kept there when the one before is moved, a dot
            # tapped onto the line, put back, the block's page, and all of it there after a reload.
            page.wait_for_timeout(1000)
            page.evaluate('''() => { const r = DM.Routines.create('Path', 'builtin.seize-the-day');
                r.blocks = [0, 8, 16].map((beat, i) => ({ moveId: i === 1 ? 'test.step-touch' : 'test.robot', beat, beats: 8, mirror: false }));
                if (!DM.Moves.get('test.step-touch')) r.blocks[1].moveId = 'test.robot';
                DM.Routines.save(); DM.Routines.setCurrent(r.id); DM.App.emit('project'); DM.Deck.open('routines'); }''')
            page.wait_for_timeout(1500)
            page.evaluate("DM.RoutineEditor.setEditing(true)")
            page.evaluate("DM.App.camera.pitch = 1.2")
            page.wait_for_timeout(700)
            here = "(i) => { const t = DM.PathTool.things().filter((x) => x.kind === 'point'); return DM.PathTool.onScreen(t[i < 0 ? t.length + i : i].at); }"
            blocks = "DM.Routines.current().blocks.map((b) => (b.path && b.path.points || []).map((p) => p.k))"
            def pull(i, dx, dy):
                x, y = page.evaluate(here, i)
                page.mouse.click(x, y) # chosen first: only then can it be dragged
                page.wait_for_timeout(200)
                x, y = page.evaluate(here, i)
                page.mouse.move(x, y)
                page.mouse.down()
                page.mouse.move(x + dx, y + dy, steps=6)
                page.mouse.up()
                page.wait_for_timeout(350)
            pull(-1, 110, 10)
            path = [page.evaluate(blocks), page.evaluate("Math.abs(DM.App.state.beat - 7.999) < 0.01")]
            page.screenshot(path=os.path.join(OUT, f'{name}-end.png'))
            page.click('#dot-done')
            # The next one, from there to somewhere else.
            page.evaluate("DM.Music.seek(DM.Beat ? 0.491 + 10 * 0.5 : 5), (DM.App.state.beat = 10)")
            page.wait_for_timeout(500)
            path.append(page.evaluate("DM.RoutinePath.state().block === DM.Routines.current().blocks[1]"))
            pull(-1, -40, -70)
            spot = "DM.Routines.current().blocks[1].path.points.at(-1).at"
            there = page.evaluate(spot)
            pull(0, 20, 20)
            path += [page.evaluate(blocks), page.evaluate(spot) == there]
            page.screenshot(path=os.path.join(OUT, f'{name}-next.png'))
            pull(2, -50, 0)
            path.append(page.evaluate(blocks)[1])
            page.click('#dot-back')
            path.append(page.evaluate(blocks)[1])
            page.evaluate("DM.RoutineEditor.openBlock(DM.Routines.current().blocks[1])")
            page.wait_for_timeout(500)
            page.locator('.switch, .toggle', has_text='Turn with the path').first.scroll_into_view_if_needed()
            page.wait_for_timeout(200)
            page.screenshot(path=os.path.join(OUT, f'{name}-page.png'))
            page.get_by_text('Turn with the path').click()
            page.wait_for_timeout(300)
            path.append(page.evaluate("DM.Routines.current().blocks[1].path.along"))
            # Turning and speed: a point on the track, and the arrow on the floor.
            def tracked(tabs, word, dy):
                page.locator(f'{tabs} button', has_text=word).click()
                strip = page.locator('.curve-track canvas')
                strip.evaluate("(e) => e.scrollIntoView({ block: 'center' })") # clear of the playing bar at the foot
                page.wait_for_timeout(300)
                t = strip.bounding_box()
                x, y = t['x'] + t['width'] / 2, t['y'] + 30 + (t['height'] - 30) / 2
                page.mouse.click(x, y) # it wakes up, and nothing changes
                page.mouse.move(x, y)
                page.mouse.down()
                page.mouse.move(x, y + dy, steps=6)
                page.mouse.up()
                page.wait_for_timeout(300)
                page.screenshot(path=os.path.join(OUT, f'{name}-{word.lower()}.png'))
            def arrow(i):
                page.evaluate("(i) => DM.PathTool.choose(i)", i)
                page.wait_for_timeout(300)
                x, y = page.evaluate("DM.PathTool.onScreen(DM.PathTool.things().find((t) => t.kind === 'arrow').at)")
                page.mouse.move(x, y)
                page.mouse.down()
                page.mouse.move(x + 50, y - 20, steps=6)
                page.mouse.up()
                page.wait_for_timeout(300)
                page.screenshot(path=os.path.join(OUT, f'{name}-arrow.png'))
            tracked('#block-tracks', 'Rotation', 20)
            tracked('#block-tracks', 'Speed', -20)
            arrow(1)
            tracks = page.evaluate("(() => { const p = DM.Routines.current().blocks[1].path; return [p.turns.length, p.turns.some((t) => t.v > 0.3), p.speeds.map((t) => Math.sign(t.v))]; })()")
            if tracks != [4, True, [0, 1, 0]]:
                problems.append(f'{name}: the rotation and speed tracks wrong: {tracks}')
            page.click('#sheet-close')
            page.reload()
            page.wait_for_timeout(2000)
            path.append(page.evaluate(blocks))
            path.append(page.evaluate(f"(() => {{ const r = DM.Routines.current(), p = DM.Routines.sample(r, 15.999), a = {spot}; return Math.hypot(p.root[0] - a[0], p.root[2] - a[1]) < 0.12; }})()"))
            page.evaluate("DM.BlockPath.clear(DM.Routines.current().blocks[1])")
            path.append(page.evaluate(blocks)[1])
            print(f'{name}: paths in a routine ->', path)
            if path != [[[1], [], []], True, True, [[1], [1], []], True, [0.5, 1], [1], True, [[1], [1], []], True, []]:
                problems.append(f'{name}: paths in a routine wrong: {path}')
        if action == 'make-move':
            # A mocap clip and one filmed to the song, made into moves: slid, stretched, tapped, tried to the music, kept,
            # put in a routine, there after a reload, and still dancing with the clip deleted.
            page.wait_for_timeout(1000)
            page.evaluate('''async () => {
                const rec = (name, more) => { const r = new DM.Takes.Recorder(DM.App.skel, { source: more.source });
                    for (let i = 0; i <= 300; i++) { const p = DM.Moves.pose(DM.Moves.get('test.robot'), ((i / 30) * more.bpm) / 60);
                        if (more.source === 'bvh') { p.root[0] += 0.9; p.rot.hips = DM.Math.q.mul(DM.Math.q.axisAngle([0, 1, 0], 1.6), p.rot.hips || [0, 0, 0, 1]); }
                        r.add(i / 30, p, []); }
                    return Object.assign(r.toTake(name), more.song ? { song: more.song } : {}); };
                await DM.Takes.save(rec('Mocap', { source: 'bvh', bpm: 100 }));
                await DM.Takes.save(rec('Filmed', { source: 'live', bpm: 120, song: { id: 'builtin.seize-the-day', start: 8.2 } }));
                DM.App.emit('takes');
                DM.Library.open('clips');
            }''')
            page.wait_for_timeout(800)
            page.locator('.take-row', has_text='Mocap').click()
            page.wait_for_timeout(600)
            page.get_by_role('button', name='Make a move').click()
            page.wait_for_function("DM.MoveMaker.state() && DM.Music.looping()", timeout=20000)
            page.wait_for_timeout(800)
            page.screenshot(path=os.path.join(OUT, f'{name}-open.png'))
            # Where it goes is on the floor, and the dancer goes all the way along it.
            goes = [page.evaluate("DM.TravelLines.shown()"), page.evaluate('''() => { const m = DM.MoveMaker.state(), p0 = m.plan(0).root, p1 = m.plan(m.beats).root, step = m.plan.travel ? m.plan.travel.step : [p1[0] - p0[0], p1[2] - p0[2]], r = DM.App.state.routine;
                const at = (b) => DM.Routines.sample(r, m.songBeat + b).root, a = at(0), z = at(m.beats - 1e-4);
                return Math.hypot(z[0] - a[0] - step[0], z[2] - a[2] - step[1]) < 0.01; }''')]
            if goes != [1, True]:
                problems.append(f'{name}: the line of a move being made wrong: {goes}')
            made = [page.evaluate("[DM.MoveMaker.state().bpm, DM.MoveMaker.state().beats, DM.MoveMaker.state().lock, DM.MoveMaker.state().centre]")]
            page.locator('#clip-strip').evaluate("(e) => e.scrollIntoView({ block: 'center' })")
            page.wait_for_timeout(300)
            box = page.locator('#clip-strip').bounding_box()
            y = box['y'] + 50
            at = "DM.MoveMaker.state().start"
            before = page.evaluate(at)
            # Away from the playhead, which would be taken hold of.
            away = lambda: box['x'] + box['width'] * (0.9 if page.evaluate("DM.App.state.beat - DM.MoveMaker.state().songBeat < DM.MoveMaker.state().beats / 2") else 0.35)
            def drag60():
                x = away()
                page.mouse.move(x, y)
                page.mouse.down()
                page.mouse.move(x - 60, y, steps=4)
                page.mouse.up()
            drag60()
            if page.evaluate(at) != before:
                problems.append(f'{name}: the clip slid without being tapped first')
            page.mouse.click(away(), y)
            drag60()
            slid = page.evaluate(at)
            page.mouse.click(box['x'] + box['width'] * 0.7, box['y'] + box['height'] - 10)
            jumped = page.evaluate(at)
            made.append([slid > before + 0.3, jumped > slid + 0.5, page.evaluate("DM.Music.playing()")])
            # Paused, the dancer holds the first frame, while the start moves a frame at a time; one button puts that frame in the
            # middle, facing the front (this clip is danced off to one side, turned to the right).
            page.click('#maker-play')
            # The playhead: taken by its handle it goes with the finger and stays, and the clip doesn't slide; let go while
            # playing, it plays on from there; the clip beside it still slides, and shows its start.
            head = "(() => { const m = DM.MoveMaker.state(); return [+(DM.App.state.beat - m.songBeat).toFixed(2), m.playing, +m.start.toFixed(3)]; })()"
            page.locator('#clip-strip').evaluate("(e) => e.scrollIntoView({ block: 'center' })")
            page.wait_for_timeout(300)
            strip = page.locator('#clip-strip').bounding_box()
            def along(part):
                return strip['x'] + strip['width'] * (0.1 + 0.8 * part)
            def grab(a, b, down):
                page.mouse.move(along(a), strip['y'] + down)
                page.mouse.down()
                page.mouse.move(along(b), strip['y'] + down, steps=6)
                page.mouse.up()
            fits = page.evaluate("(() => { const b = document.querySelector('#maker-play').getBoundingClientRect(), s = document.querySelector('#sheet-body').getBoundingClientRect(); return Math.round(s.bottom - b.bottom); })()")
            print(f'{name}: room under the play button ->', fits)
            first = page.evaluate(head)
            grab(0.2, 0.5, 20)
            second = page.evaluate(head)
            grab(0.5, 0.75, 60) # by its line
            page.wait_for_timeout(200)
            page.screenshot(path=os.path.join(OUT, f'{name}-playhead.png'))
            third = page.evaluate(head)
            page.click('#maker-play')
            page.wait_for_timeout(250)
            fourth = page.evaluate(head)
            page.locator('#clip-strip').evaluate("(e) => e.scrollIntoView({ block: 'center' })")
            grab(0.9, 0.25, 10) # while it plays
            page.wait_for_timeout(250)
            fifth = page.evaluate(head)
            page.click('#maker-play')
            page.wait_for_timeout(200)
            stopped = page.evaluate(head)
            page.locator('#clip-strip').evaluate("(e) => e.scrollIntoView({ block: 'center' })")
            grab(0.8, 0.7, 60)
            sixth = page.evaluate(head)
            beats = page.evaluate("DM.MoveMaker.state().beats")
            print(f'{name}: the playhead ->', first, second, third, fourth, fifth, stopped, sixth)
            if not (abs(second[0] - beats / 2) < 0.15 and abs(third[0] - beats * 0.75) < 0.15 and first[2] == second[2] == third[2] == fifth[2]
                    and not third[1] and fourth[1] and fourth[0] > third[0] and fifth[1] and beats * 0.24 < fifth[0] < beats * 0.6
                    and not stopped[1] and stopped[0] > beats * 0.24 and sixth[0] == 0 and sixth[2] > fifth[2]):
                problems.append(f'{name}: the playhead wrong')
            hold = "(() => { const m = DM.MoveMaker.state(), p = DM.Routines.sample(DM.App.state.routine, DM.App.state.beat), c = DM.Takes.sample(m.take, m.start); return [m.playing, DM.App.state.playing, +Math.hypot(p.root[0], p.root[2]).toFixed(2), +DM.ClipMove.heading(p).toFixed(1), JSON.stringify(p.rot['upperArm.L']) === JSON.stringify(c.rot['upperArm.L'])]; })()"
            page.wait_for_timeout(300)
            held = [page.evaluate(hold)]
            before = page.evaluate(at)
            page.get_by_label('One frame later').scroll_into_view_if_needed()
            page.wait_for_timeout(400)
            page.screenshot(path=os.path.join(OUT, f'{name}-start.png'))
            page.get_by_label('One frame later').click()
            page.get_by_label('One frame later').click()
            stepped = round((page.evaluate(at) - before) * 30)
            page.click('#maker-centre')
            page.wait_for_timeout(700)
            page.screenshot(path=os.path.join(OUT, f'{name}-centred.png'))
            held.append(page.evaluate(hold))
            print(f'{name}: the start frame, and centred ->', held, stepped)
            if held[0][:2] != [False, False] or not 0.7 < held[0][2] < 1.1 or abs(held[0][3] - 1.6) > 0.3 or not held[0][4] or held[1] != [False, False, 0, 0, True] or stepped not in (1, 2):
                problems.append(f'{name}: the start of a move wrong: {held} {stepped}')
            page.click('#maker-play')
            page.wait_for_timeout(300)
            # Two fingers.
            page.evaluate('''() => { const c = document.getElementById('clip-strip'), r = c.getBoundingClientRect();
                const f = (type, id, x) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: r.left + x, clientY: r.top + 50, bubbles: true }));
                f('pointerdown', 9, 300); f('pointerup', 9, 300);
                f('pointerdown', 11, 100); f('pointerdown', 12, 200); f('pointermove', 12, 220); f('pointerup', 12, 220); f('pointerup', 11, 100); }''')
            made.append(page.evaluate("DM.MoveMaker.state().bpm"))
            # The speed: bigger is faster, a little at a time, and never more beats than the clip has. Then on the spot.
            speeds = page.locator('#maker-speeds .chip')
            speeds.filter(has_text='½×').first.click()
            said = [page.locator('#maker-speed').inner_text(), page.evaluate("DM.MoveMaker.state().bpm")]
            page.locator('#maker-speed').scroll_into_view_if_needed()
            page.screenshot(path=os.path.join(OUT, f'{name}-speed.png'))
            page.get_by_role('button', name='A bit faster').click()
            said.append(page.locator('#maker-speed').inner_text())
            speeds.filter(has_text='2×').last.click()
            said += [page.locator('#maker-speed').inner_text(), page.evaluate("DM.MoveMaker.state().bpm")]
            print(f'{name}: speed ->', said)
            if said != ['0.5×', 240, '0.52×', '2×', 60]:
                problems.append(f'{name}: the speed of a move wrong: {said}')
            # Tapping along: on the beats of the clip (100 a minute, from its start).
            pad = page.locator('#sheet-body .tap-pad')
            pad.scroll_into_view_if_needed()
            page.screenshot(path=os.path.join(OUT, f'{name}-tempo.png'))
            pad.click()
            page.wait_for_function("DM.App.state.clip && DM.App.state.playing")
            page.evaluate('''() => { const pad = document.querySelector('#sheet-body .tap-pad');
                for (let i = 1; i < 9; i++) { DM.App.state.time = i * 0.6; for (const t of ['pointerdown', 'pointerup']) pad.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true })); } }''')
            made.append(page.evaluate("(() => { const m = DM.MoveMaker.state(), n = m.start / 0.6; return [m.bpm, m.lock, Math.abs(n - Math.round(n)) < 0.02]; })()"))
            page.locator('#sheet-body').evaluate("(e) => (e.scrollTop = 0)")
            page.locator('#maker-length .chip', has_text='1 bar').click()
            page.click('#maker-play')
            page.wait_for_function("DM.Music.looping()", timeout=20000)
            page.wait_for_timeout(2500)
            made.append(page.evaluate("(() => { const m = DM.MoveMaker.state(), s = DM.App.state; return [m.beats, s.beat >= m.songBeat && s.beat < m.songBeat + 4, m.songBeat]; })()"))
            page.click('#maker-loop') # looped, but going on from where it ends
            page.locator('.switch > span', has_text='Finish where it starts').click()
            page.click('#maker-save')
            page.keyboard.type('My robot')
            page.keyboard.press('Enter')
            page.wait_for_timeout(600)
            page.screenshot(path=os.path.join(OUT, f'{name}-saved.png'))
            page.evaluate("DM.Project.cursor.beat = 16")
            n = page.evaluate("DM.Project.active().blocks.length")
            page.locator('.ask').get_by_role('button', name='Add it to my routine').click()
            page.wait_for_timeout(1200)
            block = "(() => { const b = DM.Project.active().blocks.find((x) => /^move-/.test(x.moveId)); return b && [b.beat, b.beats, DM.Routines.info(b).name]; })()"
            made.append([page.evaluate(block), page.evaluate("DM.Project.active().blocks.length") - n, page.evaluate("[DM.Deck.isOpen('routines'), DM.Moves.get('move-draft'), DM.Music.looping()]")])
            page.screenshot(path=os.path.join(OUT, f'{name}-routine.png'))
            # The one filmed to the song: its tempo and beats are known, and it's tried where it was danced.
            page.evaluate("DM.Library.open('clips')")
            page.wait_for_timeout(600)
            page.locator('.take-row', has_text='Filmed').click()
            page.wait_for_timeout(600)
            page.get_by_role('button', name='Make a move').click()
            page.wait_for_function("DM.MoveMaker.state()", timeout=20000)
            page.wait_for_timeout(500)
            made.append(page.evaluate("(() => { const m = DM.MoveMaker.state(); return [m.bpm, m.lock, m.songBeat, +(8.2 + m.start - 0.491 - m.songBeat / 2).toFixed(3)]; })()"))
            page.click('#sheet-close')
            page.wait_for_timeout(300)
            made.append(page.evaluate("[DM.MoveMaker.state(), DM.App.state.routine, DM.Music.playing()].concat(DM.TravelLines.shown() ? ['a line left'] : [])"))
            # Edited: opened from the Library as it was left; saved as a new one, or changed (also in the routine it's in).
            page.reload()
            page.wait_for_timeout(1500)
            was = page.evaluate("DM.MyMoves.from(DM.MyMoves.list().find((x) => x.name === 'My robot').id)")
            edit = '''(() => { const m = DM.MoveMaker.state(); return Object.fromEntries(['start', 'bpm', 'beats', 'repeats', 'centre', 'lock', 'grid', 'songBeat'].map((k) => [k, m[k]])); })()'''
            def open_edit():
                page.evaluate("DM.Library.open('moves')")
                page.wait_for_timeout(500)
                page.locator('.tile', has_text='My robot').click()
                page.wait_for_timeout(300)
                page.screenshot(path=os.path.join(OUT, f'{name}-menu.png'))
                page.locator('.lights-top').get_by_role('button', name='Edit').click()
                page.wait_for_function("DM.MoveMaker.state()", timeout=20000)
                page.wait_for_timeout(700)
            open_edit()
            now = page.evaluate(edit)
            same = all(abs(now[k] - was[k]) < 1e-6 if isinstance(now[k], float) else now[k] == was[k] for k in now)
            page.screenshot(path=os.path.join(OUT, f'{name}-edit.png'))
            pose1 = "(() => { const r = DM.Project.active(), b = r.blocks.find((x) => /^move-/.test(x.moveId)); return JSON.stringify(DM.Routines.sample(r, b.beat + 1)); })()"
            first = page.evaluate(pose1)
            page.click('#maker-centre')
            page.get_by_role('button', name='Save', exact=True).click()
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, f'{name}-edit-save.png'))
            page.locator('.ask').get_by_role('button', name='Save as a new move').click()
            page.keyboard.type('Another')
            page.keyboard.press('Enter')
            page.wait_for_timeout(500)
            page.mouse.click(5, 5)
            page.click('#sheet-close')
            page.wait_for_timeout(300)
            edited = [same, was['centre'], page.evaluate("DM.MyMoves.list().map((x) => [x.name, DM.MyMoves.from(x.id).centre])"), page.evaluate(pose1) == first]
            open_edit()
            page.click('#maker-centre')
            page.get_by_role('button', name='Save', exact=True).click()
            page.locator('.ask').get_by_role('button', name='Change').click()
            page.wait_for_timeout(700)
            page.screenshot(path=os.path.join(OUT, f'{name}-edited.png'))
            edited += [page.evaluate("DM.MyMoves.list().map((x) => [x.name, DM.MyMoves.from(x.id).centre])"), page.evaluate(pose1) != first, page.evaluate(block), page.evaluate("DM.MoveMaker.state()"), page.evaluate("DM.MovePicker.playing() === DM.MyMoves.list()[1].id"),
                       page.evaluate("async () => (await DM.Publish.changes()).filter((c) => c.kind === 'move').length"), page.evaluate("'from' in DM.MyMoves.json(DM.MyMoves.list()[1].id)")]
            print(f'{name}: a move edited ->', edited)
            if edited != [True, True, [['Another', False], ['My robot', True]], True, [['Another', False], ['My robot', False]], True, [16, 8, 'My robot'], None, True, 2, False]:
                problems.append(f'{name}: editing a move wrong: {edited}')
            page.evaluate("DM.MyMoves.remove(DM.MyMoves.list()[0].id)")
            # Its path: the end dragged across the floor, saved with it, danced in the routine, and back to as filmed.
            open_edit()
            page.click('#maker-play')
            page.wait_for_timeout(300)
            spot = "(i) => DM.PathTool.onScreen(DM.PathTool.things().find((t) => t.id === i).at)"
            view = "JSON.stringify([DM.App.camera.yaw, DM.App.camera.pitch, DM.App.camera.dist])"
            page.evaluate("DM.App.camera.pitch = 1.2") # looking down, as when placing dots
            page.wait_for_timeout(600)
            before = page.evaluate(view)
            x, y = page.evaluate(spot, 4)
            untouched = page.evaluate("JSON.stringify(DM.MoveMaker.state().path)")
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x + 30, y, steps=4) # not chosen: this only turns the view
            page.mouse.up()
            if page.evaluate("JSON.stringify(DM.MoveMaker.state().path)") != untouched:
                problems.append(f'{name}: a dot that was not chosen was dragged')
            page.wait_for_timeout(300)
            page.mouse.click(*page.evaluate(spot, 4))
            page.wait_for_timeout(200)
            before = page.evaluate(view)
            x, y = page.evaluate(spot, 4)
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x + 120, y + 10, steps=6)
            page.mouse.up()
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, f'{name}-path.png'))
            path = [page.evaluate("DM.PathTool.chosen()"), page.evaluate(view) == before, page.evaluate("DM.MoveMaker.state().playing"),
                    page.evaluate("(() => { const p = DM.MoveMaker.state().path.points; return p[4].d[0] > 0.1 && Math.abs(p[2].d[0] - p[4].d[0] / 2) < 1e-6; })()")]
            # A dot taken away, and a tap on the line there gives another.
            x, y = page.evaluate(spot, 2)
            page.mouse.click(x, y)
            page.get_by_role('button', name='Remove this dot').click()
            path.append(page.evaluate("DM.MoveMaker.state().path.points.length"))
            page.mouse.click(*page.evaluate(spot, 3)) # with another chosen
            page.wait_for_timeout(200)
            page.mouse.click(x, y)
            path.append(page.evaluate("[DM.MoveMaker.state().path.points.length, DM.PathTool.chosen()]"))
            page.get_by_role('button', name='Save', exact=True).click()
            page.locator('.ask').get_by_role('button', name='Change').click()
            page.wait_for_timeout(500)
            there = "(() => { const m = DM.MyMoves.list()[0]; const t = DM.Moves.get(m.id).travel; return [!!DM.MyMoves.record(m.id).path, Math.hypot(...t.step) > 0.1, !!DM.MyMoves.json(m.id).path]; })()"
            path.append(page.evaluate(there))
            open_edit()
            path.append(page.evaluate("DM.MoveMaker.state().path.points.at(-1).d[0] > 0.1"))
            # Turning and speed: a point on the track, and the arrow on the floor.
            def tracked(tabs, word, dy):
                page.locator(f'{tabs} button', has_text=word).click()
                strip = page.locator('.curve-track canvas')
                strip.scroll_into_view_if_needed()
                page.wait_for_timeout(300)
                t = strip.bounding_box()
                x, y = t['x'] + t['width'] / 2, t['y'] + 30 + (t['height'] - 30) / 2
                page.mouse.click(x, y) # it wakes up, and nothing changes
                page.mouse.move(x, y)
                page.mouse.down()
                page.mouse.move(x, y + dy, steps=6)
                page.mouse.up()
                page.wait_for_timeout(300)
                page.screenshot(path=os.path.join(OUT, f'{name}-{word.lower()}.png'))
            def arrow(i):
                page.evaluate("(i) => DM.PathTool.choose(i)", i)
                page.wait_for_timeout(300)
                x, y = page.evaluate("DM.PathTool.onScreen(DM.PathTool.things().find((t) => t.kind === 'arrow').at)")
                page.mouse.move(x, y)
                page.mouse.down()
                page.mouse.move(x + 50, y - 20, steps=6)
                page.mouse.up()
                page.wait_for_timeout(300)
                page.screenshot(path=os.path.join(OUT, f'{name}-arrow.png'))
            tracked('#maker-tracks', 'Rotation', -20)
            tracked('#maker-tracks', 'Speed', 20)
            page.click('#maker-play') if page.evaluate("DM.MoveMaker.state().playing") else None
            arrow(1)
            tracks = page.evaluate("(() => { const p = DM.MoveMaker.state().path; return [p.turns.length, p.turns.some((t) => t.v < -0.3), p.speeds.map((t) => Math.sign(t.v))]; })()")
            page.locator('#maker-tracks button', has_text='Clip').click()
            if tracks != [4, True, [0, -1, 0]]:
                problems.append(f'{name}: the rotation and speed tracks wrong: {tracks}')
            page.get_by_role('button', name='Back to as filmed').click()
            page.get_by_role('button', name='Save', exact=True).click()
            page.locator('.ask').get_by_role('button', name='Change').click()
            page.wait_for_timeout(500)
            path.append(page.evaluate(there))
            print(f'{name}: its path ->', path)
            if path != [4, True, False, True, 4, [5, 2], [True, True, True], True, [False, False, False]]:
                problems.append(f'{name}: changing a path wrong: {path}')
            # One from before 0.60.0, not joined to a clip and not knowing how far it travels, finds both in the clips here.
            page.evaluate('''async () => { const id = DM.MyMoves.list()[0].id, m = DM.MyMoves.record(id); delete m.step; delete m.turn; m.from = null;
                await DM.DB.tx(['moves'], 'readwrite', (t) => void t.objectStore('moves').put(m)); }''')
            page.reload()
            learnt = page.evaluate("async () => { await DM.MyMoves.learnt; const m = DM.MyMoves.record(DM.MyMoves.list()[0].id); return [Array.isArray(m.step), !!m.from, !!DM.Moves.get(m.id).travel]; }")
            print(f'{name}: an older move finds its clip ->', learnt)
            if learnt != [True, True, True]:
                problems.append(f'{name}: an older move did not find its clip: {learnt}')
            # The clip goes, the move stays; also after a reload.
            page.evaluate("async () => { for (const t of await DM.Takes.list()) await DM.Clips.remove(t.id); }")
            page.reload()
            page.wait_for_timeout(1500)
            page.evaluate("DM.Library.open('moves')")
            page.wait_for_timeout(600)
            page.locator('.tile', has_text='My robot').click()
            page.wait_for_timeout(500)
            page.screenshot(path=os.path.join(OUT, f'{name}-library.png'))
            pose = "async () => { const r = DM.Project.active(), b = r.blocks.find((x) => /^move-/.test(x.moveId)); return JSON.stringify(DM.Routines.sample(r, b.beat + 1).rot) !== JSON.stringify(DM.Routines.sample(r, b.beat + 1.7).rot); }"
            made.append([page.evaluate(block), page.evaluate(pose), page.evaluate("async () => (await DM.Publish.changes()).filter((c) => c.kind === 'move').map((c) => c.name)"), page.evaluate("async () => (await DM.Backup.now()).moves")])
            # Deleted: out of the routine too.
            page.locator('.lights-top').get_by_role('button', name='My robot').click()
            page.wait_for_timeout(300)
            # Edited from what's in it, as its clip is gone: it begins somewhere else in it, in the middle of the stage.
            page.locator('.ask').get_by_role('button', name='Edit').click()
            page.wait_for_function("DM.MoveMaker.state() && DM.Music.looping()", timeout=20000)
            page.wait_for_timeout(500)
            alone = [page.evaluate("(() => { const m = DM.MoveMaker.state(); return [!!m.record, m.beats, m.repeats, m.start < 0.001, DM.App.state.playing]; })()"), page.locator('#maker-speed').inner_text(), page.locator('.tap-pad').count()]
            page.click('#maker-play')
            page.get_by_role('button', name='Go to the start').click() # the playhead out of the way
            page.locator('#clip-strip').evaluate("(e) => e.scrollIntoView({ block: 'center' })")
            page.wait_for_timeout(300)
            box = page.locator('#clip-strip').bounding_box()
            page.mouse.click(box['x'] + 200, box['y'] + 50)
            page.mouse.move(box['x'] + 200, box['y'] + 50)
            page.mouse.down()
            page.mouse.move(box['x'] + 140, box['y'] + 50, steps=4)
            page.mouse.up()
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, f'{name}-alone.png'))
            page.click('#maker-centre')
            alone.append(page.evaluate(at) > 0.2)
            page.get_by_role('button', name='Save', exact=True).click()
            page.locator('.ask').get_by_role('button', name='Change').click()
            page.wait_for_timeout(700)
            alone.append(page.evaluate("(() => { const x = DM.MyMoves.list()[0], p = DM.Moves.pose(DM.Moves.get(x.id), 0); return [x.beats, DM.MyMoves.from(x.id), Math.hypot(p.root[0], p.root[2]) < 0.01, Math.abs(DM.ClipMove.heading(p)) < 0.02]; })()"))
            print(f'{name}: edited without its clip ->', alone)
            if alone != [[True, 4, True, True, True], '1×', 0, True, [4, None, True, True]]:
                problems.append(f'{name}: editing a move without its clip wrong: {alone}')
            page.locator('.lights-top').get_by_role('button', name='My robot').click()
            page.locator('.ask').get_by_role('button', name='Delete').click()
            page.locator('.ask').get_by_role('button', name='Delete').click()
            page.wait_for_timeout(500)
            made.append([page.evaluate(block), page.locator('.tile', has_text='My robot').count()])
            print(f'{name}: a clip made into a move ->', made)
            guess = made[0][0]
            if not (min(abs(guess - k) for k in (50, 100, 200)) < 4) or made[0][1:] != [8, False, False] or made[1] != [True, True, True] or abs(made[2] - guess * 1.2) > 0.3 \
                    or abs(made[3][0] - 100) > 0.3 or made[3][1:] != [True, True] or made[4] != [4, True, 32] or made[5] != [[16, 8, 'My robot'], 1, [True, None, False]] \
                    or made[6] != [120, True, 16, 0] or made[7] != [None, None, False] or made[8] != [[16, 8, 'My robot'], True, ['My robot'], 1] or made[9] != [None, 0]:
                problems.append(f'{name}: making a move wrong: {made}')
        if action == 'capture-alone':
            # From the Routines page, with no routine open: no bars to record to; filmed to a song of its own from the start,
            # until the song ends; the clip belongs to no routine and can start one (camera pretended).
            page.wait_for_timeout(800)
            page.get_by_role('button', name='Capture', exact=True).click()
            page.wait_for_timeout(600)
            page.screenshot(path=os.path.join(OUT, f'{name}-off.png'))
            page.get_by_role('button', name='Music').click()
            page.wait_for_timeout(500)
            page.locator('#sheet-body').get_by_role('button', name='Seize The Day').click()
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, f'{name}-settings.png'))
            page.click('#sheet-close')
            page.wait_for_timeout(500)
            page.get_by_label('Camera settings').click()
            page.wait_for_timeout(400)
            sheet = page.locator('#sheet-body').inner_text()
            page.click('#sheet-close')
            page.wait_for_timeout(500)
            st = [page.evaluate("[DM.App.state.mode, DM.App.alone(), getComputedStyle(document.querySelector('.deck-nav')).display]"), page.locator('.capture-music .row-meta').all_text_contents(), 'Clip length' in sheet]
            page.evaluate("DM.CaptureEditor.pretend()")
            st.append(page.locator('#record-mode, .range-row').count())
            page.click('#record')
            feed = "() => { DM.App.state.covered = true; window.__feed = setInterval(() => { const t = performance.now() / 1000; DM.CaptureEditor.frame({ t, pose: DM.TestPoses.testDance(t * 2), world: [], image: null }); }, 33); }"
            page.evaluate(feed)
            page.wait_for_timeout(500)
            page.screenshot(path=os.path.join(OUT, f'{name}-counting.png'))
            page.wait_for_function("DM.CaptureEditor.state().recording && DM.Music.playing()", timeout=20000)
            page.wait_for_timeout(1500)
            page.evaluate("DM.Music.seek(99.8)")
            page.wait_for_function("!DM.CaptureEditor.state().recording && document.querySelector('.clip-done:not([hidden])')", timeout=20000)
            page.evaluate("clearInterval(window.__feed); DM.App.state.covered = false")
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, f'{name}-done.png'))
            st.append(page.evaluate("async () => { const l = await DM.Takes.list(); const t = await DM.Takes.get(l[0].id); return [l.length, t.projectId || null, t.song.id, t.song.start < 0.6, !!t.clip]; }"))
            st.append([b.strip() for b in page.locator('.clip-actions button').all_text_contents()])
            page.locator('.clip-actions').get_by_role('button', name='Watch').click()
            page.wait_for_timeout(700)
            st.append([page.evaluate("[DM.App.state.mode, DM.Sheet.isOpen('take'), DM.App.state.playing]"), page.get_by_role('button', name='Make a routine with it').count()])
            page.click('#sheet-close')
            page.wait_for_timeout(400)
            page.locator('.clip-actions').get_by_role('button', name='Make a routine').click()
            page.wait_for_timeout(1200)
            st.append(page.evaluate("[DM.App.state.mode, DM.Project.active().songId, DM.Project.active().blocks.length]"))
            print(f'{name}: Capture on its own ->', st)
            if st != [['capture', True, 'none'], ['Seize The Day'], False, 0, [1, None, 'builtin.seize-the-day', True, False], ['Watch', 'Make a move', 'Make a routine', 'Retake', 'Delete', 'Keep'], [['capture', True, True], 1], ['make', 'builtin.seize-the-day', 1]]:
                problems.append(f'{name}: Capture on its own wrong: {st}')
            # Getting ready: walking back, then standing still; only then does it begin, in the middle. Record waits the same way.
            page.evaluate("DM.Editors.open('capture'); DM.CaptureEditor.stopCamera(); DM.CaptureEditor.pretend(true)")
            ready = page.evaluate('''() => {
                const big = () => document.getElementById('countdown').hidden ? '' : document.getElementById('countdown').textContent;
                let t = performance.now() / 1000;
                const frame = (x, feet, move = 0) => { t += 1 / 30; const image = Array.from({ length: 33 }, (_, i) => ({ x: x + (i % 2 ? 0.05 : -0.05), y: i > 26 ? (feet ? 0.9 : 1.2) : i > 22 ? 0.6 : 0.3, visibility: 1 }));
                    const pose = DM.TestPoses.stand(); pose.root = [0.8, 0, 0.5]; DM.CaptureEditor.frame({ t, pose, world: [], image }); };
                const out = [];
                DM.CaptureEditor.frame(null); out.push(big());
                for (let i = 0; i < 30; i++) frame(0.5, false); out.push(big());
                for (let i = 0; i < 60; i++) frame(0.3 + i * 0.005, true); out.push(big(), DM.App.state.livePose.root.slice());
                for (let i = 0; i < 50; i++) frame(0.6, true); out.push(big(), DM.CaptureEditor.state().getting);
                return out; }''')
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, f'{name}-in-place.png'))
            print(f'{name}: getting ready ->', ready)
            if [ready[0], ready[1], ready[2], ready[4], ready[5]] != ['Step into view', 'Step back', 'Stand still', 'Ready', False] or ready[3][0] or ready[3][2]:
                problems.append(f'{name}: getting ready wrong: {ready}')
            page.evaluate("DM.CaptureEditor.stopCamera()")
        if action == 'clip-record':
            # Clip mode with the loop on bar 2: counts in on the music, records just that bar,
            # stops by itself and puts the take into the routine at bar 2 (camera pretended).
            page.wait_for_timeout(800)
            page.evaluate('''() => {
                DM.Project.cursor.beat = 4;
                DM.Project.cursor.loop = { on: true, from: 4, to: 8 };
                DM.Editors.open('capture');
                DM.CaptureEditor.pretend();
            }''')
            page.wait_for_timeout(400)
            page.click('#record-mode button[data-v="clip"]')
            page.wait_for_timeout(200)
            label = page.locator('.range-text').inner_text()
            page.screenshot(path=os.path.join(OUT, f'{name}-ready.png'))
            page.click('#record')
            page.evaluate('''() => { DM.App.state.covered = true; window.__feed = setInterval(() => { const t = performance.now() / 1000; DM.CaptureEditor.frame({ t, pose: DM.TestPoses.testDance(t * 2), world: [], image: null }); }, 33); }''')
            page.wait_for_timeout(700)
            counting = page.evaluate("DM.CaptureEditor.state()")
            page.screenshot(path=os.path.join(OUT, f'{name}-counting.png'))
            page.wait_for_function("!DM.CaptureEditor.state().recording && !DM.CaptureEditor.state().counting && document.querySelector('.clip-done:not([hidden])')", timeout=20000)
            page.evaluate("clearInterval(window.__feed); DM.App.state.covered = false")
            page.screenshot(path=os.path.join(OUT, f'{name}-done.png'))
            res = page.evaluate('''async () => {
                const takes = await DM.Takes.list();
                const t = await DM.Takes.get(takes.find((x) => x.clip).id);
                const b = DM.Project.active().blocks.find((x) => String(x.moveId).startsWith('take:'));
                return { clip: t && t.clip, dur: t && t.duration, song: t && t.song && +t.song.start.toFixed(2), music: DM.Music.time(), block: b && [b.beat, b.beats, +b.takeFrom.toFixed(2)] };
            }''')
            print(f'{name}: label, counting, take, block ->', label, counting['counting'], res)
            if label != 'Clip: bar 2' or not counting['counting'] or res['clip'] != {'from': 4, 'to': 8} or not res['song'] \
                    or not res['block'] or res['block'][:2] != [4, 4] or abs(res['block'][2]) > 0.2 or not (1.5 < res['dur'] < 2.6):
                problems.append(f'{name}: clip recording wrong: {label} {counting} {res}')
            # Retake: the new clip takes the old one's place, in the Library and in the routine.
            old = page.evaluate("DM.Takes.list().then((l) => l.map((t) => t.id))")
            page.get_by_role('button', name='Retake').click()
            page.wait_for_timeout(300)
            page.click('#record')
            page.evaluate('''() => { DM.App.state.covered = true; window.__feed = setInterval(() => { const t = performance.now() / 1000; DM.CaptureEditor.frame({ t, pose: DM.TestPoses.testDance(t * 2), world: [], image: null }); }, 33); }''')
            page.wait_for_timeout(700)
            page.wait_for_function("!DM.CaptureEditor.state().recording && !DM.CaptureEditor.state().counting && document.querySelector('.clip-done:not([hidden])')", timeout=20000)
            page.evaluate("clearInterval(window.__feed); DM.App.state.covered = false")
            page.wait_for_timeout(500)
            again = page.evaluate('''async () => { const l = await DM.Takes.list(); const b = DM.Project.active().blocks.filter((x) => String(x.moveId).startsWith('take:'));
                return [l.length, l[0].id, b.length, b[0].moveId === 'take:' + l[0].id, (b[0].alts || []).length]; }''')
            # Off camera, the clip is still there with its buttons; the Library lists it; a second use goes at the end.
            page.evaluate("DM.CaptureEditor.stopCamera()")
            page.wait_for_timeout(500)
            buttons = page.locator('.clip-actions .btn').all_inner_texts()
            page.screenshot(path=os.path.join(OUT, f'{name}-kept.png'))
            page.get_by_role('button', name='Keep').click()
            page.locator('.deck-tab[data-screen="library"]').click()
            page.wait_for_timeout(600)
            page.screenshot(path=os.path.join(OUT, f'{name}-library.png'))
            listed = page.locator('.take-row').count()
            page.evaluate('''async () => {
                const rec = new DM.Takes.Recorder(DM.App.skel);
                for (let i = 0; i <= 90; i++) rec.add(i / 30, DM.TestPoses.testDance(i / 15), []);
                await DM.Takes.save(rec.toTake('No music')); DM.App.emit('takes');
            }''')
            page.wait_for_timeout(500)
            end = page.evaluate("DM.Routines.length(DM.Project.active())")
            page.locator('.take-row', has_text='No music').click()
            page.wait_for_timeout(500)
            page.get_by_role('button', name='Add to my routine').click()
            page.wait_for_timeout(600)
            added = page.evaluate('''() => { const b = DM.Project.active().blocks; const x = b[b.length - 1]; return [DM.Deck.isOpen('routines'), x.beat, String(x.moveId).startsWith('take:')]; }''')
            # Deleting a clip takes it out of the dance.
            left = page.evaluate('''async () => { const n = DM.Project.active().blocks.length; const t = (await DM.Takes.list()).find((x) => x.name === 'No music'); await DM.Clips.remove(t.id); return n - DM.Project.active().blocks.length; }''')
            print(f'{name}: retake (takes, blocks, in place, spares) ->', [again[0]] + again[2:], buttons, 'listed', listed, 'added', added, 'after', end, 'taken out', left)
            if again[0] != 1 or again[1] == old[0] or again[2:] != [1, True, 0] or buttons != ['Watch', 'Make a move', 'Retake', 'Delete', 'Keep'] or listed != 1 or not added[0] or added[1] < end or not added[2] or left != 1:
                problems.append(f'{name}: retake or library wrong: {again} {buttons} {listed} {added} {left}')
        if action == 'pairing':
            # Two phones: the director shows a QR (read back from its canvas), the camera page opens its link,
            # shows an answer QR (read back too), the director takes it; the link opens; messages go both ways.
            page.evaluate("DM.Link.iceServers = []; DM.Link.gatherMs = 1200; DM.Editors.open('capture'); DM.Pair.open()")
            page.wait_for_timeout(400)
            page.get_by_text('Use another phone as a camera').click()
            page.wait_for_selector('.pair-qr canvas', timeout=8000)
            page.screenshot(path=os.path.join(OUT, f'{name}-director.png'))
            link = page.evaluate("(DM.QRScan.fromCanvas(document.querySelector('.pair-qr canvas')) || {}).text")
            cam = ctx.new_page()
            cam.on('pageerror', lambda e, n=name: problems.append(f'{n} (camera): page error {e}'))
            cam.on('console', lambda m, n=name: m.type == 'error' and not expected(m.text + str(m.location)) and problems.append(f'{n} (camera): console {m.text}'))
            cam.add_init_script("window.addEventListener('DOMContentLoaded', () => { if (window.DM && DM.Link) { DM.Link.iceServers = []; DM.Link.gatherMs = 1200; } })")
            cam.goto(link or (base + path))
            cam.wait_for_selector('.pair-qr canvas', timeout=10000)
            cam.screenshot(path=os.path.join(OUT, f'{name}-camera.png'))
            answer = cam.evaluate("(DM.QRScan.fromCanvas(document.querySelector('.pair-qr canvas')) || {}).text")
            cleaned = cam.evaluate("location.search.includes('pair=')")
            page.fill('.pair-paste-input', answer or '')
            page.get_by_role('button', name='Link', exact=True).click()
            page.wait_for_function("DM.Link.state() === 'open' && DM.Link.rtt() !== null", timeout=15000)
            cam.wait_for_function("DM.Link.state() === 'open'", timeout=5000)
            for pg in (page, cam):
                pg.evaluate("window.__got = []; DM.Link.on((e) => e.type === 'message' && window.__got.push(e.data))")
            cam.evaluate("DM.Link.send({ t: 'hi', from: 'camera' })")
            page.evaluate("DM.Link.send({ t: 'hi', from: 'director' })")
            page.wait_for_timeout(500)
            got = [page.evaluate("JSON.stringify(window.__got)"), cam.evaluate("JSON.stringify(window.__got)")]
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, f'{name}-linked.png'))
            roles = [page.evaluate("DM.Link.role()"), cam.evaluate("DM.Link.role()")]
            print(f'{name}: offer link read, answer read, URL cleaned, roles, messages ->', bool(link and 'pair=' in link), bool(answer), not cleaned, roles, got)
            if not (link and 'pair=' in link and answer and not cleaned and roles == ['director', 'camera']
                    and '"from":"camera"' in got[0] and '"from":"director"' in got[1]):
                problems.append(f'{name}: pairing wrong: {link} {answer} {roles} {got}')
            cam.close()
        if action == 'duo':
            # Two phones recording: link directly, sync clocks, the camera page records with sound, stops, and its
            # video comes over (some chunks dropped on purpose, so the receiver must ask again) and is saved.
            cam = ctx.new_page()
            cam.on('pageerror', lambda e, n=name: problems.append(f'{n} (camera): page error {e}'))
            cam.on('console', lambda m, n=name: m.type == 'error' and not expected(m.text + str(m.location)) and problems.append(f'{n} (camera): console {m.text}'))
            cam.goto(base + path)
            cam.wait_for_timeout(1200)
            for pg in (page, cam):
                pg.evaluate("DM.Link.iceServers = []; DM.Link.gatherMs = 1200")
            offer = page.evaluate("DM.Link.host()")
            answer = cam.evaluate("(code) => DM.Link.join(code)", offer)
            page.evaluate("(code) => DM.Link.accept(code)", answer)
            page.wait_for_function("DM.Link.state() === 'open'", timeout=15000)
            cam.wait_for_function("DM.Duo.cameraState() === 'ready'", timeout=8000)
            cam.evaluate("DM.Pair.open()")
            page.evaluate("DM.LinkFiles.dropEvery = 7")
            offset = page.evaluate("DM.Duo.sync()")
            origins = page.evaluate("performance.timeOrigin") - cam.evaluate("performance.timeOrigin")
            page.evaluate("DM.Duo.start({ pairId: 'pair-test', name: 'Duo take' })")
            cam.wait_for_function("DM.Duo.cameraState() === 'recording'", timeout=5000)
            page.wait_for_timeout(2500)
            cam.screenshot(path=os.path.join(OUT, f'{name}-camera.png'))
            page.evaluate("DM.Duo.stop('pair-test')")
            try:
                page.wait_for_function("DM.Takes.listVideos().then(v => window.__v = v.find(x => x.pair && x.pair.id === 'pair-test' && x.pair.clock)) && window.__v", timeout=30000, polling=300)
            except Exception:
                print('duo debug', page.evaluate("JSON.stringify([DM.LinkFiles.pending(), DM.Duo.status(), DM.Link.state()])"), cam.evaluate("JSON.stringify([DM.LinkFiles.outgoing(), DM.Duo.status(), DM.Duo.cameraState()])"))
                raise
            got = page.evaluate("window.__v && { size: window.__v.size, view: window.__v.pair.view, start: window.__v.pair.start, name: window.__v.name }")
            local = cam.evaluate("DM.Takes.listVideos().then(v => (v.find(x => x.pair && x.pair.id === 'pair-test' && !x.pair.clock) || {}).size)")  # same origin: both pages share one database
            cam.wait_for_function("DM.Duo.cameraState() === 'ready'", timeout=8000)
            audio = cam.evaluate('''async () => {
                const v = (await DM.Takes.listVideos()).find((x) => x.pair && x.pair.id === 'pair-test' && x.pair.clock);
                const full = await DM.Takes.getVideo(v.id);
                const el = document.createElement('video'); el.muted = true; el.src = URL.createObjectURL(full.blob);
                await new Promise((ok) => { el.onloadedmetadata = ok; el.onerror = ok; });
                return full.blob.type;
            }''')
            print(f'{name}: clock offset vs page origins, video arrived, same size as sent, type ->', round(offset + origins * 0 , 1), round(origins, 1), got, local, audio)
            if not got or got['size'] != local or got['view'] != 2 or got['start'] is None or abs(offset - origins) > 30 or 'video' not in str(audio):
                problems.append(f'{name}: two-phone recording wrong: offset {offset} vs {origins}, {got}, {local}, {audio}')
            cam.close()
        if action == 'lineup':
            # Two recordings of the same music, the second started later: saved as a two-phone pair with a clock guess
            # 0.3 s out, the line-up by sound must find the real gap (taken from the recorders' start events).
            res = page.evaluate('''async () => {
                const song = await DM.Songs.get('builtin.seize-the-day');
                const ac = new AudioContext();
                const data = await (await fetch(DM.Songs.url ? await DM.Songs.url(song) : song.file)).arrayBuffer();
                const buf = await ac.decodeAudioData(data);
                const src = ac.createBufferSource(); src.buffer = buf;
                const dest = ac.createMediaStreamDestination(); src.connect(dest);
                const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 48;
                const g = canvas.getContext('2d'); const paint = setInterval(() => { g.fillStyle = '#' + Math.floor(Math.random() * 4095).toString(16).padStart(3, '0'); g.fillRect(0, 0, 64, 48); }, 33);
                const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
                src.start(0, 10);
                const record = (ms) => new Promise((ok) => {
                    const mr = new MediaRecorder(stream); const chunks = []; let started = 0;
                    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
                    mr.onstart = () => (started = performance.now());
                    mr.onstop = () => ok({ blob: new Blob(chunks, { type: mr.mimeType }), started });
                    mr.start(500); setTimeout(() => mr.stop(), ms);
                });
                const pa = record(7000);
                await new Promise((r) => setTimeout(r, 900));
                const pb = record(5500);
                const [a, b] = await Promise.all([pa, pb]);
                clearInterval(paint); src.stop(); ac.close();
                const real = (b.started - a.started) / 1000;
                await DM.Takes.saveVideo(a.blob, 'Line-up A', { pair: { id: 'pair-sound', view: 1, start: 0 } });
                await DM.Takes.saveVideo(b.blob, 'Line-up B', { pair: { id: 'pair-sound', view: 2, start: (real + 0.3) * 1000, clock: { offset: 0 } } });
                const l = await DM.AudioAlign.pair('pair-sound');
                // A check that doesn't rely on the recorders' start events (they're only roughly right):
                // where each recording sits in the song itself, found the same way against the clean song.
                const A = DM.AudioAlign;
                const songEnv = A.envelope(...(() => { const m = buf.getChannelData(0); return [m, buf.sampleRate]; })());
                const at = async (blob) => { const d = await DM.Songs.decode(blob); return A.lag(songEnv, A.envelope(d.samples, d.rate), { hint: 11, window: 3 }).lag; };
                const inSong = [await at(a.blob), await at(b.blob)];
                return { real, l, inSong };
            }''')
            l = res['l'] or {}
            print(f'{name}: real gap, found, by, score, margin ->', round(res['real'], 3), round(l.get('lag', 0), 3), l.get('by'), round(l.get('score', 0), 2), round(l.get('margin', 0), 2), l.get('why', ''))
            gap = res['inSong'][1] - res['inSong'][0]
            print(f'{name}: the two recordings in the song ->', [round(x, 3) for x in res['inSong']], 'gap', round(gap, 3))
            if l.get('by') != 'sound' or abs(l.get('lag', 0) - gap) > 0.012 or abs(l.get('lag', 0) - res['real']) > 0.2:
                problems.append(f'{name}: line-up by sound wrong: {res}')
        if action == 'sheet':
            # The printable sheet: drawn, and read back (from a picture of it) as the sheet, frame found.
            import base64
            png = page.locator('.page').screenshot()
            page.goto(base + 'play.html?mode=make')
            page.wait_for_timeout(1200)
            res = page.evaluate('''async (b64) => {
                const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
                const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
                const g = c.getContext('2d'); g.drawImage(img, 0, 0);
                const cam = DM.Calibrate.fromImage(DM.QRRead.gray(g.getImageData(0, 0, c.width, c.height)));
                return cam && { frame: cam.frame, error: cam.error, w: c.width };
            }''', base64.b64encode(png).decode())
            print(f'{name}: the printed sheet read back ->', res)
            if not res or not res['frame'] or res['error'] > 2:
                problems.append(f'{name}: the sheet could not be read back: {res}')
            page.evaluate('''async (b64) => {
                const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
                window.__sheet = img;
            }''', base64.b64encode(png).decode())
            # Both phones find it (each fed a picture of the sheet instead of its camera).
            cam = ctx.new_page()
            cam.on('pageerror', lambda e, n=name: problems.append(f'{n} (camera): page error {e}'))
            cam.goto(base + 'play.html?mode=make')
            cam.wait_for_timeout(1200)
            for pg in (page, cam):
                pg.evaluate("DM.Link.iceServers = []; DM.Link.gatherMs = 1200")
            answer = cam.evaluate("(code) => DM.Link.join(code)", page.evaluate("DM.Link.host()"))
            page.evaluate("(code) => DM.Link.accept(code)", answer)
            page.wait_for_function("DM.Link.state() === 'open'", timeout=15000)
            feed = '''async (b64) => {
                const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
                const c = document.createElement('canvas'); c.width = 1920; c.height = 1440;
                const g = c.getContext('2d'); g.fillStyle = '#777'; g.fillRect(0, 0, c.width, c.height);
                const k = 1100 / img.height; g.drawImage(img, (c.width - img.width * k) / 2, 170, img.width * k, img.height * k);
                const v = document.createElement('video'); v.muted = true; v.srcObject = c.captureStream(5);
                setInterval(() => g.fillRect(0, 0, 1, 1), 200); await v.play(); return v;
            }'''
            cam.wait_for_function("DM.Duo.cameraState() === 'ready'", timeout=8000)
            cam.evaluate("async (b64) => { const v = await (" + feed + ")(b64); DM.Duo.cameraView().srcObject = v.srcObject; await DM.Duo.cameraView().play(); }", base64.b64encode(png).decode())
            got = page.evaluate("async (b64) => { const v = await (" + feed + ")(b64); const c = await DM.Duo.findSheet(v); return c && { d: c.distance, a: c.angle, s: DM.Duo.status() }; }", base64.b64encode(png).decode())
            print(f'{name}: both phones found the sheet ->', got)
            if not got or got['d'] > 0.05 or got['a'] > 2:
                problems.append(f'{name}: finding the sheet on both phones failed: {got}')
            cam.close()
        if action == 'fusion':
            # Both views into one dance: two saved videos of a pair (the test clip twice), made-up trackers that
            # see a travelling dance from two places, and the calibration as the sheet would give it. When the
            # second arrives (onReady), Capture puts them together: a 'multi' take on the first video, the second
            # marked done, and the take travels like the dance did.
            fixture = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures', 'test-clip.webm')
            import base64
            clip_b64 = base64.b64encode(open(fixture, 'rb').read()).decode()
            res = page.evaluate('''async (b64) => {
                DM.Editors.open('capture');
                const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
                const blob = new Blob([bytes], { type: 'video/webm' });
                const M = DM.Calibrate.m;
                const skel = DM.App.skel;
                const cam = (pos, w, h) => {
                    const z = M.unit(M.sub([0, 0.9, 0], pos)); const x = M.unit(M.cross(z, [0, 1, 0])); const y = M.cross(z, x);
                    const R = [x, y, z]; return { R, t: M.scale(M.mulMV(R, pos), -1), f: 0.816 * w, cx: w / 2, cy: h / 2, w, h, fx: 0.816 };
                };
                const camA = cam([0, 1.1, 3], 640, 480), camB = cam([2.6, 1.3, 1], 640, 480);
                const pose = (t) => { const p = DM.TestPoses.testDance(t * 2); p.root = [0.5 * Math.sin(t), p.root[1], 0.3 * Math.sin(t * 0.7)]; return p; };
                const points = (p) => {
                    const mats = DM.Rig.worldMatrices(skel, p);
                    const at = (b, l) => DM.Math.m4.point(mats[skel.index[b]], l);
                    const tail = (b) => { const bb = skel.bones[skel.index[b]]; return at(b, DM.Math.v3.sub(bb.tail, bb.head)); };
                    const pts = new Array(33).fill(0).map(() => at('head', [0, 0.12, 0.12]));
                    const L = DM.Retarget.LM;
                    pts[L.earL] = at('head', [0.15, 0.13, 0]); pts[L.earR] = at('head', [-0.15, 0.13, 0]);
                    for (const s of ['L', 'R']) {
                        pts[L['shoulder' + s]] = at('upperArm.' + s, [0, 0, 0]); pts[L['elbow' + s]] = at('lowerArm.' + s, [0, 0, 0]);
                        pts[L['wrist' + s]] = at('hand.' + s, [0, 0, 0]); pts[L['index' + s]] = tail('hand.' + s); pts[L['pinky' + s]] = tail('hand.' + s);
                        pts[L['hip' + s]] = at('upperLeg.' + s, [0, 0, 0]); pts[L['knee' + s]] = at('lowerLeg.' + s, [0, 0, 0]);
                        pts[L['ankle' + s]] = at('foot.' + s, [0, 0, 0]); pts[L['heel' + s]] = at('foot.' + s, [0, -0.04, -0.05]); pts[L['toe' + s]] = tail('foot.' + s);
                    }
                    return pts;
                };
                const reader = (c, lag) => (v, ms) => {
                    const pts = points(pose(ms / 1000 + lag));
                    const hip = M.scale(M.add(pts[23], pts[24]), 0.5);
                    const lm = pts.map((p) => { const [u, w] = DM.Calibrate.project(c, p); return { x: u / c.w, y: w / c.h, z: 0, visibility: 0.95 }; });
                    const wl = pts.map((p) => { const d = M.mulMV(c.R, M.sub(p, hip)); return { x: d[0], y: d[1], z: d[2], visibility: 0.95 }; });
                    return { landmarks: [lm], worldLandmarks: [wl] };
                };
                DM.Fusion.testDetectors = [reader(camA, 0), reader(camB, 0.25)];
                const calib = { director: camA, camera: camB, distance: 3, angle: 70 };
                const pairId = 'pair-fuse';
                // The first video as Capture saves it after a two-phone recording (it then waits for the second).
                await DM.CaptureEditor.saveOwnPair(blob, 'Duo dance', { id: pairId, view: 1, start: 0, calib });
                const waitingBefore = (await DM.Takes.listVideos()).filter((v) => v.pair && v.pair.id === pairId && !v.takeId).length;
                await DM.Takes.saveVideo(blob, 'Duo dance (second camera)', { pair: { id: pairId, view: 2, start: 250, clock: { offset: 0 }, calib, lineup: { lag: 0.25, by: 'sound' } } });
                const vids = (await DM.Takes.listVideos()).filter((v) => v.pair && v.pair.id === pairId);
                for (const v of vids) await DM.Takes.updateVideo(v.id, { pair: Object.assign({}, v.pair, { lineup: { lag: 0.25, by: 'sound' } }) });
                DM.Duo.fireReady(pairId);
                for (let i = 0; i < 200; i++) {
                    await new Promise((r) => setTimeout(r, 200));
                    const all = await DM.Takes.listVideos();
                    const a = all.find((v) => v.pair && v.pair.id === pairId && v.pair.view === 1);
                    const b2 = all.find((v) => v.pair && v.pair.id === pairId && v.pair.view === 2);
                    if (a && a.takeId && b2 && b2.takeId) break; // both marked (the second a moment after the first)
                }
                const all = await DM.Takes.listVideos();
                const a = all.find((v) => v.pair && v.pair.id === pairId && v.pair.view === 1);
                const b = all.find((v) => v.pair && v.pair.id === pairId && v.pair.view === 2);
                const take = a && a.takeId && (await DM.Takes.get(a.takeId));
                let travel = 0;
                if (take) for (let t = 0.5; t < take.duration - 0.2; t += 0.25) {
                    const p = DM.Takes.sample(take, t), real = pose(t + (take.from || 0)).root;
                    travel = Math.max(travel, Math.hypot(p.root[0] - real[0], p.root[2] - real[2]));
                }
                DM.Fusion.testDetectors = null;
                return { waitingBefore, source: take && take.source, by: take && take.views && take.views.by, bDone: !!(b && b.takeId === (a && a.takeId)), travel, info: document.querySelector('p.hint.news') ? document.querySelector('p.hint.news').textContent : '' };
            }''', clip_b64)
            page.screenshot(path=os.path.join(OUT, f'{name}-done.png'))
            print(f'{name}: waited for the second, take source, placed by, second marked, travel error ->', res['waitingBefore'], res['source'], res['by'], res['bDone'], round(res['travel'], 3), '|', res['info'][:90])
            if res['waitingBefore'] != 1 or res['source'] != 'multi' or res['by'] != 'sheet' or not res['bDone'] or res['travel'] > 0.08:
                problems.append(f'{name}: both views not put together: {res}')
        if action == 'dancer':
            # The native dancer is there to start with, casts shadows on herself, and the choice is kept.
            page.evaluate("DM.Dancers.ready()")
            page.evaluate("DM.Editors.open('avatar')")
            page.wait_for_timeout(500)
            st = page.evaluate('''() => {
                // The same picture with and without shadows: her arms over her waist.
                const shot = (shadows) => {
                    const c = document.createElement('canvas'); c.width = 300; c.height = 300;
                    const lighting = DM.Looks.plain();
                    lighting.lights.forEach((l) => (l.shadows = shadows));
                    DM.App.snapshot(c, { pose: DM.Moves.pose(DM.Moves.get('test.arm-roll'), 0.5), lighting, view: { target: [0, 0.95, 0], yaw: 0, pitch: 0.05, dist: 1, fov: 0.5 } });
                    return c.getContext('2d').getImageData(110, 60, 80, 180).data;
                };
                const a = shot(true), b = shot(false);
                let dark = 0;
                for (let i = 0; i < a.length; i += 4) if (b[i] - a[i] > 40) dark++;
                const body = DM.App.body();
                return [DM.Dancers.id(), body instanceof DM.Character, body.meshes[0].gpu.count / 3, dark > 300, document.querySelectorAll('.part-chip:not(.piece)').length];
            }''')
            print(f'{name}: native dancer (id, a character, triangles, shadows on herself, part list) ->', st)
            if st != ['native', True, 14842, True, 0]:
                problems.append(f'{name}: native dancer wrong: {st}')
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, f'{name}-native.png'))
            # Shapes was a choice once: a phone that had it chosen gets the dancer, and its avatar stays saved.
            page.evaluate("localStorage.setItem('dancemonkey.dancer.v1', '{\"id\":\"shapes\"}'); DM.App.parts[0].colour = '#123456'; DM.AvatarData.save(DM.App.parts)")
            page.reload()
            page.wait_for_timeout(1500)
            page.evaluate("DM.Editors.open('avatar')")
            page.get_by_label('More', exact=True).click()
            page.wait_for_timeout(400)
            st = page.evaluate("[DM.Dancers.id(), DM.App.body() instanceof DM.Character, /shapes|who dances/i.test(document.getElementById('sheet-body').innerText), localStorage.getItem('dancemonkey.avatar.v1').includes('#123456')]")
            print(f'{name}: a phone that had Shapes chosen ->', st)
            if st != ['native', True, False, True]:
                problems.append(f'{name}: Shapes was not left behind properly: {st}')
        if action == 'dressing':
            # Her own place, from the dance list: colours and a piece change her everywhere, cards too.
            page.evaluate("DM.Dancers.ready()")
            page.wait_for_timeout(1800)
            pictures = "[...document.querySelectorAll('.dance-cards canvas')].map((c) => c.toDataURL())"
            before = page.evaluate(pictures)
            page.get_by_role('button', name='Dancer', exact=True).click()
            page.wait_for_timeout(500)
            st = page.evaluate("[DM.App.state.mode, getComputedStyle(document.querySelector('.deck-nav')).display, document.getElementById('scene-back').getAttribute('aria-label'), document.querySelectorAll('.slots button').length]")
            # Choosing a part looks at it; two fingers slide the view, and it stays slid; another part starts afresh.
            page.locator('.slots').get_by_role('button', name='Shoes').click()
            page.wait_for_timeout(2000)
            cam = "(() => { const c = DM.App.camera; return [c.target[1], c.pan[0], c.pan[1], c.dist, c.yaw]; })()"
            shoes = page.evaluate(cam)
            touch = page.context.new_cdp_session(page)
            def fingers(kind, x, y):
                touch.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if kind == 'touchEnd' else [{'x': x - 40, 'y': y, 'id': 1}, {'x': x + 40, 'y': y, 'id': 2}]})
            fingers('touchStart', 190, 200)
            for k in range(1, 11):
                fingers('touchMove', 190 + 6 * k, 200 + 12 * k)
            fingers('touchEnd', 0, 0)
            page.wait_for_timeout(1200)
            slid = page.evaluate(cam)
            page.locator('.slots').get_by_role('button', name='Hair').click()
            page.wait_for_timeout(2000)
            hair = page.evaluate(cam)
            ok = [abs(shoes[0] - 0.2) < 0.02, slid[0] > shoes[0] + 0.15, abs(slid[1]) > 0.05, abs(slid[3] - shoes[3]) < 0.05, abs(slid[4] - shoes[4]) < 0.01, 1 < hair[0] < 1.4, hair[1] == 0]
            print(f'{name}: camera (shoes, slid up, across, same distance, same angle, hair, slide forgotten) ->', ok)
            if not all(ok):
                problems.append(f'{name}: looking at a part wrong: {shoes} {slid} {hair}')
            # Outfits shows the whole dancer; a part is close up again.
            page.locator('.slots').get_by_role('button', name='Looks').click()
            page.wait_for_timeout(2500)
            # Head and feet in view, below the back button's top edge (where the clock ends), close to filling the space.
            fits = '''() => { const s = document.getElementById('stage').getBoundingClientRect(); const c = DM.App.camera; const at = c.centre();
                const m = c.matrices(s.width / s.height).viewProj; const y = (h) => (0.5 - (m[1] * at[0] + m[5] * h + m[9] * at[2] + m[13]) / (m[3] * at[0] + m[7] * h + m[11] * at[2] + m[15]) / 2) * s.height;
                const top = Math.max(12, document.getElementById('scene-back').getBoundingClientRect().top - s.top); const head = y(DM.App.body().tall()), feet = y(0);
                return head >= top - 1 && head < top + 25 && feet < s.height - 10 && feet > s.height * 0.85; }'''
            all_of = [page.evaluate(fits)]
            page.locator('.slots').get_by_role('button', name='Shoes').click()
            page.wait_for_timeout(2500)
            all_of.append(abs(page.evaluate(cam)[0] - 0.2) < 0.03)
            page.locator('.slots').get_by_role('button', name='Hair').click()
            said = page.evaluate("document.body.innerText + [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).join(' ')")
            if re.search(r'\b(she|her|he|his|him)\b', said, re.I):
                problems.append(f'{name}: the wording says he or she')
            print(f'{name}: outfits whole, shoes close up ->', all_of)
            if all_of != [True, True]:
                problems.append(f'{name}: framing wrong: {all_of}')
            # Moves to try while dressing her.
            page.get_by_role('button', name='Moves', exact=True).click()
            page.wait_for_timeout(400)
            page.locator('#sheet .tile', has_text='Star jumps').click()
            page.wait_for_timeout(400)
            tried = page.evaluate("[DM.MovePicker.playing(), DM.App.state.pose, DM.App.state.beat > 0, document.querySelectorAll('#sheet .tile.on').length]")
            page.locator('#sheet-close').click()
            page.wait_for_timeout(300)
            still = page.evaluate("DM.MovePicker.playing()")
            page.get_by_role('button', name='Stand', exact=True).click()
            print(f'{name}: trying a move ->', tried, still)
            if tried != ['test.star-jump', 'dance', True, 1] or still != 'test.star-jump' or page.evaluate("DM.MovePicker.playing()") is not None:
                problems.append(f'{name}: trying a move wrong: {tried} {still}')
            page.get_by_label('Hair colour 4').click()
            page.locator('.slots').get_by_role('button', name='Legs').click()
            page.wait_for_timeout(300)
            pieces = os.path.join(ROOT, 'tools', 'fixtures', 'pieces')
            page.set_input_files('#piece-file', os.path.join(ROOT, 'tools', 'fixtures', 'cmu_60_01_start.bvh'))
            page.wait_for_timeout(500)
            wrong = page.locator('.hint.warn').text_content()
            page.set_input_files('#piece-file', os.path.join(pieces, 'skirt.glb'))
            page.wait_for_timeout(1200)
            page.screenshot(path=os.path.join(OUT, f'{name}-piece.png'))
            page.evaluate('''() => { const f = [...document.querySelectorAll('#sheet-body input[type=range]')][0]; f.value = 1.2; f.dispatchEvent(new Event('input')); }''')
            page.wait_for_timeout(700)
            page.locator('#sheet-close').click()
            page.wait_for_timeout(400)
            print(f'{name}: opened (mode, tabs, back, parts) ->', st, '; a wrong file says:', wrong)
            if st != ['dancer', 'none', 'Back to the routines', 7] or 'glb' not in wrong:
                problems.append(f'{name}: her own place is wrong: {st} {wrong}')
            page.screenshot(path=os.path.join(OUT, f'{name}-worn.png'))
            page.locator('#scene-back').click()
            page.wait_for_timeout(2000)
            after = page.evaluate(pictures)
            page.screenshot(path=os.path.join(OUT, f'{name}-list.png'))
            page.reload()
            page.evaluate("DM.Dancers.ready()")
            page.wait_for_timeout(2000)
            kept = page.evaluate('''async () => { const i = (await DM.Wardrobe.list()).find((x) => !x.builtIn); return [DM.App.state.mode, DM.Wardrobe.look().colours.hair, i.name, i.fit.size, DM.Wardrobe.wears(i.id), DM.App.body().pieces.length]; }''')
            print(f'{name}: cards redrawn {[a != b for a, b in zip(before, after)]}; kept after reload ->', kept)
            if len(after) != 3 or any(a == b for a, b in zip(before, after)) or kept != ['dance', '#dcae5c', 'skirt', 1.2, True, 2]:
                problems.append(f'{name}: her look was not kept or shown: {kept}')
            # The built-in trousers: already in place, two colours, kept, and they can't be deleted.
            page.evaluate("DM.App.setMode('dancer')")
            page.wait_for_timeout(400)
            page.locator('.slots').get_by_role('button', name='Legs').click()
            page.wait_for_timeout(300)
            put_on(page, 'Dance trousers')
            page.wait_for_timeout(1200)
            page.locator('.wear-name').click()
            page.wait_for_timeout(500)
            can_delete = page.get_by_role('button', name='Delete').count()
            page.locator('#sheet-close').click()
            page.wait_for_timeout(400)
            page.get_by_label('Trousers 9', exact=True).click()
            page.locator('.pots').get_by_text('Stripes').click()
            page.get_by_label('Stripes 5', exact=True).click()
            page.wait_for_timeout(500)
            page.screenshot(path=os.path.join(OUT, f'{name}-trousers.png'))
            page.reload()
            page.evaluate("DM.Dancers.ready()")
            page.wait_for_timeout(1500)
            tr = page.evaluate('''() => { const i = DM.Wardrobe.get('builtin.dance-trousers'); return [i.colour, i.trim, DM.App.body().pieces.length, DM.Wardrobe.start(i.id).shift[2] === 0]; }''')
            print(f'{name}: trousers (colour, trim, worn, left in place), delete ->', tr, can_delete)
            if tr != ['#ff6fae', '#ffc53d', 2, True] or can_delete:
                problems.append(f'{name}: built-in trousers wrong: {tr} {can_delete}')
            # Hair is a piece: space buns unless she's to have none, and that is kept too. Trainers go on.
            hair = [page.evaluate("DM.Wardrobe.wears('builtin.space-buns')")]
            page.evaluate("DM.App.setMode('dancer')")
            page.wait_for_timeout(300)
            page.locator('.slots').get_by_role('button', name='Hair').click()
            page.wait_for_timeout(300)
            put_on(page, 'No hair')
            page.wait_for_timeout(500)
            page.reload()
            page.evaluate("DM.Dancers.ready()")
            page.wait_for_timeout(1500)
            hair.append(page.evaluate("DM.Wardrobe.wears('builtin.space-buns')"))
            page.evaluate("DM.App.setMode('dancer')")
            page.wait_for_timeout(300)
            page.locator('.slots').get_by_role('button', name='Hair').click()
            page.wait_for_timeout(300)
            put_on(page, 'Space buns')
            page.wait_for_timeout(500)
            hair.append(page.evaluate("DM.Wardrobe.wears('builtin.space-buns')"))
            # The ponytail swings while she dances, and space buns go back on after.
            page.evaluate("DM.Wardrobe.wear('builtin.braided-ponytail', true)")
            page.wait_for_timeout(1200)
            page.evaluate("DM.App.setPose('dance')")
            page.wait_for_timeout(1500)
            swing = page.evaluate("(() => { const s = DM.App.body().pieces.find((p) => p.swing).swing; return [s.bones.every(Number.isFinite), Math.hypot(...DM.Math.v3.sub(s.at[5], s.want[5])) > 0.001]; })()")
            print(f'{name}: ponytail (drawn, swinging) ->', swing)
            if swing != [True, True]:
                problems.append(f'{name}: ponytail wrong: {swing}')
            page.evaluate("DM.Wardrobe.wear('builtin.space-buns', true)")
            page.wait_for_timeout(500)
            # Tops take each other's place, and a small print still has a colour of its own.
            page.locator('.slots').get_by_role('button', name='Top').click()
            page.wait_for_timeout(300)
            for top in ('Varsity jacket', 'Flash tee'):
                put_on(page, top)
                page.wait_for_timeout(1500)
            tops = page.evaluate("[DM.Wardrobe.wears('builtin.varsity-jacket'), DM.Wardrobe.wears('builtin.flash-tee'), DM.App.body().pieces.filter((p) => p.slot === 'top').every((p) => p.paints[0].trim)]")
            print(f'{name}: tops ->', tops)
            if tops != [False, True, True]:
                problems.append(f'{name}: tops wrong: {tops}')
            page.locator('.wear-name').click()
            page.wait_for_timeout(500)
            page.screenshot(path=os.path.join(OUT, f'{name}-top.png'))
            page.evaluate("DM.Sheet.close(); DM.Wardrobe.wear('builtin.flash-tee', false)")
            page.wait_for_timeout(800)
            page.locator('.slots').get_by_role('button', name='Shoes').click()
            page.wait_for_timeout(300)
            put_on(page, 'High-tops')
            page.wait_for_timeout(1000)
            on = page.evaluate("[DM.App.body().pieces.length, DM.App.body().drop > 0.01]")
            page.screenshot(path=os.path.join(OUT, f'{name}-shoes.png'))
            put_on(page, 'Barefoot')
            page.wait_for_timeout(500)
            print(f'{name}: hair (buns, none kept, buns again), shoes ->', hair, on)
            if hair != [True, False, True] or on != [3, True]:
                problems.append(f'{name}: hair or shoes wrong: {hair} {on}')
            # Outfits: kept with their colours (white parts too), one step from what wasn't kept, and there after a reload.
            page.evaluate("DM.Wardrobe.wear('builtin.high-tops', true)")
            page.wait_for_timeout(700)
            page.locator('.pots').get_by_text('White parts').click()
            page.get_by_label('White parts 5', exact=True).click()
            page.locator('.slots').get_by_role('button', name='Looks').click()
            page.wait_for_timeout(500)
            page.get_by_role('button', name='Save this look').click()
            page.keyboard.type('Party')
            page.keyboard.press('Enter')
            page.wait_for_timeout(700)
            page.evaluate("DM.Wardrobe.setColour('skin', '#764630'); DM.Wardrobe.recolourPiece('builtin.high-tops', 'light', null); DM.Wardrobe.wear('builtin.varsity-jacket', true)")
            page.wait_for_timeout(1500)
            worn_now = "(() => { const o = DM.Wardrobe.outfits(); return [o.list.length, o.now && o.now.name, DM.Wardrobe.wears('builtin.varsity-jacket'), DM.Wardrobe.get('builtin.high-tops').light || null, (document.querySelector('.who-row .on') || { textContent: '' }).textContent, DM.App.body().pieces.length, DM.Wardrobe.look().colours.skin || null]; })()"
            outfit = [page.evaluate(worn_now)]
            page.locator('.who-row .outfit', has_text='Party').click()
            page.wait_for_timeout(1200)
            outfit.append(page.evaluate(worn_now))
            page.screenshot(path=os.path.join(OUT, f'{name}-outfits.png'))
            page.locator('.who-row .outfit', has_text='Not saved').click()
            page.wait_for_timeout(1200)
            outfit.append(page.evaluate(worn_now))
            page.locator('.who-row .outfit', has_text='Party').click()
            page.wait_for_timeout(1000)
            page.reload()
            page.evaluate("DM.Dancers.ready()")
            page.wait_for_timeout(1500)
            outfit.append(page.evaluate("[DM.Wardrobe.outfits().now.name, DM.Wardrobe.outfits().list[0].picture.length > 1500]"))
            print(f'{name}: outfits ->', outfit)
            loose, party = [1, None, True, None, 'Not saved', 4, '#764630'], [1, 'Party', False, '#ffc53d', 'Party', 3, None]
            # One from before skins were kept takes on the first skin it is given, and is still itself.
            old = page.evaluate('''() => { const W = DM.Wardrobe; delete W.outfits().list[0].colours.skin; W.setColour('skin', '#9a6040');
                return [W.outfits().now.name, W.outfits().list[0].colours.skin, (W.setColour('skin', null), W.outfits().now)]; }''')
            if old != ['Party', '#9a6040', None]:
                problems.append(f'{name}: an old outfit did not take a skin: {old}')
            page.evaluate("DM.Wardrobe.putOn(DM.Wardrobe.outfits().list[0])")
            page.wait_for_timeout(500)
            if outfit != [loose, party, loose, ['Party', True]]:
                problems.append(f'{name}: outfits wrong: {outfit}')
            page.evaluate("DM.App.setMode('dancer')")
            page.wait_for_timeout(300)
            page.locator('.slots').get_by_role('button', name='Looks').click()
            page.wait_for_timeout(300)
            page.locator('.wear-colours').get_by_role('button', name='Party').click()
            page.locator('.ask').get_by_role('button', name='Delete').click()
            page.locator('.ask').get_by_role('button', name='Delete').click()
            page.wait_for_timeout(300)
            if page.evaluate("DM.Wardrobe.outfits().list.length") or not page.evaluate("DM.Wardrobe.wears('builtin.high-tops')"):
                problems.append(f'{name}: outfit not deleted, or her clothes went with it')
            page.evaluate("DM.Wardrobe.bare('shoes')")
            page.wait_for_timeout(500)
            # The same screen in the studio; then take everything off and delete the piece.
            page.evaluate("DM.App.setMode('make'); DM.Editors.open('avatar')")
            page.wait_for_timeout(500)
            page.locator('.slots').get_by_role('button', name='Legs').click()
            page.wait_for_timeout(300)
            put_on(page, 'skirt')
            page.wait_for_timeout(700)
            page.locator('.wear-name').click()
            page.wait_for_timeout(500)
            page.get_by_role('button', name='Delete').click()
            page.locator('.ask').get_by_role('button', name='Delete').click()
            page.wait_for_timeout(500)
            gone = page.evaluate("async () => [(await DM.Wardrobe.list()).filter((i) => !i.builtIn).length, DM.App.body().pieces.length, DM.Wardrobe.look().wear.length]")
            print(f'{name}: deleted ->', gone)
            if gone != [0, 1, 1]:
                problems.append(f'{name}: piece not deleted: {gone}')
        if action == 'dance':
            # The list: the same card for every dance, built in or the player's own; no tools for us.
            page.wait_for_timeout(1500)
            st = page.evaluate('''() => {
                const drawn = [...document.querySelectorAll('.dance-cards canvas')].map((c) => {
                    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
                    const seen = new Set();
                    for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4));
                    return seen.size > 8;
                });
                const same = (q) => new Set([...document.querySelectorAll(q)].map((n) => n.offsetWidth + 'x' + n.offsetHeight)).size;
                return [document.querySelectorAll('.dance-card').length, document.querySelectorAll('.dance-card-more').length, drawn.length === 3 && drawn.every(Boolean), same('.dance-card'), [...document.querySelectorAll('.dance-cards h2')].map((h) => h.textContent + ':' + document.querySelectorAll('.dance-cards h2').length).join(),
                        getComputedStyle(document.getElementById('deck')).display, DM.App.state.covered, document.querySelector('.dance-card b').textContent, /backup/i.test(document.body.innerText)];
            }''')
            print(f'{name}: list (cards, ⋯, pictures, sizes, deck, covered, level, backup) ->', st)
            if st != [3, 3, True, 1, 'Presets:2,My routines:2', 'none', True, 'Easy, 1:40', False]:
                problems.append(f'{name}: song list wrong: {st}')
            page.screenshot(path=os.path.join(OUT, f'{name}-list.png'))
            # Naming: ⋯ or a hold on a card; a hold on its name while changing it. Copy and delete.
            # A new dance asks for its name and starts with some moves.
            names = "DM.Routines.list().map((r) => r.name)"
            page.get_by_role('button', name='More for Demo routine').click()
            page.locator('.ask').get_by_role('button', name='Rename').click()
            page.keyboard.type('Party time')
            page.keyboard.press('Enter')
            page.wait_for_timeout(1200)
            care = [page.evaluate(names)]
            page.locator('.dance-card').last.scroll_into_view_if_needed()
            box = page.locator('.dance-card').last.bounding_box()
            page.mouse.move(box['x'] + 120, box['y'] + 30)
            page.mouse.down()
            page.wait_for_timeout(700)
            page.mouse.up()
            page.wait_for_timeout(200)
            care.append(page.evaluate("[DM.Ask.isOpen(), DM.App.state.mode]"))  # held: the menu, not the dance
            page.locator('.ask').get_by_role('button', name='Copy this routine').click()
            page.wait_for_timeout(1200)
            care.append(page.evaluate(names))
            page.get_by_role('button', name='More for Party time 2').click()
            page.locator('.ask').get_by_role('button', name='Delete').click()
            page.locator('.ask').get_by_role('button', name='Delete').click()
            page.wait_for_timeout(1200)
            care.append(page.evaluate(names))
            page.locator('.dance-card').last.click()
            page.wait_for_timeout(600)
            page.click('#tl-edit')
            page.wait_for_timeout(300)
            page.click('#routine-name')
            page.wait_for_timeout(400)
            page.locator('.sheet').get_by_role('button', name='Rename').click()
            page.keyboard.type('Demo routine')
            page.locator('.ask').get_by_role('button', name='Save').click()
            page.wait_for_timeout(200)
            care.append(page.locator('#sheet-title').text_content().strip())
            page.click('#sheet-close')
            page.click('#scene-back')
            page.wait_for_timeout(1200)
            page.get_by_role('button', name='Routine', exact=True).click()
            page.wait_for_timeout(200)
            page.screenshot(path=os.path.join(OUT, f'{name}-routine-menu.png'))
            page.locator('.ask').get_by_role('button', name='Copy of').click()
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, f'{name}-copy-of.png'))
            rows = page.locator('.ask-row').all_text_contents()
            page.locator('.ask-row').nth(1).click()
            page.keyboard.type('Second go')
            page.keyboard.press('Enter')
            page.wait_for_timeout(1200)
            copied = [rows, page.evaluate("[DM.App.state.mode, DM.Project.active().name, DM.Project.active().from || null, DM.Project.active().look, DM.Project.active().blocks.length > 5, DM.RoutineEditor.editing()]")]
            print(f'{name}: a copy of one ->', copied)
            if copied != [['Seize The DayEasy, 1:40', 'Seize The DayMedium, 1:40', 'Demo routine1:40'], ['make', 'Second go', None, 'sunset', True, True]]:
                problems.append(f'{name}: copying a routine from the list wrong: {copied}')
            page.evaluate("DM.Project.remove(DM.Project.id()); DM.App.setMode('dance')")
            page.wait_for_timeout(1500)
            page.get_by_role('button', name='Routine', exact=True).click()
            page.locator('.ask').get_by_role('button', name='New', exact=True).click()
            page.keyboard.type('Moon walk')
            page.keyboard.press('Enter')
            page.wait_for_timeout(1500)
            care.append(page.evaluate("[DM.App.state.mode, DM.Project.active().name, DM.Project.active().blocks.length > 5, DM.RoutineEditor.editing()]"))
            page.evaluate("DM.Project.remove(DM.Project.id()); DM.App.setMode('dance')")
            page.wait_for_timeout(1500)
            print(f'{name}: naming ->', care)
            if care != [['Party time'], [True, 'dance'], ['Party time', 'Party time 2'], ['Party time'], 'Demo routine', ['make', 'Moon walk', True, True]]:
                problems.append(f'{name}: naming wrong: {care}')
            # The Library on its own: moves to watch, clips, songs, and back. 
            page.get_by_role('button', name='Library', exact=True).click()
            page.wait_for_timeout(500)
            page.locator('.tile', has_text='Robot').click()
            page.wait_for_timeout(400)
            lib = page.evaluate("[DM.App.state.mode, DM.MovePicker.playing(), getComputedStyle(document.querySelector('.deck-nav')).display]")
            page.evaluate('''async () => {
                const r = new DM.Takes.Recorder(DM.App.skel); for (let i = 0; i < 40; i++) r.add(i / 30, DM.Moves.pose(DM.Moves.list()[0], i / 15), null);
                const t = r.toTake('List clip'); await DM.Takes.save(t); }''')
            page.get_by_role('button', name='Clips', exact=True).click()
            page.wait_for_timeout(500)
            page.locator('.take-row', has_text='List clip').click()
            page.wait_for_timeout(600)
            lib += [page.get_by_role('button', name='Make a routine with it').count(), page.evaluate("document.querySelectorAll('.takes .section-title').length")]
            page.get_by_role('button', name='Make a routine with it').click()
            page.wait_for_timeout(1200)
            lib += page.evaluate("[DM.App.state.mode, DM.Project.active().name, DM.Project.active().blocks.length, DM.Deck.isOpen('routines')]")
            page.evaluate("async () => { const r = DM.Project.active(); DM.App.setMode('library'); DM.Library.open('songs'); }")
            page.wait_for_timeout(500)
            lib.append(page.locator('.deck .row').count() > 0)
            page.evaluate("async () => { DM.Project.remove(DM.Project.active().id); for (const t of await DM.Takes.list()) await DM.Clips.remove(t.id); DM.App.setMode('dance'); }")
            page.wait_for_timeout(1500)
            print(f'{name}: the Library on its own ->', lib)
            if lib != ['library', 'test.robot', 'none', 1, 0, 'make', 'List clip', 1, True, True]:
                problems.append(f'{name}: the Library wrong: {lib}')
            # A card opens the dance and waits. Play counts down (3 seconds unless changed), then it goes to the music. The
            # countdown button goes 3, 5, 10, off, and is kept.
            page.locator('.dance-card').first.click()
            page.wait_for_timeout(1500)
            counting = page.evaluate("[DM.RoutineEditor.going(), document.getElementById('countdown').hidden]")
            page.click('#tl-play')
            page.wait_for_timeout(500)
            counting += page.evaluate("[DM.RoutineEditor.going(), DM.RoutineEditor.playing(), document.getElementById('countdown').textContent]")
            page.wait_for_timeout(4000)
            now = "[document.getElementById('routine-name').textContent, getComputedStyle(document.querySelector('.deck-nav')).display]"
            st = page.evaluate("""() => { const s = DM.App.state; const pos = DM.Beat.position(s.song.bpm, s.song.offset, DM.Music.time());
                return [DM.RoutineEditor.playing(), DM.Music.playing(), Math.abs(pos.beat - s.beat) < 0.5, s.covered, DM.RoutineEditor.editing()]; }""") + page.evaluate(now)
            print(f'{name}: count-in {counting}; playing (playing, music, on the beat, covered, changing, name, navigation) ->', st)
            if counting != [False, True, True, False, '3'] or st != [True, True, True, False, False, 'Seize The Day', 'none']:
                problems.append(f'{name}: the dance did not start: {counting} {st}')
            # Watching and changing: the playing controls are the same, in the same places in the deck; watching leaves the
            # dancer more room. One that came with the app asks first: change it, or make a new one from it.
            says = []
            for _ in range(3):
                page.click('#tl-count')
                says.append(page.inner_text('#play-hint'))
            kept = page.evaluate("DM.Storage.read('dancemonkey.play.v1').countdown")
            page.evaluate("DM.Music.seek(DM.App.state.song.offset + 40 * 0.5)")
            page.wait_for_timeout(300)
            page.click('#tl-start')
            page.wait_for_timeout(200)
            back = page.evaluate("[DM.App.state.beat < 2, DM.RoutineEditor.playing()]")
            page.click('#tl-play')
            page.click('#tl-play')
            page.wait_for_timeout(400)
            back.append(page.evaluate("DM.RoutineEditor.playing()"))
            print(f'{name}: countdown button, kept; back to the start, playing on, no countdown ->', says, kept, back)
            if says != ['Countdown: 5 seconds', 'Countdown: 10 seconds', 'No countdown'] or kept != 0 or back != [True, True, True]:
                problems.append(f'{name}: countdown or start wrong: {says} {kept} {back}')
            shape = '''() => { const d = document.getElementById('deck').getBoundingClientRect(); const q = (e) => { const b = e.getBoundingClientRect(); return [e.id, Math.round(b.left), Math.round(b.top - d.top), Math.round(b.width)]; };
                return JSON.stringify([...document.querySelectorAll('.play-row .btn:not(#tl-count)')].map(q)); }'''
            room = "document.getElementById('stage').clientHeight"
            watching = [page.evaluate(shape), page.evaluate(room)]
            page.click('#tl-edit')
            page.wait_for_timeout(200)
            asked = [page.locator('.ask .btn').all_text_contents()]
            page.locator('.ask').get_by_role('button', name='Edit this routine').click()
            page.wait_for_timeout(500)
            changing = [page.evaluate(shape), page.evaluate(room)]
            tabs = page.locator('.deck-tab').all_text_contents()
            both = [watching[0] == changing[0], len(json.loads(watching[0])), watching[1] - changing[1] > 60 or name == 'dance-landscape', page.evaluate("[DM.RoutineEditor.editing(), DM.Music.playing()]"), ','.join(t.strip() for t in tabs)]
            page.screenshot(path=os.path.join(OUT, f'{name}-changing.png'))
            page.click('#tl-edit')
            page.wait_for_timeout(300)
            print(f'{name}: watching and changing (same controls, how many, room, state, tabs) ->', both, asked)
            if both != [True, 7, True, [True, True], 'Routine,Capture,Library,Dancer'] or 'Make a new routine from it' not in ''.join(asked[0]):
                problems.append(f'{name}: watching and changing differ: {both} {asked} {watching} {changing}')
            # The strip: the playhead stays in the middle, a drag moves through the dance and it plays on from there,
            # a tap on a named block goes to it.
            page.evaluate("DM.Music.seek(DM.App.state.song.offset + 17 * 60 / DM.App.state.song.bpm)") # the next block is near enough to tap
            page.wait_for_timeout(600)
            box = page.locator('#watch-strip').bounding_box()
            mid = page.evaluate("(() => { const t = DM.RoutineEditor.flow; return Math.abs(t.xOf(DM.App.state.beat) - t.width / 2) < 3 && !!t.peaks; })()")
            y = box['y'] + box['height'] - 20
            b0 = page.evaluate("DM.App.state.beat")
            page.mouse.move(box['x'] + 280, y)
            page.mouse.down()
            page.mouse.move(box['x'] + 100, y, steps=6)
            holding = page.evaluate("DM.RoutineEditor.playing()")
            page.mouse.up()
            page.wait_for_timeout(900)
            moved = page.evaluate("[DM.App.state.beat, DM.RoutineEditor.playing(), DM.Music.playing()]")
            x, start = page.evaluate("(() => { const b = DM.Project.active().blocks.find((k) => k.beat > DM.App.state.beat + 1); return [DM.RoutineEditor.flow.xOf(b.beat + 1.5), b.beat]; })()")
            page.mouse.click(box['x'] + x, y)
            tapped = page.evaluate("async (from) => { for (let i = 0; i < 40 && DM.App.state.beat < from - 0.1; i++) await new Promise((r) => setTimeout(r, 25)); return DM.App.state.beat; }", start)
            strip = [mid, holding, 8 < moved[0] - b0 < 14, moved[1:], start - 0.1 < tapped < start + 1.4]
            print(f'{name}: the strip (centred, held, dragged on, plays on, tapped) ->', strip)
            if strip != [True, False, True, [True, True], True]:
                problems.append(f'{name}: the strip wrong: {strip} {b0} {moved} {tapped}')
            # Moving the view is Free cam; the button goes back to Dance cam, facing her.
            cam = "[document.querySelector('.cam-btn').getAttribute('aria-label').slice(0, 9).replace('.', ''), Math.abs(DM.App.camera.yaw) < 0.02]"
            cams = [page.evaluate(cam)]
            page.mouse.move(100, 120)
            page.mouse.down()
            page.mouse.move(190, 130, steps=5)
            page.mouse.up()
            cams.append(page.evaluate(cam))
            page.locator('.cam-btn').click()
            for _ in range(20):  # the glide is slow on a slow machine
                page.wait_for_timeout(300)
                if page.evaluate(cam)[1]:
                    break
            cams.append(page.evaluate(cam))
            print(f'{name}: cameras ->', cams)
            if cams != [['Dance cam', True], ['Free cam', False], ['Dance cam', True]]:
                problems.append(f'{name}: cameras wrong: {cams}')
            # A dancer for each dance: changing it inside this dance changes only this dance, its card shows it, a saved
            # look it follows changes with it, and the usual dancer comes back outside. It is still so after a reload.
            page.evaluate("DM.RoutineEditor.setEditing(true)")
            page.locator('.deck-tab', has_text='Dancer').click()
            page.wait_for_timeout(600)
            said = "document.querySelector('#deck-bar .bar-title p').textContent"
            worn = "[DM.Wardrobe.wears('builtin.high-tops'), DM.Wardrobe.wears('builtin.varsity-jacket'), DM.Wardrobe.look().colours.skin || null]"
            who = [page.evaluate(said)]
            page.evaluate("async () => { const W = DM.Wardrobe; await W.wear('builtin.high-tops', true); W.setColour('skin', '#764630'); }")
            page.wait_for_timeout(500)
            who += [page.evaluate(said), page.evaluate("!!DM.Project.active().dancer")]
            page.evaluate("DM.Wardrobe.keepOutfit('Street', DM.Dressing.photo())")
            who.append(page.evaluate("DM.Project.active().dancer.id === DM.Wardrobe.outfits().list[0].id"))
            page.locator('.deck-tab', has_text='Routine').first.click()
            page.wait_for_timeout(800)
            page.click('#scene-back')
            page.wait_for_timeout(3000)
            who.append(page.evaluate(worn))
            page.evaluate("DM.App.setMode('dancer')")
            page.wait_for_timeout(600)
            who.append(page.evaluate(worn))
            page.evaluate("async () => { const W = DM.Wardrobe; const o = W.outfits().list[0], mine = W.dressed(); await W.putOn(o); await W.wear('builtin.varsity-jacket', true); W.updateOutfit(o.id, {}, true); await W.putOn(mine); W.setColour('skin', '#f3c19c'); }")
            page.wait_for_timeout(500)
            page.evaluate("DM.App.setMode('dance')")
            page.wait_for_timeout(3000)
            page.screenshot(path=os.path.join(OUT, f'{name}-dancers.png'))
            page.reload()
            page.wait_for_timeout(2500)
            who.append(page.evaluate(worn))
            page.locator('.dance-card').first.click()
            page.wait_for_timeout(2500)
            page.click('#tl-play')
            page.wait_for_timeout(1000)
            who.append(page.evaluate(worn))
            page.evaluate("DM.DanceDancer.asUsual()")
            page.wait_for_timeout(500)
            who += [page.evaluate(worn), page.evaluate("!!DM.Project.active().dancer")]
            print(f'{name}: a dancer for each dance ->', who)
            plain, street = [False, False, None], [True, True, '#764630']
            light = [False, False, '#f3c19c']
            if who != ['Your usual one', 'Just this routine', True, True, plain, plain, light, street, light, False]:
                problems.append(f'{name}: a dancer for each dance wrong: {who}')
            # Repeat keeps to a move. Slower and Mirror.
            page.evaluate("DM.Music.seek(DM.App.state.song.offset + 18 * 0.5)")
            page.wait_for_timeout(200)
            page.wait_for_timeout(700)
            page.click('#tl-loop')
            page.evaluate("DM.Music.seek(DM.App.state.song.offset + 23.6 * 0.5)")
            page.wait_for_timeout(1500)
            page.click('#tl-speed')
            page.click('#tl-mirror')
            page.wait_for_timeout(300)
            st = page.evaluate('''() => { const s = DM.App.state, l = DM.RoutineEditor.loop();
                return [l.on, l.from, l.to, s.beat >= 16 && s.beat < 24, s.speed, s.mirror]; }''') + page.evaluate(now)
            print(f'{name}: repeating a move, slower, mirrored ->', st)
            if st != [True, 16, 24, True, 0.75, True, 'Seize The Day', 'none']:
                problems.append(f'{name}: player controls wrong: {st}')
            page.wait_for_timeout(500)
            page.screenshot(path=os.path.join(OUT, f'{name}-watching.png'))
            page.click('#tl-loop')
            # The end: she stops, ready to go again.
            page.evaluate("DM.Music.seek(DM.App.state.song.offset + 197.5 * 0.5)")
            page.wait_for_timeout(1500)
            st = page.evaluate("[DM.RoutineEditor.going(), DM.Music.playing(), DM.App.state.beat]")
            print(f'{name}: at the end ->', st)
            # The song's very start is a little before its first beat: where it goes at the end, and with Back to the start; and a
            # drag gets there too. The dancer fills a good part of the height, in a wide scene too.
            first = page.evaluate("-DM.App.state.song.offset * DM.App.state.song.bpm / 60")
            page.evaluate("DM.RoutineEditor.flow.o.onScrub(6, true)")
            page.click('#tl-start')
            top = [page.evaluate("DM.App.state.beat")]
            page.evaluate("DM.RoutineEditor.flow.o.onScrub(0.5, true)")
            box = page.locator('#watch-strip').bounding_box()
            page.mouse.move(box['x'] + 100, box['y'] + box['height'] - 20)
            page.mouse.down()
            page.mouse.move(box['x'] + 300, box['y'] + box['height'] - 20, steps=5)
            page.mouse.up()
            top.append(page.evaluate("DM.App.state.beat"))
            tall = page.evaluate("(() => { const v = DM.App.frontView(); return 1.45 / (2 * v.dist * Math.tan(v.fov / 2)); })()")
            print(f'{name}: the very start, and how much of the height is the dancer ->', first, top, round(tall, 2))
            if not first < -0.1 or any(abs(b - first) > 0.01 for b in top) or not 0.5 < tall < 0.7:
                problems.append(f'{name}: the very start or the framing wrong: {first} {top} {tall}')
            if st[:2] != [False, False] or abs(st[2] - first) > 0.01:
                problems.append(f'{name}: did not finish: {st}')
            # Who dances, from the pictures, without stopping; it's this dance's dancer.
            page.click('#tl-play')
            page.wait_for_timeout(5000)
            page.click('#watch-who')
            page.wait_for_timeout(400)
            page.locator('.who-row .outfit', has_text='Street').click()
            page.wait_for_timeout(900)
            chose = page.evaluate("[DM.RoutineEditor.playing(), !!DM.Project.active().dancer, DM.Wardrobe.outfits().now.name]")
            page.evaluate("DM.DanceDancer.asUsual()")
            page.click('#sheet-close')
            page.click('#tl-edit')
            page.locator('.ask').get_by_role('button', name='Make a new routine from it').click()
            page.wait_for_timeout(1200)
            chose += page.evaluate("[DM.RoutineEditor.editing(), DM.Project.active().name, !!DM.Project.active().from]")
            page.evaluate("DM.Project.remove(DM.Project.id())")
            print(f'{name}: who dances, and a new dance from this one ->', chose)
            if chose != [True, True, 'Street', True, 'Seize The Day 2', False]:
                problems.append(f'{name}: who dances or a new dance wrong: {chose}')
            # Only looked at: nothing of the player's is kept. Changed: it is, in the same place.
            page.click('#scene-back')
            page.wait_for_timeout(1200)
            kept = [page.evaluate("DM.Routines.list().filter((r) => r.from).length")]
            page.locator('.dance-card').first.click()
            page.wait_for_timeout(900)
            page.evaluate("DM.RoutineEditor.setEditing(true); DM.Project.active().blocks[0].mirror = true; DM.Routines.save()")
            page.click('#scene-back')
            page.wait_for_timeout(1200)
            kept += page.evaluate("[DM.Routines.list().filter((r) => r.from).map((r) => r.from), document.querySelectorAll('.dance-card').length, [...document.querySelectorAll('.dance-card b')].map((b) => b.textContent)]")
            print(f'{name}: only looked at, then changed ->', kept)
            if kept != [0, ['dance.seize-the-day.easy'], 3, ['Easy, 1:40', 'Medium, 1:40', '1:40']]:
                problems.append(f'{name}: the player\'s versions wrong: {kept}')
            # The same stage watching and changing: lighting, ring and camera angle. An old saved
            # lighting doesn't get in the way, and a change made on the Lights screen shows.
            stage = '''() => { const r = DM.App.renderer.lighting, c = DM.App.camera; return JSON.stringify([r.amb, r.lights.map((l) => [l.pos, l.col]), DM.App.ringColour(), +c.yaw.toFixed(2), +c.pitch.toFixed(2), c.fov]); }'''
            page.evaluate("localStorage.setItem('dancemonkey.lighting.v1', JSON.stringify({ version: 1, ambient: 0.9, lights: [] }))")
            page.locator('.dance-card').nth(1).click()
            page.wait_for_timeout(2500)
            in_player = page.evaluate(stage)
            page.evaluate("DM.RoutineEditor.setEditing(true)")
            page.wait_for_timeout(1500)
            in_studio = page.evaluate(stage)
            page.screenshot(path=os.path.join(OUT, f'{name}-same-stage.png'))
            page.evaluate("DM.Library.open('lights')")
            looks = page.locator('#deck-body .outfit').all_text_contents()
            page.evaluate("DM.App.lighting.ambient = 0.77; DM.App.lightingChanged()")
            page.wait_for_timeout(500)
            page.click('#scene-back')
            page.wait_for_timeout(1200)
            page.locator('.dance-card').nth(1).click()
            page.wait_for_timeout(1500)
            changed = page.evaluate("[Math.abs(JSON.parse(JSON.stringify(DM.StageSetup.of(DM.Project.active()).lighting.ambient)) - 0.77) < 1e-6, Math.abs(DM.App.renderer.lighting.amb[2] - 0.77 * DM.Renderer.hex(DM.StageSetup.of(DM.Project.active()).lighting.ambientColour)[2]) < 1e-6, JSON.parse(localStorage.getItem('dancemonkey.lighting.v1')).ambient]")
            print(f'{name}: same stage in player and studio -> {in_player == in_studio}; looks {looks}; a change shows in the player -> {changed}')
            if in_player != in_studio or looks != ['Neon', 'Sunset', 'Ocean', 'Violet', 'My old lighting'] or changed != [True, True, 0.9]:
                problems.append(f'{name}: the stage differs: {in_player} {in_studio} {looks} {changed}')
            # Saved lights: kept under a name, followed by every dance that uses them, changed in the Library, deleted
            # without changing a dance, and what a new dance starts with.
            amb = "(id) => DM.StageSetup.of(DM.Routines.get(id)).lighting.ambient"
            page.evaluate("DM.Library.open('lights')")
            page.wait_for_timeout(500)
            page.get_by_role('button', name='Save as new').click()
            page.keyboard.type('Bright')
            page.keyboard.press('Enter')
            page.wait_for_timeout(500)
            two = page.evaluate('''() => { const l = DM.Lights.list().find((x) => x.name === 'Bright'); const a = DM.Project.active(), b = DM.Routines.create('Other', null);
                b.look = l.id; return [l.id, a.id, b.id, a.look === l.id && !a.lighting, DM.Lights.uses(l.id).length]; }''')
            page.evaluate("DM.App.setMode('library'); DM.Library.open('lights')")
            page.wait_for_timeout(400)
            page.locator('.outfit', has_text='Bright').click()
            page.wait_for_timeout(400)
            page.evaluate("DM.App.lighting.ambient = 0.31; DM.App.lightingChanged()")
            lit = [two[3:], page.evaluate(amb, two[1]), page.evaluate(amb, two[2])]
            page.get_by_role('checkbox', name='New routines start with this').check(force=True)
            lit.append(page.evaluate("(() => { const r = DM.Routines.create('Third', null); const is = r.look; DM.Routines.remove(r.id); return DM.Lights.get(is).name; })()"))
            page.screenshot(path=os.path.join(OUT, f'{name}-lights.png'))
            page.locator('.btn-row').get_by_role('button', name='Bright').click()
            page.locator('.ask').get_by_role('button', name='Delete').click()
            page.locator('.ask').get_by_role('button', name='Delete').click()
            page.wait_for_timeout(400)
            lit += [page.evaluate(amb, two[1]), page.evaluate("[DM.Lights.list().some((l) => l.name === 'Bright'), DM.Lights.base()]")]
            print(f'{name}: saved lights ->', lit)
            if lit != [[True, 2], 0.31, 0.31, 'Bright', 0.31, [False, 'neon']]:
                problems.append(f'{name}: saved lights wrong: {lit}')
            # A preset can be changed: the player's own version stands in for it, in its place, and it can go back.
            page.locator('.outfit', has_text='Ocean').click()
            page.locator('.btn-row').get_by_role('button', name='Edit').click()
            page.locator('.ask').get_by_role('button', name='Edit these lights').click()
            page.wait_for_timeout(1200)
            page.screenshot(path=os.path.join(OUT, f'{name}-edit-lights.png'))
            ocean = "(() => { const at = DM.Lights.list().findIndex((l) => l.name === 'Ocean'), l = DM.Lights.list()[at]; return [at, l.builtIn, l.app, DM.Lights.lighting('ocean').ambient]; })()"
            edit = [page.locator('#deck-body .outfit').count(), page.evaluate(ocean)]
            page.get_by_role('button', name='Done').click()
            edit.append(page.evaluate(ocean))  # nothing changed: as it was
            page.locator('.btn-row').get_by_role('button', name='Edit').click()
            page.locator('.ask').get_by_role('button', name='Edit these lights').click()
            page.evaluate("DM.App.lighting.ambient = 0.66; DM.App.lightingChanged()")
            page.get_by_role('button', name='Done').click()
            page.wait_for_timeout(500)
            page.reload()
            page.wait_for_timeout(1200)
            edit.append(page.evaluate(ocean))
            edit.append(page.evaluate("async () => (await DM.Publish.changes()).filter((c) => c.kind === 'light').map((c) => c.id)"))
            page.evaluate("DM.App.setMode('library'); DM.Library.open('lights')")
            page.wait_for_timeout(400)
            page.locator('.outfit', has_text='Ocean').click()
            page.locator('.btn-row').get_by_role('button', name='Ocean').click()
            page.locator('.ask').get_by_role('button', name='Back to the original').click()
            page.locator('.ask').get_by_role('button', name='Go back').click()
            page.wait_for_timeout(300)
            edit.append(page.evaluate(ocean))
            print(f'{name}: editing a preset light ->', edit)
            if edit != [0, [2, False, True, 0.42], [2, True, False, 0.42], [2, False, True, 0.66], ['ocean', 'saved'], [2, True, False, 0.42]]:
                problems.append(f'{name}: editing a preset light wrong: {edit}')
            page.evaluate("(id) => { DM.Routines.remove(id); DM.App.setMode('dance'); }", two[2])
            page.wait_for_timeout(1200)
            # Back to the original: the player's version goes, the card is the built-in one again.
            page.locator('.dance-card-more').nth(1).click()
            page.locator('.ask').get_by_role('button', name='Back to the original').click()
            page.locator('.ask').get_by_role('button', name='Go back').click()
            page.wait_for_timeout(1200)
            st = page.evaluate("[DM.App.state.mode, document.querySelectorAll('.dance-card').length, DM.Routines.list().filter((r) => r.from).map((r) => r.from), DM.Music.playing()]")
            print(f'{name}: back to the original (mode, cards, versions, music) ->', st)
            if st != ['dance', 3, ['dance.seize-the-day.easy'], False]:
                problems.append(f'{name}: back to the original wrong: {st}')
        if action == 'publish':
            # A dance with a filmed clip, its own light and its own dancer goes into a file from the dev menu, is built
            # into the app, and dances the same on a phone that has never seen any of it.
            page.goto(base + 'play.html?mode=dance')
            page.evaluate('''async () => {
                await DM.Dancers.ready();
                const l = DM.Lights.add('Red', Object.assign(DM.Lights.lighting('neon'), { ambient: 0.31 }));
                const r = new DM.Takes.Recorder(DM.App.skel); for (let i = 0; i < 300; i++) r.add(i / 30, DM.Moves.pose(DM.Moves.list()[0], i / 15), null);
                const t = r.toTake('My clip'); await DM.Takes.save(t);
                const d = DM.Routines.create('Kitchen dance', 'builtin.seize-the-day'); d.look = l.id;
                DM.Routines.placeTake(d, t, 0, 8, { bpm: 120, takeFrom: 2 });
                DM.Shots.add('Low', 'still', DM.Shots.get('low').view); await DM.Wardrobe.list(); DM.Wardrobe.keepOutfit('Party', DM.Dressing.photo());
                d.dancer = { ...DM.Wardrobe.dressed(), wear: ['builtin.high-tops'], paints: { 'builtin.high-tops': { colour: '#ff0000', trim: null, light: null } } };
                DM.Routines.save(); }''')
            page.goto(base + path)
            page.get_by_role('link', name='Dev').click()
            page.wait_for_timeout(1200)
            page.screenshot(path=os.path.join(OUT, f'{name}-menu.png'))
            # Closing a tool comes back to the menu; closing the menu, to the start screen.
            page.get_by_role('button', name='Space used').click()
            page.locator('.ask').get_by_role('button', name='Close').click()
            page.get_by_role('button', name='Publish changes').wait_for()
            page.locator('.ask').get_by_role('button', name='Close').click()
            page.wait_for_url('**/index.html')
            page.get_by_role('link', name='Dev').click()
            page.get_by_role('button', name='Publish changes').click()
            page.locator('.publish-list').wait_for()
            ticks = page.locator('.publish-list .switch').all_inner_texts()
            print(f'{name}: to tick ->', ticks)
            if [x.split('\n')[0] for x in ticks] != ['Kitchen dance', 'Red', 'Low', 'Party']:
                problems.append(f'{name}: the wrong things to publish: {ticks}')
            page.locator('.publish-list').get_by_role('button', name='Medium').click()
            page.screenshot(path=os.path.join(OUT, f'{name}-how.png'))
            page.locator('.ask').get_by_role('button', name='Make the file').click()
            with page.expect_download() as got:
                page.locator('.ask').get_by_role('button', name='Save it').click()
            page.get_by_role('link', name='Open GitHub').wait_for()
            page.screenshot(path=os.path.join(OUT, f'{name}-github.png'))
            app = os.path.join(OUT, 'published')
            shutil.rmtree(app, ignore_errors=True)
            for f in ('content/dances.json', 'content/shared.js', 'content/moves.json', 'music/library.json', 'wardrobe/library.json'):
                os.makedirs(os.path.join(app, os.path.dirname(f)), exist_ok=True)
                shutil.copy(os.path.join(ROOT, f), os.path.join(app, f))
            got.value.save_as(os.path.join(app, got.value.suggested_filename))
            subprocess.run([sys.executable, '-I', os.path.join(ROOT, 'tools/bake_dance.py'), '--root', app, os.path.join(app, got.value.suggested_filename)], check=True)
            look = '''async () => {
                await DM.Dancers.ready(); const all = await DM.Dances.list(); const from = all.find((d) => d.name === 'Kitchen dance');
                const d = DM.Dances.version(from) || DM.Dances.mine(from); await DM.Routines.loadTakes(d);
                const p = DM.Routines.sample(d, 3.3);
                return [all.length, [...document.querySelectorAll('#dance-ui h2')].map((h) => h.textContent).join(), document.querySelectorAll('.dance-card').length,
                    DM.StageSetup.of(d).lighting.ambient, d.dancer.wear.join(), DM.Moves.IDLE !== null && p.rot['upperArm.L'].map((v) => v.toFixed(2)).join(),
                    d.look === DM.Lights.list().find((l) => l.name === 'Red').id, DM.Shots.list().some((s) => s.name === 'Low'), DM.Wardrobe.outfits().list.map((o) => o.name).join(), (await DM.Publish.changes()).length]; }'''
            other = browser.new_context(viewport={'width': size[0], 'height': size[1]}, service_workers='block')
            two = other.new_page()
            two.on('pageerror', lambda e, n=name: problems.append(f'{n}: another phone: {e}'))
            seen = []
            for q in (page, two):
                q.route('**/content/**', lambda route: route.fulfill(path=os.path.join(app, 'content', route.request.url.split('?')[0].split('/content/')[1])))
                q.goto(base + 'play.html?mode=dance')
                q.wait_for_timeout(2500)
                seen.append(q.evaluate(look))
            two.locator('.dance-card', has_text='Kitchen dance').screenshot(path=os.path.join(OUT, f'{name}-card.png'))
            other.close()
            print(f'{name}: here and on another phone ->', seen)
            built = len(json.load(open(os.path.join(ROOT, 'content/dances.json')))['dances']) + 1
            if seen[0] != seen[1] or seen[1][0] != built or seen[1][2] < built or seen[1][3:5] != [0.31, 'builtin.high-tops'] or seen[1][6:] != [True, True, 'Party', 0]:
                problems.append(f'{name}: the published dance is not the same: {seen}')
        if action == 'backup':
            # Everything made here goes into a file, and comes back on another phone: added to what is there, or in its place.
            page.evaluate('''async () => {
                await DM.Dancers.ready(); const W = DM.Wardrobe; await W.wear('builtin.high-tops', true); W.setColour('skin', '#764630'); W.keepOutfit('Party', DM.Dressing.photo());
                const l = DM.Lights.add('Red', Object.assign(DM.Lights.lighting('neon'), { ambient: 0.3 }));
                const r = new DM.Takes.Recorder(DM.App.skel); for (let i = 0; i < 40; i++) r.add(i / 30, DM.Moves.pose(DM.Moves.list()[0], i / 15), null);
                const t = r.toTake('My clip'); await DM.Takes.save(t);
                const d = DM.Routines.create('Clip dance', 'builtin.seize-the-day'); d.look = l.id; DM.Routines.placeTake(d, t, 0, 8, { bpm: 120, takeFrom: 0 }); DM.Routines.save();
                await DM.Takes.saveVideo(new Blob([new Uint8Array(300000)], { type: 'video/mp4' }), 'Film'); DM.DanceUI.showList(); }''')
            page.wait_for_timeout(1000)
            page.evaluate("void DM.Dev.open()")
            page.get_by_role('button', name='Make a backup').click()
            page.wait_for_timeout(500)
            page.screenshot(path=os.path.join(OUT, f'{name}-make.png'))
            page.get_by_text('Filmed videos too').click()
            page.locator('.ask').get_by_role('button', name='Make it').click()
            page.locator('.ask').get_by_role('button', name='Save it').wait_for()
            with page.expect_download() as got:
                page.locator('.ask').get_by_role('button', name='Save it').click()
            zipped = os.path.join(OUT, 'backup.zip')
            got.value.save_as(zipped)
            page.wait_for_timeout(300)
            made = [got.value.suggested_filename.startswith('DanceBreak backup 20'), page.evaluate("DM.BackupUI.last()")[:12]]
            here = '''async () => { const t = (await DM.Takes.list())[0]; const take = t && await DM.Takes.get(t.id); const c = await DM.Backup.now(); const d = DM.Routines.list().find((r) => r.name === 'Clip dance');
                return [c.dances, c.looks, c.lights, c.clips, c.videos, c.videoBytes, !!take && take.poses.length + '/' + DM.Takes.sample(take, 0.5).root.map((v) => v.toFixed(3)).join(), !!d && DM.StageSetup.of(d).lighting.ambient, DM.Wardrobe.look().colours.skin || null]; }'''
            before = page.evaluate(here)
            other = browser.new_context(viewport={'width': size[0], 'height': size[1]}, service_workers='block')
            two = other.new_page()
            two.on('pageerror', lambda e, n=name: problems.append(f'{n}: second phone: {e}'))
            two.goto(base + path)
            two.evaluate("async () => { await DM.Dancers.ready(); DM.Routines.create('Only here', null); }")
            def put_back(replace):
                two.set_input_files('.backup-input', zipped)
                two.locator('.ask').get_by_role('button', name='Put it back').wait_for()
                two.screenshot(path=os.path.join(OUT, f'{name}-put-back.png'))
                if replace:
                    two.get_by_role('button', name='Replace it all').click()
                two.locator('.ask').get_by_role('button', name='Put it back').click()
                if replace:
                    two.locator('.ask').get_by_role('button', name='Replace it all').click()
                two.locator('.ask').get_by_role('button', name='Show my routines').click()
                two.wait_for_timeout(1500)
                two.evaluate("DM.Dancers.ready()")
                return two.evaluate(here)
            added = put_back(False)
            twice = put_back(False)
            instead = put_back(True)
            other.close()
            print(f'{name}: made {made}; here {before}; added {added}; replaced {instead}')
            if made != [True, 'Last backup:'] or before[:6] != [2, 1, 1, 1, 1, 300000] or added != [3] + before[1:] or twice != added or instead != before:
                problems.append(f'{name}: backup wrong: {made} {before} {added} {twice} {instead}')
        if action == 'home':
            # The start screen: the artwork loaded, Start goes to the song list, Puppet and Dev are there.
            st = page.evaluate('''async () => {
                const img = new Image();
                img.src = 'art/start-dance-break-tall.jpg?v=1';
                await img.decode().catch(() => {});
                const start = document.querySelector('.start-btn').getBoundingClientRect();
                return [img.naturalWidth, document.querySelector('.start-btn').getAttribute('href'),
                        [...document.querySelectorAll('.start-games')].map((a) => a.textContent.trim()).join(), start.bottom <= innerHeight && start.top >= 0 && start.width > 200];
            }''')
            print(f'{name}: start screen (art width, start link, games, start in view) ->', st)
            if st != [941, 'play.html?mode=dance', 'Puppet,Dev', True]:
                problems.append(f'{name}: start screen wrong: {st}')
        if action == 'capturing':
            # What the scene looks like while the camera runs (simulated: no real camera here).
            page.evaluate("DM.Editors.open('capture')")
            page.evaluate('''() => {
                DM.App.setPose('live');
                DM.App.setLivePose(DM.TestPoses.testDance(1.0));
            }''')
            page.wait_for_timeout(800)
        if action in ('tap', 'capture', 'take'):
            page.evaluate(f"DM.Editors.open('{dict(tap='avatar', capture='capture', take='library')[action]}')")
            page.wait_for_timeout(200)
        if action == 'capture':
            # Starting the camera offline should give a friendly message, not a crash.
            page.click('#start-camera')
            page.wait_for_timeout(2500)
            msg = page.locator('#deck-body .status-line').inner_text()
            print(f'{name}: status after Start camera ->', msg)
            if 'internet' not in msg:
                problems.append(f'{name}: unexpected camera status: {msg}')
            # Live pose path: the avatar follows a pose pushed by the tracker.
            page.evaluate("DM.App.setPose('live'); DM.App.setLivePose(DM.TestPoses.testDance(1.0))")
            page.wait_for_timeout(300)
        if action == 'take':
            # Record a take from the test dance, as the camera would, and dance it in Play.
            take_id = page.evaluate('''async () => {
                const rec = new DM.Takes.Recorder(DM.App.skel);
                for (let i = 0; i <= 90; i++) rec.add(i / 30, DM.TestPoses.testDance(i / 30 * 2), []);
                const take = rec.toTake('Test take');
                await DM.Takes.save(take);
                DM.App.emit('takes');
                return take.id;
            }''')
            page.wait_for_timeout(400)
            rows = page.locator('.take-row').count()
            print(f'{name}: takes listed ->', rows)
            if rows != 1:
                problems.append(f'{name}: expected 1 take in the list, saw {rows}')
            page.locator('.take-row .row-trail .btn').first.click()
            page.wait_for_timeout(900)
            state = page.evaluate("[DM.App.state.mode, DM.App.state.dance, document.getElementById('sheet-title').textContent, DM.App.state.time > 0]")
            print(f'{name}: after ▶ (stays in the studio, plays in its sheet) ->', state)
            if state != ['make', take_id, 'Test take', True]:
                problems.append(f'{name}: take did not start dancing: {state}')
            # A clip from before heads were tracked properly offers to put it right, once.
            page.evaluate("async (id) => { const t = await DM.Takes.get(id); delete t.head; await DM.Takes.save(t); DM.Sheet.close(); DM.App.emit('takes'); }", take_id)
            page.wait_for_timeout(700)
            page.locator('.take-row .row-trail .btn').first.click()
            page.wait_for_timeout(900)
            page.get_by_role('button', name='Fix the head', exact=True).click()
            page.wait_for_timeout(700)
            fixed = page.evaluate("async (id) => { const t = await DM.Takes.get(id); return [t.head, t.poses.every(Number.isFinite), document.querySelectorAll('.sheet button').length > 0 && ![...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Fix the head')]; }", take_id)
            print(f'{name}: fix the head ->', fixed)
            if fixed != [2, True, True]:
                problems.append(f'{name}: fixing the head went wrong: {fixed}')
        page.screenshot(path=os.path.join(OUT, f'{name}.png'))
        ctx.close()
    browser.close()
srv.shutdown()
print('\n'.join(problems) if problems else 'No errors or missing files.')
sys.exit(1 if problems else 0)
