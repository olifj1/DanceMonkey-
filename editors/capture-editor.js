// Capture: the camera watches a dancer, the avatar copies them live, and
// Record saves takes that can be danced in Play. The deck lists the takes
// (each opens its sheet); while the camera runs it shows the camera view, and
// the bar holds Record, Settings and Camera off.
// The camera only runs while this screen is open in Make mode.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Editors) return; // the scene failed to start

  const SETTINGS_KEY = 'dancemonkey.capture.settings.v1';
  const settings = Object.assign(
    { facing: 'user', model: 'lite', smoothing: 'medium', countdown: 3, mirror: true, travel: 1, recordAs: 'live', music: 'project', recordMode: 'free', clipBars: 'loop', putInRoutine: true },
    DM.Storage.read(SETTINGS_KEY) || {}
  );
  const saveSettings = () => DM.Storage.write(SETTINGS_KEY, settings);
  App.state.liveMirror = settings.mirror;

  const BONES = [
    [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [15, 19], [16, 20],
    [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32],
  ];

  let running = false;
  let starting = false;
  let recorder = null; // a live recording
  let videoRec = null; // a video recording: { mr, chunks, started, timer }
  let busy = false; // processing a video
  const isRecording = () => !!(recorder || videoRec);
  let recSong = null; // { id, start } for the take being recorded to music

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
  const recInfo = el('p', 'hint info', '');
  let recordBtn = null;
  let startBtn = null;

  function setCapturing(on) {
    document.body.classList.toggle('capturing', on);
    if (DM.Editors.isOpen('capture')) DM.Editors.render();
  }

  // Music while recording: the project's song (or none).
  async function musicChips() {
    const song = await DM.Project.song().catch(() => null);
    const name = song ? `${song.name}` : 'The project’s song (none chosen)';
    return chips('Music while recording', [['project', name], ['none', 'No music']], settings.music === 'none' ? 'none' : 'project', (v) => {
      settings.music = v;
      saveSettings();
    });
  }
  // Start the project's song (from `from` seconds); resolves when it is playing (or there is none).
  async function startMusic(from = 0) {
    recSong = null;
    if (settings.music === 'none') return;
    const song = await DM.Project.song().catch(() => null);
    if (!song) return;
    await DM.Music.load(song);
    DM.Music.setRate(1);
    DM.Music.setLoop(false);
    try {
      await DM.Music.play(from);
      recSong = { id: song.id, start: null };
    } catch (err) {
      recInfo.textContent = 'The music couldn’t start; recording without it.';
    }
  }
  function stopMusic() {
    if (recSong || settings.music !== 'none') DM.Music.pause();
  }

  // Import a mocap file (BVH) as a take, made the same way as a camera take.
  const fileInput = el('input');
  fileInput.type = 'file';
  fileInput.hidden = true; // no "accept" filter: iPhone greys out .bvh files it doesn't recognise
  fileInput.className = 'bvh-input';
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    DM.Sheet.close();
    const name = file.name.replace(/\.[^.]+$/, '');
    if (!/\.bvh$/i.test(file.name)) {
      recInfo.textContent = 'That isn’t a .bvh file. Choose a BVH motion file.';
      return;
    }
    recInfo.textContent = `Importing “${name}”…`;
    try {
      const take = DM.BVH.toTake(DM.BVH.parse(await file.text()), App.skel, name);
      take.projectId = DM.Project.id();
      await DM.Takes.save(take);
      recInfo.textContent = `Imported “${name}” (${time(take.duration)}). Tap it below to watch it.`;
      App.emit('takes');
    } catch (err) {
      console.warn(err);
      recInfo.textContent = `Couldn’t import “${name}”: ${err.message || err}`;
    }
  });

  // Import a video (from Photos or Files) and process it like a filmed take.
  const videoInput = el('input');
  videoInput.type = 'file';
  videoInput.accept = 'video/*';
  videoInput.hidden = true;
  videoInput.className = 'video-input';
  videoInput.addEventListener('change', () => {
    const file = videoInput.files && videoInput.files[0];
    videoInput.value = '';
    DM.Sheet.close();
    if (file) processVideo(file, file.name.replace(/\.[^.]+$/, '') || 'Video');
  });
  document.body.append(fileInput, videoInput);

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

  const takesList = el('div', 'list takes');

  // ---- The bar ------------------------------------------------------------------
  function bar(barEl) {
    const live = running || starting;
    if (!live) {
      startBtn = button('Start camera', 'btn primary', () => startCamera(), 'camera');
      startBtn.id = 'start-camera';
      barEl.append(DM.Deck.titleBlock('Capture', 'Dance and the avatar copies you'), iconButton('settings', 'Camera settings', openSettings), startBtn);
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
    barEl.append(recordBtn, mode, el('span', 'bar-spacer'), iconButton('settings', 'Camera settings', openSettings), off);
    syncButtons();
  }

  // ---- The body ------------------------------------------------------------------
  function render(body) {
    if (running || starting) {
      const view = el('div', 'camera-view');
      view.append(status, rangeRow, clipDone, preview, recInfo, duoInfo);
      showRange();
      body.append(view);
      return;
    }
    body.append(status, proc, recInfo, duoInfo, clipDone);
    body.append(section('Takes'), takesList);
    const imports = el('div', 'btn-row');
    imports.append(
      button('Import a video', 'btn', () => !busy && videoInput.click(), 'film'),
      button('Import mocap', 'btn', () => fileInput.click(), 'file')
    );
    body.append(imports, el('p', 'hint', 'Videos come from Photos or Files and are tracked carefully, frame by frame. Mocap files are BVH.'));
    refreshTakes();
  }

  // ---- Settings sheet -----------------------------------------------------------
  async function openSettings() {
    const music = await musicChips();
    DM.Sheet.open({
      id: 'capture-settings',
      title: 'Camera settings',
      sub: 'How the camera watches and records',
      icon: 'settings',
      render(b) {
        b.append(
          row({
            icon: 'phone',
            title: 'Two phones',
            meta: DM.Link.state() === 'open' ? (DM.Link.role() === 'director' ? 'Linked to the camera phone' : 'Linked to the director phone') : 'Link a second phone as a camera',
            on: DM.Link.state() === 'open',
            onClick: () => DM.Pair.open(),
          }),
          chips('Camera', [['user', 'Front'], ['environment', 'Back']], settings.facing, (v) => {
            settings.facing = v;
            saveSettings();
            restartIfRunning();
          }),
          chips('Tracker', [['lite', 'Fast'], ['full', 'Accurate']], settings.model, (v) => {
            settings.model = v;
            saveSettings();
            restartIfRunning();
          }),
          chips('Smoothing', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], settings.smoothing, (v) => {
            settings.smoothing = v;
            DM.Live.setSmoothing(v);
            saveSettings();
          }),
          chips('Moving around', [[0, 'On the spot'], [1, 'Real size'], [2, '2×'], [3, '3×']], settings.travel, (v) => {
            settings.travel = Number(v);
            DM.Live.setTravel(settings.travel);
            saveSettings();
          }),
          toggle('Copy like a mirror', settings.mirror, (on) => {
            settings.mirror = App.state.liveMirror = on;
            saveSettings();
          }),
          button('Centre me here', 'btn wide', () => DM.Live.recentre(), 'target'),
          section('Recording'),
          chips('Record as', [['live', 'Live'], ['video', 'Video, then process']], settings.recordAs, (v) => {
            settings.recordAs = v;
            saveSettings();
          }),
          el('p', 'hint', 'Video is more accurate: every frame is tracked carefully after you stop, which takes a minute or two.'),
          music,
          chips('Clip length', [['loop', 'The Routine’s loop'], [2, '2 bars'], [4, '4 bars'], [8, '8 bars'], [16, '16 bars']], settings.clipBars, (v) => {
            settings.clipBars = v === 'loop' ? 'loop' : Number(v);
            saveSettings();
          }),
          toggle('Put clips in the routine', settings.putInRoutine, (on) => {
            settings.putInRoutine = on;
            saveSettings();
          }),
          el('p', 'hint', 'Clip records just that part of the song (counting in on the music for a bar), stops by itself, and puts the take into the routine at that place. Record it again to try another take: the newest is used, the others are kept.'),
          chips('Count in (no music)', [[0, 'Off'], [3, '3 s'], [5, '5 s']], settings.countdown, (v) => {
            settings.countdown = Number(v);
            saveSettings();
          }),
          el('p', 'hint', 'Prop the phone up, step back until your whole body is in view, and use good light.')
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

  function onFrame(f) {
    if (!running) return;
    if (!f) {
      setStatus('Step into view…');
      drawOverlay(null);
      return;
    }
    drawOverlay(f.image);
    if (!f.pose) {
      setStatus('Step back so your shoulders and hips are in view.');
      return;
    }
    setStatus(isRecording() ? 'Recording' : f.move && f.move.y > 0 ? 'Jump!' : 'Tracking');
    App.setLivePose(f.pose);
    if (recorder) {
      // The song's time at the first frame keeps playback in step with the music.
      if (recSong && recSong.start === null) recSong.start = DM.Music.time();
      recorder.add(f.t, f.pose, f.world);
      const sec = Math.floor(recorder.duration());
      if (sec !== shownSeconds) {
        shownSeconds = sec;
        recInfo.textContent = `Recording ${time(sec)}`;
      }
    }
  }

  function drawOverlay(image) {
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
  function showCount(text) {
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
    return DM.Project.range({ mode: settings.recordMode, bars: settings.clipBars });
  }
  function showRange() {
    const r = currentRange();
    rangeText.textContent = settings.recordMode === 'clip' ? `Clip: ${bars(r.from, r.to)}` : `From bar ${Math.floor(r.from / 4) + 1}, until you stop`;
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
  const clipDone = el('div', 'clip-done');
  clipDone.hidden = true;
  function clipSaved(text, from, to) {
    clipDone.replaceChildren(
      el('span', null, text),
      button('Watch it', 'btn primary', () => {
        stopCamera();
        DM.Deck.open('routines');
        if (DM.RoutineEditor && DM.RoutineEditor.showRange) DM.RoutineEditor.showRange(from, to);
      }, 'play')
    );
    clipDone.hidden = false;
  }

  // ---- Counting in and recording ---------------------------------------------------
  let watch = 0; // animation frame watching the music (count-in beats, the clip's end)
  async function beginCountdown() {
    if (!running) return;
    clipDone.hidden = true;
    const song = settings.music === 'none' ? null : await DM.Project.song().catch(() => null);
    if (settings.recordMode === 'clip' && !song) {
      recInfo.textContent = 'Clip needs the project’s song: choose one in Songs (and Music while recording: the project’s song).';
      return;
    }
    if (!song) {
      // No music: count in seconds, then record until Stop.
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
    if (!plan) await startMusic();
    if (!running) {
      stopMusic();
      return;
    }
    // Linked to a camera phone: always video (both phones film; the second view needs the first).
    if (settings.recordAs === 'video' || DM.Duo.linked()) {
      await startVideoRecording();
      return;
    }
    recorder = new DM.Takes.Recorder(App.skel, { model: settings.model, source: 'live' });
    shownSeconds = -1;
    recInfo.textContent = plan && plan.stop !== null ? `Recording ${bars(plan.from, plan.to)}` : 'Recording 0:00';
    syncButtons();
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
      recInfo.textContent = 'That take was too short to keep.';
      return;
    }
    try {
      const count = (await DM.Takes.list()).length;
      const isClip = was && was.stop !== null;
      const take = rec.toTake(isClip ? `${DM.Project.active().name}: ${bars(was.from, was.to)}` : `Take ${count + 1}`);
      if (recSong && recSong.start !== null) take.song = recSong;
      take.projectId = DM.Project.id();
      if (isClip) take.clip = { from: was.from, to: was.to };
      await DM.Takes.save(take);
      const placed = isClip && take.song && placeClip(take, take.clip, was.song);
      recInfo.textContent = `Saved “${take.name}” (${time(take.duration)}).`;
      if (placed) clipSaved(`Put in the routine at ${bars(was.from, was.to)}.`, was.from, was.to);
      App.emit('takes');
    } catch (err) {
      console.warn(err);
      recInfo.textContent = `The take couldn’t be saved: ${err.message || err}`;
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
    processVideo(blob, name, { song: rec.song, clip, songInfo: p && p.song, pair });
  }
  async function takeName(p) {
    if (p && p.stop !== null) return `${DM.Project.active().name}: ${bars(p.from, p.to)}`;
    return `Take ${(await DM.Takes.list()).length + 1}`;
  }

  // Save the video first (so nothing filmed is lost), then process it into a take.
  // videoId: an already saved video to process again.
  async function processVideo(blob, name, { videoId = null, song = null, projectId = null, clip = null, songInfo = null, pair = null } = {}) {
    if (busy) return;
    busy = true;
    cancelProcessing = false;
    proc.hidden = false;
    let shown = -1;
    const progress = (f, text) => {
      const pc = Math.round(f * 100);
      if (pc === shown && text === procLabel.dataset.text) return;
      shown = pc;
      procLabel.dataset.text = text;
      procLabel.textContent = text === 'Processing' ? `Processing “${name}”… ${pc}%` : text;
      procFill.style.width = `${pc}%`;
    };
    progress(0, `Saving “${name}”…`);
    syncButtons();
    let id = videoId;
    try {
      if (!id) id = await DM.Takes.saveVideo(blob, name, { song, projectId: DM.Project.id(), pair });
      // A two-phone recording: wait for the second camera's video, then put both views together.
      if (pair && !videoId) {
        waitForPair(pair.id, { name, clip, songInfo, blob, song, videoId: id });
        busy = false;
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
      const take = DM.VideoProcess.toTake(frames, App.skel, name, {
        smoothing: settings.smoothing,
        travel: settings.travel,
        aspect,
      });
      if (song) take.song = song;
      take.projectId = projectId || DM.Project.id();
      if (clip) take.clip = clip;
      await DM.Takes.attachVideo(take, id);
      recInfo.textContent = `Processed “${name}” (${time(take.duration)}). Tap it below to watch it.`;
      if (clip && take.song && songInfo && placeClip(take, clip, songInfo)) clipSaved(`Put in the routine at ${bars(clip.from, clip.to)}.`, clip.from, clip.to);
    } catch (err) {
      console.warn(err);
      const kept = id ? ' The video is kept: process it from the list when you’re ready.' : '';
      if (err.message === 'cancelled') recInfo.textContent = `Stopped.${kept}`;
      else if (/fetch|import|load|network|tracker/i.test(String(err.message))) recInfo.textContent = DM.Tracker.explain(err) + kept;
      else recInfo.textContent = `Couldn’t process “${name}”: ${err.message || err}.${kept}`;
    }
    busy = false;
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
      processVideo(job.blob, job.name, { videoId: job.videoId, song: job.song, clip: job.clip, songInfo: job.songInfo });
    }, PAIR_WAIT_MS);
    waiting.set(pairId, job);
  }
  DM.Duo.onReady((pairId) => {
    const job = waiting.get(pairId);
    if (!job) return;
    waiting.delete(pairId);
    clearTimeout(job.timer);
    processPair(pairId, job);
  });
  async function processPair(pairId, { name = 'Take', clip = null, songInfo = null } = {}) {
    if (busy) return;
    busy = true;
    cancelProcessing = false;
    proc.hidden = false;
    let shown = -1;
    const progress = (f, text) => {
      const pc = Math.round(f * 100);
      if (pc === shown && text === procLabel.dataset.text) return;
      shown = pc;
      procLabel.dataset.text = text;
      procLabel.textContent = `${text}… ${pc}%`;
      procFill.style.width = `${pc}%`;
    };
    progress(0, 'Tracking the first video');
    syncButtons();
    try {
      const { take, videoA, videoB, by } = await DM.Fusion.run(pairId, { onProgress: progress, isCancelled: () => cancelProcessing, smoothing: settings.smoothing, skel: App.skel });
      if (!clip && videoA.clip) clip = videoA.clip;
      if (clip) take.clip = clip;
      await DM.Takes.attachVideo(take, videoA.id);
      await DM.Takes.updateVideo(videoB.id, { takeId: take.id });
      const how = by === 'sheet' ? 'placed with the sheet' : 'placed from the dancer (no sheet)';
      recInfo.textContent = `Both views put together into “${take.name}” (${time(take.duration)}, ${how}). Tap it below to watch it.`;
      if (clip && take.song && songInfo && placeClip(take, clip, songInfo)) clipSaved(`Put in the routine at ${bars(clip.from, clip.to)}.`, clip.from, clip.to);
    } catch (err) {
      console.warn(err);
      const kept = ' Both videos are kept: try again from the list, or process one on its own.';
      if (err.message === 'cancelled') recInfo.textContent = `Stopped.${kept}`;
      else if (/fetch|import|load|network|tracker/i.test(String(err.message))) recInfo.textContent = DM.Tracker.explain(err) + kept;
      else recInfo.textContent = `Couldn’t put the two views together: ${err.message || err}.${kept}`;
    }
    busy = false;
    proc.hidden = true;
    syncButtons();
    App.emit('takes');
  }

  const mb = (bytes) => `${Math.max(1, Math.round(bytes / 1e6))} MB`;

  // ---- Takes list (editors/capture-takes.js) -------------------------------------
  const takes = DM.CaptureTakes.init({ list: takesList, processVideo: (...a) => processVideo(...a), processPair: (...a) => processPair(...a), stopCamera: () => stopCamera() });
  const refreshTakes = () => takes.refresh();

  // ---- Wiring -----------------------------------------------------------
  DM.Editors.register({
    id: 'capture',
    order: 30,
    label: 'Capture',
    icon: 'camera',
    accent: '#f97362',
    bar,
    render,
    leave: stopCamera,
  });

  App.on((what) => {
    if ((what === 'takes' || what === 'project') && takesList.isConnected) refreshTakes();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopCamera();
  });

  // For the headless smoke test (no real camera there): pretend the camera runs and feed it frames.
  DM.CaptureEditor = {
    stopCamera: () => stopCamera(),
    // As if a two-phone recording just stopped on this phone (the test can't record with two phones).
    saveOwnPair: (blob, name, pair) => processVideo(blob, name, { pair }),
    facing: () => settings.facing,
    pretend() {
      running = true;
      setCapturing(true);
      DM.Editors.render();
    },
    frame: (f) => onFrame(f),
    state: () => ({ recording: isRecording(), counting: !!countdownTimer, plan, info: recInfo.textContent }),
  };
})();
