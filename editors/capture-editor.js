// Capture: the camera watches a dancer, the avatar copies them live, and
// Record saves takes that can be danced in Play.
// The camera only runs while this tab is open in Make mode.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App) return; // the scene failed to start

  const SETTINGS_KEY = 'dancemonkey.capture.settings.v1';
  const settings = Object.assign(
    { facing: 'user', model: 'lite', smoothing: 'medium', countdown: 3, mirror: true, travel: 1 },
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
  let recorder = null;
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
  const barRecord = button('● Record', 'record-round', () => (recorder || countdownTimer ? stopRecording() : beginCountdown()));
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
  const recordBtn = button('● Record', 'record wide', () => (recorder || countdownTimer ? stopRecording() : beginCountdown()));
  const recInfo = el('p', 'hint', '');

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
    chips('Count in', [[0, 'Off'], [3, '3 s'], [5, '5 s']], settings.countdown, (v) => {
      settings.countdown = Number(v);
      saveSettings();
    }),
    recordBtn,
    recInfo,
    el('h4', 'group', 'Takes'),
    takesList,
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
    const recText = recorder ? '■ Stop and save' : countdownTimer ? 'Cancel' : '● Record';
    for (const b of [recordBtn, barRecord]) {
      if (b.textContent !== recText) b.textContent = recText;
      b.disabled = !running;
      b.classList.toggle('on', !!recorder);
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
    if (recorder || countdownTimer) stopRecording();
    starting = false;
    running = false;
    DM.Live.stop();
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
    setStatus(recorder ? 'Recording' : f.move && f.move.y > 0 ? 'Jump!' : 'Tracking');
    App.setLivePose(f.pose);
    if (recorder) {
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

  function startRecording() {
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
    const rec = recorder;
    recorder = null;
    syncButtons();
    if (!rec) return;
    if (rec.frames() < 10) {
      recInfo.textContent = 'That take was too short to keep.';
      return;
    }
    try {
      const count = (await DM.Takes.list()).length;
      const take = rec.toTake(`Take ${count + 1}`);
      await DM.Takes.save(take);
      recInfo.textContent = `Saved “${take.name}” (${time(take.duration)}).`;
      App.emit('takes');
    } catch (err) {
      console.warn(err);
      recInfo.textContent = `The take couldn’t be saved: ${err.message || err}`;
    }
  }

  // ---- Takes list ------------------------------------------------------
  async function refreshTakes() {
    let rows;
    try {
      rows = await DM.Takes.list();
    } catch (err) {
      takesList.replaceChildren(el('p', 'hint', 'Takes can’t be saved on this device.'));
      return;
    }
    if (!rows.length) {
      takesList.replaceChildren(el('p', 'hint', 'No takes yet. Start the camera and press Record.'));
      return;
    }
    takesList.replaceChildren(
      ...rows.map((t) => {
        const row = el('div', 'part-row take-row');
        const name = button('', 'part-pick', async () => {
          const next = prompt('Name this take', t.name);
          if (next && next.trim()) {
            await DM.Takes.rename(t.id, next.trim());
            App.emit('takes');
          }
        });
        name.append(el('span', 'part-name', t.name), el('span', 'take-length', (t.source === 'bvh' ? 'mocap · ' : '') + time(t.duration)));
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
        return row;
      })
    );
  }

  // ---- Wiring -----------------------------------------------------------
  DM.Editors.register({
    id: 'capture',
    label: 'Capture',
    render(panel) {
      panel.append(root);
      syncButtons();
      refreshTakes();
    },
    leave: stopCamera,
  });

  App.on((what) => {
    if (what === 'mode' && App.state.mode !== 'make') stopCamera();
    if (what === 'takes' && root.isConnected) refreshTakes();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopCamera();
  });
})();
