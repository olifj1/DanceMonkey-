// Paths that were changed: the points are where they were put, nothing else changes, feet that are down stay put, turning
// with the path, the rotation and speed tracks, and going round.   node tools/test_path_shape.js [a mocap file]
const fs = require('fs');
const path = require('path');
global.window = global;
window.DM = {};
DM.DB = { tx: () => Promise.resolve([]), req: (x) => x };
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
for (const f of ['saved-data-migrations.js', 'engine/math.js', 'engine/rig.js', 'game/storage.js', 'game/fingers.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js', 'game/moves.js', 'game/routines.js', 'game/takes.js', 'game/foot-lock.js', 'game/clip-move.js', 'game/go-round.js', 'game/path-shape.js', 'game/bvh.js']) (0, eval)(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
const S = DM.PathShape;
const C = DM.ClipMove;
const { q } = DM.Math;
let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${name}${more !== '' ? ` (${more})` : ''}`);
};
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, v, i) => s + v * b[i], 0))));
const cm = (v) => `${(v * 100).toFixed(1)} cm`;

const file = process.argv[2] || path.join(__dirname, 'fixtures/cmu_60_01_start.bvh');
const take = { ...DM.BVH.toTake(DM.BVH.parse(fs.readFileSync(file, 'utf8')), DM.Rig.createSkeleton(), path.basename(file, '.bvh')), id: 'clip' };
const m = C.bake(take, { start: 1, bpm: 120, beats: 8, repeats: true, centre: true }, 'a');
const move = { pose: (b) => C.pose(m, b), beats: 8, hold: false, step: m.step, turn: m.turn };
const plain = S.loop(move, S.fresh(8));
const real = (b) => ({ ...C.pose(m, b), root: C.pose(m, b).root.map((v, i) => v + (i === 0 ? m.step[0] : i === 2 ? m.step[1] : 0) * C.back(8, b)) });

check('nothing changed: exactly as it was', [0, 1.3, 4, 7.6].every((b) => { const [a, z] = [plain.pose(b), C.pose(m, b)]; return a.root.every((v, i) => Math.abs(v - z.root[i]) < 1e-6) && Object.keys(z.rot).every((k) => angle(a.rot[k], z.rot[k]) < 1e-3); }) && gap(plain.step, m.step) < 1e-3);

// How far the feet slide while they are down.
const slide = (pose, under, turnToo) => {
  let most = 0;
  let all = 0;
  let n = 0;
  for (const side of ['L', 'R']) for (const d of under.feet()[side].down) {
    const from = Math.max(0.5, d.from);
    const to = Math.min(7.5, d.to);
    if (to - from < 0.2) continue;
    const spots = [];
    for (let b = from; b <= to; b += 0.05) spots.push(((a) => [a[0], a[2]])(S.ankle(pose(b), side)));
    const far = Math.max(...spots.map((p) => gap(p, spots[0])));
    most = Math.max(most, far);
    all += far;
    n++;
  }
  return { most, mean: all / Math.max(1, n), n };
};
const bend = (d, more) => ({ points: S.fresh(8).points.map((p, i) => ({ b: p.b, d: d[i] })), ...more });
const was = slide(real, plain.base);
const off = [[0, 0], [0.15, 0], [0.3, 0.1], [0.35, 0.2], [0.4, 0.3]];
const free = S.loop(move, bend(off, { feet: false }));
const kept = S.loop(move, bend(off));
const a = slide(free.real, plain.base);
const z = slide(kept.real, plain.base);
check('there are steps to look at', was.n >= 4, `${was.n}`);
check('a path ending half a metre away: planted feet slide little more than they were filmed doing', z.mean < was.mean + 0.055 && a.mean > z.mean * 2.5, `filmed ${cm(was.mean)}, free ${cm(a.mean)}, planted ${cm(z.mean)}`);
check('the points are where they were put', bend(off).points.every((p) => gap(kept.line(p.b), [0, 1].map((k) => plain.line(p.b)[k] + p.d[k])) < 1e-6));
check('it travels as far as its path says', gap(kept.step, [m.step[0] + 0.4, m.step[1] + 0.3]) < 1e-3);
let jump = 0;
let usual = 0;
for (let b = 0; b < 8; b += 0.05) for (const k of ['upperLeg.L', 'lowerLeg.L', 'foot.L', 'upperLeg.R', 'lowerLeg.R', 'foot.R', 'hips']) {
  jump = Math.max(jump, angle(kept.pose(b).rot[k], kept.pose(b + 0.0499).rot[k]));
  usual = Math.max(usual, angle(C.pose(m, b).rot[k], C.pose(m, b + 0.0499).rot[k]));
}
check('no legs that jump', jump < usual * 1.6 + 0.1, `${jump.toFixed(2)}, filmed ${usual.toFixed(2)}`);
check('its end meets its start', ['hips', 'upperLeg.L', 'lowerLeg.R', 'foot.L'].every((k) => angle(kept.pose(7.9999).rot[k], kept.pose(0).rot[k]) < 0.02));
check('arms, back and head are left alone', ['upperArm.L', 'chest', 'head'].every((k) => angle(kept.pose(3).rot[k], C.pose(m, 3).rot[k]) < 1e-3));

// Turned a quarter: a straight walk forwards bent to go sideways.
const walk = { pose: (b) => ({ root: [0, 0.68, b * 0.2], rot: {}, air: 0, absolute: true }), beats: 8, hold: true };
const side = S.loop(walk, { points: S.fresh(8).points.map((p) => ({ b: p.b, d: [p.b * 0.2, -p.b * 0.2] })), along: true });
check('turning with the path', Math.abs(C.heading(side.pose(4)) - Math.PI / 2) < 0.05 && Math.abs(side.turn) < 0.05, C.heading(side.pose(4)).toFixed(2));
const round = S.loop(move, bend(off, { along: true }));
check('and going round it faces the same way again', Math.abs(C.heading(round.pose(7.9999)) - C.heading(round.pose(0))) < 0.02);
check('not in a spin where it hardly goes anywhere', Math.max(...Array.from({ length: 80 }, (_, i) => Math.abs(round.yaw(i / 10)))) < 3, Math.max(...Array.from({ length: 80 }, (_, i) => Math.abs(round.yaw(i / 10)))).toFixed(2));

const turned = S.loop(walk, { turns: [{ b: 0, v: 0 }, { b: 4, v: 1 }, { b: 8, v: 0 }] });
check('the rotation track', Math.abs(C.heading(turned.pose(4)) - 1) < 0.01 && Math.abs(C.heading(turned.pose(2)) - 0.5) < 0.01 && gap(turned.line(5), [0, 1]) < 0.01);
const fast = S.loop(walk, { speeds: [{ b: 0, v: 0 }, { b: 3, v: 1 }, { b: 6, v: 0 }, { b: 8, v: 0 }] });
const pace = (b) => gap(fast.line(b + 0.1), fast.line(b - 0.1)) / 0.2;
check('the speed track: faster there, slower elsewhere, and at the end in time', pace(3) > pace(7) * 2.5 && pace(7) < 0.2 && gap(fast.line(8), [0, 1.6]) < 1e-6 && gap(fast.line(0), [0, 0]) < 1e-6, `${pace(3).toFixed(2)}, ${pace(7).toFixed(2)}`);
const pulled = S.fresh(8).points;
pulled[4].d = [0.4, 0];
S.follow(pulled);
check('dots nobody moved go along evenly', Math.abs(pulled[1].d[0] - 0.1) < 1e-9 && Math.abs(pulled[2].d[0] - 0.2) < 1e-9 && Math.abs(S.lean(pulled, 2)[0] - 0.05) < 1e-6);
const rushed = S.loop(move, { points: S.fresh(8).points, speeds: [{ b: 0, v: 0 }, { b: 3, v: 0.5 }, { b: 8, v: 0 }] });
const spun = S.loop(move, { points: S.fresh(8).points, turns: [{ b: 0, v: 0 }, { b: 4, v: 0.8 }, { b: 8, v: 0 }] });
const [sr, st] = [slide(rushed.real, plain.base), slide(spun.real, plain.base)];
check('feet stay down at another speed, and turned', sr.mean < was.mean + 0.03 && st.mean < was.mean + 0.05, `${cm(sr.mean)}, ${cm(st.mean)}`);
check('which way it faces', Math.abs(turned.facing(4) - 1) < 0.01);
const ring = { points: S.fresh(8).points };
S.join(ring.points, plain.base);
for (const blend of [undefined, 3]) {
  const mm = C.bake(take, { start: 1, bpm: 120, beats: 8, repeats: true, centre: true, blend }, 'a');
  const r = S.loop({ pose: (b) => C.pose(mm, b), beats: 8, hold: false, step: mm.step, turn: mm.turn, blend: mm.blend }, ring);
  const into = [0, 1].map((k) => (r.line(8)[k] - r.line(7.9)[k]) / 0.1);
  const out = [0, 1].map((k) => (r.line(0.1)[k] - r.line(0)[k]) / 0.1);
  const [a, z] = [r.real(7.9999), r.real(0)];
  check(`its end joined to its start (blend ${blend || 'as usual'})`, gap(r.line(0), r.line(8)) < 1e-3 && Math.hypot(...r.step) < 1e-3 && Math.hypot(a.root[0] - z.root[0], a.root[2] - z.root[2]) < 0.02 && gap(into, out) < 0.12, gap(into, out).toFixed(3));
}
check('a handle bends it', Math.abs(S.curve([{ b: 0, d: [0, 0], s: [1, 0] }, { b: 4, d: [0, 0] }], 1)[0]) > 0.3 && !S.changed(S.fresh(8)) && S.changed(bend(off)));
const t0 = process.hrtime.bigint();
S.loop(move, bend(off));
const t1 = process.hrtime.bigint();
for (let i = 0; i < 200; i++) kept.pose(i / 26);
console.log(`   made in ${(Number(t1 - t0) / 1e6).toFixed(1)} ms, a pose in ${(Number(process.hrtime.bigint() - t1) / 2e8).toFixed(3)} ms`);
console.log(bad ? `${bad} failed` : 'All good.');
process.exit(bad ? 1 : 0);
