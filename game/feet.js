// Feet that stay where they are put, for clips whose feet swim about. Where a foot is low and nearly still it must be standing on
// the floor: it is held on one spot for that whole stretch, flat, and the leg bends to reach it. It can still turn there, on
// the ball of the foot or on the heel, whichever moved least. In between it moves as it was filmed. Nothing kept is changed: it's
// done as the clip or move is danced, from `feet` on it. The whole clip is looked at once, when it's first danced.
//
//   feet: { hold (0 as filmed, 1 quite still), still (0 to 1: how slow is “still”; more also holds slow slides),
//           flat (0 as filmed, 1 flat on the floor while it's down) }, or null
//   DM.Feet.USUAL                     what switching it on gives
//   DM.Feet.plan(pose, { seconds, feet, step })   looks at pose(t), t in seconds → { apply(pose, t), plants: { L: [{ from, to, on }], R } }
//        edge: seconds at both ends over which it comes in and goes out
//        step: [x, z] it goes round, so much further each time (pose(t) itself from 0 to `seconds`, really going that far)
//   DM.Feet.clip(take, t, pose)       a clip's pose at t with its feet held
//   DM.Feet.move(fn, { beats, seconds, feet, hold, real })   the same for a move: fn(b) → one with its feet held
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3, q } = DM.Math;
  const USUAL = { hold: 1, still: 0.5, flat: 1 };
  const SIDES = ['L', 'R'];
  const FPS = 30;
  const TOE = [0, -0.06, 0.14]; // from the ankle, as the standard dancer stands (engine/rig.js)
  const BALL = [0, -0.06, 0.1];
  const HEEL = [0, -0.08, -0.04];
  const TOE_Y = 0.02;
  const LOW = 0.05; // metres: higher than this it isn't down…
  const LIFTED = 0.07; // …and once down it's up again from here
  const OTHER = 0.04; // the other foot so much higher: this one carries the dancer
  const SHORT = 0.12; // seconds: a stretch shorter than this is a foot passing
  const STEP = 0.2; // seconds at least from one spot to the next
  const EASE = 0.25; // seconds to go from as filmed to held
  const MOST = 0.05; // metres the body goes down at most, for a leg that can't reach
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (x, a = 0, b = 1) => ((t) => t * t * (3 - 2 * t))(clamp((x - a) / (b - a), 0, 1));
  const inv = (r) => [-r[0], -r[1], -r[2], r[3]];
  const up = (a) => q.axisAngle([0, 1, 0], a);
  const near = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const flatDist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  // How slow is still (m/s), and how far a foot may wander and still be on one spot (m).
  const speedOf = (still) => 0.08 * Math.pow(8.75, still);
  const roomOf = (still) => 0.03 + 0.07 * still;

  // Evened out over a few frames.
  function even(list, sigma) {
    const w = Math.ceil(sigma * 2.5);
    const g = Array.from({ length: 2 * w + 1 }, (_, i) => Math.exp(-0.5 * ((i - w) / sigma) ** 2));
    const many = Array.isArray(list[0]);
    return list.map((_, i) => {
      const sum = many ? list[0].map(() => 0) : 0;
      let out = sum;
      let all = 0;
      for (let k = -w; k <= w; k++) {
        const v = list[clamp(i + k, 0, list.length - 1)];
        const m = g[k + w];
        all += m;
        if (many) for (let j = 0; j < v.length; j++) out[j] += v[j] * m;
        else out += v * m;
      }
      return many ? out.map((v) => v / all) : out / all;
    });
  }

  // ---- When each foot is down, and on what ------------------------------------------------
  function rests(F, still) {
    const n = F.L.length;
    const slow = speedOf(still);
    const room = roomOf(still);
    const min = Math.max(3, Math.round(SHORT * FPS));
    const out = {};
    const at = Object.fromEntries(SIDES.map((s) => [s, { ankle: even(F[s].map((f) => f.ankle), 1.5), ball: even(F[s].map((f) => f.ball), 1.5) }]));
    for (const s of SIDES) {
      const o = s === 'L' ? 'R' : 'L';
      const speed = (p, i) => {
        const [a, b] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
        return (flatDist(p[b], p[a]) * FPS) / Math.max(1, b - a);
      };
      const spread = (p, a, b) => {
        let c = [0, 0, 0];
        for (let i = a; i <= b; i++) c = v3.add(c, p[i]);
        c = v3.scale(c, 1 / (b - a + 1));
        let most = 0;
        for (let i = a; i <= b; i++) most = Math.max(most, flatDist(p[i], c));
        return most;
      };
      const list = [];
      // One spot? If not, two with a step between, or a slide, which is left alone.
      const take = (a, b) => {
        if (b - a + 1 < min) return;
        const [onAnkle, onBall] = [spread(at[s].ankle, a, b), spread(at[s].ball, a, b)];
        const on = onBall <= onAnkle ? 'ball' : 'ankle';
        const p = at[s][on];
        const going = (flatDist(p[a], p[b]) * FPS) / (b - a);
        if (Math.min(onAnkle, onBall) <= room) {
          if (going < slow * 0.5 || flatDist(p[a], p[b]) < room * 0.6) list.push({ a, b, on });
          return;
        }
        const edge = Math.max(1, Math.round((b - a) * 0.15));
        let cut = a + edge;
        for (let i = a + edge; i <= b - edge; i++) if (speed(p, i) > speed(p, cut)) cut = i;
        take(a, cut - 1);
        take(cut + 1, b);
      };
      let from = -1;
      for (let i = 0; i <= n; i++) {
        let down = false;
        if (i < n) {
          const limit = slow * (F[o][i].low - F[s][i].low > OTHER ? 1.5 : 1);
          const v = Math.min(speed(at[s].ankle, i), speed(at[s].ball, i));
          down = from < 0 ? v < limit && F[s][i].low < LOW : v < limit * 1.7 && F[s][i].low < LIFTED;
        }
        if (down && from < 0) from = i;
        if (!down && from >= 0) {
          take(from, i - 1);
          from = -1;
        }
      }
      // Time to get from one spot to the next.
      const gap = Math.round(STEP * FPS);
      for (let k = 1; k < list.length; k++) {
        const [x, y] = [list[k - 1], list[k]];
        const short = gap - (y.a - x.b);
        if (short <= 0) continue;
        x.b = Math.max(x.a + 1, x.b - Math.ceil(short / 2));
        y.a = Math.min(y.b - 1, y.a + Math.ceil(short / 2));
      }
      out[s] = list;
    }
    return out;
  }

  // ---- What each foot needs, picture by picture: [x, y, z] for the ankle and a turn -------------
  const NONE = { by: [0, 0, 0], turn: [0, 0, 0, 1] };
  function needs(F, list, feet) {
    const n = F.length;
    const held = list.map(({ a, b, on }) => {
      const part = F.slice(a, b + 1);
      const mid = (k) => part.map((f) => f[on][k]).sort((x, y) => x - y)[part.length >> 1];
      const spot = [mid(0), mid(2)];
      // Which way it points: evened out, and quite still if it hardly turns.
      const yaws = [];
      for (const f of part) yaws.push(yaws.length ? yaws[yaws.length - 1] + near(f.yaw - yaws[yaws.length - 1]) : f.yaw);
      const calm = even(yaws, 2.5);
      const range = Math.max(...calm) - Math.min(...calm);
      const mean = calm.reduce((x, y) => x + y, 0) / calm.length;
      const fixed = 1 - smooth(range, 0.15, 0.5);
      // How much of the way to flat: all of it, unless the heel or toes are well up (rolling off the toes, or up on them).
      const flatter = even(part.map((f) => {
        const level = up(f.yaw);
        return 1 - smooth(2 * Math.acos(Math.min(1, Math.abs(f.turn.reduce((sum, v, k) => sum + v * level[k], 0)))), 0.15, 1);
      }), 3);
      return {
        a, b,
        need(i) {
          const f = F[i];
          const yaw = calm[i - a] + (mean - calm[i - a]) * fixed;
          const turn = q.slerp(q.mul(up(yaw - f.yaw), f.turn), up(yaw), feet.flat * flatter[i - a]);
          const toe = q.rotate(turn, TOE);
          const y = Math.max(TOE_Y - toe[1], -q.rotate(turn, HEEL)[1]);
          const ball = on === 'ball' ? q.rotate(turn, BALL) : [0, 0, 0];
          const [x, z] = [spot[0] - ball[0], spot[1] - ball[2]];
          const by = [x - f.ankle[0], y - f.ankle[1], z - f.ankle[2]];
          return { by: by.map((v) => v * feet.hold), turn: q.slerp(q.ident(), q.normalise(q.mul(turn, inv(f.turn))), feet.hold) };
        },
      };
    });
    const ease = EASE * FPS;
    const out = new Array(n);
    let k = 0;
    for (let i = 0; i < n; i++) {
      while (k < held.length && held[k].b < i) k++;
      const next = held[k];
      const last = held[k - 1];
      if (next && i >= next.a) {
        out[i] = next.need(i);
        continue;
      }
      // Up: what it needed last fades, what it needs next comes in.
      const over = last && next ? Math.min(ease, next.a - last.b) : ease;
      const [u, w] = [last ? 1 - smooth((i - last.b) / over) : 0, next ? 1 - smooth((next.a - i) / over) : 0];
      if (!u && !w) {
        out[i] = NONE;
        continue;
      }
      const [x, y] = [u ? last.need(last.b) : NONE, w ? next.need(next.a) : NONE];
      out[i] = { by: [0, 1, 2].map((j) => x.by[j] * u + y.by[j] * w), turn: q.normalise(q.mul(q.slerp(q.ident(), x.turn, u), q.slerp(q.ident(), y.turn, w))) };
    }
    return out;
  }

  function change(pose, c) {
    const out = { ...pose, root: [pose.root[0], pose.root[1] - c.down, pose.root[2]], rot: { ...pose.rot } };
    for (const s of SIDES) {
      const { by, turn } = c[s];
      if (Math.hypot(...by) + c.down > 1e-5 || turn[3] < 0.9999999) DM.PathShape.reach(out, s, [by[0], by[2], by[1] + c.down], turn);
    }
    out.root[1] += c.rise;
    return out;
  }
  const between = (a, b, k) => ({
    down: a.down + (b.down - a.down) * k,
    rise: a.rise + (b.rise - a.rise) * k,
    ...Object.fromEntries(SIDES.map((s) => [s, { by: a[s].by.map((v, j) => v + (b[s].by[j] - v) * k), turn: q.slerp(a[s].turn, b[s].turn, k) }])),
  });

  function plan(pose, { seconds, feet, step = null, edge = 0 }) {
    const skel = DM.PathShape.skel();
    const n = Math.max(2, Math.round(seconds * FPS));
    const poses = Array.from({ length: step ? n : n + 1 }, (_, i) => pose((i / n) * seconds));
    const one = poses.map((p) => {
      const out = {};
      for (const s of SIDES) {
        const l = DM.PathShape.leg(p, s);
        const f = q.rotate(l.foot, [0, 0, 1]);
        const toe = v3.add(l.ankle, q.rotate(l.foot, TOE));
        out[s] = { ankle: l.ankle, ball: v3.add(l.ankle, q.rotate(l.foot, BALL)), turn: l.foot, yaw: Math.atan2(f[0], f[2]), low: Math.min(l.ankle[1] - 0.08, toe[1] - TOE_Y), top: l.top, full: v3.len(v3.sub(l.knee, l.top)) + v3.len(v3.sub(l.ankle, l.knee)) };
      }
      return out;
    });
    // Going round: three times on end, so a foot that is down as it goes round is one stretch.
    const F = { L: [], R: [] };
    for (let r = 0; r < (step ? 3 : 1); r++) {
      const on = (p) => (r ? [p[0] + r * step[0], p[1], p[2] + r * step[1]] : p);
      for (const f of one) for (const s of SIDES) F[s].push({ ...f[s], ankle: on(f[s].ankle), ball: on(f[s].ball), top: on(f[s].top) });
    }
    const list = rests(F, feet.still);
    const need = Object.fromEntries(SIDES.map((s) => [s, needs(F[s], list[s], feet)]));
    // A leg that can't reach its foot: the body goes down a little, and not suddenly.
    const want = F.L.map((_, i) => Math.max(0, ...SIDES.map((s) => {
      const f = F[s][i];
      const to = v3.add(f.ankle, need[s][i].by);
      const long = Math.max(f.full * 0.98, v3.len(v3.sub(f.ankle, f.top)));
      const aside = flatDist(to, f.top);
      const d = f.top[1] - to[1] - Math.sqrt(Math.max(0, long * long - aside * aside));
      return Math.min(MOST, d);
    })));
    const wide = want.map((_, i) => Math.max(...want.slice(Math.max(0, i - 4), i + 5)));
    const down = even(wide, 3);
    let all = down.map((d, i) => ({ down: d, rise: 0, L: need.L[i], R: need.R[i] }));
    if (step) {
      // The middle one, its end led into what comes before its start, so it goes round without a jump.
      const over = Math.min(n, Math.round(0.4 * FPS));
      all = Array.from({ length: n }, (_, i) => between(all[n + i], all[i], smooth((i - (n - over)) / over)));
    }
    if (edge) {
      all = all.map((c, i) => between({ down: 0, rise: 0, L: NONE, R: NONE }, c, smooth(Math.min(i, n - i) / FPS / edge)));
    }
    // As far off the floor as it was filmed.
    all.forEach((c, i) => {
      const was = DM.Retarget.groundOffset(skel, poses[i]);
      c.rise = DM.Retarget.groundOffset(skel, change(poses[i], c)) - was;
    });
    const time = (i) => i / FPS;
    return {
      plants: Object.fromEntries(SIDES.map((s) => [s, list[s].filter((p) => !step || (p.b >= n && p.a < 2 * n)).map(({ a, b, on }) => ({ from: time(a - (step ? n : 0)), to: time(b - (step ? n : 0)), on }))])),
      apply(p, t) {
        let x = (t / seconds) * n;
        x = step ? ((x % n) + n) % n : clamp(x, 0, n);
        const i = Math.min(all.length - 1, Math.floor(x));
        const c = all[i];
        const k = x - i;
        return change(p, k < 1e-6 ? c : between(c, step ? all[(i + 1) % n] : all[Math.min(n, i + 1)], k));
      },
    };
  }

  // ---- Kept ready while the clip or move is in use --------------------------------------------
  const ready = new WeakMap();
  const same = (a, b) => a.hold === b.hold && a.still === b.still && a.flat === b.flat;
  function clip(take, t, pose) {
    if (!take.feet || !pose) return pose;
    let had = ready.get(take);
    if (!had || had.poses !== take.poses || had.times !== take.times || !same(had.feet, take.feet)) {
      const from = take.times[0];
      const seconds = Math.max(0.1, take.times[take.times.length - 1] - from);
      had = { poses: take.poses, times: take.times, feet: take.feet, from, plan: plan((s) => DM.Takes.asKept(take, from + s), { seconds, feet: take.feet }) };
      ready.set(take, had);
    }
    return had.plan.apply(pose, t - had.from);
  }
  function move(fn, { beats, seconds, feet, hold, step, blend }) {
    if (!feet) return fn;
    let made = null;
    // What comes back to its start in its last beats is looked at as it really goes.
    const real = (t) => {
      const b = (t / seconds) * beats;
      const p = fn(Math.min(b, hold ? beats : beats - 1e-6));
      const k = hold ? 0 : DM.ClipMove.back(beats, b, blend);
      return k && step ? { ...p, root: [p.root[0] + step[0] * k, p.root[1], p.root[2] + step[1] * k] } : p;
    };
    const out = (b) => {
      if (!made) made = plan(real, { seconds, feet, step: hold ? null : step || [0, 0] });
      return made.apply(fn(b), (b / beats) * seconds);
    };
    return Object.assign(out, { travel: fn.travel, round: fn.round });
  }

  DM.Feet = { USUAL, plan, clip, move };
})();
