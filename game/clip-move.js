// A move made from part of a clip (a take): which part, how fast it was danced, and its end led into its start.
// Only sums, no page: editors/move-maker.js is the screen, game/my-moves.js keeps the moves.
//
//   how: { start (seconds into the clip where beat 1 is), bpm (the tempo it was danced at), beats (its length),
//          repeats (true: it goes round; false: an ending that holds its last pose),
//          blend (beats: how long its end leans into its start; none given: one, or a quarter of a short move),
//          way ('left' | 'right': which way round it turns to face the start again; none: what fits best),
//          centre (it starts in the middle of the stage, facing the front; the rest of it moves as it was filmed from there) }
//   DM.ClipMove.plan(take, how)        → fn(b): the pose b beats in, straight from the clip (to try it while choosing)
//   DM.ClipMove.bake(take, how, name)  → the move as it is kept, holding its own copy of the movement:
//        { name, beats, hold, source, bones, frames, root (Int16, metres × ROOT), rot (Int16, turns × TURN) }
//   DM.ClipMove.pose(move, b)          → the pose of a kept move
//   DM.ClipMove.activity(take)         → { perSecond, data (0 to 1) }: how much the body moves, along the clip
//   DM.ClipMove.guess(activity)        → a tempo the movement seems to repeat at: only a place to start from
//        its `travel`: { step: [x, z], turn } how far once through it really goes, and turns (null for an ending). The
//        dancing itself comes back to its start in its last beat; `back(beats, b, blend)` is how much of the way (0 to 1), so
//        adding that much of `step` gives the travel as it was filmed (game/routines.js does, for moves that carry on).
//   DM.ClipMove.find(move, take) → `how` it was made, if it was made from this clip, or null
//   DM.ClipMove.source(take, how) → where a move came from, to keep with it;  again(source, take) → `how` again
//   DM.ClipMove.asTake(move, bpm) → a kept move as a clip, to change it when its own clip is gone
//   DM.ClipMove.redo(take, { speed, asFilmed }) → the clip itself at another speed than it came at, or put back where it went
(function () {
  const DM = (window.DM = window.DM || {});
  const { q } = DM.Math;
  const FPS = 30;
  const ROOT = 4000;
  const TURN = 32767;

  // How far round the body faces (0: the front): between its hips and its chest, which dancing turns apart.
  function heading(pose) {
    let turn = q.ident();
    const f = [0, 0, 0];
    for (const bone of ['hips', 'spine', 'chest']) {
      turn = q.mul(turn, pose.rot[bone] || q.ident());
      if (bone !== 'spine') q.rotate(turn, [0, 0, 1]).forEach((v, i) => (f[i] += v / 2));
    }
    return Math.hypot(f[0], f[2]) < 0.2 ? 0 : Math.atan2(f[0], f[2]);
  }

  function redo(take, { speed = take.speed || 1, asFilmed = false }) {
    const out = Object.assign({}, take, { speed });
    const k = (take.speed || 1) / speed;
    if (k !== 1) {
      out.times = take.times.map((t) => t * k);
      out.duration = take.duration * k;
    }
    // Clips kept nearer the middle by 0.54.0, which only slid the feet: `path` is where they went.
    if (asFilmed && take.path) {
      out.poses = take.poses.slice();
      const s = 3 + take.bones.length * 4;
      for (let i = 0; i < out.times.length; i++) {
        out.poses[i * s] = take.path[i * 2];
        out.poses[i * s + 2] = take.path[i * 2 + 1];
      }
      delete out.path;
      out.roam = 1;
    }
    return out;
  }

  const leadOf = (beats, blend) => (blend ? Math.min(blend, beats / 2) : Math.min(1, beats / 4));
  const back = (beats, b, blend) => {
    const lead = leadOf(beats, blend);
    const k = Math.max(0, (b - (beats - lead)) / lead);
    return k * k * (3 - 2 * k);
  };
  const wrap = (t, long) => ((t % long) + long) % long;

  function plan(take, { start, bpm, beats, repeats = true, centre = false, blend, way }) {
    const spb = 60 / bpm;
    const at = (b) => {
      const t = start + b * spb;
      if (!take.round) return DM.Takes.sample(take, t);
      const p = DM.Takes.sample(take, wrap(t, take.duration));
      const n = Math.floor(t / take.duration);
      return { root: [p.root[0] + n * take.step[0], p.root[1], p.root[2] + n * take.step[1]], rot: p.rot };
    };
    const first = at(0);
    const turn = q.axisAngle([0, 1, 0], centre ? -heading(first) : 0);
    // The whole of it is moved and turned as one, so the feet do what they did.
    const placed = (b) => {
      const p = at(b);
      if (!centre) return p;
      const root = q.rotate(turn, [p.root[0] - first.root[0], p.root[1], p.root[2] - first.root[2]]);
      return { root, rot: Object.assign({}, p.rot, { hips: q.mul(turn, p.rot.hips || q.ident()) }) };
    };
    if (repeats && !take.round) {
      // Its last beats lean towards its start (game/go-round.js).
      const round = DM.GoRound.close(placed, beats, { lead: leadOf(beats, blend), back: (b) => back(beats, b, blend), way });
      const { step } = round;
      const fn = (b) => {
        const x = ((b % beats) + beats) % beats;
        const p = round.real(x);
        const k = back(beats, x, blend);
        return k ? { ...p, root: [p.root[0] - step[0] * k, p.root[1], p.root[2] - step[1] * k] } : p;
      };
      fn.travel = { step, turn: round.turn };
      fn.round = { short: round.short, lean: round.lean, seen: round.seen };
      return fn;
    }
    // An ending; or a kept move, which goes round already.
    const lead = leadOf(beats, blend);
    const fn = (b) => {
      if (!repeats) return placed(Math.max(0, Math.min(beats, b)));
      const x = ((b % beats) + beats) % beats;
      const p = placed(x);
      if (x <= beats - lead) return p;
      return DM.Rig.blendPoses(p, placed(x - beats), back(beats, x, blend));
    };
    const [a, z] = [placed(0), placed(beats)];
    fn.travel = repeats ? { step: [z.root[0] - a.root[0], z.root[2] - a.root[2]], turn: take.turn } : null;
    return fn;
  }

  const whole = (v) => Math.max(-32767, Math.min(32767, Math.round(v)));
  // Where a move came from, kept with it so it can be opened again as it was left (editors/move-maker.js), and that read
  // back for the clip as it is now: at another speed since then, the move is still the same part, danced as fast.
  const HOW = ['bpm', 'beats', 'repeats', 'centre', 'lock', 'songBeat', 'blend', 'way'];
  const source = (take, how) => ({ clip: take.id, speed: take.speed || 1, start: how.start, grid: how.grid ?? null, song: how.song ? how.song.id : null, ...Object.fromEntries(HOW.map((k) => [k, how[k]])) });
  function again(from, take) {
    const k = (from.speed || 1) / (take.speed || 1);
    return { ...Object.fromEntries(HOW.map((n) => [n, from[n]])), start: from.start * k, bpm: from.bpm / k, grid: from.grid === null ? null : from.grid * k };
  }

  function bake(take, how, name) {
    const fn = plan(take, how);
    const { beats, bpm, repeats = true } = how;
    const steps = Math.max(beats * 4, Math.round(((beats * 60) / bpm) * FPS));
    const frames = repeats ? steps : steps + 1; // going round, the last leads to the first
    const bones = take.bones.slice();
    const root = new Int16Array(frames * 3);
    const rot = new Int16Array(frames * bones.length * 4);
    for (let i = 0; i < frames; i++) {
      const p = fn((i / steps) * beats);
      for (let k = 0; k < 3; k++) root[i * 3 + k] = whole(p.root[k] * ROOT);
      bones.forEach((bone, j) => {
        const r = p.rot[bone] || [0, 0, 0, 1];
        for (let k = 0; k < 4; k++) rot[(i * bones.length + j) * 4 + k] = whole(r[k] * TURN);
      });
    }
    const near = (v) => Math.round(v * 1e4) / 1e4;
    const travel = fn.travel ? { step: fn.travel.step.map(near), turn: near(fn.travel.turn), ...(how.blend ? { blend: how.blend } : {}) } : {};
    return { name, beats, hold: !repeats, source: take.source || 'live', bones, frames, root, rot, ...travel };
  }

  function frame(m, i) {
    const n = m.bones.length;
    const rot = {};
    for (let j = 0; j < n; j++) {
      const k = (i * n + j) * 4;
      rot[m.bones[j]] = q.normalise([m.rot[k], m.rot[k + 1], m.rot[k + 2], m.rot[k + 3]]);
    }
    return { root: [m.root[i * 3] / ROOT, m.root[i * 3 + 1] / ROOT, m.root[i * 3 + 2] / ROOT], rot };
  }
  function asKept(m, b) {
    const steps = m.hold ? m.frames - 1 : m.frames;
    let x = (b / m.beats) * steps;
    if (m.hold) x = Math.max(0, Math.min(steps, x));
    else x = ((x % steps) + steps) % steps;
    const i = Math.min(m.frames - 1, Math.floor(x));
    const next = m.hold ? Math.min(m.frames - 1, i + 1) : (i + 1) % m.frames;
    return DM.Rig.blendPoses(frame(m, i), frame(m, next), x - i);
  }
  // Its feet held and its hands worked out from the arms, if it has those (game/feet.js, game/hands.js).
  const steady = new WeakMap();
  function pose(m, b) {
    let p;
    if (m.feet) {
      if (!steady.has(m)) steady.set(m, DM.Feet.move((x) => asKept(m, x), { beats: m.beats, seconds: (m.hold ? m.frames - 1 : m.frames) / FPS, feet: m.feet, hold: m.hold, step: m.step, blend: m.blend }));
      p = steady.get(m)(b);
    } else p = asKept(m, b);
    return m.hands ? DM.Hands.fix(p, m.hands) : p;
  }

  // A kept move as a clip, `bpm` beats a minute, so one whose own clip is gone can still be changed. `round`: it goes on
  // past its end from its start, so it can begin anywhere in it.
  function asTake(m, bpm) {
    const steps = m.hold ? m.frames - 1 : m.frames;
    const s = 3 + m.bones.length * 4;
    const poses = new Float32Array((steps + 1) * s);
    const duration = (m.beats * 60) / bpm;
    const step = m.step || [0, 0];
    for (let i = 0; i <= steps; i++) {
      const p = frame(m, i % m.frames);
      const k = m.hold ? 0 : back(m.beats, (i / steps) * m.beats, m.blend);
      poses.set([p.root[0] + step[0] * k, p.root[1], p.root[2] + step[1] * k], i * s);
      m.bones.forEach((bone, j) => poses.set(p.rot[bone], i * s + 3 + j * 4));
    }
    return { id: null, name: m.name, source: m.source, bones: m.bones, times: Array.from({ length: steps + 1 }, (_, i) => (i / steps) * duration), poses, duration, round: !m.hold, step, turn: m.turn || 0 };
  }

  // Which part of which clip was this? By the arms, legs and back, which are kept as they were filmed.
  const LIMBS = ['spine', 'chest', 'upperArm.L', 'upperArm.R', 'lowerArm.L', 'lowerArm.R', 'upperLeg.L', 'upperLeg.R', 'lowerLeg.L', 'lowerLeg.R'];
  function find(m, take) {
    if (m.hold || take.times.length < 5) return null;
    const off = (a, b) => LIMBS.reduce((sum, k) => sum + 1 - Math.abs((a[k] || [0, 0, 0, 1]).reduce((d, v, i) => d + v * (b[k] || [0, 0, 0, 1])[i], 0)), 0);
    const at = (t) => DM.Takes.sample(take, t).rot;
    const seen = Array.from(take.times, (t) => at(t));
    // The places in the clip a frame could be from, the best first (a step danced again and again has several).
    const where = (i) => {
      const want = frame(m, i).rot;
      const d = seen.map((r) => off(want, r));
      const low = d.map((v, k) => [v, take.times[k]]).filter(([v], k) => v < 0.02 && v <= (d[k - 1] ?? 9) && v <= (d[k + 1] ?? 9));
      // Not all from one moment, where the dancer holds still.
      const out = [];
      for (const [, t] of low.sort((x, y) => x[0] - y[0])) if (out.length < 40 && out.every((o) => Math.abs(o - t) > 0.06)) out.push(t);
      return out;
    };
    // How well all of it fits, up to where its end turns into its start: the mean of what is off. Roughly first (`pose`: the nearest frame).
    const FEW = 16;
    const some = Array.from({ length: FEW }, (_, k) => Math.round((k / FEW) * 0.74 * m.frames)).map((i) => [i / m.frames, frame(m, i).rot]);
    const fit = (start, long, pose) => {
      if (start < -0.05 || start + long > take.duration + 0.1) return Infinity;
      return some.reduce((sum, [f, rot]) => sum + off(rot, pose(start + f * long)), 0) / FEW;
    };
    const last = seen.length - 1;
    const rough = (t) => seen[Math.max(0, Math.min(last, Math.round((t / take.duration) * last)))];
    const mid = Math.floor(m.frames / 2);
    const halves = where(mid);
    const tries = [];
    for (const t0 of where(0)) for (const t1 of halves) {
      const long = ((t1 - t0) * m.frames) / mid;
      const bpm = (m.beats * 60) / long;
      if (bpm > 15 && bpm < 960) tries.push([fit(t0, long, rough), t0, long]);
    }
    let best = [Infinity, 0, 0];
    for (const one of tries.sort((x, y) => x[0] - y[0]).slice(0, 4)) {
      if (one[0] > 0.3) break;
      let b = [fit(one[1], one[2], at), one[1], one[2]];
      for (let by = 0.06; by > 0.0005; by *= 0.8) for (const [x, y] of [[by, 0], [-by, 0], [0, by], [0, -by], [by, -by], [-by, by]]) {
        const d = fit(b[1] + x, b[2] + y, at);
        if (d < b[0]) b = [d, b[1] + x, b[2] + y];
      }
      if (b[0] < best[0]) best = b;
      if (best[0] < 1e-4) break;
    }
    const [miss, start, long] = best;
    if (miss > 0.004) return null;
    const bpm = (m.beats * 60) / long;
    const a = frame(m, 0);
    const centre = Math.abs(heading(a) - heading(DM.Takes.sample(take, start))) > 0.02 || Math.hypot(a.root[0], a.root[2]) < 0.005;
    return { start: Math.max(0, start), bpm, beats: m.beats, repeats: true, centre, lock: false, grid: null, songBeat: 32, song: null };
  }

  // How fast the limbs turn and the body travels, 30 times a second, lightly smoothed.
  function activity(take) {
    const n = Math.max(1, Math.ceil(take.duration * FPS));
    const speed = new Float32Array(n);
    let before = DM.Takes.sample(take, 0);
    for (let i = 1; i < n; i++) {
      const p = DM.Takes.sample(take, i / FPS);
      let s = Math.hypot(...[0, 1, 2].map((k) => p.root[k] - before.root[k])) * 3;
      for (const bone of Object.keys(p.rot)) {
        if (/\d/.test(bone)) continue; // fingers
        const a = p.rot[bone];
        const c = before.rot[bone];
        s += 2 * Math.acos(Math.min(1, Math.abs(a[0] * c[0] + a[1] * c[1] + a[2] * c[2] + a[3] * c[3])));
      }
      speed[i] = s;
      before = p;
    }
    const data = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      let c = 0;
      for (let k = Math.max(0, i - 1); k <= Math.min(n - 1, i + 1); k++) {
        s += speed[k];
        c++;
      }
      data[i] = s / c;
    }
    const top = Float32Array.from(data).sort()[Math.floor((n - 1) * 0.98)] || 1;
    for (let i = 0; i < n; i++) data[i] = Math.min(1, data[i] / top);
    return { perSecond: FPS, data };
  }

  function guess({ perSecond, data }) {
    const n = data.length;
    let mean = 0;
    for (const v of data) mean += v / n;
    const o = data.map((v) => v - mean);
    let best = 120;
    let score = 0;
    for (let bpm = 70; bpm <= 170; bpm += 0.5) {
      const lag = (60 / bpm) * perSecond;
      const l = Math.floor(lag);
      const f = lag - l;
      let s = 0;
      let c = 0;
      for (let i = 0; i + l + 1 < n; i++, c++) s += o[i] * (o[i + l] * (1 - f) + o[i + l + 1] * f);
      if (c < perSecond) continue; // too short to tell
      s = (s / c) * Math.exp(-0.5 * (Math.log2(bpm / 115) / 0.6) ** 2);
      if (s > score) [score, best] = [s, bpm];
    }
    return best;
  }

  DM.ClipMove = { leadOf, ROOT, TURN, plan, bake, pose, activity, guess, heading, redo, source, again, asTake, wrap, back, find };
})();
