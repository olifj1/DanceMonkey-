// A move made from part of a clip (a take): which part, how fast it was danced, and its end led into its start.
// Only sums, no page: editors/move-maker.js is the screen, game/my-moves.js keeps the moves.
//
//   how: { start (seconds into the clip where beat 1 is), bpm (the tempo it was danced at), beats (its length),
//          repeats (true: it goes round; false: an ending that holds its last pose), front (start facing the front) }
//   DM.ClipMove.plan(take, how)        → fn(b): the pose b beats in, straight from the clip (to try it while choosing)
//   DM.ClipMove.bake(take, how, name)  → the move as it is kept, holding its own copy of the movement:
//        { name, beats, hold, source, bones, frames, root (Int16, metres × ROOT), rot (Int16, turns × TURN) }
//   DM.ClipMove.pose(move, b)          → the pose of a kept move
//   DM.ClipMove.activity(take)         → { perSecond, data (0 to 1) }: how much the body moves, along the clip
//   DM.ClipMove.guess(activity)        → a tempo the movement seems to repeat at: only a place to start from
(function () {
  const DM = (window.DM = window.DM || {});
  const { q } = DM.Math;
  const FPS = 30;
  const ROOT = 4000;
  const TURN = 32767;

  // How far round the body faces (0: the front), from its hips.
  function heading(pose) {
    const f = q.rotate(pose.rot.hips || q.ident(), [0, 0, 1]);
    return Math.hypot(f[0], f[2]) < 0.2 ? 0 : Math.atan2(f[0], f[2]);
  }

  function plan(take, { start, bpm, beats, repeats = true, front = false }) {
    const spb = 60 / bpm;
    const at = (b) => DM.Takes.sample(take, start + b * spb);
    const first = at(0);
    const last = at(beats);
    // Going round, it has to end where it began: what it wandered is taken out evenly along the way.
    const drift = repeats ? [last.root[0] - first.root[0], last.root[2] - first.root[2]] : [0, 0];
    const back = (p, b) => [p.root[0] - (drift[0] * b) / beats, p.root[1], p.root[2] - (drift[1] * b) / beats];
    // In the middle of the stage. An ending starts there; one that goes round has its middle there.
    const mid = [first.root[0], first.root[2]];
    if (repeats) {
      mid[0] = mid[1] = 0;
      const n = 16;
      for (let i = 0; i < n; i++) {
        const r = back(at((i * beats) / n), (i * beats) / n);
        mid[0] += r[0] / n;
        mid[1] += r[2] / n;
      }
    }
    const turn = front ? q.axisAngle([0, 1, 0], -heading(first)) : null;
    const placed = (b) => {
      const p = at(b);
      const r = back(p, b);
      let root = [r[0] - mid[0], r[1], r[2] - mid[1]];
      if (!turn) return { root, rot: p.rot };
      root = q.rotate(turn, root);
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

  DM.ClipMove = { ROOT, TURN, plan, bake, pose, activity, guess, heading };
})();
