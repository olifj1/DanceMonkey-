// DM.Fusion: one dance from two phones' videos.
// Both videos are tracked (DM.VideoProcess.track), put on one clock (the sound line-up), and every body point is
// placed in 3D from where the two cameras see it (triangulation). Where the tracker mixed up left and right in the
// second view, the labelling that agrees with the first view is used. A point seen well by only one camera comes from
// that camera's own 3D guess, placed on the triangulated hips. The cameras come from the calibration sheet or, without
// it, from the body itself (DM.Calibrate.fromBodies). The result has the dancer's true travel and jumps.
//
//   DM.Fusion.cameras({ calib, sizeA, sizeB, framesA, framesB, lag }) → { camA, camB, by: 'sheet' | 'body' } | null
//   DM.Fusion.fuse(framesA, framesB, { camA, camB, lag }) → [{ t, pts: [[x, y, z] | null] × 33, vis: [] }]
//   DM.Fusion.level(fused, { up, toward }) → fused turned so y is up (body fallback) and the floor is y = 0
//   DM.Fusion.toTake(fused, skel, name) → a take (source 'multi')
//   DM.Fusion.run(pairId, { onProgress, isCancelled }) → Promise<{ take, videoA, videoB, by }>
(function () {
  const DM = (window.DM = window.DM || {});
  const C = () => DM.Calibrate.m;
  const SEEN = 0.5;
  // Left / right pairs of the tracker's 33 points, by group (each group can be swapped on its own).
  const GROUPS = {
    face: [[1, 4], [2, 5], [3, 6], [7, 8], [9, 10]],
    arms: [[11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22]],
    legs: [[23, 24], [25, 26], [27, 28], [29, 30], [31, 32]],
  };
  const swapped = (pts, group) => {
    const out = pts.slice();
    for (const [a, b] of GROUPS[group]) {
      out[a] = pts[b];
      out[b] = pts[a];
    }
    return out;
  };

  // ---- Cameras ------------------------------------------------------------------------------
  function scaleCam(c, w, h) {
    const f = c.fx ? c.fx * w : (c.f * w) / c.w;
    return { f, cx: w / 2, cy: h / 2, w, h, R: c.R, t: c.t };
  }
  function cameras({ calib, sizeA, sizeB, framesA, framesB, lag }) {
    if (calib && calib.director && calib.camera) {
      return { camA: scaleCam(calib.director, sizeA[0], sizeA[1]), camB: scaleCam(calib.camera, sizeB[0], sizeB[1]), by: 'sheet' };
    }
    // From the body: pairs of frames at the same moment.
    const pairs = [];
    for (const a of framesA) {
      if (!a.world) continue;
      const b = at(framesB, a.t - lag);
      if (b && b.world) pairs.push({ a: a.world, b: b.world, ai: a.image, bi: b.image });
    }
    const rel = DM.Calibrate.fromBodies(pairs, { wA: sizeA[0], hA: sizeA[1], wB: sizeB[0], hB: sizeB[1] });
    if (!rel) return null;
    const { transpose, mulMV, scale } = C();
    const Rt = transpose(rel.R);
    const fA = DM.Calibrate.guessFocal(sizeA[0], sizeA[1]);
    const fB = DM.Calibrate.guessFocal(sizeB[0], sizeB[1]);
    // World = camera A's axes (y down) for now; `level` turns it upright.
    return {
      camA: { f: fA, cx: sizeA[0] / 2, cy: sizeA[1] / 2, w: sizeA[0], h: sizeA[1], R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] },
      camB: { f: fB, cx: sizeB[0] / 2, cy: sizeB[1] / 2, w: sizeB[0], h: sizeB[1], R: Rt, t: scale(mulMV(Rt, rel.t), -1) },
      by: 'body',
    };
  }
  // The frame nearest time t (tracked frames are 1/30 s apart), or null.
  function at(frames, t) {
    if (!frames.length) return null;
    const dt = frames.length > 1 ? frames[1].t - frames[0].t : 1 / 30;
    const i = Math.round((t - frames[0].t) / dt);
    if (i < 0 || i >= frames.length) return null;
    const f = frames[i];
    return Math.abs(f.t - t) <= dt ? f : null;
  }

  // ---- Triangulation -------------------------------------------------------------------------
  // A point seen at pixel (u, v) by camera c: two linear equations in X.
  function rows(c, u, v, wgt) {
    const P = (r) => [c.f * c.R[r][0], c.f * c.R[r][1], c.f * c.R[r][2], c.f * c.t[r]];
    const P1 = P(0).map((x, i) => x + c.cx * [c.R[2][0], c.R[2][1], c.R[2][2], c.t[2]][i]);
    const P2 = P(1).map((x, i) => x + c.cy * [c.R[2][0], c.R[2][1], c.R[2][2], c.t[2]][i]);
    const P3 = [c.R[2][0], c.R[2][1], c.R[2][2], c.t[2]];
    return [P1.map((x, i) => (u * P3[i] - x) * wgt), P2.map((x, i) => (v * P3[i] - x) * wgt)];
  }
  function triangulate(obs) {
    // obs: [{ c, u, v, w }]; least squares for X (3 unknowns).
    const A = [];
    for (const o of obs) A.push(...rows(o.c, o.u, o.v, o.w));
    const N = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    const b = [0, 0, 0];
    for (const r of A) {
      for (let i = 0; i < 3; i++) {
        b[i] -= r[i] * r[3];
        for (let j = 0; j < 3; j++) N[i][j] += r[i] * r[j];
      }
    }
    return solve3(N, b);
  }
  function solve3(M, b) {
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det(M);
    if (Math.abs(D) < 1e-12) return null;
    return [0, 1, 2].map((k) => det(M.map((r, i) => r.map((x, j) => (j === k ? b[i] : x)))) / D);
  }
  function reproj(c, X, u, v) {
    const { mulMV, add } = C();
    const p = add(mulMV(c.R, X), c.t);
    if (p[2] <= 0) return 1e6;
    return Math.hypot(c.cx + (c.f * p[0]) / p[2] - u, c.cy + (c.f * p[1]) / p[2] - v);
  }

  function fuse(framesA, framesB, { camA, camB, lag }) {
    const out = [];
    const swaps = { face: 0, arms: 0, legs: 0 };
    for (const fa of framesA) {
      const fb = at(framesB, fa.t - lag);
      const A = fa.image;
      let B = fb && fb.image;
      let BW = fb && fb.world;
      if (!A && !B) {
        out.push({ t: fa.t, pts: null, vis: null });
        continue;
      }
      // Left / right in view B: per group, the labelling whose points meet view A's best.
      if (A && B) {
        for (const g of Object.keys(GROUPS)) {
          const cost = (Bs) => {
            let e = 0;
            let n = 0;
            for (const pair of GROUPS[g])
              for (const i of pair) {
                const a = A[i];
                const b = Bs[i];
                if (!a || !b || a.visibility < SEEN || b.visibility < SEEN) continue;
                const obs = [{ c: camA, u: a.x * camA.w, v: a.y * camA.h, w: 1 }, { c: camB, u: b.x * camB.w, v: b.y * camB.h, w: 1 }];
                const X = triangulate(obs);
                if (!X) continue;
                e += Math.min(200, reproj(camA, X, obs[0].u, obs[0].v) + reproj(camB, X, obs[1].u, obs[1].v));
                n++;
              }
            return n ? e / n : Infinity;
          };
          const sw = swapped(B, g);
          if (cost(sw) < cost(B) * 0.7) {
            B = sw;
            if (BW) BW = swapped(BW, g);
            swaps[g]++;
          }
        }
      }
      const pts = new Array(33).fill(null);
      const vis = new Array(33).fill(0);
      for (let i = 0; i < 33; i++) {
        const a = A && A[i];
        const b = B && B[i];
        const obs = [];
        if (a && a.visibility >= SEEN) obs.push({ c: camA, u: a.x * camA.w, v: a.y * camA.h, w: a.visibility });
        if (b && b.visibility >= SEEN) obs.push({ c: camB, u: b.x * camB.w, v: b.y * camB.h, w: b.visibility });
        if (obs.length === 2) {
          const X = triangulate(obs);
          if (X && reproj(camA, X, obs[0].u, obs[0].v) < 0.05 * camA.w && reproj(camB, X, obs[1].u, obs[1].v) < 0.05 * camB.w) {
            pts[i] = X;
            vis[i] = Math.min(a.visibility, b.visibility);
          }
        }
      }
      // Points only one camera sees well: its own 3D guess, placed on the hips found in 3D.
      const hips = pts[23] && pts[24] ? C().scale(C().add(pts[23], pts[24]), 0.5) : null;
      if (hips) {
        for (let i = 0; i < 33; i++) {
          if (pts[i]) continue;
          for (const [img, wld, cam] of [[A, fa.world, camA], [B, BW, camB]]) {
            if (!img || !wld || !img[i] || img[i].visibility < SEEN) continue;
            const { transpose, mulMV, add } = C();
            const mid = [(wld[23].x + wld[24].x) / 2, (wld[23].y + wld[24].y) / 2, (wld[23].z + wld[24].z) / 2];
            pts[i] = add(hips, mulMV(transpose(cam.R), [wld[i].x - mid[0], wld[i].y - mid[1], wld[i].z - mid[2]]));
            vis[i] = img[i].visibility * 0.8;
            break;
          }
        }
      }
      out.push({ t: fa.t, pts: hips ? pts : null, vis: hips ? vis : null });
    }
    out.swaps = swaps;
    return out;
  }

  // ---- Upright and on the floor -----------------------------------------------------------------
  // Turn so `up` is +y (needed for the body fallback, where the world is camera A's axes); then lift so the floor
  // (where the feet usually are) is y = 0. `toward`: a direction the dancer faces, kept as +z.
  function level(fused, { up = null, toward = null } = {}) {
    const { unit, cross, sub, add, scale, dot, mulMV } = C();
    let R = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    if (up) {
      const y = unit(up);
      let z = toward ? unit(sub(toward, scale(y, dot(toward, y)))) : [0, 0, 1];
      const x = unit(cross(y, z));
      z = cross(x, y);
      R = [x, y, z];
    }
    const turned = fused.map((f) => (f.pts ? Object.assign({}, f, { pts: f.pts.map((p) => (p ? mulMV(R, p) : null)) }) : f));
    // The floor: the lowest foot point per frame; the low tenth of those.
    const lows = [];
    for (const f of turned) {
      if (!f.pts) continue;
      let low = Infinity;
      for (const i of [27, 28, 29, 30, 31, 32]) if (f.pts[i]) low = Math.min(low, f.pts[i][1]);
      if (low < Infinity) lows.push(low);
    }
    lows.sort((a, b) => a - b);
    const floor = lows.length ? lows[Math.floor(lows.length * 0.1)] : 0;
    return turned.map((f) => (f.pts ? Object.assign({}, f, { pts: f.pts.map((p) => (p ? add(p, [0, -floor, 0]) : null)) }) : f));
  }
  // The body fallback's up (hips → shoulders, on average) and the way the dancer faces (towards camera A, level).
  function bodyAxes(fused) {
    const { sub, add, scale, unit, cross } = C();
    let up = [0, 0, 0];
    let face = [0, 0, 0];
    for (const f of fused) {
      if (!f.pts || !f.pts[11] || !f.pts[12] || !f.pts[23] || !f.pts[24]) continue;
      const sh = scale(add(f.pts[11], f.pts[12]), 0.5);
      const hp = scale(add(f.pts[23], f.pts[24]), 0.5);
      const u = unit(sub(sh, hp));
      up = add(up, u);
      // Left is +X for the dancer, up is +Y, so forwards = left × up.
      face = add(face, unit(cross(sub(f.pts[11], f.pts[12]), u)));
    }
    return { up: unit(up), toward: unit(face) };
  }

  // ---- Into a take ----------------------------------------------------------------------------------
  function toTake(fused, skel, name, { smoothing = 'medium' } = {}) {
    // Clean like a single video (gaps filled, smoothed both ways), on absolute positions (tracker-style records).
    const frames = fused.map((f) => ({
      t: f.t,
      world: f.pts ? f.pts.map((p, i) => (p ? { x: p[0], y: p[1], z: p[2], visibility: f.vis[i] } : { x: 0, y: 0, z: 0, visibility: 0 })) : null,
      image: null,
    }));
    const cleaned = DM.VideoProcess.clean(frames, { smoothing });
    const centred = cleaned.map((f) => {
      const w = f.world;
      if (!w || w[23].visibility < 0.1 || w[24].visibility < 0.1) return null;
      return w.map((l) => ({ p: [l.x - (w[23].x + w[24].x) / 2, l.y - (w[23].y + w[24].y) / 2, l.z - (w[23].z + w[24].z) / 2], v: l.visibility }));
    });
    const head = { camera: true, level: DM.Retarget.headLevel(centred.filter(Boolean)) };
    const retargeter = new DM.Retarget.Retargeter(skel, DM.TestPoses.stand(), { head });
    const recorder = new DM.Takes.Recorder(skel, { model: 'heavy', source: 'multi' });
    // The avatar's size against the dancer's: hips to ankles.
    const legs = [];
    for (const f of cleaned) {
      const w = f.world;
      if (!w || w[23].visibility < SEEN || w[27].visibility < SEEN) continue;
      legs.push(Math.hypot(w[23].x - w[27].x, w[23].y - w[27].y, w[23].z - w[27].z));
    }
    legs.sort((a, b) => a - b);
    const theirs = legs.length ? legs[Math.floor(legs.length / 2)] : 0.8;
    const ours = legLength(skel);
    const k = ours / theirs;
    let first = null;
    const out = [];
    for (const [i, f] of cleaned.entries()) {
      const w = f.world;
      if (!centred[i]) continue;
      if (first === null) first = f.t;
      const hip = [(w[23].x + w[24].x) / 2, (w[23].y + w[24].y) / 2, (w[23].z + w[24].z) / 2];
      const pose = retargeter.pose(centred[i]);
      if (!pose) continue;
      pose.root[0] = hip[0] * k;
      pose.root[2] = hip[2] * k;
      // Jumps: the lowest foot point above the floor.
      let low = Infinity;
      for (const i of [27, 28, 29, 30, 31, 32]) if (w[i].visibility >= SEEN) low = Math.min(low, w[i].y);
      if (low > 0.03 && low < Infinity) pose.root[1] += (low - 0.03) * k;
      // Tracker-style record of the raw points (hip-centred, the tracker's axes) for later re-retargeting.
      out.push({ t: f.t, pose, raw: w.map((l) => ({ x: l.x - hip[0], y: -(l.y - hip[1]), z: -(l.z - hip[2]), visibility: l.visibility })) });
    }
    if (DM.FootLock) DM.FootLock.apply(skel, out);
    for (const f of out) recorder.add(f.t, f.pose, f.raw);
    if (recorder.frames() < 10) throw new Error('The two videos didn’t see the dancer together clearly enough.');
    const take = recorder.toTake(name);
    // The take starts at its first good frame: `from` is where that is in the first video (for the music's timing).
    take.from = first;
    return take;
  }
  function legLength(skel) {
    const len = (n) => {
      const b = skel.bones[skel.index[n]];
      return b ? Math.hypot(b.tail[0] - b.head[0], b.tail[1] - b.head[1], b.tail[2] - b.head[2]) : 0.4;
    };
    return len('upperLeg.L') + len('lowerLeg.L');
  }

  // ---- The whole job for a saved two-phone pair ------------------------------------------------------------
  async function run(pairId, { onProgress = () => {}, isCancelled = () => false, smoothing = 'medium', skel } = {}) {
    const videos = (await DM.Takes.listVideos()).filter((v) => v.pair && v.pair.id === pairId);
    const vA = videos.find((v) => v.pair.view === 1);
    const vB = videos.find((v) => v.pair.view === 2 && v.pair.clock !== undefined) || videos.find((v) => v.pair.view === 2);
    if (!vA || !vB) throw new Error('Both videos are needed.');
    const [fullA, fullB] = [await DM.Takes.getVideo(vA.id), await DM.Takes.getVideo(vB.id)];
    const part = (from, to, label) => (f) => onProgress(from + (to - from) * f, label);
    const det = Fusion.testDetectors || [null, null]; // the smoke test's made-up trackers
    const ta = await DM.VideoProcess.track(fullA.blob, { onProgress: part(0, 0.48, 'Tracking the first video'), isCancelled, detector: det[0] });
    const tb = await DM.VideoProcess.track(fullB.blob, { onProgress: part(0.48, 0.96, 'Tracking the second video'), isCancelled, detector: det[1] });
    onProgress(0.97, 'Putting the two views together');
    const lineup = vB.pair.lineup || vA.pair.lineup || { lag: 0 };
    const calib = vA.pair.calib || vB.pair.calib || null;
    const cams = cameras({ calib, sizeA: [ta.width, ta.height], sizeB: [tb.width, tb.height], framesA: ta.frames, framesB: tb.frames, lag: lineup.lag });
    if (!cams) throw new Error('Couldn’t work out where the two phones were (no sheet, and the dancer wasn’t seen clearly by both).');
    let fused = fuse(ta.frames, tb.frames, { camA: cams.camA, camB: cams.camB, lag: lineup.lag });
    fused = cams.by === 'body' ? level(fused, bodyAxes(fused)) : level(fused);
    const take = toTake(fused, skel || DM.App.skel, vA.name, { smoothing });
    take.views = { by: cams.by, lineup: lineup.by || 'clock', swaps: fused.swaps };
    if (vA.song) take.song = { id: vA.song.id, start: vA.song.start + (take.from || 0) };
    take.projectId = vA.projectId || null;
    onProgress(1, 'Putting the two views together');
    return { take, videoA: vA, videoB: vB, by: cams.by };
  }

  const Fusion = { cameras, fuse, level, bodyAxes, toTake, run, triangulate, at, GROUPS, testDetectors: null };
  DM.Fusion = Fusion;
})();
