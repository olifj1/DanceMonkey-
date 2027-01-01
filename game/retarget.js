// Turns MediaPipe pose landmarks into a pose for our rig.
//
// Input: the 33 "world" landmarks (metres, centred between the hips).
// MediaPipe's axes are image-style: x to the image's right, y down, z away
// from the camera. Ours are Y up and +Z towards the viewer, so a landmark
// (x, y, z) becomes (x, -y, -z). A person facing the camera then faces +Z,
// with their left on +X, exactly like our rest pose.
//
// Only directions are used, so the avatar keeps its own proportions:
//   hips / chest   from the hip and shoulder lines plus the body's up direction
//   spine / neck   halfway between their neighbours
//   head           from the whole face (game/head-track.js)
//   arms, legs,    each bone is turned from where its parent left it to point
//   hands, feet    along the tracked segment (the smallest turn, so no twist)
// Limbs the camera can't see stay in a resting position. The whole body is
// then lowered or raised so the lowest foot touches the floor.
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3, q, m4 } = DM.Math;

  // MediaPipe landmark numbers.
  const LM = {
    nose: 0, earL: 7, earR: 8,
    shoulderL: 11, shoulderR: 12, elbowL: 13, elbowR: 14, wristL: 15, wristR: 16,
    pinkyL: 17, pinkyR: 18, indexL: 19, indexR: 20,
    hipL: 23, hipR: 24, kneeL: 25, kneeR: 26, ankleL: 27, ankleR: 28,
    heelL: 29, heelR: 30, toeL: 31, toeR: 32,
  };
  const SEEN = 0.5; // visibility needed to trust a landmark
  const HOLD = 20; // a lost limb keeps its last pose this many frames (2/3 s at 30 a second)…
  const FADE = 15; // …then eases to the standing pose over this many
  const FLOOR_Y = 0.02; // lowest foot point in the rest pose

  const conj = (r) => [-r[0], -r[1], -r[2], r[3]];

  // Rotation whose X axis is `x` and whose Y axis is as close to `up` as possible.
  function frame(x, up) {
    const X = v3.norm(x);
    const Z = v3.norm(v3.cross(X, up));
    const Y = v3.cross(Z, X);
    return fromBasis(X, Y, Z);
  }

  function fromBasis(X, Y, Z) {
    const m00 = X[0], m01 = Y[0], m02 = Z[0];
    const m10 = X[1], m11 = Y[1], m12 = Z[1];
    const m20 = X[2], m21 = Y[2], m22 = Z[2];
    const tr = m00 + m11 + m22;
    let r;
    if (tr > 0) {
      const s = Math.sqrt(tr + 1) * 2;
      r = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4];
    } else if (m00 > m11 && m00 > m22) {
      const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
      r = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
    } else if (m11 > m22) {
      const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
      r = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s];
    } else {
      const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
      r = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
    }
    return q.normalise(r);
  }

  // Convert MediaPipe landmarks to our axes: [{ p: [x, y, z], v: visibility }]. With the picture's own points
  // too, a face outside the picture counts as unseen: the tracker makes one up.
  function convert(world, image = null) {
    const gone = (i) => image && i <= 10 && image[i] && (image[i].x < 0 || image[i].x > 1 || image[i].y < 0 || image[i].y > 1);
    return world.map((l, i) => ({ p: [l.x, -l.y, -l.z], v: gone(i) ? 0 : l.visibility ?? 1 }));
  }

  // ---- Smoothing: a One Euro filter per coordinate -------------------
  // Little smoothing when moving fast (no lag), more when nearly still (no jitter).
  function OneEuro(minCutoff, beta) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.x = null;
    this.dx = 0;
  }
  const alpha = (cutoff, dt) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
  OneEuro.prototype.filter = function (x, dt) {
    if (this.x === null || !(dt > 0)) {
      this.x = x;
      this.dx = 0;
      return x;
    }
    const dx = (x - this.x) / dt;
    this.dx += alpha(1, dt) * (dx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += alpha(cutoff, dt) * (x - this.x);
    return this.x;
  };

  // Steady when still, quick when moving (a beat is over in half a second: lag shows). How near or far a point is is
  // partly guessed, so that is evened more (DEPTH).
  const SMOOTHING = {
    low: [3, 8],
    medium: [1.5, 5],
    high: [0.8, 1.5],
  };
  const DEPTH = 0.4;

  function Smoother(level = 'medium') {
    this.setLevel(level);
  }
  Smoother.prototype.setLevel = function (level) {
    this.level = SMOOTHING[level] ? level : 'medium';
    this.filters = null;
    this.lastT = null;
  };
  // points: converted landmarks; t: seconds. Returns smoothed copies.
  Smoother.prototype.apply = function (points, t) {
    const [minCutoff, beta] = SMOOTHING[this.level];
    if (!this.filters || this.lastT === null || t - this.lastT > 0.5) {
      this.filters = points.map(() => [1, 1, DEPTH].map((k) => new OneEuro(minCutoff * k, beta * k * k)));
    }
    const dt = this.lastT === null ? 0 : t - this.lastT;
    this.lastT = t;
    return points.map((pt, i) => ({ p: pt.p.map((c, k) => this.filters[i][k].filter(c, dt)), v: pt.v }));
  };

  // ---- Landmarks -> pose ---------------------------------------------
  // head: { camera, level } for points guessed from a camera picture (game/head-track.js).
  function Retargeter(skel, restPose, { head } = {}) {
    this.head = new DM.HeadTrack.Tracker(head);
    this.skel = skel;
    this.rest = restPose || { root: [0, 0, 0], rot: {} };
    this.dir = {};
    for (const b of skel.bones) this.dir[b.name] = v3.norm(v3.sub(b.tail, b.head));
    this.last = {}; // each limb bone's last seen rotation (relative to its parent)
    this.unseen = {}; // calls since each was last seen
  }

  // pts: converted (and usually smoothed) landmarks. Returns a pose, or null
  // when nobody is in view.
  Retargeter.prototype.pose = function (pts) {
    const P = (i) => pts[i].p;
    const seen = (...ids) => ids.every((i) => pts[i] && pts[i].v >= SEEN);
    if (!pts || pts.length < 33) return null;
    if (!(pts[LM.hipL].v > 0.3 || pts[LM.hipR].v > 0.3) || !seen(LM.shoulderL, LM.shoulderR)) return null;

    const mid = (a, b) => v3.scale(v3.add(P(a), P(b)), 0.5);
    const midHip = mid(LM.hipL, LM.hipR);
    const midShoulder = mid(LM.shoulderL, LM.shoulderR);
    const up = v3.sub(midShoulder, midHip);

    const W = {}; // world rotations
    W.hips = frame(v3.sub(P(LM.hipL), P(LM.hipR)), up);
    W.chest = frame(v3.sub(P(LM.shoulderL), P(LM.shoulderR)), up);
    W.spine = q.slerp(W.hips, W.chest, 0.5);
    W.head = this.head.turn(pts, W.chest);
    W.neck = q.slerp(W.chest, W.head, 0.5);

    // A limb the tracker lost: hold its last pose for a moment (HOLD calls, about a second), then ease to the
    // standing pose over FADE calls, instead of snapping to it.
    const shown = new Set();
    const rest = (name, parent) => {
      const n = (this.unseen[name] = (this.unseen[name] || 0) + 1);
      const restLocal = this.rest.rot[name] || [0, 0, 0, 1];
      const last = this.last[name];
      const k = last ? Math.min(1, Math.max(0, (n - HOLD) / FADE)) : 1;
      return q.mul(W[parent], k >= 1 ? restLocal : q.slerp(last, restLocal, k));
    };
    const aim = (name, parent, from, to) => {
      const cur = q.rotate(W[parent], this.dir[name]);
      W[name] = q.mul(q.fromTo(cur, v3.sub(to, from)), W[parent]);
      this.unseen[name] = 0;
      shown.add(name);
    };
    // Turn a bone about its own length so its `side` (a direction across the bone, in rest axes) points as near
    // `want` as it can; `weight` 0–1 (twist is only trusted when the limb is bent enough to show it).
    const twist = (name, side, want, weight) => {
      if (!(weight > 0)) return;
      const d = q.rotate(W[name], this.dir[name]);
      const cur = q.rotate(W[name], side);
      const a = v3.sub(cur, v3.scale(d, v3.dot(cur, d)));
      const b = v3.sub(want, v3.scale(d, v3.dot(want, d)));
      if (v3.len(a) < 1e-6 || v3.len(b) < 1e-6) return;
      const ang = Math.atan2(v3.dot(d, v3.cross(a, b)), v3.dot(a, b));
      W[name] = q.normalise(q.mul(q.axisAngle(d, ang * weight), W[name]));
    };
    // How much a joint is bent (radians) → how far to trust its twist (none under 15°, fully over 35°).
    const bentWeight = (u, v) => {
      const c = v3.dot(v3.norm(u), v3.norm(v));
      const ang = Math.acos(Math.max(-1, Math.min(1, c)));
      const t = Math.max(0, Math.min(1, (ang - 0.26) / 0.35));
      return t * t * (3 - 2 * t);
    };
    const hinge = (bone, bend) => v3.norm(v3.cross(this.dir[bone], bend)); // rest-axes side of a hinge

    for (const s of ['L', 'R']) {
      const sh = LM['shoulder' + s], el = LM['elbow' + s], wr = LM['wrist' + s];
      const ix = LM['index' + s], pk = LM['pinky' + s];
      const hand = v3.scale(v3.add(P(ix), P(pk)), 0.5);
      if (seen(sh, el)) aim('upperArm.' + s, 'chest', P(sh), P(el));
      else W['upperArm.' + s] = rest('upperArm.' + s, 'chest');
      // Upper arm twist: the elbow bends forwards in the rest pose, so its hinge must match the arm's bend.
      if (seen(sh, el, wr)) {
        const up = v3.sub(P(el), P(sh));
        const lo = v3.sub(P(wr), P(el));
        twist('upperArm.' + s, hinge('upperArm.' + s, [0, 0, 1]), v3.cross(up, lo), bentWeight(up, lo));
      }
      if (seen(el, wr)) aim('lowerArm.' + s, 'upperArm.' + s, P(el), P(wr));
      else W['lowerArm.' + s] = rest('lowerArm.' + s, 'upperArm.' + s);
      if (seen(wr, ix, pk)) {
        // Hand twist from across the knuckles (index → little finger; in the rest pose that's backwards).
        aim('hand.' + s, 'lowerArm.' + s, P(wr), hand);
        twist('hand.' + s, [0, 0, -1], v3.sub(P(pk), P(ix)), 1);
      } else W['hand.' + s] = rest('hand.' + s, 'lowerArm.' + s);

      const hp = LM['hip' + s], kn = LM['knee' + s], an = LM['ankle' + s], toe = LM['toe' + s];
      if (seen(hp, kn)) aim('upperLeg.' + s, 'hips', P(hp), P(kn));
      else W['upperLeg.' + s] = rest('upperLeg.' + s, 'hips');
      // Thigh twist: the knee bends backwards.
      if (seen(hp, kn, an)) {
        const th = v3.sub(P(kn), P(hp));
        const sn = v3.sub(P(an), P(kn));
        twist('upperLeg.' + s, hinge('upperLeg.' + s, [0, 0, -1]), v3.cross(th, sn), bentWeight(th, sn));
      }
      if (seen(kn, an)) aim('lowerLeg.' + s, 'upperLeg.' + s, P(kn), P(an));
      else W['lowerLeg.' + s] = rest('lowerLeg.' + s, 'upperLeg.' + s);
      if (seen(an, toe)) aim('foot.' + s, 'lowerLeg.' + s, P(an), P(toe));
      else W['foot.' + s] = rest('foot.' + s, 'lowerLeg.' + s);
    }

    // World rotations -> rotations relative to each parent.
    const rot = {};
    for (const b of this.skel.bones) {
      const w = W[b.name] || [0, 0, 0, 1];
      rot[b.name] = b.parent < 0 ? w : q.normalise(q.mul(conj(W[this.skel.bones[b.parent].name]), w));
    }
    for (const name of shown) this.last[name] = rot[name];
    const pose = { root: [0, 0, 0], rot };
    pose.root[1] = groundOffset(this.skel, pose);
    return pose;
  };

  // How far to move the body up or down so the lowest foot point is on the floor.
  function groundOffset(skel, pose) {
    const mats = DM.Rig.worldMatrices(skel, pose);
    let low = Infinity;
    for (const s of ['L', 'R']) {
      const i = skel.index['foot.' + s];
      if (i === undefined) continue;
      const b = skel.bones[i];
      low = Math.min(low, mats[i][13], m4.point(mats[i], v3.sub(b.tail, b.head))[1]);
    }
    return Number.isFinite(low) ? FLOOR_Y - low : 0;
  }

  // How far down a face looks through a whole recording: lists of converted points.
  function headLevel(list) {
    const upright = (pts) => {
      const mid = (a, b) => v3.scale(v3.add(pts[a].p, pts[b].p), 0.5);
      return frame(v3.sub(pts[LM.shoulderL].p, pts[LM.shoulderR].p), v3.sub(mid(LM.shoulderL, LM.shoulderR), mid(LM.hipL, LM.hipR)));
    };
    return DM.HeadTrack.level(list.filter((pts) => pts[LM.shoulderL].v >= SEEN && pts[LM.shoulderR].v >= SEEN).map((pts) => DM.HeadTrack.fit(pts, upright(pts))));
  }

  DM.Retarget = { headLevel, LM, convert, Smoother, Retargeter, frame, fromBasis, groundOffset };
})();
