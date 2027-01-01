// Moving around the stage: where the dancer is, worked out from the camera
// picture (the tracker's body shape alone is centred on the hips and can't
// tell where you are).
//
//   sideways        how far the hips are from where you started, in the picture
//   towards / away  how big you look compared with when you started
//   jumping         both feet leaving the floor in the picture
//
// Picture positions are turned into metres using the length of your body
// between shoulders and hips, which the tracker measures in metres, so it
// works at any distance and on any camera.
//
// Jumps: the lower foot is compared with where it was over the last half
// second. Walking away also makes feet rise in the picture, so past positions
// are first shrunk by how much smaller you've become, around the picture's
// horizon (the camera's height). The horizon is learnt while you walk about
// with your feet down — foot height and body size change together along a
// straight line that crosses the horizon — so only a real lift counts. Without this the
// rest of the system keeps the feet on the floor, which is why a jump used to
// look like a crouch.
//
// const travel = new DM.Travel({ amount: 1 });
// travel.update(image, world, t, aspect) -> { x, y, z } metres, or null
// travel.recentre()   start again from where you stand now
(function () {
  const DM = (window.DM = window.DM || {});

  const START_DISTANCE = 2.5; // assumed metres from the camera when tracking starts
  const STAGE_RADIUS = 3.4; // keep the dancer on the floor of the stage
  const JUMP_WINDOW = 0.5; // seconds of foot history for spotting a lift
  const JUMP_MIN = 0.06; // metres the feet must rise to count as off the floor
  const JUMP_MIN_UNSURE = 0.11; // the same, until the horizon has been learnt
  const SEEN = 0.5;

  function Travel(opts = {}) {
    this.amount = opts.amount || 1;
    this.recentre();
  }

  Travel.prototype.recentre = function () {
    this.base = null;
    this.mPerUnit = null;
    this.torso = null;
    this.horizon = null;
    this.horizonKnown = false;
    this.fit = { w: 0, x: 0, y: 0, xx: 0, xy: 0 }; // foot height against body size, feet down
    this.feet = []; // { t, y, torso }
    this.out = { x: 0, y: 0, z: 0 };
  };

  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const ease = (cur, want, k) => (cur === null ? want : cur + (want - cur) * k);

  // image: normalised picture landmarks (x right, y down, 0..1); world: tracker
  // landmarks in metres; t: seconds; aspect: picture width / height.
  Travel.prototype.update = function (image, world, t, aspect = 4 / 3) {
    if (!image || !world || image.length < 33 || world.length < 33) return null;
    const vis = (i) => (image[i].visibility ?? 1) >= SEEN;
    if (!vis(11) || !vis(12) || !(vis(23) || vis(24))) return null;
    // Picture units: both axes measured in picture heights.
    const P = (i) => [image[i].x * aspect, image[i].y];
    const hip = mid(P(23), P(24));
    const shoulder = mid(P(11), P(12));
    const torsoImg = dist2(hip, shoulder);
    const torsoM = dist3(
      { x: (world[11].x + world[12].x) / 2, y: (world[11].y + world[12].y) / 2, z: (world[11].z + world[12].z) / 2 },
      { x: (world[23].x + world[24].x) / 2, y: (world[23].y + world[24].y) / 2, z: (world[23].z + world[24].z) / 2 }
    );
    if (!(torsoImg > 0.02) || !(torsoM > 0.1)) return null;

    this.torso = ease(this.torso, torsoImg, 0.25);
    this.mPerUnit = ease(this.mPerUnit, torsoM / torsoImg, 0.15);
    if (!this.base) this.base = { hipX: hip[0], torso: this.torso };

    // Sideways and towards / away.
    let x = (hip[0] - this.base.hipX) * this.mPerUnit;
    const d = START_DISTANCE * (this.base.torso / this.torso);
    let z = -(d - START_DISTANCE);
    x *= this.amount;
    z *= this.amount;
    const r = Math.hypot(x, z);
    if (r > STAGE_RADIUS) {
      x *= STAGE_RADIUS / r;
      z *= STAGE_RADIUS / r;
    }

    // Jumping.
    let y = 0;
    if (vis(27) && vis(28)) {
      const footY = Math.max(image[27].y, image[28].y); // the lower foot in the picture
      this.horizon = this.learnHorizon(hip[1]);
      while (this.feet.length && this.feet[0].t < t - JUMP_WINDOW) this.feet.shift();
      const now = { t, y: footY, L: image[27].y, R: image[28].y, hip: hip[1], torso: torsoImg };
      if (!this.feet.length) this.feet.push(now);
      // (Raw body size here, not the smoothed one, so it matches the raw foot position.)
      // How far something has come up from its lowest lately. Counted both as it is and as if the distance had changed with
      // the body's size: walking away rules out the first, bending and straightening (which changes the size too) the second.
      const lowest = (key, size) => Math.max(...this.feet.map((f) => this.horizon + (f[key] - this.horizon) * (size ? torsoImg / f.torso : 1)));
      const up = (key) => (Math.min(lowest(key, true), lowest(key, false)) - now[key]) * this.mPerUnit;
      // A jump takes everything up: both feet, and the hips. In a step one foot stays; in a bounce both do.
      const rise = Math.min(up('y'), up('L'), up('R'), up('hip'));
      if (rise > (this.horizonKnown ? JUMP_MIN : JUMP_MIN_UNSURE)) y = rise;
      else {
        // Only feet on the floor go into the history and the horizon fit,
        // so a jump keeps its reference.
        this.feet.push(now);
        this.addToFit(torsoImg, footY);
      }
    } else {
      this.feet.length = 0;
    }

    this.out = {
      x: ease(this.out.x, x, 0.35),
      y: y > 0 ? ease(this.out.y, y, 0.6) : this.out.y * 0.4 < 0.005 ? 0 : this.out.y * 0.4,
      z: ease(this.out.z, z, 0.25),
    };
    return this.out;
  };

  // Running straight-line fit of foot height (y) against body size (x), with
  // older samples fading out. Where the line meets size 0 is the horizon.
  Travel.prototype.addToFit = function (x, y) {
    const f = this.fit;
    const k = 0.99;
    f.w = f.w * k + 1;
    f.x = f.x * k + x;
    f.y = f.y * k + y;
    f.xx = f.xx * k + x * x;
    f.xy = f.xy * k + x * y;
  };
  Travel.prototype.learnHorizon = function (hipY) {
    const f = this.fit;
    if (f.w > 10) {
      const mx = f.x / f.w;
      const my = f.y / f.w;
      const varX = f.xx / f.w - mx * mx;
      // Enough change in size (walking towards or away) to trust the fit.
      if (varX > 1e-4 * mx * mx) {
        const slope = (f.xy / f.w - mx * my) / varX;
        const h = my - slope * mx;
        if (Number.isFinite(h)) {
          this.horizonKnown = true;
          return ease(this.horizon, h, 0.2);
        }
      }
    }
    // Until then, assume the camera is at about hip height.
    return this.horizon === null ? hipY : this.horizon;
  };

  DM.Travel = Travel;
})();
