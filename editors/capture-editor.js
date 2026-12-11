// Capture: the camera watches a dancer, the avatar copies them live, and
// Record saves takes that can be danced in Play.
// The camera only runs while this tab is open in Make mode.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App) return; // the scene failed to start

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

  const { el, button, chips } = DM.UI;
  const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  // ---- Panel (built once and kept, so the live video isn't torn down) ----
  const root = el('div', 'capture');
  const status = el('p', 'capture-status', 'The avatar copies whoever is in front of the camera.');

  // While the camera runs, the scene goes full screen: the camera view floats
  // in a corner, the panel tucks away, and a bar holds Record, Camera off and
  // Settings (which brings the panel back over the scene).
  const preview = el('div', 'capture-preview');
  const video = el('video');
  video.muted = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('muted', '');
  const overlay = el('canvas');
  preview.append(video, overlay);
  const pipCaption = el('div', 'capture-pip-caption', '');
  const pip = el('div', 'capture-pip');
  pip.append(preview, pipCaption);
  pip.hidden = true;
  document.body.append(pip);

  const bar = el('nav', 'capture-bar');
  bar.setAttribute('aria-label', 'Camera controls');
  const barRecord = button('● Record', 'record-round', () => (isRecording() || countdownTimer ? stopRecording() : beginCountdown()));
  const barStop = button('Camera off', 'pill', () => stopCamera());
  const barPanel = button('Settings', 'pill', () => {
    const peek = !document.body.classList.contains('peek');
    document.body.classList.toggle('peek', peek);
    barPanel.classList.toggle('on', peek);
  });
  bar.append(barStop, barRecord, barPanel);
  document.body.append(bar);

  function setCapturing(on) {
    pip.hidden = !on;
    document.body.classList.toggle('capturing', on);
    if (!on) {
      document.body.classList.remove('peek');
      barPanel.classList.remove('on');
    }
  }

  const startBtn = button('Start camera', 'primary wide', () => (running || starting ? stopCamera() : startCamera()));
  const recordBtn = button('● Record', 'record wide', () => (isRecording() || countdownTimer ? stopRecording() : beginCountdown()));
  const recInfo = el('p', 'hint', '');

  // Music to dance to while recording.
  const musicRow = el('div', 'field');
  async function buildMusicRow() {
    const songs = await DM.Songs.list().catch(() => []);
    if (settings.musicId && !songs.some((s) => s.id === settings.musicId)) settings.musicId = null;
    const row = chips('Music while recording', [['', 'None'], ...songs.map((s) => [s.id, s.name])], settings.musicId || '', (v) => {
      settings.musicId = v || null;
      saveSettings();
    });
    musicRow.replaceChildren(...row.childNodes);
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

  const mirrorToggle = el('label', 'toggle');
  const mirrorBox = el('input');
  mirrorBox.type = 'checkbox';
  mirrorBox.checked = settings.mirror;
  mirrorBox.addEventListener('change', () => {
    settings.mirror = App.state.liveMirror = mirrorBox.checked;
    saveSettings();
  });
  mirrorToggle.append(mirrorBox, el('span', null, 'Copy like a mirror'));

  const takesList = el('div', 'takes');

  // Import a mocap file (BVH) as a take, made the same way as a camera take.
  const importInfo = el('p', 'hint', '');
  const fileInput = el('input');
  fileInput.type = 'file';
  fileInput.hidden = true; // no "accept" filter: iPhone greys out .bvh files it doesn't recognise
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    const name = file.name.replace(/\.[^.]+$/, '');
    if (!/\.bvh$/i.test(file.name)) {
      importInfo.textContent = 'That isn’t a .bvh file. Choose a BVH motion file.';
      return;
    }
    importInfo.textContent = `Importing “${name}”…`;
    try {
      const take = DM.BVH.toTake(DM.BVH.parse(await file.text()), App.skel, name);
      await DM.Takes.save(take);
      importInfo.textContent = `Imported “${name}” (${time(take.duration)}). Press ▶ to watch it.`;
      App.emit('takes');
    } catch (err) {
      console.warn(err);
      importInfo.textContent = `Couldn’t import “${name}”: ${err.message || err}`;
    }
  });
  const importBtn = button('Import a mocap file (BVH)…', 'wide', () => fileInput.click());

  // Import a video (from Photos or Files) and process it like a filmed take.
  const videoInput = el('input');
  videoInput.type = 'file';
  videoInput.accept = 'video/*';
  videoInput.hidden = true;
  videoInput.addEventListener('change', () => {
    const file = videoInput.files && videoInput.files[0];
    videoInput.value = '';
    if (file) processVideo(file, file.name.replace(/\.[^.]+$/, '') || 'Video');
  });
  const importVideoBtn = button('Import a video (Photos or Files)…', 'wide', () => {
    if (!busy) videoInput.click();
  });

  // Progress while a video is processed.
  const proc = el('div', 'processing');
  proc.hidden = true;
  const procLabel = el('div', 'processing-label', '');
  const procBar = el('div', 'processing-bar');
  const procFill = el('div', 'processing-fill');
  procBar.append(procFill);
  let cancelProcessing = false;
  const procCancel = button('Stop processing', 'eye', () => (cancelProcessing = true));
  proc.append(procLabel, procBar, procCancel);

  root.append(
    status,
    startBtn,
    el('p', 'hint', 'Prop the phone up, step back until your whole body is in view, and use good light.'),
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
    chips('Moving around', [[0, 'Stay on the spot'], [1, 'Real size'], [2, '2×'], [3, '3×']], settings.travel, (v) => {
      settings.travel = Number(v);
      DM.Live.setTravel(settings.travel);
      saveSettings();
    }),
    button('Centre me here', 'wide', () => DM.Live.recentre()),
    mirrorToggle,
    el('h4', 'group', 'Record'),
    chips('Record as', [['live', 'Live'], ['video', 'Video, then process']], settings.recordAs, (v) => {
      settings.recordAs = v;
      saveSettings();
    }),
    el('p', 'hint', 'Video is more accurate: every frame is tracked carefully after you stop, which takes a minute or two.'),
    musicRow,
    chips('Count in', [[0, 'Off'], [3, '3 s'], [5, '5 s']], settings.countdown, (v) => {
      settings.countdown = Number(v);
      saveSettings();
    }),
    recordBtn,
    recInfo,
    proc,
    el('h4', 'group', 'Takes'),
    takesList,
    importVideoBtn,
    videoInput,
    importBtn,
    fileInput,
    importInfo
  );

  function setStatus(text) {
    if (text === lastStatus) return;
    lastStatus = text;
    status.textContent = text;
    pipCaption.textContent = text;
  }

  function syncButtons() {
    const live = running || starting;
    const startText = live ? 'Stop camera' : 'Start camera';
    if (startBtn.textContent !== startText) startBtn.textContent = startText;
    startBtn.classList.toggle('primary', !live);
    const recText = isRecording() ? '■ Stop and save' : countdownTimer ? 'Cancel' : '● Record';
    importVideoBtn.disabled = busy;
    for (const b of [recordBtn, barRecord]) {
      if (b.textContent !== recText) b.textContent = recText;
      b.disabled = !running || busy;
      b.classList.toggle('on', isRecording());
    }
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
    } catch (err) {
      console.warn(err);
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
      g.moveTo(image[a].x * w, image[a].y * h);
      g.lineTo(image[b].x * w, image[b].y * h);
      g.stroke();
    }
    g.fillStyle = '#ffffff';
    for (let i = 11; i < 33; i++) {
      if (!ok(i)) continue;
      g.beginPath();
      g.arc(image[i].x * w, image[i].y * h, 3, 0, Math.PI * 2);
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
      recInfo.textContent = `Processed “${name}” (${time(take.duration)}). Press ▶ to watch it.`;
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
    const videoById = new Map(videos.map((v) => [v.id, v]));
    if (!rows.length && !waiting.length) {
      takesList.replaceChildren(el('p', 'hint', 'No takes yet. Start the camera and press Record.'));
      return;
    }
    const waitingRows = waiting.map((v) => {
      const row = el('div', 'part-row take-row');
      const label = el('div', 'part-pick');
      label.append(el('span', 'part-name', v.name), el('span', 'take-length', `video · not processed · ${mb(v.size)}`));
      const go = button('Process', 'eye', async () => {
        const full = await DM.Takes.getVideo(v.id);
        if (full) processVideo(full.blob, v.name, { videoId: v.id });
      });
      const del = button('Delete', 'eye danger', async () => {
        if (!confirm(`Delete the video “${v.name}”? This can’t be undone.`)) return;
        await DM.Takes.removeVideo(v.id);
        App.emit('takes');
      });
      row.append(label, go, del);
      return row;
    });
    takesList.replaceChildren(
      ...waitingRows,
      ...rows.map((t) => {
        const row = el('div', 'part-row take-row');
        const name = button('', 'part-pick', async () => {
          const next = prompt('Name this take', t.name);
          if (next && next.trim()) {
            await DM.Takes.rename(t.id, next.trim());
            App.emit('takes');
          }
        });
        const badge = (t.songId ? '♪ ' : '') + (t.source === 'bvh' ? 'mocap · ' : t.source === 'video' ? 'video · ' : '');
        name.append(el('span', 'part-name', t.name), el('span', 'take-length', badge + time(t.duration)));
        const play = button('▶', 'eye', () => {
          stopCamera();
          App.setMode('play');
          App.chooseDance(t.id);
        });
        play.setAttribute('aria-label', `Dance ${t.name}`);
        const del = button('Delete', 'eye danger', async () => {
          if (!confirm(`Delete “${t.name}”? This can’t be undone.`)) return;
          await DM.Takes.remove(t.id);
          if (App.state.dance === t.id) App.chooseDance('test');
          App.emit('takes');
        });
        row.append(name, play, del);
        const v = t.videoId && videoById.get(t.videoId);
        if (!v) return row;
        // Takes made from a video: process it again (with today's settings), or free the space.
        const extra = el('div', 'take-extra');
        extra.append(
          button('Process again', 'eye', async () => {
            const full = await DM.Takes.getVideo(v.id);
            if (full) processVideo(full.blob, t.name, { videoId: v.id });
          }),
          button(`Delete video (${mb(v.size)}), keep the dance`, 'eye', async () => {
            if (!confirm('Delete the video? The dance made from it is kept, but it can’t be processed again.')) return;
            await DM.Takes.removeVideo(v.id);
            App.emit('takes');
          })
        );
        const wrap = el('div', 'take-wrap');
        wrap.append(row, extra);
        return wrap;
      })
    );
  }

  // ---- Wiring -----------------------------------------------------------
  DM.Editors.register({
    id: 'capture',
    label: 'Capture',
    render(panel) {
      panel.append(root);
      buildMusicRow();
      syncButtons();
      refreshTakes();
    },
    leave: stopCamera,
  });

  App.on((what) => {
    if (what === 'mode' && App.state.mode !== 'make') stopCamera();
    if (what === 'takes' && root.isConnected) refreshTakes();
    if (what === 'songs' && root.isConnected) buildMusicRow();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopCamera();
  });
})();
