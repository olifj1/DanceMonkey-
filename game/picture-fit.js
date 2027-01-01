// From what the camera sees to where the body is: the tracker gives two sets of points. Those on the picture (the
// stick figure drawn over the camera view) are sharp; its guess at the body in 3D is rough, above all for hands and
// feet, whose length towards the camera it squashes. So the picture leads: every point is put on the line of sight
// through where it is seen, and the guess only says how near or far along that line it is, helped by how long
// each bone is. A foot on the floor is found from the floor itself: where its heel and toes are seen on it says which way
// it points, which is how a pivot shows.
//
//   const fit = new DM.PictureFit.Fitter({ aspect, camera })   aspect: the picture's width / height
//   fit.solve({ image, world, t })   → { pts, hip, feet: { L, R } } or null
//        pts: 33 points like DM.Retarget.convert's (metres from between the hips, Y up, +Z to the viewer), made level
//        see(p): where a place beside the hips (like pts) is on the picture; legs: how long theirs are; hip: where the hips are; feet: each ankle { at: [x, y, z], lift, v }: metres, the floor at 0, the camera over [0, 0]
//   DM.PictureFit.camera(frames, aspect)   the camera found from a whole video (for `camera`); without it, it's
//        learnt as it runs: { up, floor, lengths }
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3 } = DM.Math;
  const FOCAL = 0.816; // a phone camera's focal length ÷ the picture's long side (game/calibrate.js)
  const ANKLE = 0.085; // metres from the floor to the ankle point of someone standing
  const SOLE = 0.02; // the same for the heel and toe points
  const FOOT = 0.17; // ankle to toes
  const SEEN = 0.5;
  // Each point hangs on the one before: [from, to] (left; the right is one more, except the hips and shoulders).
  const CHAINS = [[11, 13], [13, 15], [15, 17], [15, 19], [15, 21], [23, 25], [25, 27]];
  const LEN_KEYS = CHAINS.map(([a, b]) => `${a}-${b}`);
  const mid = (a, b) => v3.scale(v3.add(a, b), 0.5);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const smooth = (x, a, b) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const w3 = (l) => [l.x, l.y, l.z];

  // Lines of sight: a point z metres away is at [u z, v z, z] (x right, y down, z away).
  function sights(image, aspect) {
    const f = FOCAL * Math.max(1, aspect);
    return image.map((l) => [((l.x - 0.5) * aspect) / f, (l.y - 0.5) / f]);
  }
  // Where the guessed body stands so that it is seen where it is.
  const ANCHORS = [[11, 2], [12, 2], [23, 2], [24, 2], [13, 0.5], [14, 0.5], [25, 1], [26, 1], [27, 1], [28, 1]];
  function stand(S, world, image) {
    let n = 0, su = 0, sv = 0, suu = 0, a = 0, b = 0, c = 0;
    for (const [i, w0] of ANCHORS) {
      const w = w0 * clamp((image[i].visibility ?? 1), 0.05, 1);
      const [u, v] = S[i];
      const { x, y, z } = world[i];
      // tx − u tz = u z − x,   ty − v tz = v z − y
      const ex = u * z - x;
      const ey = v * z - y;
      n += w;
      su += w * u;
      sv += w * v;
      suu += w * (u * u + v * v);
      a += w * ex;
      b += w * ey;
      c += w * (-u * ex - v * ey);
    }
    const d = suu - (su * su + sv * sv) / n;
    if (!(d > 1e-6)) return null;
    const tz = (c + (su * a + sv * b) / n) / d;
    return tz > 0.3 && tz < 15 ? [(a + su * tz) / n, (b + sv * tz) / n, tz] : null;
  }

  // How far along a line of sight the end of a bone is: near the guess, and about its length from where the bone starts.
  const NEAR = 0.07; // how wrong a guess of depth usually is
  const LENGTH = 0.018; // and a length
  function along(s, from, guess, length) {
    const cost = (z) => {
      const d = Math.hypot(s[0] * z - from[0], s[1] * z - from[1], z - from[2]) - length;
      return ((z - guess) / NEAR) ** 2 + (d / LENGTH) ** 2;
    };
    const step = length / 6;
    let best = guess;
    let low = cost(guess);
    for (let k = -8; k <= 8; k++) {
      const z = from[2] + k * step;
      const c = cost(z);
      if (c < low) [low, best] = [c, z];
    }
    for (let h = step / 2; h > 0.001; h /= 2) for (const z of [best - h, best + h]) {
      const c = cost(z);
      if (c < low) [low, best] = [c, z];
    }
    return [s[0] * best, s[1] * best, best];
  }

  function Fitter({ aspect = 4 / 3, camera = null } = {}) {
    this.aspect = aspect;
    this.fixed = !!camera;
    this.cam = camera || { up: null, floor: null, lengths: {} };
    this.n = 0;
    this.lows = [];
  }
  const usable = (image, world) => image && world && image.length >= 33 && world.length >= 33 && [11, 12].every((i) => (image[i].visibility ?? 1) >= SEEN) && [23, 24].some((i) => (image[i].visibility ?? 1) > 0.3);

  // The axes of a level stage, from which way up is for the camera: x right, y up, z to the viewer.
  function axes(up) {
    const y = v3.norm([up[0], -up[1], -up[2]]);
    const z = v3.norm(v3.sub([0, 0, 1], v3.scale(y, y[2])));
    const x = v3.cross(y, z);
    const level = (p) => {
      const c = [p[0], -p[1], -p[2]];
      return [v3.dot(c, x), v3.dot(c, y), v3.dot(c, z)];
    };
    level.back = (p, aspect) => {
      const c = [0, 1, 2].map((k) => x[k] * p[0] + y[k] * p[1] + z[k] * p[2]);
      const f = (FOCAL * Math.max(1, aspect)) / Math.max(0.1, -c[2]);
      return [(c[0] * f) / aspect + 0.5, -c[1] * f + 0.5];
    };
    return level;
  }

  // Someone's weight is over their feet, most of the time: which way is up, for the camera.
  const upright = (world) => v3.sub(mid(mid(w3(world[11]), w3(world[12])), mid(w3(world[23]), w3(world[24]))), mid(w3(world[27]), w3(world[28])));
  Fitter.prototype.learn = function (world, image) {
    const { cam } = this;
    this.n++;
    const k = Math.max(0.004, 1 / this.n);
    if ([27, 28].every((i) => (image[i].visibility ?? 1) >= SEEN)) {
      const up = v3.norm(upright(world));
      const lean = Math.abs(up[0]) + Math.abs(up[2]);
      cam.up = cam.up ? v3.norm(v3.lerp(cam.up, up, lean < 0.5 ? k : k / 5)) : up;
    }
    CHAINS.forEach(([a, b], i) => {
      let sum = 0;
      for (const s of [0, 1]) sum += v3.len(v3.sub(w3(world[b + s]), w3(world[a + s]))) / 2;
      const key = LEN_KEYS[i];
      cam.lengths[key] = cam.lengths[key] ? cam.lengths[key] + (sum - cam.lengths[key]) * k : sum;
    });
  };
  // The floor: as low as the ankles usually go.
  Fitter.prototype.learnFloor = function (low) {
    this.lows.push(low);
    if (this.lows.length > 150) this.lows.shift();
    if (this.lows.length % 5 && this.cam.floor !== null) return;
    const s = this.lows.slice().sort((a, b) => a - b);
    const f = s[Math.floor(s.length * 0.25)] - ANKLE;
    this.cam.floor = this.cam.floor === null ? f : this.cam.floor + (f - this.cam.floor) * 0.3;
  };

  // jump: how far off the floor the lower foot is (metres; game/travel.js).
  Fitter.prototype.solve = function ({ image, world, jump = 0 }) {
    if (!usable(image, world)) return null;
    const S = sights(image, this.aspect);
    const t = stand(S, world, image);
    if (!t) return null;
    if (!this.fixed) this.learn(world, image);
    const { cam } = this;
    const vis = (i) => image[i].visibility ?? 1;
    const level = axes(cam.up || [0, -1, 0]);
    // The guess, standing so much nearer or farther: the trunk keeps its guessed depths; the limbs are followed out from it.
    const body = (size) => {
      const P = world.map((l) => v3.add(w3(l), v3.scale(t, size)));
      for (const i of [11, 12, 23, 24]) P[i] = [S[i][0] * P[i][2], S[i][1] * P[i][2], P[i][2]];
      CHAINS.forEach(([a, b], c) => {
        for (const s of [0, 1]) {
          const g = world[b + s].z - world[a + s].z;
          P[b + s] = along(S[b + s], P[a + s], P[a + s][2] + g, cam.lengths[LEN_KEYS[c]]);
        }
      });
      return P.map(level);
    };
    let Q = body(1);
    if (!this.fixed || cam.floor === null) this.learnFloor(Math.min(...[27, 28].map((i) => (vis(i) >= SEEN ? Q[i][1] : Infinity))) || 0);
    const floor = Number.isFinite(cam.floor) ? cam.floor : Math.min(Q[27][1], Q[28][1]) - ANKLE;
    // How near the whole body is comes from its size, which wobbles with every bend of the knees. The lower foot is on the
    // floor (or as far off it as the jump): the body is moved nearer or farther until it is.
    let size = 1;
    for (let n = 0; n < 3; n++) {
      const [l, r] = [Q[27][1], Q[28][1]];
      const k = Math.exp(-(r - l) / 0.02);
      const low = Math.abs(r - l) > 0.3 ? Math.min(l, r) : l + (r - l) * (k / (1 + k));
      const more = floor < -0.25 && low < -0.15 ? (floor + ANKLE + jump) / low : 1;
      const next = clamp(size * more, 0.7, 1.45);
      if (Math.abs(next - size) < 0.004) break;
      size = next;
      Q = body(size);
    }
    const feet = {};
    for (const s of [0, 1]) feet[s ? 'R' : 'L'] = this.foot(Q, S, level, floor, s, vis);
    const hip = mid(Q[23], Q[24]);
    const pts = Q.map((p, i) => ({ p: v3.sub(p, hip), v: i <= 10 && (image[i].x < 0 || image[i].x > 1 || image[i].y < 0 || image[i].y > 1) ? 0 : vis(i) }));
    for (const s of ['L', 'R']) feet[s].at[1] -= floor;
    return { pts, hip: [hip[0], hip[1] - floor, hip[2]], feet, see: (p) => level.back([p[0] + hip[0], p[1] + hip[1], p[2] + hip[2]], this.aspect), legs: cam.lengths['23-25'] + cam.lengths['25-27'] };
  };

  // Where a line of sight meets the floor (`h` above it), on the stage; null if it doesn't.
  function onFloor(s, level, h) {
    const d = level([s[0], s[1], 1]);
    return d[1] < -0.02 ? v3.scale(d, h / d[1]) : null;
  }
  Fitter.prototype.foot = function (Q, S, level, floor, s, vis) {
    const [an, heel, toe] = [27 + s, 29 + s, 31 + s];
    const A = Q[an];
    const lift = A[1] - floor - ANKLE;
    const v = Math.min(vis(an), vis(toe));
    // In the air: along its line of sight, a foot's length from the ankle, toes ahead of it if it could be either.
    const ahead = this.ahead(Q, s);
    const d = v3.norm(level([S[toe][0], S[toe][1], 1]));
    const mine = v3.dot(A, d); // nearest the ankle
    const off = v3.len(v3.sub(v3.scale(d, mine), A));
    const deep = Math.sqrt(Math.max(0, FOOT * FOOT - off * off));
    const [n, f] = [-1, 1].map((k) => v3.scale(d, mine + k * deep));
    let air = v3.sub(v3.dot(v3.sub(n, A), ahead) >= v3.dot(v3.sub(f, A), ahead) ? n : f, A);
    air = v3.scale(v3.norm(air), FOOT);
    let out = air;
    // On the floor: heel and toes seen on it give the way it points; how high the ankle is, how far the heel is up.
    const [T, H, B] = [onFloor(S[toe], level, floor + SOLE), onFloor(S[heel], level, floor + SOLE), onFloor(S[an], level, floor + ANKLE)];
    if (T && H && B) {
      const way = v3.add(v3.sub(T, H), v3.sub(T, B));
      way[1] = 0;
      const drop = clamp(ANKLE - SOLE + Math.max(0, lift), 0, FOOT * 0.97);
      const flat = v3.scale(v3.norm(way), Math.sqrt(FOOT * FOOT - drop * drop));
      const down = [flat[0], -drop, flat[2]];
      const seenAt = v3.add(A, down);
      const miss = v3.len(v3.sub(seenAt, v3.scale(d, v3.dot(seenAt, d))));
      const sure = (1 - smooth(lift, 0.05, 0.13)) * (1 - smooth(miss, 0.05, 0.12)) * (v3.len(way) > 0.05 ? 1 : 0);
      if (sure > 0) out = v3.scale(v3.norm(v3.lerp(air, down, sure)), FOOT);
    }
    Q[toe] = v3.add(A, out);
    return { at: A.slice(), lift, v };
  };
  // Roughly where a foot points: ahead of the shin, the way the knee and the hips face.
  Fitter.prototype.ahead = function (Q, s) {
    const hips = v3.sub(Q[23], Q[24]);
    const front = v3.norm(v3.cross(hips, [0, 1, 0]));
    const shin = v3.norm(v3.sub(Q[27 + s], Q[25 + s]));
    return v3.norm(v3.sub(front, v3.scale(shin, v3.dot(front, shin))));
  };

  const middle = (list) => list.slice().sort((a, b) => a - b)[list.length >> 1];
  function camera(frames, aspect) {
    const good = frames.filter((f) => usable(f.image, f.world));
    if (good.length < 10) return null;
    const ups = good.filter((f) => [27, 28].every((i) => (f.image[i].visibility ?? 1) >= SEEN)).map((f) => v3.norm(upright(f.world)));
    const up = ups.length ? v3.norm([0, 1, 2].map((k) => middle(ups.map((u) => u[k])))) : [0, -1, 0];
    const lengths = {};
    CHAINS.forEach(([a, b], i) => (lengths[LEN_KEYS[i]] = middle(good.map((f) => [0, 1].reduce((n, s) => n + v3.len(v3.sub(w3(f.world[b + s]), w3(f.world[a + s]))) / 2, 0)))));
    const cam = { up, floor: 0, lengths };
    const probe = new Fitter({ aspect, camera: cam });
    const lows = good.map((f) => probe.solve(f)).filter(Boolean).map((r) => Math.min(r.feet.L.at[1], r.feet.R.at[1])).sort((a, b) => a - b);
    cam.floor = lows.length ? lows[Math.floor(lows.length * 0.3)] - ANKLE : null;
    return cam;
  }

  DM.PictureFit = { Fitter, camera, FOCAL, ANKLE };
})();
