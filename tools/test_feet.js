// Feet held where they stand (game/feet.js), on real mocap and on the real dancer: still while they're down, on the floor, no
// quicker than filmed; slides, spins and jumps left alone; clips, endings and moves that go round.
//   node tools/test_feet.js [file.bvh]
const fs = require('fs');
const path = require('path');
global.window = global;
global.DM = { Renderer: { MAX_BONES: 44 } };
const here = (f) => path.join(__dirname, '..', f);
for (const f of ['saved-data-migrations.js', 'engine/math.js', 'engine/rig.js', 'engine/glb.js', 'game/storage.js', 'game/fingers.js', 'game/hands.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js', 'game/db.js', 'game/takes.js', 'game/moves.js', 'game/clip-move.js', 'game/foot-lock.js', 'game/go-round.js', 'game/path-shape.js', 'game/feet.js', 'game/bvh.js', 'game/arm-room.js', 'game/character.js']) (0, eval)(fs.readFileSync(here(f), 'utf8'));
const { v3, q, m4 } = DM.Math;
let failures = 0;
const check = (ok, what) => {
  console.log(ok ? 'ok  ' : 'FAIL', what);
  if (!ok) failures++;
};
const file = process.argv[2] || path.join(__dirname, 'fixtures/cmu_60_01_start.bvh');
const skel = DM.Rig.createSkeleton();
const glb = fs.readFileSync(here(JSON.parse(fs.readFileSync(here('characters/library.json'))).characters[0].file.split('?')[0]));
const buffer = new ArrayBuffer(glb.length);
new Uint8Array(buffer).set(glb);
const dancer = new DM.Character({}, DM.GLB.parse(buffer));
const take = DM.BVH.toTake(DM.BVH.parse(fs.readFileSync(file, 'utf8')), skel, path.basename(file));
const USUAL = DM.Feet.USUAL;
const BALL = [0, -0.06, 0.1];
const on = (p, s, spot, real) => {
  const pose = real ? dancer.fit(p) : p;
  const body = real ? dancer.skel : skel;
  const mat = DM.Rig.worldMatrices(body, pose)[body.index[`foot.${s}`]];
  return m4.point(mat, spot === 'ball' ? v3.scale(BALL, real ? dancer.stride : 1) : [0, 0, 0]);
};
const at = (list, k) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * k))];
// How far each foot goes while it's down (cm).
function drift(pose, plants, real) {
  const out = [];
  for (const s of ['L', 'R']) for (const p of plants[s]) {
    const first = on(pose(p.from), s, p.on, real);
    let most = 0;
    for (let t = p.from; t <= p.to; t += 1 / 60) {
      const x = on(pose(t), s, p.on, real);
      most = Math.max(most, Math.hypot(x[0] - first[0], x[2] - first[2]) * 100);
    }
    out.push(most);
  }
  return out;
}
const turned = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((n, v, i) => n + v * b[i], 0)))) * (180 / Math.PI);
const LEGS = ['upperLeg', 'lowerLeg', 'foot'].flatMap((n) => [`${n}.L`, `${n}.R`]);
const quick = (pose, a, b) => {
  const out = [];
  for (let t = a; t < b; t += 1 / 60) {
    const [x, y] = [pose(t), pose(t + 1 / 60)];
    for (const n of LEGS) out.push(turned(x.rot[n], y.rot[n]));
  }
  return out;
};
{
  const held = { ...take, feet: USUAL };
  const was = (t) => DM.Takes.sample(take, t);
  const now = (t) => DM.Takes.sample(held, t);
  const { plants } = DM.Feet.plan(was, { seconds: take.duration, feet: USUAL });
  const share = ['L', 'R'].map((s) => plants[s].reduce((n, p) => n + p.to - p.from, 0) / take.duration);
  check(share.every((v) => v > 0.3 && v < 0.95), `each foot is down a good part of the time (${share.map((v) => Math.round(v * 100)).join(' and ')}%)`);
  const [a, b] = [drift(was, plants, true), drift(now, plants, true)];
  check(at(b, 0.5) < 0.5 && at(b, 1) < 1.5, `the dancer's feet stay put while they're down (usually ${at(b, 0.5).toFixed(1)} cm, at most ${at(b, 1).toFixed(1)}; ${at(a, 0.5).toFixed(1)} and ${at(a, 1).toFixed(1)} as filmed)`);
  const [x, y] = [quick(was, 0, take.duration - 0.1), quick(now, 0, take.duration - 0.1)];
  check(at(y, 0.99) < at(x, 0.99) * 1.3 && at(y, 1) < at(x, 1) * 1.6 + 2, `the legs are no quicker (${at(y, 0.99).toFixed(1)}° and at most ${at(y, 1).toFixed(1)}° a picture; ${at(x, 0.99).toFixed(1)}° and ${at(x, 1).toFixed(1)}° as filmed)`);
  const times = Array.from({ length: 60 }, (_, i) => (i / 60) * take.duration);
  check(times.every((t) => Object.keys(was(t).rot).every((n) => LEGS.includes(n) || was(t).rot[n].every((v, k) => v === now(t).rot[n][k]))), 'nothing but the legs is turned');
  check(times.every((t) => Math.abs(DM.Retarget.groundOffset(skel, was(t)) - DM.Retarget.groundOffset(skel, now(t))) < 0.01), 'as far off the floor as filmed');
  const half = drift((t) => DM.Takes.sample({ ...take, feet: { ...USUAL, hold: 0 } }, t), plants, false);
  check(half.every((v, i) => Math.abs(v - drift(was, plants, false)[i]) < 0.6), 'held not at all: as filmed');
  const count = (still) => Object.values(DM.Feet.plan(was, { seconds: take.duration, feet: { ...USUAL, still } }).plants).flat().reduce((n, p) => n + p.to - p.from, 0);
  check(count(0) < count(0.5) && count(0.5) <= count(1) * 1.1, `further along, more is held (${[0, 0.5, 1].map((v) => count(v).toFixed(1)).join(', ')} s)`);

  // Moves: an ending, and one that goes round.
  for (const repeats of [false, true]) {
    const beats = 8;
    const move = { ...DM.ClipMove.bake(take, { start: 0.5, bpm: 120, beats, repeats, blend: repeats ? 2 : undefined }, 'm'), feet: USUAL };
    const long = (b) => DM.ClipMove.pose(move, b);
    const q1 = quick((t) => long(t * 2), 0, repeats ? 8 : 3.9);
    const q0 = quick((t) => DM.ClipMove.pose({ ...move, feet: null }, t * 2), 0, repeats ? 8 : 3.9);
    check(at(q1, 1) < at(q0, 1) * 1.6 + 2, `a move that ${repeats ? 'goes round has no jump, also where it joins' : 'ends'} (at most ${at(q1, 1).toFixed(1)}°, ${at(q0, 1).toFixed(1)}° without)`);
    if (repeats) {
      const [a1, z1] = [long(beats - 1e-4), long(0)];
      check(LEGS.every((n) => turned(a1.rot[n], z1.rot[n]) < 1) && v3.len(v3.sub(a1.root, z1.root)) < 0.01, 'its end is its start');
    }
    // The same while it's being made (from the clip) as once it's kept.
    const filmed = DM.ClipMove.plan(take, { start: 0.5, bpm: 120, beats, repeats, blend: repeats ? 2 : undefined });
    const live = DM.Feet.move(filmed, { beats, seconds: 4, feet: USUAL, hold: !repeats, step: filmed.travel && filmed.travel.step, blend: repeats ? 2 : undefined });
    const off = Math.max(...Array.from({ length: 40 }, (_, i) => i * 0.19).map((b) => Math.max(...LEGS.map((n) => turned(live(b).rot[n], long(b).rot[n])))));
    check(off < 3, `looks the same while it's made (${off.toFixed(1)}° off)`);
  }
}
{
  // Made up: standing, all of it moved about.
  const stand = DM.TestPoses.stand();
  const grounded = (root, yaw = 0, lift = 0) => {
    const p = { root: [root[0], 0, root[1]], rot: { ...stand.rot } };
    for (const n of LEGS) p.rot[n] = p.rot[n] || q.ident();
    if (yaw) p.rot.hips = q.mul(q.axisAngle([0, 1, 0], yaw), p.rot.hips || q.ident());
    p.root[1] = DM.Retarget.groundOffset(skel, p) + lift;
    return p;
  };
  const far = (fn, seconds) => {
    const made = DM.Feet.plan(fn, { seconds, feet: USUAL });
    return { ...made, pose: (t) => made.apply(fn(t), t) };
  };
  const sway = (t) => grounded([0.025 * Math.sin(t * 2.1), 0.02 * Math.sin(t * 1.3)]);
  const a = far(sway, 6);
  check(at(drift(a.pose, a.plants, false), 1) < 0.3 && a.plants.L.length === 1, `swimming on the spot stops (${at(drift(a.pose, a.plants, false), 1).toFixed(2)} cm)`);
  const slide = (t) => grounded([0.5 * (t - 1), 0]);
  const b = far(slide, 2);
  check(!b.plants.L.length && !b.plants.R.length, 'a proper slide is left alone');
  const jump = (t) => grounded([0, 0], 0, Math.max(0, 0.25 * Math.sin((t - 1) * Math.PI)));
  const c = far(jump, 3);
  check(c.plants.L.every((p) => p.to < 1.15 || p.from > 1.85) && Math.abs(c.pose(1.5).root[1] - jump(1.5).root[1]) < 0.005, 'nothing is held in a jump, and it is as high');
  // Round on the ball of the left foot: that stays, the foot goes round.
  const spin = (t) => {
    const p = grounded([0, 0], t * 1.5);
    const [x, , z] = on(p, 'L', 'ball', false);
    p.root[0] -= x + 0.02 * Math.sin(t * 3);
    p.root[2] -= z;
    return p;
  };
  const d = far(spin, 2);
  const yaw = (t) => DM.PathShape.footAt(d.pose(t), 'L')[2];
  check(d.plants.L.some((p) => p.on === 'ball' && p.to - p.from > 1.5) && at(drift(d.pose, { L: d.plants.L, R: [] }, false), 1) < 0.5 && yaw(1.7) - yaw(0.3) > 1.8, 'a spin goes round on the ball of the foot, which stays');
}
console.log(failures ? `${failures} failed` : 'All good.');
process.exit(failures ? 1 : 0);
