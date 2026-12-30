// A move made from part of a clip (a take): which part, how fast it was danced, and its end led into its start.
// Only sums, no page: editors/move-maker.js is the screen, game/my-moves.js keeps the moves.
//
//   how: { start (seconds into the clip where beat 1 is), bpm (the tempo it was danced at), beats (its length),
//          repeats (true: it goes round; false: an ending that holds its last pose),
//          centre (it starts in the middle of the stage, facing the front; the rest of it moves as it was filmed from there) }
//   DM.ClipMove.plan(take, how)        → fn(b): the pose b beats in, straight from the clip (to try it while choosing)
//   DM.ClipMove.bake(take, how, name)  → the move as it is kept, holding its own copy of the movement:
//        { name, beats, hold, source, bones, frames, root (Int16, metres × ROOT), rot (Int16, turns × TURN) }
//   DM.ClipMove.pose(move, b)          → the pose of a kept move
//   DM.ClipMove.activity(take)         → { perSecond, data (0 to 1) }: how much the body moves, along the clip
//   DM.ClipMove.guess(activity)        → a tempo the movement seems to repeat at: only a place to start from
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

  const wrap = (t, long) => ((t % long) + long) % long;

  function plan(take, { start, bpm, beats, repeats = true, centre = false }) {
    const spb = 60 / bpm;
    const at = (b) => DM.Takes.sample(take, take.round ? wrap(start + b * spb, take.duration) : start + b * spb);
    const first = at(0);
    const turn = q.axisAngle([0, 1, 0], centre ? -heading(first) : 0);
    // The whole of it is moved and turned as one, so the feet do what they did.
    const placed = (b) => {
      const p = at(b);
      if (!centre) return p;
      const root = q.rotate(turn, [p.root[0] - first.root[0], p.root[1], p.root[2] - first.root[2]]);
      return { root, rot: Object.assign({}, p.rot, { hips: q.mul(turn, p.rot.hips || q.ident()) }) };
    };
    // Its last beat turns into what the clip did just before the start, so going round is as smooth as the clip was.
    const lead = Math.min(1, beats / 4);
    return (b) => {
      if (!repeats) return placed(Math.max(0, Math.min(beats, b)));
      const x = ((b % beats) + beats) % beats;
      const p = placed(x);
      if (x <= beats - lead) return p;
      const k = (x - (beats - lead)) / lead;
      return DM.Rig.blendPoses(p, placed(x - beats), k * k * (3 - 2 * k));
    };
  }

  const whole = (v) => Math.max(-32767, Math.min(32767, Math.round(v)));
  // Where a move came from, kept with it so it can be opened again as it was left (editors/move-maker.js), and that read
  // back for the clip as it is now: at another speed since then, the move is still the same part, danced as fast.
  const HOW = ['bpm', 'beats', 'repeats', 'centre', 'lock', 'songBeat'];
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
    return { name, beats, hold: !repeats, source: take.source || 'live', bones, frames, root, rot };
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
  function pose(m, b) {
    const steps = m.hold ? m.frames - 1 : m.frames;
    let x = (b / m.beats) * steps;
    if (m.hold) x = Math.max(0, Math.min(steps, x));
    else x = ((x % steps) + steps) % steps;
    const i = Math.min(m.frames - 1, Math.floor(x));
    const next = m.hold ? Math.min(m.frames - 1, i + 1) : (i + 1) % m.frames;
    return DM.Rig.blendPoses(frame(m, i), frame(m, next), x - i);
  }

  // A kept move as a clip, `bpm` beats a minute, so one whose own clip is gone can still be changed. `round`: it goes on
  // past its end from its start, so it can begin anywhere in it.
  function asTake(m, bpm) {
    const steps = m.hold ? m.frames - 1 : m.frames;
    const s = 3 + m.bones.length * 4;
    const poses = new Float32Array((steps + 1) * s);
    const duration = (m.beats * 60) / bpm;
    for (let i = 0; i <= steps; i++) {
      const p = frame(m, i % m.frames);
      poses.set(p.root, i * s);
      m.bones.forEach((bone, j) => poses.set(p.rot[bone], i * s + 3 + j * 4));
    }
    return { id: null, name: m.name, source: m.source, bones: m.bones, times: Array.from({ length: steps + 1 }, (_, i) => (i / steps) * duration), poses, duration, round: !m.hold };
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

  DM.ClipMove = { ROOT, TURN, plan, bake, pose, activity, guess, heading, redo, source, again, asTake, wrap };
})();
