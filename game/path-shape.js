// A path that was changed: where the dancer goes, bent away from where they were filmed going, with the feet kept on the
// floor. The dancing itself isn't touched; the travel as filmed stays underneath, so nothing changed is lost.
//
// shape: { points: [{ b, d: [x, z], s? }],   at beat b, how far from where it was filmed (metres); s: how that changes there,
//                                           a beat (its handle). None: smooth through the points. The first and last are at the ends.
//                                           free: nobody moved it, so it isn't held: it goes along with the others (follow())
//          along,                           turn with the path: a bent walk goes on facing where it's going
//          turns: [{ b, v, s? }],           turned further, in radians (the rotation track; flat: as filmed)
//          speeds: [{ b, v, s? }],          faster or slower along the path: -1 to 1 (the speed track; flat: as filmed). The
//                                           end is still reached on the last beat, so the rest gives way
//          feet: false }                    let the feet slide (they are planted otherwise)
//
//   DM.PathShape.base(pose, beats)          what is needed of the dancing: pose(b) is a pose of it where it really goes
//   DM.PathShape.build(base, shape, { loops }) → { pose(b), line(b) → [x, z], filmed(b), yaw(b), step: [x, z], turn }
//        loops: it goes round, so the turn comes back in the last beat as a repeating move's does (step / turn: how much)
//   DM.PathShape.loop(move, shape, base?)   the same for a move: { pose(b), beats, hold, step, turn, blend } → one of the same kind,
//        and real(b): its pose where it goes
//   DM.PathShape.curve(points, b, ease)     a curve through points at beat b; slope(points, i, ease) its slope at one
//   DM.PathShape.fresh(beats)               points with nothing changed;   changed(shape) is anything?
(function () {
  const DM = (window.DM = window.DM || {});
  const { q, v3 } = DM.Math;
  const STEP = 16; // looked at this often a beat
  const EVEN = 0.5; // beats each side: the path is without the sway of the hips (as in game/travel-lines.js)
  const FAST = Math.log(3); // the speed track's top is three times as fast
  const smooth = (k) => ((x) => x * x * (3 - 2 * x))(Math.max(0, Math.min(1, k)));
  const swung = ([x, z], a) => (a ? [x * Math.cos(a) + z * Math.sin(a), z * Math.cos(a) - x * Math.sin(a)] : [x, z]);
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
  const up = (a) => q.axisAngle([0, 1, 0], a);

  // ---- Curves --------------------------------------------------------------------------
  // A point's value is a number (`v`) or a place (`d`). Without a handle: flat for a track (`ease`), else smooth through.
  const val = (p) => (p.d ? p.d : [p.v]);
  function slope(list, i, ease) {
    const p = list[i];
    if (p.s !== undefined && p.s !== null) return Array.isArray(p.s) ? p.s : [p.s];
    if (ease) return val(p).map(() => 0);
    const a = list[Math.max(0, i - 1)];
    const z = list[Math.min(list.length - 1, i + 1)];
    return val(p).map((_, k) => (z.b > a.b ? (val(z)[k] - val(a)[k]) / (z.b - a.b) : 0));
  }
  function curve(list, b, ease) {
    let out;
    if (!list || !list.length) return 0;
    const last = list.length - 1;
    if (b <= list[0].b) out = val(list[0]);
    else if (b >= list[last].b) out = val(list[last]);
    else {
      let i = 0;
      while (list[i + 1].b < b) i++;
      const long = list[i + 1].b - list[i].b;
      const t = (b - list[i].b) / long;
      const s0 = slope(list, i, ease);
      const s1 = slope(list, i + 1, ease);
      const [t2, t3] = [t * t, t * t * t];
      out = val(list[i]).map((v, k) => (2 * t3 - 3 * t2 + 1) * v + (t3 - 2 * t2 + t) * long * s0[k] + (3 * t2 - 2 * t3) * val(list[i + 1])[k] + (t3 - t2) * long * s1[k]);
    }
    return list[0].d ? out : out[0];
  }
  const fresh = (beats) => ({ points: [0, 1, 2, 3, 4].map((k) => ({ b: (k * beats) / 4, d: [0, 0], ...(k % 4 ? { free: true } : {}) })) });
  // The end brought round to the start, going through it the same way: for a dance that goes round. way(b): how the filmed path
  // goes there, filmed(b): where (base's).
  function join(points, under) {
    const z = points.length - 1;
    const { beats } = under;
    const [way0, way1] = [under.way(0), under.way(beats)];
    const v = add(add(way0, lean(points, 0)), add(way1, lean(points, z))).map((x) => x / 2);
    points[z] = { b: beats, d: add(add(under.path(0), points[0].d), under.path(beats), -1), s: add(v, way1, -1) };
    points[0] = { ...points[0], s: add(v, way0, -1) };
    follow(points);
  }
  const held = (points) => (points || []).filter((p) => !p.free);
  function follow(points) {
    const list = held(points);
    for (const p of points) if (p.free) p.d = curve(list, p.b);
  }
  // How the change goes at a point, a beat.
  function lean(points, i) {
    const list = held(points);
    const p = points[i];
    if (!p.free) return slope(list, list.indexOf(p));
    return add(curve(list, p.b + 0.01), curve(list, p.b - 0.01), -1).map((v) => v / 0.02);
  }
  const some = (list) => !!list && list.some((p) => Math.abs(p.v) > 1e-4 || Math.abs(p.s || 0) > 1e-4);
  const changed = (shape) => !!shape && ((shape.points || []).some((p) => Math.hypot(...p.d) > 1e-4 || (p.s && Math.hypot(...p.s) > 1e-4)) || some(shape.turns) || some(shape.speeds));

  // ---- The dancing underneath ---------------------------------------------------------------
  let skel = null;
  // Where a leg's joints are, and how its bones lie, in the world.
  function leg(pose, side, body = skel) {
    const o = (name) => body.bones[body.index[`${name}.${side}`]].offset;
    const r = (name) => pose.rot[name] || [0, 0, 0, 1];
    const hips = r('hips');
    const thigh = q.mul(hips, r(`upperLeg.${side}`));
    const shin = q.mul(thigh, r(`lowerLeg.${side}`));
    const foot = q.mul(shin, r(`foot.${side}`));
    const top = v3.add(v3.add(body.bones[body.index.hips].head, pose.root), q.rotate(hips, o('upperLeg')));
    const knee = v3.add(top, q.rotate(thigh, o('lowerLeg')));
    const ankle = v3.add(knee, q.rotate(shin, o('foot')));
    return { hips, thigh, shin, foot, top, knee, ankle };
  }
  // What a knee turns on, and whether it is bent forwards (1) or back (-1). Where the leg is almost straight, as the thigh lies.
  function hinge(l) {
    const way = v3.norm(v3.sub(l.ankle, l.top));
    const bent = v3.cross(way, v3.norm(v3.sub(l.knee, l.top)));
    const lies = q.rotate(l.thigh, [-1, 0, 0]);
    const s = v3.dot(bent, lies) < 0 ? -1 : 1;
    return { s, n: v3.norm(v3.add(bent.map((v) => v * s), v3.sub(lies, way.map((v) => v * v3.dot(lies, way))).map((v) => v * 0.15))) };
  }
  // A knee that leaning bent backwards is straightened, before it is quite straight already (little by little).
  function knees(pose, much = 1) {
    if (!skel) skel = DM.Rig.createSkeleton();
    if (!much) return;
    for (const side of ['L', 'R']) {
      const l = leg(pose, side);
      const { n, s } = hinge(l);
      const a = v3.norm(v3.sub(l.knee, l.top));
      const b = v3.norm(v3.sub(l.ankle, l.knee));
      const bend = s * Math.acos(Math.max(-1, Math.min(1, v3.dot(a, b))));
      if (bend > 0.3) continue;
      const more = much * 0.05 * Math.log(1 + Math.exp((0.04 - bend) / 0.05)); // none at 0.3, all of it below nothing
      const inv = (r) => [-r[0], -r[1], -r[2], r[3]];
      const shin = q.mul(q.axisAngle(n, -more), l.shin);
      pose.rot[`lowerLeg.${side}`] = q.mul(inv(l.thigh), shin);
      pose.rot[`foot.${side}`] = q.mul(inv(shin), l.foot);
    }
  }
  // The leg reaching for its ankle moved by `by` (x, z, and up if given), the foot turned by `yaw` (or by any turn, a
  // quaternion): the knee stays in its own plane.
  // body: another skeleton than the standard one.
  function reach(pose, side, by, yaw, body) {
    if (!skel) skel = DM.Rig.createSkeleton();
    const l = leg(pose, side, body);
    const want = [l.ankle[0] + by[0], l.ankle[1] + (by[2] || 0), l.ankle[2] + by[1]];
    const [a, b] = [v3.len(v3.sub(l.knee, l.top)), v3.len(v3.sub(l.ankle, l.knee))];
    const was = v3.sub(l.ankle, l.top);
    const to = v3.sub(want, l.top);
    const d0 = v3.len(was);
    // Towards straight it gives way little by little, or the knee would snap; a leg that was filmed that straight stays so.
    const full = a + b;
    const give = full * 0.04;
    const eased = (d) => (d < full - give ? d : full - give * Math.exp(-(d - (full - give)) / give));
    const d1 = Math.max(Math.abs(a - b) + 0.01, Math.min(full * 0.9995, eased(v3.len(to)) + d0 - eased(d0)));
    const corner = (x, y, z) => Math.acos(Math.max(-1, Math.min(1, (x * x + y * y - z * z) / (2 * x * y))));
    // Its knee always ends up bent forwards, also if it was a little past straight (`s` below nothing).
    const { n, s } = hinge(l);
    const swing = q.fromTo(was, to);
    const thigh = q.mul(swing, q.mul(q.axisAngle(n, corner(a, d1, b) - s * corner(a, d0, b)), l.thigh));
    const shin = q.mul(swing, q.mul(q.axisAngle(n, s * corner(b, d0, a) - corner(b, d1, a)), l.shin));
    const foot = q.mul(Array.isArray(yaw) ? yaw : up(yaw), l.foot);
    const inv = (r) => [-r[0], -r[1], -r[2], r[3]];
    pose.rot[`upperLeg.${side}`] = q.mul(inv(l.hips), thigh);
    pose.rot[`lowerLeg.${side}`] = q.mul(inv(thigh), shin);
    pose.rot[`foot.${side}`] = q.mul(inv(shin), foot);
  }

  // step: it goes round, so much further each time: then its path has no ends.
  function base(pose, beats, step = null) {
    const n = Math.max(2, Math.round(beats * STEP));
    const raw = [];
    // Picture k, also past the ends where it goes round.
    const near = (k) => {
      const times = step ? Math.floor(k / n) : 0;
      const p = raw[k - times * n];
      return times ? { ...p, root: [p.root[0] + times * step[0], p.root[1], p.root[2] + times * step[1]] } : p;
    };
    for (let k = 0; k <= n; k++) raw.push(pose((k / n) * beats));
    const wide = Math.round(EVEN * STEP);
    const path = raw.map((_, k) => {
      const w = step ? wide : Math.min(wide, k, n - k);
      let sum = [0, 0];
      for (let j = k - w; j <= k + w; j++) sum = add(sum, [near(j).root[0], near(j).root[2]]);
      return [sum[0] / (2 * w + 1), sum[1] / (2 * w + 1)];
    });
    const at = (list, b) => {
      const x = Math.max(0, Math.min(n, (b / beats) * n));
      const i = Math.min(n - 1, Math.floor(x));
      return [0, 1].map((k) => list[i][k] + (list[i + 1][k] - list[i][k]) * (x - i));
    };
    let feet = null;
    return {
      pose,
      beats,
      n,
      path: (b) => at(path, b),
      // How the filmed path goes at a beat (metres a beat).
      way: (b) => {
        const far = (x) => (step && (x < 0 || x > beats) ? add(at(path, x - Math.sign(x) * beats), step, Math.sign(x)) : at(path, x));
        const [a, z] = step ? [b - 0.25, b + 0.25] : [Math.max(0, b - 0.25), Math.min(beats, b + 0.25)];
        return add(far(z), far(a), -1).map((v) => v / (z - a));
      },
      // When each foot is down, [{ from, to }] in beats, and where its ankle is.
      feet() {
        if (feet) return feet;
        if (!skel) skel = DM.Rig.createSkeleton();
        const more = step ? 8 : 0;
        const flat = Array.from({ length: n + 1 + more * 2 }, (_, k) => DM.Moves.grounded(near(k - more)));
        const on = DM.FootLock.contacts(skel, flat.map((p, k) => ({ t: ((k / n) * beats) / 2, pose: p }))).slice(more, more + n + 1);
        feet = {};
        for (const side of ['L', 'R']) {
          const place = raw.map((p) => ((a) => [a[0], a[2]])(leg(p, side).ankle));
          const down = [];
          for (let k = 0; k <= n; k++) {
            if (!on[k][side]) continue;
            if (k && on[k - 1][side]) down[down.length - 1].to = (k / n) * beats;
            else down.push({ from: (k / n) * beats, to: (k / n) * beats });
          }
          feet[side] = { down, at: (b) => at(place, b) };
        }
        return feet;
      },
    };
  }

  // ---- Changed ---------------------------------------------------------------------------------
  function build(under, shape, { loops = false, blend } = {}) {
    if (!skel) skel = DM.Rig.createSkeleton();
    const { beats, n } = under;
    const points = held(shape.points).length ? held(shape.points) : [{ b: 0, d: [0, 0] }];
    const table = (list) => (b) => {
      const x = Math.max(0, Math.min(n, (b / beats) * n));
      const i = Math.min(n - 1, Math.floor(x));
      return list[i] + (list[i + 1] - list[i]) * (x - i);
    };
    // When along the path the dancer is where: the speed track, shared out so the end is reached at the end.
    let when = (b) => Math.max(0, Math.min(beats, b));
    if (some(shape.speeds)) {
      const sum = [0];
      const fast = (b) => Math.exp(FAST * curve(shape.speeds, b, true));
      for (let k = 1; k <= n; k++) sum.push(sum[k - 1] + (fast(((k - 1) / n) * beats) + fast((k / n) * beats)) / 2);
      when = table(sum.map((v) => (v / sum[n]) * beats));
    }
    const line0 = (t) => add(under.path(t), curve(points, t));
    // Turning with the path: how much it has been bent round, over about two beats, and not at all where it hardly goes anywhere.
    let bent = () => 0;
    if (shape.along) {
      const d = beats / n;
      const was = [];
      const is = [];
      for (let k = 0; k < n; k++) {
        was.push(add(under.path((k + 1) * d), under.path(k * d), -1).map((v) => v / d));
        is.push(add(line0((k + 1) * d), line0(k * d), -1).map((v) => v / d));
      }
      const list = [];
      let before = 0;
      for (let k = 0; k <= n; k++) {
        let [c, s, all] = [0, 0, 0];
        for (let i = loops ? k - STEP : Math.max(0, k - STEP); i < (loops ? k + STEP : Math.min(n, k + STEP)); i++) {
          const w = 1 - Math.abs(i + 0.5 - k) / STEP;
          const j = ((i % n) + n) % n;
          c += w * (was[j][0] * is[j][0] + was[j][1] * is[j][1]);
          s += w * (is[j][0] * was[j][1] - is[j][1] * was[j][0]);
          all += w;
        }
        let a = Math.atan2(s, c + all * 0.0008);
        a += Math.round((before - a) / (2 * Math.PI)) * 2 * Math.PI; // the short way on from before
        list.push((before = a));
      }
      // Where the path doubles back it would whip round: no quicker than a dancer turns.
      const whole = list[n] - list[0];
      const near = (j) => (j < 0 ? (loops ? list[j + n] - whole : list[0]) : j > n ? (loops ? list[j - n] + whole : list[n]) : list[j]);
      const wide = Math.min(n, Math.round(STEP * 0.75));
      bent = table(list.map((_, k) => {
        let [sum, all] = [0, 0];
        for (let j = -wide; j <= wide; j++) {
          const w = 1 + Math.cos((j / (wide + 1)) * Math.PI);
          sum += w * near(k + j);
          all += w;
        }
        return sum / all;
      }));
    }
    const faced = (b) => bent(when(b)) + (some(shape.turns) ? curve(shape.turns, b, true) : 0);
    // Going round, whole turns are left as they are: the dancer faces the same way again by going on.
    const turn = ((t) => (loops ? Math.atan2(Math.sin(t), Math.cos(t)) : t))(faced(beats) - faced(0));
    const yaw = (b) => faced(b) - (loops ? turn * DM.ClipMove.back(beats, b, blend) : 0);
    const line = (b) => line0(when(b));
    // Where a place in the filmed dancing is now, at a beat.
    const moved = (p, b) => add(line(b), swung(add(p, under.path(b), -1), yaw(b)));

    // Feet: one that is down stays where it is (game/go-round.js).
    let fix = null;
    if (shape.feet !== false && (changed(shape) || shape.along)) {
      fix = {};
      const all = under.feet();
      const far = (fn) => add(fn(beats), fn(0), -1);
      const round = loops ? { film: far(under.path), now: far(line), yaw: yaw(beats) - yaw(0) } : null;
      for (const side of ['L', 'R']) {
        const { down, at } = all[side];
        fix[side] = DM.GoRound.plant({ down, beats, yaw, round, film: (b) => [...at(b), 0], now: (b) => [...moved(at(b), b), yaw(b)] });
      }
    }

    function pose(b) {
      const p = under.pose(b);
      const a = yaw(b);
      const root = moved([p.root[0], p.root[2]], b);
      const rot = { ...p.rot };
      if (a) rot.hips = q.mul(up(a), rot.hips || q.ident());
      const out = { ...p, root: [root[0], p.root[1], root[1]], rot };
      if (fix) {
        for (const side of ['L', 'R']) {
          const [x, z, turned] = fix[side](b);
          if (Math.abs(x) + Math.abs(z) + Math.abs(turned) > 1e-4) reach(out, side, [x, z], turned);
        }
      }
      return out;
    }
    // The beat at which the dancer gets to a point.
    const beatAt = (t) => {
      let [a, z] = [0, beats];
      for (let i = 0; i < 30; i++) when((a + z) / 2) < t ? (a = (a + z) / 2) : (z = (a + z) / 2);
      return (a + z) / 2;
    };
    // Which way the dancer faces at a beat.
    const facing = (b) => DM.ClipMove.heading(under.pose(Math.max(0, Math.min(beats - 1e-3, b)))) + yaw(b);
    return { pose, line, path: line0, facing, beatAt, yaw, filmed: under.path, step: add(line(beats), line(0), -1), turn };
  }

  function loop(move, shape, under = null) {
    const { beats, hold } = move;
    const step = move.step || [0, 0];
    const far = (b, by) => (hold ? 0 : by * DM.ClipMove.back(beats, b, move.blend));
    const real = (b) => {
      const p = move.pose(Math.max(0, Math.min(hold ? beats : beats - 1e-6, b)));
      return { ...p, root: [p.root[0] + far(b, step[0]), p.root[1], p.root[2] + far(b, step[1])] };
    };
    const from = under || base(real, beats, hold ? null : step);
    const s = build(from, shape, { loops: !hold, blend: move.blend });
    return {
      beats,
      hold,
      step: hold ? null : s.step,
      turn: (move.turn || 0) + s.turn,
      real: s.pose,
      line: s.line,
      path: s.path, // the line by its points' beats, whatever the speed
      beatAt: s.beatAt,
      facing: s.facing,
      yaw: s.yaw,
      base: from,
      pose: (b) => {
        const p = s.pose(b);
        return { ...p, root: [p.root[0] - far(b, s.step[0]), p.root[1], p.root[2] - far(b, s.step[1])] };
      },
    };
  }

  // Where a foot is, and which way it points.
  function footAt(pose, side) {
    if (!skel) skel = DM.Rig.createSkeleton();
    const l = leg(pose, side);
    const f = q.rotate(l.foot, [0, 0, 1]);
    return [l.ankle[0], l.ankle[2], Math.atan2(f[0], f[2])];
  }
  // For the feet of a dancer being looked at (tests).
  const ankle = (pose, side) => {
    if (!skel) skel = DM.Rig.createSkeleton();
    return leg(pose, side).ankle;
  };
  const legOf = (pose, side, body) => {
    if (!skel) skel = DM.Rig.createSkeleton();
    return leg(pose, side, body);
  };
  DM.PathShape = { base, build, loop, curve, slope, lean, follow, join, held, fresh, changed, ankle, footAt, leg: legOf, reach, knees, skel: () => skel || (skel = DM.Rig.createSkeleton()), swung };
})();
