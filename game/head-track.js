// The head, from what a camera sees of a face. The tracker gives eleven points on a face, but guesses how far
// away each one is, and a head is small: a centimetre wrong on the nose tips the whole head back. So:
//   - every face point that's seen takes part (a face's usual shape is laid over them);
//   - where someone looks most of the time counts as level, so a steady lean of the camera or of the
//     guesses goes (learnt as it runs, or found beforehand for a video: DM.HeadTrack.level);
//   - it never goes further than a neck can;
//   - when the face is lost, or out of the picture, the head keeps still and then eases upright.
//
//   DM.HeadTrack.fit(pts, chest)        the head's turn against the chest { pitch, yaw, roll }, or null
//   new DM.HeadTrack.Tracker({ camera, level })   .turn(pts, chest) → the head's turn in the world
//   DM.HeadTrack.level(list)            how far down (radians) a face usually looks: list of fit() results
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3, q } = DM.Math;
  const SEEN = 0.5;
  const HOLD = 20; // calls, like the limbs in game/retarget.js
  const FADE = 15;
  const LEARN = 90; // calls to learn what's level (3 s)
  const MOST_LEVEL = 0.7;
  // As far as a neck goes from the chest: up, down, to a side, tipped over (radians).
  const LIMIT = { up: 0.5, down: 0.8, yaw: 1.25, roll: 0.6 };
  // A face, in metres from between the ears: [tracker point, x (its own left), y, z, how much it counts].
  // The nose sits below the ears.
  const FACE = [
    [0, 0, -0.0356, 0.115, 1],
    [1, 0.016, 0.03, 0.09, 0.5], [2, 0.032, 0.03, 0.086, 0.5], [3, 0.046, 0.028, 0.076, 0.5],
    [4, -0.016, 0.03, 0.09, 0.5], [5, -0.032, 0.03, 0.086, 0.5], [6, -0.046, 0.028, 0.076, 0.5],
    [7, 0.075, 0, 0, 1.5], [8, -0.075, 0, 0, 1.5],
    [9, 0.024, -0.075, 0.088, 0.75], [10, -0.024, -0.075, 0.088, 0.75],
  ];
  const conj = (r) => [-r[0], -r[1], -r[2], r[3]];

  // The turn that best lays the face over the points (Horn's method, by repeated multiplication).
  function lay(pairs) {
    let total = 0;
    const a0 = [0, 0, 0];
    const b0 = [0, 0, 0];
    for (const [a, b, w] of pairs) {
      total += w;
      for (let k = 0; k < 3; k++) {
        a0[k] += a[k] * w;
        b0[k] += b[k] * w;
      }
    }
    const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    let size = 0;
    for (const [a, b, w] of pairs) {
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) S[i][j] += w * (a[i] - a0[i] / total) * (b[j] - b0[j] / total);
      size += w * v3.len(v3.sub(a, v3.scale(a0, 1 / total))) * v3.len(v3.sub(b, v3.scale(b0, 1 / total)));
    }
    if (size < 1e-9) return null;
    const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = S;
    const N = [
      [xx - yy - zz + size, xy + yx, zx + xz, yz - zy],
      [xy + yx, -xx + yy - zz + size, yz + zy, zx - xz],
      [zx + xz, yz + zy, -xx - yy + zz + size, xy - yx],
      [yz - zy, zx - xz, xy - yx, xx + yy + zz + size],
    ];
    // Squared a few times over, a matrix leaves only its strongest direction.
    let M = N;
    for (let n = 0; n < 12; n++) {
      const top = Math.max(...M.flat().map(Math.abs));
      M = M.map((r) => r.map((v) => v / top));
      M = M.map((r, i) => r.map((_, j) => M[i][0] * M[0][j] + M[i][1] * M[1][j] + M[i][2] * M[2][j] + M[i][3] * M[3][j]));
    }
    const best = M.reduce((x, r) => (v3.len([...r]) + Math.abs(r[3]) > v3.len([...x]) + Math.abs(x[3]) ? r : x));
    return q.normalise(best);
  }

  // Turned to a side first, then up or down, then tipped over.
  function split(r) {
    const f = q.rotate(r, [0, 0, 1]);
    const yaw = Math.atan2(f[0], f[2]);
    const pitch = -Math.asin(Math.max(-1, Math.min(1, f[1]))); // down is more
    const rest = q.mul(conj(q.mul(q.axisAngle([0, 1, 0], yaw), q.axisAngle([1, 0, 0], pitch))), r);
    return { yaw, pitch, roll: 2 * Math.atan2(rest[2], rest[3]) };
  }
  const joinUp = (t) => q.mul(q.axisAngle([0, 1, 0], t.yaw), q.mul(q.axisAngle([1, 0, 0], t.pitch), q.axisAngle([0, 0, 1], t.roll)));
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  function fit(pts, chest) {
    const { LM } = DM.Retarget;
    const across = v3.len(v3.sub(pts[LM.shoulderL].p, pts[LM.shoulderR].p));
    const seen = FACE.filter(([i]) => pts[i] && pts[i].v >= SEEN);
    if (seen.length < 3) return null;
    // Points nowhere near the others are not on this face.
    const mid = [0, 1, 2].map((k) => seen.map(([i]) => pts[i].p[k]).sort((a, b) => a - b)[seen.length >> 1]);
    const near = seen.filter(([i]) => v3.len(v3.sub(pts[i].p, mid)) < Math.max(0.15, across * 0.8));
    // It takes both sides of a face and some depth to tell which way it's turned.
    const has = (...ids) => ids.some((i) => near.some((f) => f[0] === i));
    if (near.length < 3 || !has(1, 2, 3, 7, 9) || !has(4, 5, 6, 8, 10) || !has(7, 8)) return null;
    const r = lay(near.map(([i, x, y, z, w]) => [[x, y, z], pts[i].p, w]));
    return r && split(q.mul(conj(chest), r));
  }

  // The middle of how far down a face looks, from the times it more or less faces forwards.
  function level(list) {
    const p = list.filter((t) => t && Math.abs(t.yaw) < 0.8).map((t) => t.pitch).sort((a, b) => a - b);
    return p.length < 15 ? 0 : Math.max(-MOST_LEVEL, Math.min(MOST_LEVEL, p[p.length >> 1]));
  }

  // Free to about two thirds of the way, then ever harder to turn further.
  function soft(v, most) {
    const free = most * 0.65;
    const a = Math.abs(v);
    return a <= free ? v : Math.sign(v) * (free + (most - free) * Math.tanh((a - free) / (most - free)));
  }

  function Tracker({ camera = false, level: fixed = null } = {}) {
    this.camera = camera; // guessed by a tracker: find what's level, and keep to what a neck can do
    this.fixed = fixed;
    this.lean = 0;
    this.count = 0;
    this.last = null;
    this.lost = 0;
  }
  Tracker.prototype.turn = function (pts, chest) {
    const t = fit(pts, chest);
    if (!t) {
      // Still for a moment, then upright.
      const k = this.last ? Math.min(1, Math.max(0, (++this.lost - HOLD) / FADE)) : 1;
      return k >= 1 ? chest : q.mul(chest, q.slerp(this.last, q.ident(), k));
    }
    this.lost = 0;
    if (this.camera) {
      if (this.fixed === null && Math.abs(t.yaw) < 0.8) {
        this.count++;
        this.lean += (Math.max(-MOST_LEVEL, Math.min(MOST_LEVEL, t.pitch)) - this.lean) / Math.min(this.count, LEARN);
      }
      const pitch = wrap(t.pitch - (this.fixed === null ? this.lean : this.fixed));
      t.pitch = soft(pitch, pitch < 0 ? LIMIT.up : LIMIT.down);
      t.yaw = soft(t.yaw, LIMIT.yaw);
      t.roll = soft(wrap(t.roll), LIMIT.roll);
    }
    this.last = joinUp(t);
    return q.normalise(q.mul(chest, this.last));
  };

  DM.HeadTrack = { fit, level, Tracker };
})();
