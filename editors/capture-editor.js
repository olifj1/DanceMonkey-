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
    { facing: 'user', model: 'lite', smoothing: 'medium', countdown: 3, mirror: true, travel: 1, recordAs: 'live', musicId: null },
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

  let countdownTimer = 0;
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

  // Music to dance to while recording.
  async function musicChips() {
    const songs = await DM.Songs.list().catch(() => []);
    if (settings.musicId && !songs.some((s) => s.id === settings.musicId)) settings.musicId = null;
    return chips('Music while recording', [['', 'None'], ...songs.map((s) => [s.id, s.name])], settings.musicId || '', (v) => {
      settings.musicId = v || null;
      saveSettings();
    });
  }
  // Start the chosen music from the top; resolves when it is playing (or there is none).
  async function startMusic() {
    recSong = null;
    if (!settings.musicId) return;
    const song = await DM.Songs.get(settings.musicId);
    if (!song) return;
    await DM.Music.load(song);
    DM.Music.setRate(1);
    DM.Music.setLoop(false);
    try {
      await DM.Music.play(0);
      recSong = { id: song.id, start: null };
    } catch (err) {
      recInfo.textContent = 'The music couldn’t start; recording without it.';
    }
  }
  function stopMusic() {
    if (recSong || settings.musicId) DM.Music.pause();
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
    const off = iconButton('power', 'Camera off', () => stopCamera());
    off.id = 'camera-off';
    barEl.append(recordBtn, el('span', 'bar-spacer'), iconButton('settings', 'Camera settings', openSettings), off);
    syncButtons();
  }

  // ---- The body ------------------------------------------------------------------
  function render(body) {
    if (running || starting) {
      const view = el('div', 'camera-view');
      view.append(status, preview, recInfo);
      body.append(view);
      return;
    }
    body.append(status, proc, recInfo);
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
          chips('Count in', [[0, 'Off'], [3, '3 s'], [5, '5 s']], settings.countdown, (v) => {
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

  function beginCountdown() {
    if (!running) return;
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
  }

  async function startRecording() {
    await startMusic();
    if (!running) {
      stopMusic();
      return;
    }
    if (settings.recordAs === 'video') {
      startVideoRecording();
      return;
    }
    recorder = new DM.Takes.Recorder(App.skel, { model: settings.model, source: 'live' });
    shownSeconds = -1;
    recInfo.textContent = 'Recording 0:00';
    syncButtons();
  }

  async function stopRecording() {
    if (countdownTimer) {
      clearTimeout(countdownTimer);
      countdownTimer = 0;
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
    recorder = null;
    stopMusic();
    syncButtons();
    if (!rec) return;
    if (rec.frames() < 10) {
      recInfo.textContent = 'That take was too short to keep.';
      return;
    }
    try {
      const count = (await DM.Takes.list()).length;
      const take = rec.toTake(`Take ${count + 1}`);
      if (recSong && recSong.start !== null) take.song = recSong;
      await DM.Takes.save(take);
      recInfo.textContent = `Saved “${take.name}” (${time(take.duration)}).`;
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

  function startVideoRecording() {
    const stream = DM.Tracker.stream();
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
    const rec = { mr, chunks: [], started: performance.now(), timer: 0, song: null };
    mr.addEventListener('dataavailable', (e) => e.data && e.data.size && rec.chunks.push(e.data));
    mr.start(1000);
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
    const rec = videoRec;
    videoRec = null;
    clearInterval(rec.timer);
    stopMusic();
    syncButtons();
    const stopped = new Promise((r) => rec.mr.addEventListener('stop', r, { once: true }));
    try {
      rec.mr.stop();
    } catch (err) {
      /* already stopped */
    }
    await stopped;
    const seconds = (performance.now() - rec.started) / 1000;
    const blob = new Blob(rec.chunks, { type: rec.mr.mimeType || rec.chunks[0]?.type || 'video/mp4' });
    if (seconds < 1 || !blob.size) {
      recInfo.textContent = 'That recording was too short to keep.';
      return;
    }
    // Free the phone for processing.
    stopCamera();
    const count = (await DM.Takes.list()).length;
    processVideo(blob, `Take ${count + 1}`, { song: rec.song });
  }

  // Save the video first (so nothing filmed is lost), then process it into a take.
  // videoId: an already saved video to process again.
  async function processVideo(blob, name, { videoId = null, song = null } = {}) {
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
      if (!id) id = await DM.Takes.saveVideo(blob, name, { song });
      else if (!song) song = ((await DM.Takes.getVideo(id)) || {}).song || null;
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
      await DM.Takes.attachVideo(take, id);
      recInfo.textContent = `Processed “${name}” (${time(take.duration)}). Tap it below to watch it.`;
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

  const mb = (bytes) => `${Math.max(1, Math.round(bytes / 1e6))} MB`;

  // ---- Takes list ------------------------------------------------------
  let refreshes = 0; // two refreshes can overlap: only the newest may draw
  let videoById = new Map();
  async function refreshTakes() {
    const my = ++refreshes;
    let rows;
    let videos = [];
    try {
      rows = await DM.Takes.list();
      videos = await DM.Takes.listVideos();
      if (my !== refreshes) return;
    } catch (err) {
      takesList.replaceChildren(el('p', 'hint', 'Takes can’t be saved on this device.'));
      return;
    }
    const waiting = videos.filter((v) => !v.takeId);
    videoById = new Map(videos.map((v) => [v.id, v]));
    if (!rows.length && !waiting.length) {
      takesList.replaceChildren(empty('camera', 'No takes yet. Start the camera and press Record.'));
      return;
    }
    takesList.replaceChildren(
      ...waiting.map((v) => {
        const r = row({ icon: 'film', title: v.name, meta: `Video · not processed · ${mb(v.size)}`, onClick: () => videoSheet(v), chevron: true });
        r.classList.add('take-row', 'waiting');
        return r;
      }),
      ...rows.map((t) => {
        const kind = t.source === 'bvh' ? 'Mocap' : t.source === 'video' ? 'Video' : 'Live';
        const play = iconButton('play', `Dance ${t.name}`, (e) => {
          e.stopPropagation();
          takeSheet(t, true);
        });
        const r = row({
          icon: t.source === 'bvh' ? 'file' : t.source === 'video' ? 'film' : 'camera',
          title: t.name,
          meta: `${kind} · ${time(t.duration)}${t.songId ? ' · with music' : ''}${t.videoId && videoById.has(t.videoId) ? ' · video kept' : ''}`,
          onClick: () => takeSheet(t),
          trail: [play],
        });
        r.classList.add('take-row');
        r.dataset.take = t.id;
        return r;
      })
    );
  }

  // ---- A take's sheet: watch it (play, scrub, speed, mirror), rename, process again, delete.
  let watching = null; // { take, raf } while a take's sheet is open
  async function takeSheet(t, autoplay) {
    stopCamera();
    if (watching) cancelAnimationFrame(watching.raf);
    const v = t.videoId && videoById.get(t.videoId);
    await App.chooseDance(t.id);
    App.state.playing = false;
    App.state.time = 0;
    App.setPose('dance');
    App.state.playing = false;
    const clip = App.state.clip;
    const song = clip && clip.song && App.state.song && App.state.song.id === clip.song.id ? App.state.song : null;
    watching = { take: t, raf: 0 };

    const playBtn = iconButton('play', 'Play', () => (App.state.playing ? pauseTake() : playTake()), 'btn round primary');
    playBtn.id = 'take-play';
    const scrub = el('input');
    scrub.type = 'range';
    scrub.min = 0;
    scrub.max = (clip ? clip.duration : t.duration).toFixed(2);
    scrub.step = 0.01;
    scrub.value = 0;
    scrub.id = 'take-scrub';
    scrub.setAttribute('aria-label', 'Where in the take');
    const clock = el('span', 'tl-time', '0:00');
    const fillScrub = () => scrub.style.setProperty('--p', `${(Number(scrub.value) / Number(scrub.max)) * 100}%`);
    scrub.addEventListener('input', () => {
      App.state.time = Number(scrub.value);
      if (song) DM.Music.seek(clip.song.start + App.state.time);
      fillScrub();
    });

    async function playTake() {
      if (App.state.time >= clip.duration - 0.05) App.state.time = 0;
      App.setPose('dance');
      if (song) {
        DM.Music.setRate(App.state.speed);
        DM.Music.setLoop(false);
        try {
          await DM.Music.play(clip.song.start + App.state.time);
        } catch (err) {
          /* plays without the music */
        }
      }
      App.state.playing = true;
    }
    function pauseTake() {
      App.state.playing = false;
      if (DM.Music) DM.Music.pause();
    }
    // Keep the button, the slider and the clock in step (written only when they change).
    let shownIcon = '';
    let shownTime = '';
    function tick() {
      if (!watching) return;
      watching.raf = requestAnimationFrame(tick);
      const icon = App.state.playing ? 'pause' : 'play';
      if (icon !== shownIcon) {
        shownIcon = icon;
        playBtn.replaceChildren(DM.Icons.el(icon, 20));
        playBtn.setAttribute('aria-label', App.state.playing ? 'Pause' : 'Play');
      }
      const now = Math.max(0, Math.min(clip.duration, App.state.time));
      const text = `${time(now)} / ${time(clip.duration)}`;
      if (text !== shownTime) {
        shownTime = text;
        clock.textContent = text;
      }
      if (App.state.playing && Math.abs(Number(scrub.value) - now) > 0.04) {
        scrub.value = now.toFixed(2);
        fillScrub();
      }
    }

    DM.Sheet.open({
      id: 'take',
      title: t.name,
      sub: `${t.source === 'bvh' ? 'Mocap' : t.source === 'video' ? 'Video' : 'Live'} take · ${time(t.duration)}${song ? ' · with its music' : ''}`,
      icon: t.source === 'bvh' ? 'file' : t.source === 'video' ? 'film' : 'camera',
      onClose: () => {
        cancelAnimationFrame(watching ? watching.raf : 0);
        watching = null;
        pauseTake();
        App.state.clip = null;
        App.state.dance = 'test';
        App.setPose('stand');
      },
      render(b) {
        const player = el('div', 'take-player');
        const line = el('div', 'take-line');
        line.append(playBtn, scrub);
        player.append(line, clock);
        b.append(player);
        b.append(
          DM.UI.seg([[0.5, '½ speed'], [0.75, '¾ speed'], [1, 'Full speed']], App.state.speed, (val) => {
            App.setSpeed(Number(val));
            if (DM.Music) DM.Music.setRate(App.state.speed);
          }, 'Speed'),
          toggle('Mirror (swap left and right)', App.state.mirror, (on) => App.setMirror(on))
        );
        b.append(section('This take'));
        const r = el('div', 'btn-row');
        r.style.marginTop = '0';
        r.append(
          button('Rename', 'btn', async () => {
            const next = prompt('Name this take', t.name);
            if (next && next.trim()) {
              await DM.Takes.rename(t.id, next.trim());
              t.name = next.trim();
              DM.Sheet.setTitle(t.name);
              App.emit('takes');
            }
          }, 'pencil'),
          button('Delete', 'btn danger', async () => {
            if (!confirm(`Delete “${t.name}”? This can’t be undone.`)) return;
            DM.Sheet.close();
            await DM.Takes.remove(t.id);
            App.emit('takes');
          }, 'trash')
        );
        b.append(r);
        if (v) {
          b.append(section('Its video'), el('p', 'hint', `The video it was made from is kept (${mb(v.size)}), so it can be processed again with today’s settings.`));
          const extra = el('div', 'take-extra btn-row');
          extra.append(
            button('Process again', 'btn', async () => {
              DM.Sheet.close();
              const full = await DM.Takes.getVideo(v.id);
              if (full) processVideo(full.blob, t.name, { videoId: v.id });
            }, 'refresh'),
            button('Delete the video', 'btn', async () => {
              if (!confirm('Delete the video? The dance made from it is kept, but it can’t be processed again.')) return;
              await DM.Takes.removeVideo(v.id);
              DM.Sheet.close();
              App.emit('takes');
            }, 'trash')
          );
          b.append(extra);
        }
        fillScrub();
      },
    });
    tick();
    if (autoplay) playTake();
  }

  function videoSheet(v) {
    DM.Sheet.open({
      id: 'video',
      title: v.name,
      sub: `Video · not processed yet · ${mb(v.size)}`,
      icon: 'film',
      render(b) {
        b.append(
          el('p', 'hint', 'Processing tracks every frame carefully and turns the video into a dance. It takes a minute or two.'),
          button('Process it now', 'btn primary wide', async () => {
            DM.Sheet.close();
            const full = await DM.Takes.getVideo(v.id);
            if (full) processVideo(full.blob, v.name, { videoId: v.id });
          }, 'wand'),
          button('Delete the video', 'btn danger wide', async () => {
            if (!confirm(`Delete the video “${v.name}”? This can’t be undone.`)) return;
            await DM.Takes.removeVideo(v.id);
            DM.Sheet.close();
            App.emit('takes');
          }, 'trash')
        );
      },
    });
  }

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
    if (what === 'takes' && takesList.isConnected) refreshTakes();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopCamera();
  });
})();
