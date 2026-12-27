// Processing a video into a take, after it was filmed (more accurate than live).
//
// Live tracking has to keep up with the camera, so it uses a lighter model,
// skips frames when the phone is busy, and can only smooth by looking back
// (which jitters or lags). Here there's no hurry:
//   1. track(video)  every frame (30 a second) with the Heavy model;
//   2. clean(frames) fill short gaps where a body part was lost, then smooth
//      forwards and backwards (no lag, sharp on the beat);
//   3. toTake(...)   retarget and add moving around, exactly as a live take,
//      keeping the raw readings so the video can be processed again later.
//
// A frame is { t, world, image } with the tracker's 33 points ({ x, y, z,
// visibility }), or { t, world: null } when nobody was found.
(function () {
  const DM = (window.DM = window.DM || {});

  const FPS = 30;
  const MAX_GAP = 0.6; // seconds: longer gaps are left as "not seen"
  const SEEN = 0.5;
  const FILLED = 0.6; // visibility given to filled-in points

  // ---- 1. Tracking every frame ---------------------------------------------
  function once(el, type, ms = 8000) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        el.removeEventListener(type, ok);
        reject(new Error(`The video didn't respond (${type}).`));
      }, ms);
      const ok = () => {
        clearTimeout(t);
        resolve();
      };
      el.addEventListener(type, ok, { once: true });
    });
  }

  // blob: a recorded or chosen video. detector(video, timestampMs) -> tracker
  // result; by default the Heavy pose landmarker.
  async function track(blob, { model = 'heavy', onProgress = () => {}, isCancelled = () => false, detector = null } = {}) {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.preload = 'auto';
    // Off screen but in the page: iPhone only decodes videos that are in the page.
    video.style.cssText = 'position:fixed;left:-10px;top:-10px;width:2px;height:2px;opacity:0;pointer-events:none';
    document.body.append(video);
    const url = URL.createObjectURL(blob);
    try {
      video.src = url;
      await once(video, 'loadedmetadata');
      if (!Number.isFinite(video.duration)) {
        // Some recordings don't say how long they are until the end is found.
        video.currentTime = 1e7;
        await once(video, 'durationchange');
        video.currentTime = 0;
      }
      try {
        await video.play();
        video.pause();
      } catch (err) {
        /* muted videos may still refuse to play; seeking still works */
      }
      const duration = video.duration;
      if (!(duration > 0)) throw new Error('The video has no length.');
      onProgress(0, 'Loading the tracker… (needs the internet the first time)');
      const detect = detector || (await (async () => {
        const lm = await DM.Tracker.landmarker('pose', model);
        // The landmarker is kept for the next video too, and its timestamps must keep
        // rising: this video's times start a second after the last one it saw.
        const base = (lm.lastStamp || 0) + 1000;
        return (v, ms) => lm.detectForVideo(v, DM.Tracker.nextStamp(lm, base + ms));
      })());

      const frames = [];
      let failed = 0;
      const count = Math.max(1, Math.floor(duration * FPS));
      for (let i = 0; i < count; i++) {
        if (isCancelled()) throw new Error('cancelled');
        const t = i / FPS;
        if (Math.abs(video.currentTime - t) > 1e-3) {
          const seeked = once(video, 'seeked');
          video.currentTime = t;
          await seeked;
        }
        let res = null;
        try {
          res = detect(video, Math.round(t * 1000) + 1);
        } catch (err) {
          failed++;
          if (failed <= 3) console.warn('Frame failed', i, err);
        }
        if (res && res.worldLandmarks && res.worldLandmarks.length) {
          frames.push({ t, world: copy(res.worldLandmarks[0]), image: copy(res.landmarks[0]) });
        } else {
          frames.push({ t, world: null, image: null });
        }
        if (i % 3 === 0) onProgress((i + 1) / count, 'Processing');
        // Let the page breathe so the progress bar moves.
        if (i % 6 === 5) await new Promise((r) => setTimeout(r, 0));
      }
      onProgress(1, 'Processing');
      // If the tracker refused most frames, say so (rather than "nobody could be seen").
      if (failed > count / 2) throw new Error(`The tracker couldn’t read this video (${failed} of ${count} frames failed). Try again, or close and reopen the app.`);
      return { frames, aspect: video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 4 / 3, width: video.videoWidth, height: video.videoHeight };
    } finally {
      video.removeAttribute('src');
      video.load();
      video.remove();
      URL.revokeObjectURL(url);
    }
  }

  const copy = (pts) => pts.map((l) => ({ x: l.x, y: l.y, z: l.z || 0, visibility: l.visibility ?? 1 }));

  // ---- 2. Cleaning ---------------------------------------------------------------
  // Fill gaps of up to MAX_GAP seconds in each point by joining the good
  // frames either side with a straight line.
  function fillGaps(frames, key) {
    const n = frames.length;
    const out = frames.map((f) => (f[key] ? f[key].map((l) => Object.assign({}, l)) : null));
    for (let p = 0; p < 33; p++) {
      const good = (i) => out[i] && out[i][p].visibility >= SEEN;
      let last = -1;
      for (let i = 0; i < n; i++) {
        if (!good(i)) continue;
        if (last >= 0 && i - last > 1 && frames[i].t - frames[last].t <= MAX_GAP) {
          const a = out[last][p];
          const b = out[i][p];
          for (let k = last + 1; k < i; k++) {
            const f = (frames[k].t - frames[last].t) / (frames[i].t - frames[last].t);
            if (!out[k]) out[k] = new Array(33).fill(null).map(() => ({ x: 0, y: 0, z: 0, visibility: 0 }));
            out[k][p] = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, visibility: FILLED };
          }
        }
        last = i;
      }
    }
    return out;
  }

  // Smooth forwards then backwards, so the result doesn't lag behind the dance.
  function smoothPass(frames, pts, level, backwards) {
    const sm = new DM.Retarget.Smoother(level);
    const T = frames[frames.length - 1].t;
    const out = new Array(frames.length).fill(null);
    for (let k = 0; k < frames.length; k++) {
      const i = backwards ? frames.length - 1 - k : k;
      if (!pts[i]) continue;
      const t = backwards ? T - frames[i].t : frames[i].t;
      out[i] = sm
        .apply(pts[i].map((l) => ({ p: [l.x, l.y, l.z], v: l.visibility })), t)
        .map((q) => ({ x: q.p[0], y: q.p[1], z: q.p[2], visibility: q.v }));
    }
    return out;
  }
  function smoothBothWays(frames, pts, level) {
    return smoothPass(frames, smoothPass(frames, pts, level, false), level, true);
  }

  // Each smoothing pass is about half as strong as the live one, so two passes
  // together come out about the same, but centred in time.
  const HALF = { low: 'low', medium: 'low', high: 'medium' };

  function clean(frames, { smoothing = 'medium' } = {}) {
    const level = HALF[smoothing] || 'low';
    const world = smoothBothWays(frames, fillGaps(frames, 'world'), level);
    const image = smoothBothWays(frames, fillGaps(frames, 'image'), level);
    return frames.map((f, i) => ({ t: f.t, world: world[i], image: image[i], raw: f.world }));
  }

  // ---- 3. Into a take ---------------------------------------------------------------
  function toTake(frames, skel, name, { smoothing = 'medium', travel = 1, aspect = 4 / 3, source = 'video', model = 'heavy', footLock = true } = {}) {
    const cleaned = clean(frames, { smoothing });
    const seen = cleaned.map((f) => f.world && DM.Retarget.convert(f.world, f.image));
    const head = { camera: true, level: DM.Retarget.headLevel(seen.filter(Boolean)) };
    const retargeter = new DM.Retarget.Retargeter(skel, DM.TestPoses.stand(), { head });
    const mover = new DM.Travel({ amount: travel || 1 });
    const recorder = new DM.Takes.Recorder(skel, { model, source });
    const out = [];
    for (const [i, f] of cleaned.entries()) {
      if (!f.world) continue;
      const pose = retargeter.pose(seen[i]);
      if (!pose) continue;
      const move = f.image ? mover.update(f.image, f.world, f.t, aspect) : null;
      if (move) {
        if (travel > 0) {
          pose.root[0] += move.x;
          pose.root[2] += move.z;
        }
        pose.root[1] += move.y;
      }
      out.push({ t: f.t, pose, raw: f.raw || f.world });
    }
    // Planted feet stay put (DM.FootLock), then into the take.
    if (DM.FootLock && footLock) DM.FootLock.apply(skel, out);
    for (const f of out) recorder.add(f.t, f.pose, f.raw);
    if (recorder.frames() < 10) throw new Error('Nobody could be seen clearly enough in the video.');
    return recorder.toTake(name);
  }

  // A take made from a camera before 0.32.0, with its head worked out again from the points kept in it. Only the
  // head and neck change.
  function redoHead(take, skel) {
    const n = take.times.length;
    const L = take.landmarks;
    const frames = Array.from({ length: n }, (_, f) => ({
      t: take.times[f],
      world: Array.from({ length: 33 }, (_, i) => ({ x: L[(f * 33 + i) * 4], y: L[(f * 33 + i) * 4 + 1], z: L[(f * 33 + i) * 4 + 2], visibility: L[(f * 33 + i) * 4 + 3] })),
      image: null,
    }));
    const seen = clean(frames).map((f) => DM.Retarget.convert(f.world));
    const retargeter = new DM.Retarget.Retargeter(skel, DM.TestPoses.stand(), { head: { camera: true, level: DM.Retarget.headLevel(seen) } });
    const stride = 3 + take.bones.length * 4;
    const poses = take.poses.slice();
    seen.forEach((pts, f) => {
      const pose = retargeter.pose(pts);
      if (pose) for (const bone of ['neck', 'head']) poses.set(pose.rot[bone], f * stride + 3 + take.bones.indexOf(bone) * 4);
    });
    return { ...take, poses, head: 2 };
  }

  DM.VideoProcess = { FPS, track, clean, toTake, redoHead };
})();
