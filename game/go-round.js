// A piece of dancing made to go round: its end brought to its start, in the pose, in the speed and in the way it faces, with no
// jump anywhere. The end isn't swapped for something else: it is danced as it was filmed, and leans more and more towards the
// start (mixing two different bits of dancing can't be done smoothly: where they are half a turn apart, a mix snaps across).
//
//   DM.GoRound.close(film, beats, { lead, back, way }) → { real(b), step: [x, z], turn, short, lean, seen }
//        film(b)   a pose as filmed, where it was; also a little before 0 and past `beats`
//        lead      for how many beats it leans;   back(b) how far it has (0 to 1)
//        way       which way round the dancer turns to face the start again: 'left' or 'right' as the audience sees it; none: the
//                  least that has to be added, without sending them back against their own turning if it can be helped
//        real(b)   the pose, going as far as it was filmed going;   step: how far that is
//        lean      how far the dancer is turned for it, in radians (+ to the audience's right); short: the short way;
//                  seen: how far the dancer is seen to turn while it blends, their own turning and the lean together
//        turn      the same the other way: how much further round it would face without it
//   DM.GoRound.plant({ down, film, now, yaw, beats }) → fix(b) → [x, z, turned]   what a foot needs to stay where it is
//        (game/path-shape.js). down: [{ from, to }] in beats; film(b), now(b): [x, z, which way the foot points] as it was filmed
//        and as it has become; yaw(b): how far the dancer has been turned. pin: nothing at the two ends, so they stay as they are;
//        since: it is as it was filmed before this beat.
//        round: { film: [x, z], now: [x, z], yaw } it goes round, so much further each time: a foot down then is one step
(function () {
  const DM = (window.DM = window.DM || {});
  const { q, v3 } = DM.Math;
  const SOON = 0.5; // beats: for so long its speed turns into the speed of the start
  const H = 0.03; // beats: a speed is measured over this
  const AGAINST = 1.2; // radians: turning against the dancer's own turning counts as so much further
  const ENDS = 0.12; // beats: a foot down this close to an end is down there
  const QUICK = 0.25; // beats each side of the middle of a quick step
  const REACH = 0.14; // metres a planted foot may be from where the body would have it, before it gives way
  const TWIST = 0.45; // radians it may be turned from how the body would have it
  const smooth = (k) => ((x) => x * x * (3 - 2 * x))(Math.max(0, Math.min(1, k)));
  const near = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const inv = (r) => [-r[0], -r[1], -r[2], r[3]];
  const swung = ([x, z], a) => [x * Math.cos(a) + z * Math.sin(a), z * Math.cos(a) - x * Math.sin(a)];
  const up = (a) => q.axisAngle([0, 1, 0], a);
  // A turn as an axis times an angle (the short way), and back.
  function log(r) {
    const s = r[3] < 0 ? -1 : 1;
    const l = Math.hypot(r[0], r[1], r[2]);
    if (l < 1e-8) return [0, 0, 0];
    const a = (2 * Math.atan2(l, r[3] * s) * s) / l;
    return [r[0] * a, r[1] * a, r[2] * a];
  }
  function exp(v) {
    const a = Math.hypot(...v);
    return a < 1e-8 ? [0, 0, 0, 1] : q.axisAngle([v[0] / a, v[1] / a, v[2] / a], a);
  }

  function plant({ down, film, now, yaw, beats, round = null, pin = false, since = -Infinity }) {
    // Past the end of something that goes round: its start, so much further on.
    const on = (fn, more) => (b) => {
      if (!round || (b >= 0 && b <= beats)) return fn(b);
      const n = b < 0 ? -1 : 1;
      const v = fn(b - n * beats);
      return Array.isArray(v) ? v.map((x, k) => x + n * more[k]) : v + n * more;
    };
    const [F, N, Y] = round ? [on(film, [...round.film, 0]), on(now, [...round.now, round.yaw]), on(yaw, round.yaw)] : [film, now, yaw];
    let list = down.map((d) => ({ ...d }));
    if (round && list.length > 1 && list[0].from <= ENDS && list[list.length - 1].to >= beats - ENDS) {
      // Down as it goes round: one step.
      const first = list.shift();
      list[list.length - 1].to = beats + first.to;
    }
    const held = list.map(({ from, to }) => {
      const at = pin && to >= beats - ENDS ? beats : pin && from <= ENDS ? 0 : from < since ? from : (from + to) / 2;
      const [f0, n0, a] = [F(at), N(at), Y(at)];
      const off = (b) => {
        const [f, n] = [F(b), N(b)];
        const [x, z] = swung([f[0] - f0[0], f[1] - f0[1]], a);
        // The foot would be turned as the body is, and a bit: counted from there it never jumps to the other way round.
        const t = a - Y(b);
        return [n0[0] + x - n[0], n0[1] + z - n[1], t + near(n0[2] + f[2] - f0[2] - n[2] - t)];
      };
      return { from: pin && at === 0 ? 0 : from, to: pin && at === beats ? beats : to, off };
    });
    if (round) {
      const by = (h, n) => ({ from: h.from + n * beats, to: h.to + n * beats, off: (b) => h.off(b - n * beats) });
      const own = held.slice();
      held.unshift(...own.map((h) => by(h, -1)));
      held.push(...own.map((h) => by(h, 1)));
    }
    const need = (b) => {
      const i = held.findIndex((h) => b <= h.to);
      const next = i < 0 ? null : held[i];
      const last = i < 0 ? held[held.length - 1] : held[i - 1];
      if (!next && !last) return [0, 0, 0];
      // From one to the next while the foot is up, over at least half a beat: a quick step shares it with what's either side.
      const between = (x, y) => {
        const mid = (x.to + y.from) / 2;
        const from = Math.max((x.from + x.to) / 2, Math.min(x.to, mid - QUICK));
        const to = Math.min((y.from + y.to) / 2, Math.max(y.from, mid + QUICK));
        const k = smooth((b - from) / Math.max(1e-6, to - from));
        const [p, r] = [x.off(Math.min(b, x.to)), y.off(Math.max(b, y.from))];
        return p.map((v, j) => v + (r[j] - v) * k);
      };
      let out;
      const after = next && b > (next.from + next.to) / 2 ? held[i + 1] : null; // over half way through being down
      if (after) out = between(next, after);
      else if (next && last) out = between(last, next);
      else if (next) out = next.off(Math.max(b, next.from)).map((v) => v * (pin && next.from ? smooth(b / next.from) : 1));
      else out = last.off(Math.min(b, last.to)).map((v) => v * (pin && last.to < beats ? smooth((beats - b) / (beats - last.to)) : 1));
      // A leg only reaches, and twists, so far; past that the foot gives way.
      const twist = Math.abs(out[2]);
      if (twist > TWIST) out[2] *= (TWIST + 0.25 * (1 - Math.exp(-(twist - TWIST) / 0.25))) / twist;
      const far = Math.hypot(out[0], out[1]);
      if (far > REACH) for (const j of [0, 1]) out[j] *= (REACH + 0.08 * (1 - Math.exp(-(far - REACH) / 0.08))) / far;
      return out;
    };
    // Kept ready, and without corners: what a leg is asked for never comes suddenly.
    const n = Math.max(2, Math.ceil(beats * 32));
    const raw = Array.from({ length: n + 1 }, (_, k) => need((k / n) * beats));
    const at = (k, j) => {
      if (k >= 0 && k <= n) return raw[k][j];
      if (round) return raw[k < 0 ? k + n : k - n][j];
      const end = raw[k < 0 ? 0 : n][j];
      return 2 * end - raw[k < 0 ? -k : 2 * n - k][j];
    };
    const wide = Math.min(6, n);
    const table = raw.map((_, k) => [0, 1, 2].map((j) => {
      let [sum, all] = [0, 0];
      for (let i = -wide; i <= wide; i++) {
        const w = 1 + Math.cos((i / (wide + 1)) * Math.PI);
        sum += w * at(k + i, j);
        all += w;
      }
      return sum / all;
    }));
    return (b) => {
      const x = Math.max(0, Math.min(n, (b / beats) * n));
      const i = Math.min(n - 1, Math.floor(x));
      return [0, 1, 2].map((j) => table[i][j] + (table[i + 1][j] - table[i][j]) * (x - i));
    };
  }

  function close(film, beats, { lead, back, way }) {
    const { heading } = DM.ClipMove;
    const [a, z] = [film(0), film(beats)];
    const step = [z.root[0] - a.root[0], z.root[2] - a.root[2]];
    // ---- Which way round
    const short = near(heading(a) - heading(z));
    let going = 0; // how far the dancer turns by themselves while it leans
    for (let n = Math.ceil(lead * 12), k = 1, was = heading(film(beats - lead)); k <= n; k++) {
      const h = heading(film(beats - lead + (k / n) * lead));
      going += near(h - was);
      was = h;
    }
    // What is seen is both together: one that ends in the middle of a turn only has to finish it.
    let lean = short;
    if (Math.abs(short) > 0.25) {
      const all = [-3, -2, -1, 0, 1, 2, 3].map((n) => short + n * 2 * Math.PI);
      const seen = (r) => going + r;
      const least = (list, cost) => list.reduce((x, y) => (cost(y) < cost(x) ? y : x));
      const cost = (r) => Math.abs(r) + (Math.abs(going) > 0.5 && seen(r) * going < 0 ? AGAINST : 0);
      if (way) lean = least(all.filter((r) => (way === 'right' ? seen(r) > 0 : seen(r) < 0)), (r) => Math.abs(seen(r)));
      else lean = least(all, cost);
    }
    const yaw = (b) => lean * back(b);

    // ---- The lean of every bone: what is between the end and the start, and between their speeds
    const turned = (p, r) => ({ ...p.rot, hips: q.mul(up(r), p.rot.hips || q.ident()) });
    const [endRot, endWas] = [turned(z, lean), turned(film(beats - H), lean)];
    const soon = Math.min(SOON, lead);
    const first = film(H);
    const bones = Object.keys(a.rot).map((name) => {
      const r = (rot) => rot[name] || q.ident();
      const far = q.mul(inv(r(endRot)), r(a.rot));
      const v0 = log(q.mul(inv(r(a.rot)), r(first.rot))).map((v) => v / H);
      const v1 = q.rotate(inv(far), log(q.mul(inv(r(endWas)), r(endRot))).map((v) => v / H));
      return { name, far: log(far), speed: v3.sub(v0, v1) };
    });
    const v0 = [0, 1, 2].map((k) => (first.root[k] - a.root[k]) / H);
    const v1 = [0, 1, 2].map((k) => (z.root[k] - film(beats - H).root[k]) / H);
    const rise = a.root[1] - z.root[1];
    function leant(b) {
      const p = film(b);
      const k = back(b);
      if (!k) return p;
      const u = Math.max(0, (b - (beats - soon)) / soon);
      const w = soon * (u * u * u - u * u); // it is nothing at both ends, and 1 steep at the last
      const rot = turned(p, yaw(b));
      for (const { name, far, speed } of bones) rot[name] = q.mul(rot[name] || q.ident(), exp([0, 1, 2].map((i) => far[i] * k + speed[i] * w)));
      const out = { ...p, root: [0, 1, 2].map((i) => p.root[i] + (v0[i] - v1[i]) * w + (i === 1 ? rise * k : 0)), rot };
      DM.PathShape.knees(out, smooth(k * 5) * smooth((1 - k) * 5)); // nothing where it is as it was filmed
      return out;
    }

    // ---- The feet: one that is down stays down where it is
    let fix = null;
    function feet() {
      const from = Math.max(0, beats - lead - 2);
      const n = Math.ceil((beats + 0.5 - from) * 16);
      const at = (i) => from + i / 16;
      const seen = Array.from({ length: n + 1 }, (_, i) => film(at(i)));
      const become = seen.map((p, i) => (at(i) <= beats ? leant(at(i)) : null));
      const on = DM.FootLock.contacts(DM.PathShape.skel(), seen.map((p, i) => ({ t: i / 32, pose: DM.Moves.grounded(p) })));
      fix = {};
      for (const side of ['L', 'R']) {
        const spot = (p) => DM.PathShape.footAt(p, side);
        const table = (list) => (b) => {
          const x = Math.max(0, Math.min(list.length - 1, (b - from) * 16));
          const i = Math.min(list.length - 2, Math.floor(x));
          const k = x - i;
          return [0, 1, 2].map((j) => list[i][j] + (j === 2 ? near(list[i + 1][2] - list[i][2]) : list[i + 1][j] - list[i][j]) * k);
        };
        const down = [];
        for (let i = 0; i < become.length && become[i]; i++) {
          if (!on[i][side]) continue;
          if (i && on[i - 1][side]) down[down.length - 1].to = at(i);
          else down.push({ from: at(i), to: at(i) });
        }
        fix[side] = plant({ down, film: table(seen.map(spot)), now: table(become.filter(Boolean).map(spot)), yaw, beats, pin: true, since: beats - lead });
      }
    }
    const real = (b) => {
      const p = leant(b);
      if (!back(b)) return p;
      if (!fix) feet();
      const out = { ...p, rot: { ...p.rot } };
      for (const side of ['L', 'R']) {
        // A foot that is down all the way from before the lean to the end has to get to its place: little by little.
        const k = smooth((b - (beats - lead)) / (lead * 0.5));
        const [x, zz, t] = fix[side](b).map((v) => v * k);
        if (Math.abs(x) + Math.abs(zz) + Math.abs(t) > 1e-4) DM.PathShape.reach(out, side, [x, zz], t);
      }
      return out;
    };
    return { real, step, turn: -lean, short, lean, seen: going + lean };
  }

  DM.GoRound = { close, plant };
})();
