// Moves: short dances that loop on the beat, the blocks a routine is made of.
//
// The ones here are made in code (test moves); the player's own, cut from clips, join them (`setMade`,
// game/my-moves.js) and are already on the floor (`absolute`). `list` is only the ones here. Each is { id, name, beats, colour, make(b) } where b is beats into
// the move (0 ≤ b < beats) and make returns { root: [x, 0, z], rot, air }.
// hands: a hand shape (game/fingers.js), or a function (b, side) → [shape, how much].
// DM.Moves.pose(move, b) puts the feet on the floor and adds `air` (jumps).
// Every move ends where it starts, so it loops and can be repeated, except
// `hold` moves (endings), which stay in their last pose.
(function () {
  const DM = (window.DM = window.DM || {});
  const { q } = DM.Math;
  const e = q.euler;
  const conj = (r) => [-r[0], -r[1], -r[2], r[3]];
  const TAU = Math.PI * 2;

  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const smooth = (x) => {
    x = clamp01(x);
    return x * x * (3 - 2 * x);
  };
  // 0 → 1 quickly at the start of each beat, then held (sharp, "on the beat" moves).
  const snap = (x) => smooth(x / 0.4);
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  // Turn one direction towards another (through forwards when they're opposite).
  function turn(a, b, t) {
    const n = (v) => {
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const na = n(a);
    const nb = n(b);
    if (na[0] * nb[0] + na[1] * nb[1] + na[2] * nb[2] < -0.9) {
      const mid = Math.abs(na[2]) > 0.7 ? [0, 1, 0] : [0, 0, 1];
      return t < 0.5 ? n(mix(na, mid, t * 2)) : n(mix(mid, nb, t * 2 - 1));
    }
    return n(mix(na, nb, t));
  }
  // Knees bend down on every beat.
  const down = (b) => 0.5 + 0.5 * Math.cos(TAU * b);

  // ---- Posing helpers -----------------------------------------------------
  // Arms are aimed by direction in the chest's space, written for either side as
  // [out to that side, up, forwards]; the right arm is the mirror image.
  function arm(rot, side, upper, lower) {
    const s = side === 'L' ? 1 : -1;
    const rest = [s, 0, 0];
    const qu = q.fromTo(rest, [upper[0] * s, upper[1], upper[2]]);
    const ql = q.mul(conj(qu), q.fromTo(rest, [lower[0] * s, lower[1], lower[2]]));
    rot['upperArm.' + side] = qu;
    rot['lowerArm.' + side] = ql;
  }
  function arms(rot, upper, lower) {
    arm(rot, 'L', upper, lower);
    arm(rot, 'R', upper, lower);
  }
  // Legs: lift = thigh forwards (radians), bend = knee, out = thigh to the side.
  // The foot stays flat (level with the hips).
  function leg(rot, side, lift = 0, bend = 0, out = 0) {
    const s = side === 'L' ? 1 : -1;
    const qu = e(-lift, 0, out * s);
    const ql = e(bend, 0, 0);
    rot['upperLeg.' + side] = qu;
    rot['lowerLeg.' + side] = ql;
    rot['foot.' + side] = conj(q.mul(qu, ql));
  }
  // Both knees bent by k (a squat), feet under the hips.
  function knees(rot, k, out = 0.04) {
    leg(rot, 'L', k * 0.5, k, out);
    leg(rot, 'R', k * 0.5, k, out);
  }
  const DOWN = [0.12, -1, 0.05]; // arms hanging
  const pose = (rot, root = [0, 0, 0], air = 0) => ({ root, rot, air });

  // ---- The test moves ---------------------------------------------------------
  const MOVES = [
    {
      id: 'test.groove',
      name: 'Bounce and wave',
      beats: 4,
      colour: '#ff7aa8',
      make(b) {
        const p = DM.TestPoses.testDance(b);
        p.root = [p.root[0], 0, 0];
        return pose(p.rot, p.root);
      },
    },
    {
      id: 'test.sway',
      name: 'Gentle sway',
      beats: 4,
      colour: '#8fb8ff',
      make(b) {
        const sw = Math.sin((TAU * b) / 4);
        const rot = {
          hips: e(0, 0, 0.06 * sw),
          spine: e(0, 0, -0.05 * sw),
          chest: e(0, 0.06 * sw, -0.03 * sw),
          head: e(0.04, -0.1 * sw, 0.12 * sw),
        };
        const k = 0.12 * down(b);
        leg(rot, 'L', k * 0.5 + 0.05 * Math.max(0, -sw), k + 0.1 * Math.max(0, -sw), 0.06);
        leg(rot, 'R', k * 0.5 + 0.05 * Math.max(0, sw), k + 0.1 * Math.max(0, sw), 0.06);
        arm(rot, 'L', [0.25 + 0.15 * sw, -0.9, 0.2], [0.2 + 0.2 * sw, -0.6, 0.6]);
        arm(rot, 'R', [0.25 - 0.15 * sw, -0.9, 0.2], [0.2 - 0.2 * sw, -0.6, 0.6]);
        return pose(rot, [0.05 * sw, 0, 0]);
      },
    },
    {
      id: 'test.step-touch',
      name: 'Step touch and clap',
      hands: 'flat',
      beats: 4,
      colour: '#ffb44d',
      make(b) {
        // Step to the right (1), touch (2), step to the left (3), touch (4).
        const A = 0.16;
        const i = Math.floor(b) % 4;
        const p = b - Math.floor(b);
        const x = i === 0 ? lerp(A, -A, smooth(p)) : i === 1 ? -A : i === 2 ? lerp(-A, A, smooth(p)) : A;
        const rot = {};
        const k = 0.18 * down(b);
        // The leg that follows lifts as it comes in, then taps.
        const liftL = i === 0 ? Math.sin(Math.PI * p) : i === 1 ? 0.35 * Math.sin(Math.PI * p) : 0;
        const liftR = i === 2 ? Math.sin(Math.PI * p) : i === 3 ? 0.35 * Math.sin(Math.PI * p) : 0;
        leg(rot, 'L', k * 0.5 + 0.35 * liftL, k + 0.7 * liftL, 0.05);
        leg(rot, 'R', k * 0.5 + 0.35 * liftR, k + 0.7 * liftR, 0.05);
        // Clap in front on the touches (2 and 4).
        const clap = Math.pow(0.5 - 0.5 * Math.cos(Math.PI * b), 4);
        arms(rot, mix([0.3, -0.85, 0.15], [0.35, -0.35, 0.85], clap), mix([0.2, -0.8, 0.4], [-0.75, 0.15, 0.65], clap));
        const lean = x / A;
        rot.hips = e(0, 0, 0.05 * lean);
        rot.spine = e(0.05 * clap, 0, -0.06 * lean);
        rot.head = e(0.05, 0.15 * lean, 0.06 * lean);
        return pose(rot, [x, 0, 0]);
      },
    },
    {
      id: 'test.disco',
      name: 'Disco point',
      hands(b, side) {
        // Whichever hand is pointing points properly.
        const t = (b + (side === 'R' ? 0 : 2)) % 4;
        return ['point', smooth(t / 0.35) * smooth((2.4 - t) / 0.4)];
      },
      beats: 4,
      colour: '#c88bff',
      make(b) {
        // Right arm points up and out, then down across; then the left arm.
        const i = Math.floor(b) % 4;
        const p = snap(b - Math.floor(b));
        const UP = [[0.45, 0.85, 0.25], [0.45, 0.85, 0.25]];
        const ACROSS = [[-0.45, -0.75, 0.5], [-0.45, -0.75, 0.5]];
        const HIP = [[0.55, -0.7, -0.15], [-0.55, -0.35, 0.35]]; // hand on the hip
        const mixArm = (a, c, t) => [turn(a[0], c[0], t), turn(a[1], c[1], t)];
        const R = [mixArm(HIP, UP, p), mixArm(UP, ACROSS, p), mixArm(ACROSS, HIP, p), HIP][i];
        const L = [mixArm(ACROSS, HIP, p), HIP, mixArm(HIP, UP, p), mixArm(UP, ACROSS, p)][i];
        const rot = {};
        arm(rot, 'L', L[0], L[1]);
        arm(rot, 'R', R[0], R[1]);
        const right = i < 2;
        const up = i % 2 === 0 ? p : 1 - p; // 1 while pointing up
        const side = right ? -1 : 1;
        rot.hips = e(0, 0.25 * side * up, 0.08 * side * up);
        rot.chest = e(-0.08 * up, 0.15 * side * up, -0.05 * side * up);
        rot.head = e(-0.25 * up + 0.1, 0.35 * side * up, 0);
        const k = 0.25 + 0.15 * down(b);
        const wl = right ? 0 : up; // the knee on the pointing side bends in
        const wr = right ? up : 0;
        leg(rot, 'L', k * 0.5 + 0.15 * wl, k + 0.3 * wl, 0.1);
        leg(rot, 'R', k * 0.5 + 0.15 * wr, k + 0.3 * wr, 0.1);
        return pose(rot, [0.04 * side * up, 0, 0]);
      },
    },
    {
      id: 'test.arm-roll',
      name: 'Arm rolls',
      hands: 'fist',
      beats: 4,
      colour: '#5fd6c4',
      make(b) {
        // Forearms roll round each other in front, high for two beats, low for two.
        const a = TAU * b;
        const high = 0.5 + 0.5 * Math.cos((TAU * b) / 4);
        const y = lerp(-0.45, 0.05, high);
        const rot = {};
        arm(rot, 'L', [0.3, y + 0.18 * Math.sin(a), 0.85 + 0.15 * Math.cos(a)], [-0.85, y + 0.25 + 0.2 * Math.sin(a), 0.45]);
        arm(rot, 'R', [0.3, y - 0.18 * Math.sin(a), 0.85 - 0.15 * Math.cos(a)], [-0.85, y + 0.25 - 0.2 * Math.sin(a), 0.45]);
        const sw = Math.sin((TAU * b) / 4);
        rot.hips = e(0, 0.12 * sw, 0);
        rot.spine = e(0.1 * (1 - high), -0.08 * sw, 0);
        rot.head = e(0.15 * Math.cos(a) * 0.3, 0, 0.1 * sw);
        knees(rot, 0.2 + 0.25 * down(b) + 0.25 * (1 - high));
        return pose(rot);
      },
    },
    {
      id: 'test.star-jump',
      name: 'Star jumps',
      hands: 'open',
      beats: 2,
      colour: '#ffd84d',
      make(b) {
        // A jump on every beat: out on 1, in on 2.
        const p = b - Math.floor(b);
        const goingOut = b < 1;
        const open = goingOut ? smooth(p * 1.4) : 1 - smooth(p * 1.4);
        const air = 0.11 * Math.sin(Math.PI * p);
        const land = Math.pow(1 - Math.sin(Math.PI * p), 3);
        const rot = {};
        const k = 0.45 * land;
        leg(rot, 'L', k * 0.5, k, 0.04 + 0.28 * open);
        leg(rot, 'R', k * 0.5, k, 0.04 + 0.28 * open);
        arms(rot, mix([0.15, -1, 0.05], [0.65, 0.75, 0.05], open), mix([0.1, -1, 0.1], [0.55, 0.85, 0], open));
        rot.head = e(-0.15 * open, 0, 0);
        rot.spine = e(0.08 * land, 0, 0);
        return pose(rot, [0, 0, 0], air);
      },
    },
    {
      id: 'test.twist',
      name: 'The twist',
      beats: 4,
      colour: '#ff8f5f',
      make(b) {
        const tw = Math.cos(Math.PI * b); // turned one way on 1 and 3, the other on 2 and 4
        const low = 0.5 - 0.5 * Math.cos((TAU * b) / 4); // down and back up over the bar
        const rot = {
          hips: e(0, 0.55 * tw, 0),
          spine: e(0.1, -0.3 * tw, 0),
          chest: e(0.05, -0.25 * tw, 0),
          head: e(0, 0.1 * tw, 0),
        };
        const k = 0.35 + 0.45 * low;
        leg(rot, 'L', k * 0.5 + 0.1 * Math.max(0, tw), k, 0.12);
        leg(rot, 'R', k * 0.5 + 0.1 * Math.max(0, -tw), k, 0.12);
        // Fists swing the opposite way to the hips.
        arm(rot, 'L', [0.55, -0.6, 0.35 + 0.35 * tw], [0.05, 0.25, 0.95]);
        arm(rot, 'R', [0.55, -0.6, 0.35 - 0.35 * tw], [0.05, 0.25, 0.95]);
        return pose(rot);
      },
    },
    {
      id: 'test.robot',
      name: 'Robot',
      hands: 'flat',
      beats: 4,
      colour: '#a0a8b8',
      make(b) {
        // Snap between four square poses, one per beat.
        const P = [
          { L: [[1, 0, 0], [0, 1, 0]], R: [[1, 0, 0], [0, -1, 0]], head: 0.35 },
          { L: [[1, 0, 0], [0, -1, 0]], R: [[1, 0, 0], [0, 1, 0]], head: -0.35 },
          { L: [[0, 0, 1], [0, 1, 0]], R: [[0, 0, 1], [0, 1, 0]], head: 0 },
          { L: [[0.1, -1, 0], [0, 0, 1]], R: [[0.1, -1, 0], [0, 0, 1]], head: 0 },
        ];
        const i = Math.floor(b) % 4;
        const from = P[(i + 3) % 4];
        const to = P[i];
        const t = snap(b - Math.floor(b));
        const rot = {};
        arm(rot, 'L', turn(from.L[0], to.L[0], t), turn(from.L[1], to.L[1], t));
        arm(rot, 'R', turn(from.R[0], to.R[0], t), turn(from.R[1], to.R[1], t));
        rot.head = e(0, lerp(from.head, to.head, t), 0);
        rot.chest = e(0, -0.4 * lerp(from.head, to.head, t), 0);
        const k = 0.15 + 0.12 * Math.sin(Math.PI * t); // a little dip as it snaps
        knees(rot, k, 0.08);
        return pose(rot);
      },
    },
    {
      id: 'test.spin',
      name: 'Spin',
      beats: 4,
      colour: '#ff5fd0',
      make(b) {
        // Get ready (1), spin all the way round (2–3), ta-da (4).
        const turn = smooth((b - 0.7) / 2.3);
        const ready = smooth(b / 0.7) * (1 - smooth((b - 0.7) / 0.5));
        const out = smooth((b - 0.9) / 0.6) * (1 - smooth((b - 3) / 0.4));
        const tada = smooth((b - 3) / 0.4) * (1 - smooth((b - 3.75) / 0.25));
        const rot = { hips: e(0, TAU * turn, 0) };
        let upper = mix([0.4, -0.8, 0.3], [0.35, -0.2, 0.9], ready);
        let lower = mix([0.2, -0.6, 0.7], [-0.8, 0, 0.5], ready);
        upper = mix(upper, [1, 0.15, 0], out);
        lower = mix(lower, [1, 0.3, 0], out);
        upper = mix(upper, [0.6, 0.8, 0.1], tada);
        lower = mix(lower, [0.5, 0.85, 0], tada);
        arms(rot, upper, lower);
        rot.head = e(-0.2 * tada, 0, 0);
        const k = 0.45 * ready + 0.1 + 0.2 * Math.sin(Math.PI * turn);
        knees(rot, k, 0.05);
        return pose(rot, [0, 0, 0], 0.03 * Math.sin(Math.PI * turn));
      },
    },
    {
      id: 'test.clap-high',
      name: 'Clap up high',
      hands: 'flat',
      beats: 4,
      colour: '#7be07b',
      make(b) {
        // Clap above the head on 1 and 3, arms open wide between.
        const clap = Math.pow(0.5 + 0.5 * Math.cos(Math.PI * b), 3);
        const rot = {};
        arms(rot, mix([0.85, 0.45, 0.1], [0.22, 0.97, 0.08], clap), mix([0.85, 0.55, 0], [-0.3, 0.92, 0.15], clap));
        rot.head = e(-0.3 * clap - 0.05, 0, 0);
        rot.chest = e(-0.06 * clap, 0, 0);
        const sw = Math.sin((Math.PI * b) / 2);
        rot.hips = e(0, 0.1 * sw, 0.04 * sw);
        knees(rot, 0.1 + 0.35 * (1 - clap) * down(b + 0.5));
        return pose(rot, [0, 0, 0], 0.04 * clap * clap);
      },
    },
    {
      id: 'test.knee-kicks',
      name: 'Knee lifts',
      hands: 'fist',
      beats: 4,
      colour: '#ff6b6b',
      make(b) {
        // Left knee up on 1 and 3, right on 2 and 4, elbows pumping.
        const c = Math.cos(Math.PI * b);
        const upL = Math.pow(Math.max(0, c), 1.5);
        const upR = Math.pow(Math.max(0, -c), 1.5);
        const rot = {};
        leg(rot, 'L', 0.08 + 1.25 * upL, 0.15 + 1.4 * upL, 0.05);
        leg(rot, 'R', 0.08 + 1.25 * upR, 0.15 + 1.4 * upR, 0.05);
        // Opposite elbow comes down to meet the knee.
        arm(rot, 'L', [0.6, -0.3 - 0.4 * upR + 0.3 * upL, 0.4], [-0.1, 0.9 - 0.9 * upR, 0.4]);
        arm(rot, 'R', [0.6, -0.3 - 0.4 * upL + 0.3 * upR, 0.4], [-0.1, 0.9 - 0.9 * upL, 0.4]);
        rot.spine = e(0.15 * (upL + upR), 0.25 * (upL - upR), 0);
        rot.head = e(0.1 * (upL + upR), 0, 0);
        return pose(rot, [0, 0, 0], 0.04 * (upL + upR));
      },
    },
    {
      id: 'test.march',
      name: 'March',
      hands: 'fist',
      beats: 4,
      colour: '#4dc3ff',
      make(b) {
        const c = Math.cos(Math.PI * b);
        const l = Math.max(0, c);
        const r = Math.max(0, -c);
        const rot = {};
        leg(rot, 'L', 0.05 + 0.7 * l, 0.1 + 0.9 * l, 0.05);
        leg(rot, 'R', 0.05 + 0.7 * r, 0.1 + 0.9 * r, 0.05);
        // Straight arms swing forwards with the other leg.
        arm(rot, 'L', [0.15, -0.95, 0.75 * c - 0.1], [0.15, -0.95, 0.85 * c]);
        arm(rot, 'R', [0.15, -0.95, -0.75 * c - 0.1], [0.15, -0.95, -0.85 * c]);
        rot.head = e(0, 0, 0.05 * c);
        rot.chest = e(-0.05, 0.1 * c, 0);
        return pose(rot, [0, 0, 0.06 * Math.sin((TAU * b) / 4)]);
      },
    },
    {
      id: 'test.arm-wave',
      name: 'Arm wave',
      beats: 4,
      colour: '#b8e05f',
      make(b) {
        // A ripple travels from the left hand, through the shoulders, to the right hand.
        const a = (TAU * b) / 2;
        const rot = {};
        arm(rot, 'L', [1, 0.35 * Math.sin(a - 0.8), 0.1], [1, 0.5 * Math.sin(a - 0.2), 0.05]);
        arm(rot, 'R', [1, 0.35 * Math.sin(a - 2.0), 0.1], [1, 0.5 * Math.sin(a - 2.6), 0.05]);
        rot['hand.L'] = e(0, 0, 0.5 * Math.sin(a + 0.4));
        rot['hand.R'] = e(0, 0, 0.5 * Math.sin(a - 3.2));
        rot.chest = e(0, 0, 0.08 * Math.sin(a - 1.4));
        rot.head = e(0, 0, 0.1 * Math.sin(a - 1.4));
        knees(rot, 0.12 + 0.15 * down(b));
        return pose(rot, [0.04 * Math.sin(a - 1.4), 0, 0]);
      },
    },
    {
      id: 'test.star-pose',
      name: 'Star pose',
      hands: 'open',
      beats: 4,
      hold: true, // a longer block holds the pose instead of starting again
      colour: '#ffe9a8',
      make(b) {
        // Jump into a star and hold it (an ending).
        const hit = smooth(b / 0.5);
        const breathe = 0.5 - 0.5 * Math.cos((TAU * b) / 2);
        const rot = {};
        leg(rot, 'L', 0, 0.05, 0.04 + 0.3 * hit);
        leg(rot, 'R', 0, 0.05, 0.04 + 0.3 * hit);
        arms(rot, mix([0.3, -0.8, 0.3], [0.7, 0.7, 0.1], hit), mix([0.2, -0.6, 0.6], [0.65, 0.75, 0.05], hit));
        rot.head = e(-0.2 * hit - 0.03 * breathe, 0, 0.12 * hit);
        rot.chest = e(-0.08 * hit, 0, 0);
        return pose(rot, [0, 0, 0], 0.12 * Math.sin(Math.PI * clamp01(b / 0.5)));
      },
    },
  ];

  // Between blocks and before the first one: a small bounce on the spot.
  const IDLE = {
    id: 'idle',
    name: 'Bounce',
    beats: 1,
    colour: '#888',
    make(b) {
      const rot = {};
      knees(rot, 0.12 * down(b), 0.05);
      arms(rot, DOWN, [0.15, -0.95, 0.25]);
      rot.head = e(0.04 * down(b), 0, 0);
      return pose(rot);
    },
  };

  // ---- Putting a pose on the floor ---------------------------------------------
  let skel = null;
  function grounded(p) {
    if (p.absolute) return { root: p.root, rot: p.rot };
    if (!skel) skel = DM.Rig.createSkeleton();
    const root = [p.root[0], 0, p.root[2]];
    const out = { root, rot: p.rot };
    root[1] = DM.Retarget.groundOffset(skel, out) + (p.air || 0);
    return out;
  }

  // A move's pose b beats in, without the floor fix (for blending first).
  function raw(move, b) {
    const n = move.beats;
    const at = move.hold ? Math.max(0, Math.min(b, n - 1e-6)) : ((b % n) + n) % n;
    const p = move.make(at);
    if (move.hands && DM.Fingers) {
      for (const side of ['L', 'R']) {
        const h = typeof move.hands === 'function' ? move.hands(at, side) : [move.hands, 1];
        DM.Fingers.set(p.rot, side, h[0], h[1]);
      }
    }
    return p;
  }

  const byId = new Map(MOVES.map((m) => [m.id, m]));
  let made = new Map();
  let draft = null; // one being made (editors/move-maker.js)
  DM.Moves = {
    list: () => MOVES,
    get: (id) => byId.get(id) || made.get(id) || (draft && draft.id === id ? draft : null),
    setDraft: (move) => (draft = move),
    setMade: (all) => (made = new Map(all.map((m) => [m.id, m]))),
    isMade: (id) => /^move-/.test(id), // one of those, whether or not it has been read yet
    IDLE,
    raw,
    pose: (move, b) => grounded(raw(move, b)),
    grounded,
    helpers: { arm, arms, leg, knees, smooth, snap, turn },
  };
})();
