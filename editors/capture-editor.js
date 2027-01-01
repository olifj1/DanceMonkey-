// Capture: filming a dance, live or as a video. The camera watches a dancer, the avatar
// copies them, and Record saves clips. It holds only the clip just made (watch it, add it to
// the routine, retake it, or keep it and carry on); every clip is in the Library, saved the
// moment recording stops. While the camera runs the deck shows the camera view, and the bar
// holds Record, Settings and Camera off.
// It also processes videos, for the Library too (importFile, processVideo, processPair).
// It is also a place of its own (mode 'capture', from the Routines page): no routine is open, so there are no bars to
// record to. It films until Stop (or the end of the song, if one was chosen), and the clip can start a routine.
// The camera only runs while this screen is open.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Editors) return; // the scene failed to start

  const SETTINGS_KEY = 'dancemonkey.capture.settings.v1';
  const settings = Object.assign(
    { facing: 'user', model: 'lite', smoothing: 'medium', countdown: 3, mirror: true, travel: 1, recordAs: 'live', music: 'project', recordMode: 'free', clipBars: 'loop', putInRoutine: true, ownSong: null, compare: false, getReady: true },
    DM.Storage.read(SETTINGS_KEY) || {}
  );
  const saveSettings = () => DM.Storage.write(SETTINGS_KEY, settings);
  App.state.liveMirror = settings.mirror;

  const BONES = [
    [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [15, 19], [16, 20],
    [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32],
  ];

  let running = false;
  let pretending = false; // the smoke test's camera: there from the start
  let starting = false;
  let recorder = null; // a live recording
  let videoRec = null; // a video recording: { mr, chunks, started, timer }
  let busy = false; // processing a video
  const isRecording = () => !!(recorder || videoRec);
  let recSong = null; // { id, start } for the take being recorded to music
  let songClock = null; // looks at the music's clock while recording (game/timing.js)

  let ready = null; // getting ready: { look: DM.GetReady, then }, while whoever dances finds their place
  let countdownTimer = 0; // counting in (seconds without music, or the music's count-in bar)
  let plan = null; // { from, to, start, stop, countFrom, song } for the recording under way (see DM.Project.range)
  let shownSeconds = -1;
  let lastStatus = '';

  const { el, button, iconButton, row, section, chips, toggle, empty, time } = DM.UI;

  // ---- Pieces kept between renders (so the live video isn't torn down) ----
  // While the camera runs, the deck shows the camera view with the tracked
  // body drawn over it, and the bar holds Record, Settings and Camera off.
  const preview = el('div', 'capture-preview');
  const video = el('video');
  video.muted = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('muted', '');
  const overlay = el('canvas');
  preview.append(video, overlay);
  const status = el('div', 'status-line', 'The avatar copies whoever is in front of the camera.');
  const recInfo = el('p', 'hint news', '');
  let recordBtn = null;
  let startBtn = null;

  const isOpen = () => DM.Editors.isOpen('capture') || (App.state.mode === 'capture' && DM.Deck.isOpen('own-capture'));
  const recordMode = () => (App.alone() ? 'free' : settings.recordMode);
  // What plays while recording: the routine's song, or on its own the one chosen here. A promise of it, or null.
  async function songNow() {
    if (App.alone()) return settings.ownSong ? DM.Songs.get(settings.ownSong).catch(() => null) : null;
    return settings.music === 'none' ? null : DM.Project.song().catch(() => null);
  }

  function setCapturing(on) {
    document.body.classList.toggle('capturing', on);
    if (isOpen()) DM.Editors.render();
  }

  // Music while recording: the project's song (or none).
  async function musicChips() {
    if (App.alone()) {
      const songs = await DM.Songs.list().catch(() => []);
      return chips('Music while recording', [['', 'No music'], ...songs.map((s) => [s.id, s.name])], settings.ownSong || '', (v) => {
        settings.ownSong = v || null;
        saveSettings();
        readyMusic();
        if (isOpen()) DM.Editors.render(true);
      });
    }
    const song = await DM.Project.song().catch(() => null);
    const name = song ? `${song.name}` : 'This routine’s song (none chosen)';
    return chips('Music while recording', [['project', name], ['none', 'No music']], settings.music === 'none' ? 'none' : 'project', (v) => {
      settings.music = v;
      saveSettings();
    });
  }
  // Start the project's song (from `from` seconds); resolves when it is playing (or there is none).
  async function startMusic(from = 0) {
    recSong = null;
    const song = await songNow();
    if (!song) return;
    await DM.Music.load(song);
    DM.Music.setRate(1);
    DM.Music.setLoop(false);
    try {
      await DM.Music.play(from);
      recSong = { id: song.id, start: null };
      songClock = DM.Timing.reads();
    } catch (err) {
      recInfo.textContent = 'The music couldn’t start; recording without it.';
    }
  }
  // On its own: the song is loaded before Record is tapped, so the phone lets it start after the count.
  async function readyMusic() {
    const song = await songNow();
    if (song && App.state.mode === 'capture') await DM.Music.load(song).catch(() => {});
  }
  // The routine a new clip belongs to (none outside one).
  const dance = () => (App.alone() ? null : DM.Project.id());
  function stopMusic() {
    if (recSong || settings.music !== 'none') DM.Music.pause();
  }

  // A file chosen in the Library: a mocap file (.bvh), made into a take the same way as a
  // camera take, or a video (from Photos or Files), processed like a filmed one.
  async function importFile(file) {
    const name = file.name.replace(/\.[^.]+$/, '') || 'Video';
    if (/^video\//.test(file.type) || /\.(mp4|mov|m4v|webm)$/i.test(file.name)) {
      if (busy) recInfo.textContent = 'Another video is being processed. Wait for it to finish, then import this one.';
      else await processVideo(file, name);
      return;
    }
    if (!/\.bvh$/i.test(file.name)) {
      recInfo.textContent = 'That isn’t a video or a .bvh mocap file.';
      return;
    }
    recInfo.textContent = `Importing “${name}”…`;
    try {
      const take = DM.BVH.toTake(DM.BVH.parse(await file.text()), App.skel, name);
      take.projectId = dance();
      await DM.Takes.save(take);
      recInfo.textContent = `Imported “${name}” (${time(take.duration)}).`;
      App.emit('takes');
    } catch (err) {
      console.warn(err);
      recInfo.textContent = `Couldn’t import “${name}”: ${err.message || err}`;
    }
  }

  // Progress while a video is processed.
  const proc = el('div', 'processing card');
  proc.hidden = true;
  const procLabel = el('div', 'processing-label', '');
  const procBar = el('div', 'processing-bar');
  const procFill = el('div', 'processing-fill');
  procBar.append(procFill);
  let cancelProcessing = false;
  const procCancel = button('Stop processing', 'btn', () => (cancelProcessing = true), 'stop');
  proc.append(procLabel, procBar, procCancel);
  // It's a while: how long is left, and the screen kept on (a locked phone stops the work).
  let wake = null;
  const keepAwake = async (on) => {
    if (!on) {
      if (wake) wake.release().catch(() => {});
      wake = null;
    } else if (navigator.wakeLock && !document.hidden) wake = await navigator.wakeLock.request('screen').catch(() => null);
  };
  function working(name) {
    let shown = '';
    let began = 0;
    return (f, text) => {
      const pc = Math.round(f * 100);
      if (/^(Processing|Tracking)/.test(text) && f > 0 && !began) began = performance.now() - f * 1000;
      const left = began && f > 0.04 && f < 1 ? ((performance.now() - began) / 1000 / f) * (1 - f) : 0;
      const wait = left > 90 ? ` About ${Math.round(left / 60)} minutes left.` : left > 50 ? ' About a minute left.' : left ? ' Nearly there.' : '';
      const says = /^(Processing|Tracking)/.test(text) ? `${text === 'Processing' ? `Working out “${name}”` : text}… ${pc}%.${wait}` : text;
      if (says === shown) return;
      shown = says;
      procLabel.textContent = says;
      procFill.style.width = `${pc}%`;
    };
  }
  // It didn't work: what happened, and the way to do it again.
  const trouble = el('div', 'clip-done');
  trouble.hidden = true;
  function showTrouble(title, text, again) {
    const words = el('div', 'clip-words');
    words.append(el('strong', null, title), el('span', null, text));
    const line = el('div', 'clip-actions');
    const shut = (fn) => () => {
      trouble.hidden = true;
      if (fn) fn();
    };
    line.append(...(again ? [button('Try again', 'btn primary', shut(again), 'refresh')] : []), button('Later', 'btn', shut()));
    trouble.replaceChildren(words, line);
    trouble.hidden = false;
    recInfo.textContent = '';
  }

  // ---- The bar ------------------------------------------------------------------
  function bar(barEl) {
    const live = running || starting;
    if (!live) {
      startBtn = button('Start camera', 'btn primary', () => startCamera(), 'camera');
      startBtn.id = 'start-camera';
      barEl.append(DM.Deck.titleBlock('Capture', 'Film yourself dancing'), iconButton('settings', 'Camera settings', openSettings), startBtn);
      recordBtn = null;
      return;
    }
    recordBtn = button('Record', 'btn rec', () => (isRecording() || countdownTimer ? stopRecording() : beginCountdown()), 'record');
    recordBtn.id = 'record';
    const mode = DM.UI.seg([['free', 'Free'], ['clip', 'Clip']], settings.recordMode, (v) => {
      settings.recordMode = v;
      saveSettings();
      showRange();
    }, 'Record mode');
    mode.id = 'record-mode';
    const off = iconButton('power', 'Camera off', () => stopCamera());
    off.id = 'camera-off';
    barEl.append(recordBtn, ...(App.alone() ? [] : [mode]), el('span', 'bar-spacer'), iconButton('settings', 'Camera settings', openSettings), off);
    syncButtons();
  }

  // ---- The body ------------------------------------------------------------------
  function render(body) {
    if (running || starting) {
      const view = el('div', 'camera-view');
      if (made && !latest.hidden) fillLatest();
      view.append(status, ...(App.alone() ? [] : [rangeRow]), latest, preview, recInfo, duoInfo);
      showRange();
      body.append(view);
      return;
    }
    if (made && !latest.hidden) fillLatest(); // it may have been filmed on the other Capture
    body.append(status, proc, trouble, recInfo, duoInfo, latest);
    const linked = DM.Link.state() === 'open';
    const as = DM.UI.seg([['live', 'Live'], ['video', 'Video']], linked ? 'video' : settings.recordAs, (v) => {
      settings.recordAs = v;
      saveSettings();
    }, 'Record as');
    as.id = 'record-as';
    body.append(DM.UI.about(as, 'record'));
    if (App.alone()) {
      const music = el('div', 'capture-music');
      body.append(music);
      songNow().then((song) => music.append(row({ icon: 'note', title: 'Music', meta: song ? song.name : 'None', onClick: openMusic, chevron: true })));
    }
    body.append(
      row({
        icon: 'phone',
        title: 'Two phones',
        meta: linked ? (DM.Link.role() === 'director' ? 'Linked to the camera phone' : 'Linked to the director phone') : 'Link a second phone as a camera',
        on: linked,
        onClick: () => DM.Pair.open(),
        chevron: true,
      })
    );
  }

  // On its own: just the music to film to.
  async function openMusic() {
    const music = await musicChips();
    DM.Sheet.open({ id: 'capture-music', title: 'Music', sub: 'Plays while you’re filmed', icon: 'note', render: (b) => b.append(music) });
  }

  // ---- Settings sheet -----------------------------------------------------------
  async function openSettings() {
    const music = await musicChips();
    DM.Sheet.open({
      id: 'capture-settings',
      title: 'Camera settings',
      sub: 'How the camera watches and records',
      icon: 'settings',
      about: 'capture-settings',
      render(b) {
        const { about, fold } = DM.UI;
        b.append(
          chips('Camera', [['user', 'Front'], ['environment', 'Back']], settings.facing, (v) => {
            settings.facing = v;
            saveSettings();
            restartIfRunning();
          }),
          about(toggle('Copy like a mirror', settings.mirror, (on) => {
            settings.mirror = App.state.liveMirror = on;
            saveSettings();
          }), 'mirror'),
          button('Centre me here', 'btn wide', () => DM.Live.recentre(), 'target'),
          about(toggle('Wait until I’m in place', settings.getReady, (on) => {
            settings.getReady = on;
            if (!on && ready) {
              const { then } = ready;
              ready = null;
              showCount(null);
              if (then) then();
            }
            saveSettings();
          }), 'get-ready'),
          music,
          chips(App.alone() ? 'Count in' : 'Count in (no music)', [[0, 'Off'], [3, '3 s'], [5, '5 s'], [10, '10 s']], settings.countdown, (v) => {
            settings.countdown = Number(v);
            saveSettings();
          }),
          ...(App.alone() ? [] : [fold('clip', 'Clip options', (box) => box.append(
            about(chips('Clip length', [['loop', 'The loop in Routine'], [2, '2 bars'], [4, '4 bars'], [8, '8 bars'], [16, '16 bars']], settings.clipBars, (v) => {
              settings.clipBars = v === 'loop' ? 'loop' : Number(v);
              saveSettings();
            }), 'clip'),
            about(toggle('Put clips in my routine', settings.putInRoutine, (on) => {
              settings.putInRoutine = on;
              saveSettings();
            }), 'put-in')
          ))]),
          fold('tracking', 'Tracking options', (box) => box.append(
            about(chips('Tracker', [['lite', 'Fast'], ['full', 'Accurate']], settings.model, (v) => {
              settings.model = v;
              saveSettings();
              restartIfRunning();
            }), 'tracker'),
            about(chips('Smoothing', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], settings.smoothing, (v) => {
              settings.smoothing = v;
              DM.Live.setSmoothing(v);
              saveSettings();
            }), 'smoothing'),
            about(chips('Moving around', [[0, 'On the spot'], [1, 'Real size'], [2, '2×'], [3, '3×']], settings.travel, (v) => {
              settings.travel = Number(v);
              DM.Live.setTravel(settings.travel);
              saveSettings();
            }), 'roam'),
            about(toggle('Compare the dancer with you', settings.compare, (on) => {
              settings.compare = on;
              saveSettings();
            }), 'compare')
          ))
        );
      },
    });
  }

  function setStatus(text) {
    if (text === lastStatus) return;
    lastStatus = text;
    status.textContent = text;
    status.classList.toggle('live', running && !isRecording());
    status.classList.toggle('rec', isRecording());
  }

  function syncButtons() {
    if (!recordBtn) return;
    const text = isRecording() ? 'Stop and save' : countdownTimer ? 'Cancel' : 'Record';
    const icon = isRecording() ? 'stop' : 'record';
    if (recordBtn.dataset.text !== text) {
      recordBtn.dataset.text = text;
      recordBtn.replaceChildren(DM.Icons.el(icon, 18), el('span', null, text));
    }
    recordBtn.disabled = !running || busy;
    recordBtn.classList.toggle('on', isRecording());
  }

  // ---- Camera ----------------------------------------------------------
  async function startCamera() {
    if (running || starting) return;
    starting = true;
    syncButtons();
    setCapturing(true);
    preview.classList.toggle('mirrored', settings.facing === 'user');
    try {
      await DM.Live.start({
        skel: App.skel,
        video,
        facing: settings.facing,
        model: settings.model,
        smoothing: settings.smoothing,
        travel: settings.travel,
        onFrame,
        onStatus: setStatus,
      });
      if (!starting) return; // stopped while loading
      running = true;
      App.setPose('live');
      getReady();
      setStatus('Step into view…');
      syncButtons();
    } catch (err) {
      console.warn(err);
      starting = false;
      DM.Live.stop();
      setCapturing(false);
      setStatus(DM.Tracker.explain(err));
    }
    starting = false;
    syncButtons();
  }

  function stopCamera() {
    if (!running && !starting) return;
    if (isRecording() || countdownTimer) stopRecording();
    starting = false;
    running = false;
    pretending = false;
    ready = null;
    showCount(null);
    DM.Live.stop();
    stopMusic();
    setCapturing(false);
    if (App.state.pose === 'live') App.setPose('stand');
    setStatus('Camera off.');
    syncButtons();
  }

  function restartIfRunning() {
    if (!running && !starting) return;
    stopCamera();
    startCamera();
  }

  // Wait until they're in their place: the dancer stands in the middle meanwhile, and starts from there.
  function getReady(then = null) {
    if (!settings.getReady || pretending) return then && then();
    ready = { look: new DM.GetReady(), then };
  }
  // A frame while getting ready: true while it still is.
  function settling(f) {
    if (!ready) return false;
    const { ready: done, say } = ready.look.look(f && f.image, f ? f.t : performance.now() / 1000);
    if (!done) {
      showCount(say, true);
      return true;
    }
    const { then } = ready;
    ready = null;
    DM.Live.recentre();
    if (then) then();
    else {
      showCount('Ready', true);
      setTimeout(() => !countdownTimer && !ready && showCount(null), 900);
    }
    return false;
  }
  function onFrame(f) {
    if (!running) return;
    if (settling(f) && f && f.pose) {
      f.pose.root[0] = f.pose.root[2] = 0;
      if (!recorder) App.setLivePose(f.pose);
    }
    if (!f) {
      setStatus('Step into view…');
      drawOverlay(null);
      return;
    }
    drawOverlay(f.image, settings.compare ? f : null);
    if (!f.pose) {
      setStatus('Step back so your shoulders and hips are in view.');
      return;
    }
    setStatus(ready ? 'Getting ready' : isRecording() ? 'Recording' : f.move && f.move.y > 0 ? 'Jump!' : 'Tracking');
    App.setLivePose(f.pose);
    if (recorder) {
      // The song's time at the first frame keeps playback in step with the music.
      if (recSong && recSong.start === null) recSong.start = DM.Music.time();
      if (recSong && DM.Music.playing()) songClock.add(DM.Music.time(), recorder.t0 === null ? 0 : f.t - recorder.t0);
      recorder.add(f.t, f.pose, f.world, f.image);
      const sec = Math.floor(recorder.duration());
      if (sec !== shownSeconds) {
        shownSeconds = sec;
        recInfo.textContent = `Recording ${time(sec)}`;
      }
    }
  }

  // The dancer's own bones, each drawn from where yours starts: where they lie on yours, the dancer does as you do.
  const DANCER = [['upperArm', 11, 13], ['lowerArm', 13, 15], ['hand', 15, 19], ['upperLeg', 23, 25], ['lowerLeg', 25, 27], ['foot', 27, 31]];
  function dancerLines({ pose, seen }) {
    if (!pose || !seen) return [];
    const { v3, m4 } = DM.Math;
    const mats = DM.Rig.worldMatrices(App.skel, pose);
    const out = [];
    for (const [name, a, b] of DANCER) for (const s of [0, 1]) {
      if (!(seen.pts[a + s].v > 0.5 && seen.pts[b + s].v > 0.5)) continue;
      const i = App.skel.index[`${name}.${s ? 'R' : 'L'}`];
      const bone = App.skel.bones[i];
      const way = v3.norm(v3.sub(m4.point(mats[i], v3.sub(bone.tail, bone.head)), m4.point(mats[i], [0, 0, 0])));
      const from = seen.pts[a + s].p;
      out.push([seen.see(from), seen.see(v3.add(from, v3.scale(way, v3.len(v3.sub(seen.pts[b + s].p, from)))))]);
    }
    return out;
  }
  function drawOverlay(image, compare = null) {
    const w = preview.clientWidth;
    const h = preview.clientHeight;
    // The video is shown whole inside the box (letterboxed), so the body points are
    // placed on the picture's own rectangle, not the box's.
    const vw = video.videoWidth || w;
    const vh = video.videoHeight || h;
    const scale = Math.min(w / vw, h / vh);
    const pw = vw * scale;
    const ph = vh * scale;
    const ox = (w - pw) / 2;
    const oy = (h - ph) / 2;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (overlay.width !== Math.round(w * dpr) || overlay.height !== Math.round(h * dpr)) {
      overlay.width = Math.round(w * dpr);
      overlay.height = Math.round(h * dpr);
    }
    const g = overlay.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    if (!image) return;
    const ok = (i) => image[i] && (image[i].visibility ?? 1) > 0.5;
    g.lineWidth = 3;
    g.strokeStyle = '#ff5fa2';
    g.lineCap = 'round';
    for (const [a, b] of BONES) {
      if (!ok(a) || !ok(b)) continue;
      g.beginPath();
      g.moveTo(ox + image[a].x * pw, oy + image[a].y * ph);
      g.lineTo(ox + image[b].x * pw, oy + image[b].y * ph);
      g.stroke();
    }
    if (compare) {
      g.strokeStyle = '#34d399';
      for (const [a, b] of dancerLines(compare)) {
        g.beginPath();
        g.moveTo(ox + a[0] * pw, oy + a[1] * ph);
        g.lineTo(ox + b[0] * pw, oy + b[1] * ph);
        g.stroke();
      }
    }
    g.fillStyle = '#ffffff';
    for (let i = 11; i < 33; i++) {
      if (!ok(i)) continue;
      g.beginPath();
      g.arc(ox + image[i].x * pw, oy + image[i].y * ph, 3, 0, Math.PI * 2);
      g.fill();
    }
  }

  video.addEventListener('loadedmetadata', () => {
    if (video.videoWidth && video.videoHeight) preview.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
  });

  // ---- Recording -------------------------------------------------------
  const countdownEl = document.getElementById('countdown');
  let counted = '';
  function showCount(text, words = false) {
    if (text === counted) return;
    counted = text;
    countdownEl.classList.toggle('words', words);
    if (text == null) {
      countdownEl.hidden = true;
      return;
    }
    countdownEl.textContent = text;
    countdownEl.hidden = false;
  }

  // ---- Where to record: from the Routine's playhead (Free) or a range of bars (Clip) ----
  const rangeRow = el('div', 'range-row');
  const rangeText = el('span', 'range-text', '');
  const rangeBack = iconButton('prev', 'Earlier', () => moveRange(-1));
  const rangeNext = iconButton('next', 'Later', () => moveRange(1));
  rangeRow.append(rangeBack, rangeText, rangeNext);
  const bars = (from, to) => `bar${to - from > 4 ? 's' : ''} ${Math.floor(from / 4) + 1}${to - from > 4 ? `–${Math.ceil(to / 4)}` : ''}`;
  function currentRange() {
    return DM.Project.range({ mode: recordMode(), bars: settings.clipBars });
  }
  function showRange() {
    const r = currentRange();
    rangeText.textContent = recordMode() === 'clip' ? `Clip: ${bars(r.from, r.to)}` : `From bar ${Math.floor(r.from / 4) + 1}, until you stop`;
  }
  function moveRange(dir) {
    if (isRecording() || countdownTimer) return;
    const r = currentRange();
    const step = settings.recordMode === 'clip' ? r.to - r.from : 4;
    const c = DM.Project.cursor;
    if (settings.recordMode === 'clip' && c.loop && c.loop.on && settings.clipBars === 'loop') {
      const len = c.loop.to - c.loop.from;
      const from = Math.max(0, c.loop.from + dir * len);
      if (DM.RoutineEditor) DM.RoutineEditor.setLoop(from, from + len);
      else c.loop = { on: true, from, to: from + len };
    }
    c.beat = Math.max(0, r.from + dir * step);
    showRange();
  }

  // After a clip: what happened, and a button to see it in the routine.
  // Two phones: what the camera phone is doing (recording, sending its video).
  const duoInfo = el('p', 'duo-info');
  App.on((what) => {
    if (what !== 'duo' || DM.Link.role() !== 'director') return;
    const text = DM.Duo.status();
    if (duoInfo.textContent !== text) duoInfo.textContent = text;
  });
  // The clip just made. It is already in the Library; Retake replaces it, once the new one is saved.
  const latest = el('div', 'clip-done');
  latest.hidden = true;
  let replacing = null; // the take a retake will replace
  let made = null; // { take, placed }: what `latest` is about
  const dismiss = () => (latest.hidden = true);
  function showLatest(take, placed, filmed = true) {
    made = { take, placed, filmed };
    fillLatest();
    latest.hidden = false;
    recInfo.textContent = '';
  }
  function fillLatest() {
    const { take, placed, filmed } = made;
    const inRoutine = placed ? ` · in your routine at ${bars(take.clip.from, take.clip.to)}` : '';
    const words = el('div', 'clip-words');
    const name = el('button', 'clip-name');
    name.type = 'button';
    name.setAttribute('aria-label', `Rename ${take.name}`);
    name.append(el('strong', null, take.name), DM.Icons.el('pencil', 15));
    name.addEventListener('click', async () => {
      const next = await DM.Ask.name({ title: 'Name your clip', value: take.name });
      if (!next || next === take.name) return;
      await DM.Takes.rename(take.id, next);
      take.name = next;
      fillLatest();
      App.emit('takes');
    });
    words.append(name, el('span', null, `${time(take.duration)}${inRoutine}`));
    const act = (text, cls, icon, fn) => {
      const b = button(text, cls, fn, icon);
      b.setAttribute('aria-label', text);
      return b;
    };
    const line = el('div', 'clip-actions');
    line.append(
      act('Watch', 'btn primary', 'play', () => {
        if (!placed || App.alone()) return DM.Clips.open(take, true);
        stopCamera();
        DM.Editors.open('routines');
        if (DM.RoutineEditor) DM.RoutineEditor.showRange(take.clip.from, take.clip.to);
      }),
      act('Make a move', 'btn', 'scissors', () => DM.MoveMaker.open(take)),
      ...(App.alone() ? [act('Make a routine', 'btn', 'plus', () => {
        stopCamera();
        return DM.Clips.newDance(take);
      })] : placed ? [] : [act('Add to my routine', 'btn', 'plus', async () => {
        stopCamera();
        await DM.Clips.addToRoutine(take);
      })]),
      ...(!filmed ? [] : [act('Retake', 'btn', 'reset', async () => {
        replacing = take.id;
        dismiss();
        if (!running) await startCamera();
        if (!running) {
          // No camera: nothing is replaced.
          replacing = null;
          latest.hidden = false;
        } else recInfo.textContent = 'Press Record when you’re ready. The last one is replaced.';
      })]),
      act('Delete', 'btn', 'trash', async () => {
        const used = DM.Routines.usesTake(take.id);
        if (!(await DM.Ask.sure(`Delete “${take.name}”?`, { text: `${used ? `It’s in ${used}, and will be taken out. ` : ''}This can’t be undone.`, yes: 'Delete' }))) return;
        dismiss();
        await DM.Clips.remove(take.id);
      }),
      act('Keep', 'btn', 'check', () => {
        dismiss();
        recInfo.textContent = filmed ? 'It’s in your Library.' : '';
      })
    );
    latest.replaceChildren(words, line);
    latest.dataset.take = take.id;
  }
  async function captured(take, placed, filmed = true) {
    const old = replacing;
    replacing = null;
    if (old && old !== take.id) await DM.Clips.remove(old).catch((err) => console.warn(err));
    showLatest(take, placed, filmed);
  }

  // ---- Counting in and recording ---------------------------------------------------
  let watch = 0; // animation frame watching the music (count-in beats, the clip's end)
  async function beginCountdown() {
    if (!running) return;
    dismiss();
    DM.Music.prime(); // inside the tap, so the music may start after getting ready and the count
    const song = await songNow();
    if (recordMode() === 'clip' && !song) {
      recInfo.textContent = 'Clip needs a song: choose one in Library → Songs, and turn on Music while recording.';
      return;
    }
    countdownTimer = -1;
    syncButtons();
    getReady(() => (countdownTimer === -1 ? countIn(song) : null));
  }
  async function countIn(song) {
    if (!song || App.alone()) {
      // No bars to count in on: count seconds, then (with its song from the start, if there is one) record until Stop.
      plan = null;
      let left = settings.countdown;
      const tick = () => {
        if (left <= 0) {
          countdownTimer = 0;
          showCount(null);
          startRecording();
          return;
        }
        showCount(String(left));
        left -= 1;
        countdownTimer = setTimeout(tick, 1000);
      };
      tick();
      syncButtons();
      return;
    }
    // With music: the song starts a bar before the part to record and counts it in on the beat.
    const range = currentRange();
    plan = Object.assign(range, DM.Project.times(range, song), { song });
    countdownTimer = -1;
    syncButtons();
    await startMusic(plan.countFrom);
    if (!running || countdownTimer !== -1) return stopMusic();
    if (!recSong) {
      countdownTimer = 0;
      plan = null;
      syncButtons();
      return;
    }
    const spb = 60 / song.bpm;
    let shown = '';
    const loop = () => {
      watch = requestAnimationFrame(loop);
      const t = DM.Music.time();
      if (countdownTimer) {
        const left = plan.start - t;
        if (left > 0.02) {
          const text = String(Math.min(4, Math.ceil(left / spb)));
          if (text !== shown) showCount((shown = text));
          return;
        }
        countdownTimer = 0;
        showCount(null);
        startRecording();
        return;
      }
      // The clip's end: stop by itself.
      if (plan && plan.stop !== null && t >= plan.stop) stopRecording();
      else if (!DM.Music.playing() && isRecording()) stopRecording(); // the song ended
    };
    watch = requestAnimationFrame(loop);
  }

  async function startRecording() {
    DM.Live.recentre(); // whatever is filmed begins in the middle
    if (!plan) await startMusic();
    if (!running) {
      stopMusic();
      return;
    }
    // Linked to a camera phone: always video (both phones film; the second view needs the first).
    if (settings.recordAs === 'video' || DM.Duo.linked()) {
      await startVideoRecording();
      watchEnd();
      return;
    }
    recorder = new DM.Takes.Recorder(App.skel, { model: settings.model, source: 'live' });
    shownSeconds = -1;
    recInfo.textContent = plan && plan.stop !== null ? `Recording ${bars(plan.from, plan.to)}` : 'Recording 0:00';
    syncButtons();
    watchEnd();
  }
  // Recording a whole song without a plan: stop when it ends.
  function watchEnd() {
    if (plan || !recSong || !isRecording()) return;
    const loop = () => {
      if (DM.Music.playing()) watch = requestAnimationFrame(loop);
      else stopRecording();
    };
    watch = requestAnimationFrame(loop);
  }

  // Put a clip's take into the routine where it was recorded (unless turned off).
  function placeClip(take, clip, songInfo) {
    const project = DM.Project.active();
    if (!project || !clip || !songInfo || !settings.putInRoutine) return false;
    const spb = 60 / songInfo.bpm;
    const takeFrom = songInfo.offset + clip.from * spb - take.song.start; // below 0: the first frame came late (it holds)
    DM.Routines.placeTake(project, take, clip.from, clip.to, { bpm: songInfo.bpm, takeFrom });
    DM.Routines.save();
    App.emit('routines');
    return true;
  }

  async function stopRecording() {
    cancelAnimationFrame(watch);
    if (countdownTimer) {
      ready = null;
      clearTimeout(countdownTimer);
      countdownTimer = 0;
      plan = null;
      stopMusic();
      showCount(null);
      recInfo.textContent = '';
      syncButtons();
      return;
    }
    if (videoRec) {
      await stopVideoRecording();
      return;
    }
    const rec = recorder;
    const was = plan;
    recorder = null;
    plan = null;
    stopMusic();
    syncButtons();
    if (!rec) return;
    if (rec.frames() < 10) {
      recInfo.textContent = 'That was too short to keep.';
      return;
    }
    try {
      const isClip = was && was.stop !== null;
      const take = rec.toTake(await takeName(was));
      take.fit = 2;
      take.aspect = video.videoWidth ? video.videoWidth / video.videoHeight : 4 / 3;
      if (recSong && recSong.start !== null) take.song = { id: recSong.id, start: songClock.start(recSong.start) };
      take.projectId = dance();
      if (isClip) take.clip = { from: was.from, to: was.to };
      await DM.Takes.save(take);
      const placed = isClip && take.song && placeClip(take, take.clip, was.song);
      await captured(take, placed);
      App.emit('takes');
    } catch (err) {
      console.warn(err);
      recInfo.textContent = `The clip couldn’t be saved: ${err.message || err}`;
    }
  }

  // ---- Video recording and processing -------------------------------------------
  function pickVideoType() {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
    return ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
  }

  async function startVideoRecording() {
    let stream = DM.Tracker.stream();
    const duo = DM.Duo.linked();
    if (stream && duo) {
      // Sound too, so the two phones' videos can be lined up by it.
      try {
        const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        stream = new MediaStream([...stream.getVideoTracks(), ...mic.getAudioTracks()]);
      } catch (err) {
        duoInfo.textContent = 'No microphone: the two videos will be lined up by the clocks only.';
      }
    }
    if (!stream || !window.MediaRecorder) {
      recInfo.textContent = 'This device can’t record video here. Choose “Live” instead.';
      return;
    }
    const type = pickVideoType();
    let mr;
    try {
      mr = new MediaRecorder(stream, Object.assign({ videoBitsPerSecond: 2500000 }, type ? { mimeType: type } : {}));
    } catch (err) {
      recInfo.textContent = `Video recording couldn’t start: ${err.message || err}`;
      return;
    }
    const rec = { mr, chunks: [], started: performance.now(), timer: 0, song: null, plan, pairId: null, own: stream !== DM.Tracker.stream() ? stream : null };
    mr.addEventListener('dataavailable', (e) => e.data && e.data.size && rec.chunks.push(e.data));
    mr.addEventListener('start', () => (rec.started = performance.now()));
    mr.start(1000);
    if (duo) {
      rec.pairId = `pair-${Date.now().toString(36)}`;
      rec.name = await takeName(plan);
      DM.Duo.start({ pairId: rec.pairId, name: rec.name, song: recSong ? { id: recSong.id, start: DM.Music.time() } : null });
    }
    // The video starts now: note where the music is.
    if (recSong) rec.song = { id: recSong.id, start: DM.Music.time() };
    const look = () => rec.song && DM.Music.playing() && songClock.add(DM.Music.time(), (performance.now() - rec.started) / 1000);
    rec.looks = setInterval(look, 70);
    rec.timer = setInterval(() => {
      recInfo.textContent = `Recording video ${time((performance.now() - rec.started) / 1000)}`;
    }, 500);
    videoRec = rec;
    recInfo.textContent = 'Recording video 0:00';
    syncButtons();
  }

  async function stopVideoRecording() {
    cancelAnimationFrame(watch);
    const rec = videoRec;
    videoRec = null;
    plan = null;
    clearInterval(rec.timer);
    clearInterval(rec.looks);
    if (rec.song) rec.song.start = songClock.start(rec.song.start);
    stopMusic();
    syncButtons();
    const stopped = new Promise((r) => rec.mr.addEventListener('stop', r, { once: true }));
    try {
      rec.mr.stop();
    } catch (err) {
      /* already stopped */
    }
    if (rec.pairId) DM.Duo.stop(rec.pairId);
    await stopped;
    if (rec.own) rec.own.getAudioTracks().forEach((t) => t.stop());
    const seconds = (performance.now() - rec.started) / 1000;
    const blob = new Blob(rec.chunks, { type: rec.mr.mimeType || rec.chunks[0]?.type || 'video/mp4' });
    if (seconds < 1 || !blob.size) {
      recInfo.textContent = 'That recording was too short to keep.';
      return;
    }
    // Free the phone for processing.
    stopCamera();
    const p = rec.plan;
    const clip = p && p.stop !== null ? { from: p.from, to: p.to } : null;
    const name = rec.name || (await takeName(p));
    const pair = rec.pairId ? { id: rec.pairId, view: 1, start: rec.started, calib: DM.Duo.calibration() } : null;
    processVideo(blob, name, { song: rec.song, clip, songInfo: p && p.song, pair, filmed: true });
  }
  async function takeName(p) {
    if (p && p.stop !== null) return `${DM.Project.active().name}: ${bars(p.from, p.to)}`;
    // The next number nobody has: clips that were deleted, or aren't processed yet, count too.
    const names = [...(await DM.Takes.list()), ...(await DM.Takes.listVideos())].map((x) => Number((/^Clip (\d+)\b/.exec(x.name) || [])[1]) || 0);
    return `Clip ${Math.max(0, ...names) + 1}`;
  }

  // Save the video first (so nothing filmed is lost), then process it into a take.
  // videoId: an already saved video to process again. filmed: just now, in Capture.
  async function processVideo(blob, name, { videoId = null, song = null, projectId = null, clip = null, songInfo = null, pair = null, filmed = false } = {}) {
    if (busy) return;
    busy = true;
    cancelProcessing = false;
    proc.hidden = false;
    trouble.hidden = true;
    recInfo.textContent = '';
    keepAwake(true);
    const progress = working(name);
    progress(0, `Saving “${name}”…`);
    syncButtons();
    let id = videoId;
    try {
      if (!id) id = await DM.Takes.saveVideo(blob, name, { song, projectId: dance(), pair });
      // A two-phone recording: wait for the second camera's video, then put both views together.
      if (pair && !videoId) {
        waitForPair(pair.id, { name, clip, songInfo, blob, song, videoId: id });
        busy = false;
        keepAwake(false);
        proc.hidden = true;
        syncButtons();
        App.emit('takes');
        DM.Duo.lineUp(pair.id).catch(() => {}); // it may already be here
        return;
      } else {
        const saved = (await DM.Takes.getVideo(id)) || {};
        if (!song) song = saved.song || null;
        if (!projectId) projectId = saved.projectId || null;
      }
      const { frames, aspect } = await DM.VideoProcess.track(blob, {
        model: 'heavy',
        onProgress: progress,
        isCancelled: () => cancelProcessing,
      });
      // Done again, it stays the same clip: routines and moves that use it keep it.
      const before = videoId && (await DM.Takes.getVideo(id).then((v) => v && v.takeId && DM.Takes.get(v.takeId)));
      const take = DM.VideoProcess.toTake(frames, App.skel, name, {
        smoothing: settings.smoothing,
        travel: settings.travel,
        aspect,
      });
      if (song) take.song = song;
      take.projectId = projectId || dance();
      if (clip) take.clip = clip;
      if (before) for (const k of ['id', 'name', 'created', 'song', 'projectId', 'clip', 'hands', 'feet']) if (before[k] !== undefined) take[k] = before[k];
      await DM.Takes.attachVideo(take, id);
      if (before) DM.Routines.redoneTake(take);
      const placed = !!(clip && take.song && songInfo && placeClip(take, clip, songInfo));
      await captured(take, placed, filmed);
    } catch (err) {
      console.warn(err);
      const again = id && (() => processVideo(blob, name, { videoId: id, song, projectId, clip, songInfo, filmed }));
      const kept = id ? 'The video is safe in the Library, so you can also do this later.' : '';
      if (err.message === 'cancelled') showTrouble('Stopped', kept, again);
      else if (/fetch|import|load|network|tracker/i.test(String(err.message))) showTrouble(`“${name}” isn’t finished`, `${DM.Tracker.explain(err)} ${kept}`, again);
      else if (/respond/.test(String(err.message))) showTrouble(`“${name}” isn’t finished`, `The phone stopped the video part of the way through. ${kept}`, again);
      else showTrouble(`“${name}” isn’t finished`, `${err.message || err} ${kept}`, again);
    }
    busy = false;
    keepAwake(false);
    proc.hidden = true;
    syncButtons();
    App.emit('takes');
  }

  // ---- Two phones: both views into one dance (game/fusion.js) -----------------------
  const waiting = new Map(); // pairId -> { name, clip, songInfo, blob, song, videoId, timer }
  const PAIR_WAIT_MS = 3 * 60 * 1000;
  function waitForPair(pairId, job) {
    recInfo.textContent = `Saved “${job.name}”. Waiting for the second camera’s video…`;
    // If it never comes, process this phone's video on its own.
    job.timer = setTimeout(() => {
      if (!waiting.delete(pairId)) return;
      recInfo.textContent = 'The second camera’s video didn’t come, so this phone’s video is processed on its own.';
      processVideo(job.blob, job.name, { videoId: job.videoId, song: job.song, clip: job.clip, songInfo: job.songInfo, filmed: true });
    }, PAIR_WAIT_MS);
    waiting.set(pairId, job);
  }
  DM.Duo.onReady((pairId) => {
    const job = waiting.get(pairId);
    if (!job) return;
    waiting.delete(pairId);
    clearTimeout(job.timer);
    processPair(pairId, { ...job, filmed: true });
  });
  async function processPair(pairId, { name = 'Clip', clip = null, songInfo = null, filmed = false } = {}) {
    if (busy) return;
    busy = true;
    cancelProcessing = false;
    proc.hidden = false;
    trouble.hidden = true;
    keepAwake(true);
    const progress = working(name);
    progress(0, 'Tracking the first video');
    syncButtons();
    try {
      const { take, videoA, videoB, by } = await DM.Fusion.run(pairId, { onProgress: progress, isCancelled: () => cancelProcessing, smoothing: settings.smoothing, skel: App.skel });
      if (!clip && videoA.clip) clip = videoA.clip;
      if (clip) take.clip = clip;
      await DM.Takes.attachVideo(take, videoA.id);
      await DM.Takes.updateVideo(videoB.id, { takeId: take.id });
      const how = by === 'sheet' ? 'placed with the sheet' : 'placed from the dancer (no sheet)';
      const placed = !!(clip && take.song && songInfo && placeClip(take, clip, songInfo));
      if (filmed) await captured(take, placed);
      recInfo.textContent = `Both views put together into “${take.name}” (${time(take.duration)}, ${how}).`;
    } catch (err) {
      console.warn(err);
      const kept = ' Both videos are kept in the Library: try again there, or process one on its own.';
      if (err.message === 'cancelled') recInfo.textContent = `Stopped.${kept}`;
      else if (/fetch|import|load|network|tracker/i.test(String(err.message))) recInfo.textContent = DM.Tracker.explain(err) + kept;
      else recInfo.textContent = `Couldn’t put the two views together: ${err.message || err}.${kept}`;
    }
    busy = false;
    keepAwake(false);
    proc.hidden = true;
    syncButtons();
    App.emit('takes');
  }

  // ---- Wiring -----------------------------------------------------------
  const screen = {
    label: 'Capture',
    icon: 'camera',
    accent: '#f97362',
    bar,
    render,
    leave() {
      stopCamera();
      replacing = null;
      quiet();
    },
  };
  DM.Editors.register({ ...screen, id: 'capture', order: 12 });
  DM.Editors.register({ ...screen, id: 'own-capture', mode: 'capture', enter: readyMusic });

  // Old news isn't shown again on the next visit (unless a video is still being worked on).
  function quiet() {
    if (!busy && !waiting.size) recInfo.textContent = '';
  }
  // The clip was deleted in the Library, or the phones were linked or unlinked.
  App.on(async (what) => {
    if (what === 'link' && isOpen() && !running && !starting) DM.Editors.render();
    if (what === 'takes' && !latest.hidden && latest.dataset.take && !(await DM.Takes.get(latest.dataset.take).catch(() => true))) dismiss();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopCamera();
    else if (busy) keepAwake(true); // it's let go when the app is left
  });

  DM.CaptureEditor = {
    stopCamera: () => stopCamera(),
    importFile,
    processVideo,
    processPair,
    progress: () => [proc, trouble, recInfo, latest], // what the Library shows of a video being processed
    quiet,
    // For the headless smoke test (no real camera there): pretend the camera runs and feed it frames.
    // As if a two-phone recording just stopped on this phone (the test can't record with two phones).
    saveOwnPair: (blob, name, pair) => processVideo(blob, name, { pair, filmed: true }),
    facing: () => settings.facing,
    pretend(getting = false) {
      running = true;
      pretending = !getting;
      if (getting) getReady();
      setCapturing(true);
      DM.Editors.render();
    },
    frame: (f) => onFrame(f),
    state: () => ({ recording: isRecording(), counting: !!countdownTimer, getting: !!ready, plan, info: recInfo.textContent }),
  };
})();
