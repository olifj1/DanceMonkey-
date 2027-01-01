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
  const { v3 } = DM.Math;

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

  // Away in another app, or the screen locked: the phone stops everything, so wait until it's looked at again.
  const shown = () => new Promise((resolve) => {
    if (!document.hidden) return resolve(false);
    const back = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', back);
      setTimeout(() => resolve(true), 400); // the video needs a moment too
    };
    document.addEventListener('visibilitychange', back);
  });
  // To a time in the video; a phone that was away can miss one, so it's asked again.
  async function goTo(video, t) {
    for (let tries = 0; ; tries++) {
      await shown();
      const seeked = once(video, 'seeked', 5000);
      video.currentTime = t;
      try {
        return await seeked;
      } catch (err) {
        if (document.hidden) continue;
        if (tries >= 3) throw err;
        // Nudged awake: played for a moment.
        await video.play().then(() => video.pause()).catch(() => {});
      }
    }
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
      const load = async () => {
        const lm = await DM.Tracker.landmarker('pose', model);
        // The landmarker is kept for the next video too, and its timestamps must keep
        // rising: this video's times start a second after the last one it saw.
        const base = (lm.lastStamp || 0) + 1000;
        return (v, ms) => lm.detectForVideo(v, DM.Tracker.nextStamp(lm, base + ms));
      };
      let detect = detector || (await load());
      let fresh = true; // not given a new tracker yet since it last worked

      const frames = [];
      let failed = 0;
      const count = Math.max(1, Math.floor(duration * FPS));
      for (let i = 0; i < count; i++) {
        if (isCancelled()) throw new Error('cancelled');
        const t = i / FPS;
        await shown();
        if (Math.abs(video.currentTime - t) > 1e-3) await goTo(video, t);
        let res = null;
        try {
          res = detect(video, Math.round(t * 1000) + 1);
          fresh = true;
        } catch (err) {
          // The phone can take the tracker away while it's out of sight: one more is made, and the frame done again.
          if (!detector && fresh) {
            fresh = false;
            DM.Tracker.forget('pose', model);
            detect = await load();
            i--;
            continue;
          }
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
  // Evened over time without lag: a soft average over the frames either side (`wide`: about how many). How near or far
  // a point is was partly guessed, so that is evened more; not a foot's own turn, which the floor gives (game/picture-fit.js).
  const WIDE = { low: 0.7, medium: 1.2, high: 2.5 };
  const DEPTH = 2.6;
  function even(list, wide) {
    const r = Math.ceil(wide * DEPTH * 2.2);
    const bell = (w) => Array.from({ length: r * 2 + 1 }, (_, k) => Math.exp(-((k - r) ** 2) / (2 * w * w)));
    const near = bell(wide);
    const deep = bell(wide * DEPTH);
    const toes = (x, n) => (n < 29 ? x.pts[n].p : v3.sub(x.pts[n].p, x.pts[27 + ((n - 29) % 2)].p));
    const mix = (i, get, own = false) => {
      let sum = 0;
      let far = 0;
      const out = [0, 0, 0];
      for (let k = -r; k <= r; k++) {
        const x = list[i + k];
        if (!x) continue;
        const p = get(x);
        const d = own ? near[k + r] : deep[k + r];
        sum += near[k + r];
        far += d;
        for (let j = 0; j < 3; j++) out[j] += p[j] * (j < 2 ? near[k + r] : d);
      }
      return [out[0] / sum, out[1] / sum, out[2] / far];
    };
    return list.map((x, i) => {
      if (!x) return null;
      const P = x.pts.map((_, n) => mix(i, (y) => toes(y, n), n >= 29));
      for (let n = 29; n < 33; n++) P[n] = v3.add(P[n], P[27 + ((n - 29) % 2)]);
      return {
        ...x,
        pts: x.pts.map((p, n) => ({ p: P[n], v: p.v })),
        hip: mix(i, (y) => y.hip),
        feet: Object.fromEntries(['L', 'R'].map((s) => [s, { ...x.feet[s], at: mix(i, (y) => y.feet[s].at), lift: mix(i, (y) => [y.feet[s].lift, 0, 0])[0] }])),
      };
    });
  }

  function toTake(frames, skel, name, { smoothing = 'medium', travel = 1, aspect = 4 / 3, source = 'video', model = 'heavy' } = {}) {
    const world = fillGaps(frames, 'world');
    const image = fillGaps(frames, 'image');
    const filled = frames.map((f, i) => ({ t: f.t, world: world[i], image: image[i] }));
    const fitter = new DM.PictureFit.Fitter({ aspect, camera: DM.PictureFit.camera(filled, aspect) });
    const mover = new DM.Travel();
    const jumps = [];
    const seen = even(filled.map((f, i) => {
      const move = f.world && f.image ? mover.update(f.image, f.world, f.t, aspect) : null;
      jumps[i] = move ? move.y : 0;
      return f.world && f.image ? fitter.solve({ ...f, jump: jumps[i] }) : null;
    }), WIDE[smoothing] || WIDE.medium);
    const air = jumps.map((_, i) => [0.1, 0.25, 0.3, 0.25, 0.1].reduce((n, w, k) => n + w * (jumps[i + k - 2] || 0), 0));
    const head = { camera: true, level: DM.Retarget.headLevel(seen.filter(Boolean).map((s) => s.pts)) };
    const retargeter = new DM.Retarget.Retargeter(skel, DM.TestPoses.stand(), { head });
    const footing = new DM.Footing(skel, { amount: travel });
    const recorder = new DM.Takes.Recorder(skel, { model, source });
    for (const [i, s] of seen.entries()) {
      const pose = s && retargeter.pose(s.pts);
      if (!pose) continue;
      const [a, b] = [seen[i - 2] ? i - 2 : i, seen[i + 2] ? i + 2 : i];
      footing.place(pose, s, DM.Footing.speeds(seen[a], seen[b], frames[b].t - frames[a].t), frames[i].t, air[i]);
      recorder.add(frames[i].t, pose, frames[i].world || world[i], frames[i].image || image[i]);
    }
    if (recorder.frames() < 10) throw new Error('Nobody could be seen clearly enough in the video.');
    return Object.assign(recorder.toTake(name), { aspect, fit: 2 });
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
