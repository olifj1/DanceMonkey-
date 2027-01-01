// Where the dancer stands while copying someone: worked out from the feet, as people get about. A foot that is down stays
// where it is, and the body goes over it; so a small pivot is a pivot, not a slide. Turning on the toes the toes stay, on
// the heel the heel does. The place the camera sees (game/picture-fit.js) is only leant towards: slowly while a foot is
// down, quickly when none is.
//
//   const f = new DM.Footing(skel, { amount })    amount: how much of the moving about is kept (1 real size, 0 on the spot)
//   f.place(pose, seen, speeds, t, jump)   sets pose.root and bends the legs a touch, so that feet that are down keep still
//        seen: from PictureFit.solve; speeds: { L: [ankle, toes], R } in m/s; jump: metres off the floor
//   f.recentre()
//   DM.Footing.speeds(a, b, dt)    from two `seen`s, dt apart
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3, m4 } = DM.Math;
  const EDGE = 3.4; // keep the dancer on the stage
  const FAR = 0.07; // metres a leg is bent at most to keep a foot still
  const SIDES = ['L', 'R'];
  const NO = { L: 27, R: 28 };
  const smooth = (x, a, b) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const toesOf = (seen, s) => v3.add(seen.feet[s].at, v3.sub(seen.pts[NO[s] + 4].p, seen.pts[NO[s]].p));
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const speeds = (a, b, dt) => Object.fromEntries(SIDES.map((s) => [s, dt > 0 ? [flat(a.feet[s].at, b.feet[s].at) / dt, flat(toesOf(a, s), toesOf(b, s)) / dt] : [0, 0]]));

  function Footing(skel, { amount = 1 } = {}) {
    this.skel = skel;
    this.amount = amount;
    this.recentre();
  }
  Footing.prototype.recentre = function () {
    this.was = null;
    this.home = null;
    this.root = [0, 0];
    this.off = { L: [0, 0], R: [0, 0] };
  };
  // The avatar's ankles and toes from its root.
  Footing.prototype.feet = function (pose) {
    const mats = DM.Rig.worldMatrices(this.skel, { root: [0, 0, 0], rot: pose.rot });
    return Object.fromEntries(SIDES.map((s) => {
      const i = this.skel.index[`foot.${s}`];
      const b = this.skel.bones[i];
      return [s, [m4.point(mats[i], [0, 0, 0]), m4.point(mats[i], v3.sub(b.tail, b.head))]];
    }));
  };
  const LEGS = 0.58; // the standard dancer's, hip to ankle
  Footing.prototype.place = function (pose, seen, speed, t, jump = 0) {
    const feet = this.feet(pose);
    const { hip } = seen;
    const scale = LEGS / (seen.legs || 0.78);
    if (!this.home) this.home = [hip[0], hip[2]];
    const was = this.was;
    const dt = was ? Math.min(0.2, Math.max(0, t - was.t)) : 0;
    const at = [hip[0], hip[2]];
    const k = scale * this.amount;
    const want = [0, 1].map((j) => (at[j] - this.home[j]) * k);
    const far = Math.hypot(...want);
    if (far > EDGE) for (const j of [0, 1]) want[j] *= EDGE / far;
    const down = {};
    if (was && dt > 0) {
      let sum = 0.05;
      const go = [0, 1].map((j) => 0.05 * (at[j] - was.at[j]) * k);
      const moved = {};
      for (const s of SIDES) {
        const [va, vt] = speed[s];
        const onToes = (va * va + 1e-4) / (va * va + vt * vt + 2e-4);
        const w = jump > 0 ? 0 : (1 - smooth(seen.feet[s].lift, 0.04, 0.1)) * (1 - smooth(Math.min(va, vt), 0.25, 0.7));
        down[s] = w;
        moved[s] = [0, 2].map((j) => (1 - onToes) * (feet[s][0][j] - was.feet[s][0][j]) + onToes * (feet[s][1][j] - was.feet[s][1][j]));
        sum += w;
        for (const j of [0, 1]) go[j] -= w * moved[s][j];
      }
      const before = this.root.slice();
      const held = Math.max(down.L, down.R);
      const lean = 1 - Math.exp(-dt * (this.amount ? 5 - 4.65 * held : 3));
      for (const j of [0, 1]) {
        this.root[j] += go[j] / sum;
        this.root[j] += (want[j] - this.root[j]) * lean;
      }
      for (const s of SIDES) {
        const keep = Math.exp(-dt * (8 - 7.3 * down[s]));
        const o = this.off[s];
        for (const j of [0, 1]) o[j] = (o[j] - down[s] * (this.root[j] - before[j] + moved[s][j])) * keep;
        const d = Math.hypot(...o);
        if (d > FAR) for (const j of [0, 1]) o[j] *= FAR / d;
      }
    }
    this.was = { t, at, feet };
    for (const s of SIDES) if (DM.PathShape && Math.hypot(...this.off[s]) > 0.002) DM.PathShape.reach(pose, s, this.off[s], 0);
    pose.root = [0, 0, 0];
    pose.root = [this.root[0], DM.Retarget.groundOffset(this.skel, pose) + Math.max(0, jump) * scale, this.root[1]];
    return pose;
  };
  Footing.speeds = speeds;
  DM.Footing = Footing;
})();
