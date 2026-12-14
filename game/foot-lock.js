// DM.FootLock: feet that stay put while they're on the floor (for takes made after filming).
// Tracking jitter, and the guesses of how far the dancer travelled, make planted feet skate about. Here, while a foot
// is down and nearly still, any drift of it is taken off the whole body (the root), so it stays where it was put.
// Moving feet, slides and jumps are left alone, and the correction fades over about half a second, so it only takes
// out the shuffle, never the dancer's travel.
//
//   DM.FootLock.apply(skel, frames) → frames      frames: [{ t, pose }] (poses changed in place: root x / z)
//   DM.FootLock.contacts(skel, frames) → [{ L, R }] which feet are planted in each frame
(function () {
  const DM = (window.DM = window.DM || {});
  const LOW = 0.05; // a foot within 5 cm of the floor…
  const STILL = 0.2; // …and slower than this (m/s: jitter, not a slide) is planted
  const LET_GO = 0.5; // the correction fades with this time constant (s), so real travel isn't lost over time
  const SPAN = 5; // frames either side for the speed
  const MIN_FRAMES = 3; // for at least this many frames running

  // Each frame's lowest foot points (ankle, toe) for both feet: { L: [x, y, z], R: … } (the lower of the two points).
  function feet(skel, pose) {
    const { m4, v3 } = DM.Math;
    const mats = DM.Rig.worldMatrices(skel, pose);
    const out = {};
    for (const s of ['L', 'R']) {
      const i = skel.index['foot.' + s];
      const b = skel.bones[i];
      const ankle = m4.point(mats[i], [0, 0, 0]);
      const toe = m4.point(mats[i], v3.sub(b.tail, b.head));
      out[s] = { p: [(ankle[0] + toe[0]) / 2, Math.min(ankle[1], toe[1]), (ankle[2] + toe[2]) / 2] };
    }
    return out;
  }
  function contacts(skel, frames, F = frames.map((f) => feet(skel, f.pose))) {
    const n = frames.length;
    const raw = F.map((f, i) => {
      const out = {};
      for (const s of ['L', 'R']) {
        // Speed over a third of a second, so jitter (back and forth) doesn't count as moving.
        const i0 = Math.max(0, i - SPAN);
        const i1 = Math.min(n - 1, i + SPAN);
        const a = F[i0][s].p;
        const b = F[i1][s].p;
        const dt = frames[i1].t - frames[i0].t || 1 / 30;
        const speed = Math.hypot(b[0] - a[0], b[2] - a[2]) / dt;
        out[s] = f[s].p[1] < LOW && speed < STILL;
      }
      return out;
    });
    // Only runs of a few frames count (a foot passing low through a step isn't planted).
    for (const s of ['L', 'R']) {
      let start = 0;
      for (let i = 0; i <= n; i++) {
        if (i < n && raw[i][s]) continue;
        if (i - start < MIN_FRAMES) for (let k = start; k < i; k++) raw[k][s] = false;
        start = i + 1;
      }
    }
    return raw;
  }
  function apply(skel, frames) {
    if (frames.length < 3) return frames;
    const F = frames.map((f) => feet(skel, f.pose));
    const on = contacts(skel, frames, F);
    const corr = [[0, 0]];
    for (let i = 1; i < frames.length; i++) {
      let dx = 0;
      let dz = 0;
      let k = 0;
      for (const s of ['L', 'R']) {
        if (!on[i][s] || !on[i - 1][s]) continue;
        dx += F[i][s].p[0] - F[i - 1][s].p[0];
        dz += F[i][s].p[2] - F[i - 1][s].p[2];
        k++;
      }
      const keep = Math.exp(-(frames[i].t - frames[i - 1].t) / LET_GO);
      const c = corr[i - 1];
      corr.push(k ? [(c[0] - dx / k) * keep, (c[1] - dz / k) * keep] : [c[0] * keep, c[1] * keep]);
    }
    // (No averaging: the correction never jumps — it only follows a planted foot's drift, and fades.)
    for (let i = 0; i < frames.length; i++) {
      frames[i].pose.root[0] += corr[i][0];
      frames[i].pose.root[2] += corr[i][1];
    }
    return frames;
  }

  DM.FootLock = { apply, contacts };
})();
