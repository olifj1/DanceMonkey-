// DM.Duo: recording on two linked phones at once (see game/link.js).
//
// Director (the studio phone):
//   DM.Duo.linked()                          linked as the director to a camera phone
//   DM.Duo.sync() → Promise<offset>          clock: camera time = director time + offset (best of 8 pings)
//   DM.Duo.start({ pairId, name, song })     the camera phone starts recording now
//   DM.Duo.stop(pairId)                      it stops and sends its video (DM.LinkFiles); the director saves it
//                                            as a video with pair { id, view: 2, start } (start: director clock ms)
// Camera phone:
//   DM.Duo.cameraState()                     'off' | 'ready' | 'recording' | 'sending' | 'sent'
//   DM.Duo.cameraView()                      its preview <video> (the back camera, with sound)
// Events on DM.App: 'duo' (states and transfer progress). DM.Duo.status() gives a line of text for either phone.
(function () {
  const DM = (window.DM = window.DM || {});
  const emit = () => DM.App && DM.App.emit('duo');

  let offset = 0; // camera clock − director clock (ms)
  let syncRtt = null;
  const syncWaits = new Map();
  const starts = new Map(); // pairId -> director-clock start of the camera's recording
  let status = '';

  const send = (m) => DM.Link.send(m);
  const isDirector = () => DM.Link.state() === 'open' && DM.Link.role() === 'director';
  const isCamera = () => DM.Link.state() === 'open' && DM.Link.role() === 'camera';

  // ---- Director --------------------------------------------------------------------------
  async function sync() {
    const samples = [];
    for (let i = 0; i < 8; i++) {
      const a = performance.now();
      const reply = await new Promise((ok) => {
        syncWaits.set(a, ok);
        send({ t: 'clock', a });
        setTimeout(() => ok(null), 1000);
      });
      syncWaits.delete(a);
      if (reply) {
        const now = performance.now();
        samples.push({ rtt: now - a, offset: reply.b - (a + (now - a) / 2) });
      }
    }
    if (!samples.length) throw new Error('The camera phone didn’t answer.');
    samples.sort((x, y) => x.rtt - y.rtt);
    offset = samples[0].offset;
    syncRtt = samples[0].rtt;
    return offset;
  }
  function start({ pairId, name, song = null }) {
    if (!isDirector()) return false;
    starts.set(pairId, null);
    send({ t: 'rec-start', pairId, name, song, at: performance.now() });
    status = 'The camera phone is recording too.';
    emit();
    return true;
  }
  function stop(pairId) {
    if (!isDirector()) return false;
    send({ t: 'rec-stop', pairId });
    status = 'Waiting for the camera phone’s video…';
    emit();
    return true;
  }
  async function received({ blob, meta }) {
    if (!meta || !meta.pairId) return;
    const start = starts.has(meta.pairId) && starts.get(meta.pairId) !== null ? starts.get(meta.pairId) : null;
    const name = `${meta.name || 'Take'} (second camera)`;
    await DM.Takes.saveVideo(blob, name, {
      song: meta.song || null,
      projectId: meta.projectId || (DM.Project ? DM.Project.id() : null),
      pair: { id: meta.pairId, view: 2, start, clock: { offset, rtt: syncRtt }, calib: calibration },
    });
    status = `The second camera’s video arrived (${Math.max(1, Math.round(blob.size / 1e6))} MB). Lining them up…`;
    emit();
    if (DM.App) DM.App.emit('takes');
    await lineUp(meta.pairId);
  }
  const readyFns = [];
  // Line the two videos up by their sound (once both are saved; either may come first).
  async function lineUp(pairId) {
    const l = await DM.AudioAlign.pair(pairId);
    if (!l) return null;
    readyFns.forEach((fn) => fn(pairId, l));
    status =
      l.by === 'sound'
        ? `Both videos are lined up by their sound (${Math.round(Math.abs(l.lag - (l.clockLag || 0)) * 1000)} ms from the clocks’ guess).`
        : 'The sound didn’t match clearly, so the videos are lined up by the clocks (less exact).';
    emit();
    return l;
  }

  // ---- Camera phone ------------------------------------------------------------------------
  let camState = 'off';
  let stream = null;
  let rec = null; // { mr, chunks, pairId, name, song, startedAt }
  let wake = null;
  const view = document.createElement('video');
  view.className = 'duo-view';
  view.setAttribute('playsinline', '');
  view.muted = true;
  const setCam = (s, text) => {
    camState = s;
    status = text;
    emit();
  };
  async function cameraOn() {
    if (stream) return;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      view.srcObject = stream;
      view.play().catch(() => {});
      setCam('ready', 'Ready: recording starts when the director phone records.');
      if (navigator.wakeLock) navigator.wakeLock.request('screen').then((w) => (wake = w)).catch(() => {});
    } catch (err) {
      setCam('off', `The camera couldn’t start: ${err.message || err}`);
    }
  }
  function cameraOff() {
    if (rec) stopRec(false);
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    view.srcObject = null;
    if (wake) wake.release().catch(() => {});
    wake = null;
    camState = 'off';
    emit();
  }
  const pickType = () => ['video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'].find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
  async function startRec(m) {
    if (!stream) await cameraOn();
    if (!stream || rec) return;
    const type = pickType();
    let mr;
    try {
      mr = new MediaRecorder(stream, Object.assign({ videoBitsPerSecond: 2500000 }, type ? { mimeType: type } : {}));
    } catch (err) {
      send({ t: 'rec-failed', pairId: m.pairId, why: String(err.message || err) });
      return setCam('ready', `Couldn’t record: ${err.message || err}`);
    }
    const r = { mr, chunks: [], pairId: m.pairId, name: m.name, song: m.song, startedAt: 0 };
    rec = r;
    mr.addEventListener('dataavailable', (e) => e.data && e.data.size && r.chunks.push(e.data));
    mr.addEventListener('start', () => {
      r.startedAt = performance.now();
      send({ t: 'rec-started', pairId: m.pairId, at: r.startedAt });
    });
    mr.start(1000);
    setCam('recording', 'Recording…');
  }
  async function stopRec(sendIt = true) {
    const r = rec;
    rec = null;
    if (!r) return;
    const stopped = new Promise((ok) => r.mr.addEventListener('stop', ok, { once: true }));
    try {
      r.mr.stop();
    } catch (err) {
      /* already stopped */
    }
    await stopped;
    const blob = new Blob(r.chunks, { type: r.mr.mimeType || 'video/mp4' });
    if (!sendIt || !blob.size) return setCam(stream ? 'ready' : 'off', 'Ready.');
    // A copy stays on this phone too, in case the sending fails.
    if (DM.Takes) DM.Takes.saveVideo(blob, `${r.name || 'Take'} (second camera)`, { song: r.song, pair: { id: r.pairId, view: 2 } }).catch(() => {});
    setCam('sending', 'Sending the video to the director phone… 0%');
    DM.LinkFiles.send(blob, { pairId: r.pairId, name: r.name, song: r.song });
  }

  // ---- Where the cameras are (the printed sheet, game/calibrate.js) ------------------------------------
  let calibration = null; // { director, camera, distance, angle, at }
  let calibWait = null;
  // Director: both phones look for the sheet at once. `video`: this phone's camera, playing (big enough to read it).
  async function findSheet(video) {
    if (!isDirector()) throw new Error('Link the camera phone first.');
    status = 'Both phones are looking for the sheet…';
    emit();
    const theirs = new Promise((ok) => {
      calibWait = ok;
      setTimeout(() => ok(null), 9000);
    });
    send({ t: 'calib-find' });
    const [mine, other] = await Promise.all([DM.Calibrate.search(video, { seconds: 7 }), theirs]);
    calibWait = null;
    if (!mine || !other) {
      status = !mine && !other ? 'Neither phone could see the sheet.' : !mine ? 'This phone couldn’t see the sheet.' : 'The camera phone couldn’t see the sheet.';
      emit();
      return null;
    }
    const { distance, angle } = DM.Calibrate.between(mine, other);
    calibration = { director: mine, camera: other, distance, angle, at: Date.now() };
    status = `Found: the phones are ${distance.toFixed(1)} m apart, looking ${Math.round(angle)}° apart.`;
    emit();
    return calibration;
  }
  async function cameraFind() {
    if (!stream) await cameraOn();
    setCam(camState, 'Looking for the sheet…');
    const cam = await DM.Calibrate.search(view, { seconds: 7 });
    send({ t: 'calib-result', cam });
    setCam(camState, cam ? 'Found the sheet.' : 'Couldn’t see the sheet: is it facing this phone, within about 3 m?');
  }

  // ---- Messages -------------------------------------------------------------------------------
  DM.Link.on((e) => {
    if (e.type === 'state') {
      if (e.state === 'open' && DM.Link.role() === 'camera') cameraOn();
      if (e.state !== 'open' && camState !== 'off' && camState !== 'sending') cameraOff();
      if (e.state === 'open' && DM.Link.role() === 'director') sync().catch(() => {});
      return;
    }
    if (e.type !== 'message') return;
    const m = e.data;
    if (m.t === 'clock') send({ t: 'clock-r', a: m.a, b: performance.now() });
    else if (m.t === 'clock-r') {
      const ok = syncWaits.get(m.a);
      if (ok) ok(m);
    } else if (m.t === 'calib-find' && isCamera()) cameraFind();
    else if (m.t === 'calib-result' && calibWait) calibWait(m.cam || null);
    else if (m.t === 'rec-start' && isCamera()) startRec(m);
    else if (m.t === 'rec-stop' && isCamera()) stopRec(true);
    else if (m.t === 'rec-started') {
      starts.set(m.pairId, m.at - offset);
    } else if (m.t === 'rec-failed') {
      status = `The camera phone couldn’t record: ${m.why}`;
      emit();
    }
  });
  DM.LinkFiles.onFile((f) => received(f).catch((err) => console.warn(err)));
  let shownPc = -1;
  DM.LinkFiles.onProgress((p) => {
    if (p.finished) {
      if (camState === 'sending') setCam(stream ? 'ready' : 'off', 'Sent. Ready for the next take.');
      return;
    }
    const pc = Math.floor((p.done / Math.max(1, p.size)) * 100);
    if (pc === shownPc) return;
    shownPc = pc;
    status = p.dir === 'out' ? `Sending the video to the director phone… ${pc}%` : `Getting the second camera’s video… ${pc}%`;
    emit();
  });

  DM.Duo = {
    linked: isDirector,
    sync,
    start,
    stop,
    offset: () => offset,
    cameraState: () => camState,
    cameraView: () => view,
    cameraOn,
    cameraOff,
    status: () => status,
    startOf: (pairId) => starts.get(pairId),
    lineUp,
    fireReady: (pairId) => readyFns.forEach((fn) => fn(pairId, null)), // tests
    onReady: (fn) => readyFns.push(fn), // fn(pairId, lineup) once both videos are here and lined up
    findSheet,
    calibration: () => calibration,
  };
})();
