// Hands worked out from the arms (game/hands.js), on real mocap: no wrist stuck up or down, the palm's turn kept, fingers
// pointing as the arm stretches, nothing else touched, no jumps; in clips and in moves made from them.
//   node tools/test_hands.js [file.bvh]
const fs = require('fs');
const path = require('path');
global.window = global;
for (const f of ['saved-data-migrations.js', 'engine/math.js', 'engine/rig.js', 'game/storage.js', 'game/fingers.js', 'game/hands.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js', 'game/db.js', 'game/takes.js', 'game/clip-move.js', 'game/foot-lock.js', 'game/go-round.js', 'game/bvh.js']) (0, eval)(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
const { v3, q } = DM.Math;
let failures = 0;
const check = (ok, what) => {
  console.log(ok ? 'ok  ' : 'FAIL', what);
  if (!ok) failures++;
};
const DEG = 180 / Math.PI;
const file = process.argv[2] || path.join(__dirname, 'fixtures/cmu_60_01_start.bvh');
const take = DM.BVH.toTake(DM.BVH.parse(fs.readFileSync(file, 'utf8')), DM.Rig.createSkeleton(), path.basename(file));
const X = { L: [1, 0, 0], R: [-1, 0, 0] };
const points = (p, s) => q.rotate(p.rot[`hand.${s}`], X[s]);
const bend = (p, s) => Math.acos(Math.min(1, v3.dot(points(p, s), X[s]))) * DEG;
const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((n, v, i) => n + v * b[i], 0)))) * DEG;
const all = (hands) => Array.from(take.times, (t) => DM.Takes.sample({ ...take, hands }, t));
const was = all(null);
const now = all(DM.Hands.USUAL);
const half = all({ ...DM.Hands.USUAL, wrist: 0.5 });
const most = (list) => Math.max(...list);
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
for (const s of ['L', 'R']) {
  check(most(now.map((p) => bend(p, s))) < 0.5, `${s}: in line with the forearm (${mean(was.map((p) => bend(p, s))).toFixed(0)}° off as filmed)`);
  check(Math.abs(mean(half.map((p, i) => bend(p, s) / Math.max(1, bend(was[i], s)))) - 0.5) < 0.02, `${s}: halfway is half the bend`);
  // The turn about the forearm, as it was: what is left once the bend is gone.
  const turn = (p) => q.mul((([x, y, z, w]) => [-x, -y, -z, w])(q.fromTo(X[s], points(p, s))), p.rot[`hand.${s}`]);
  check(most(now.map((p, i) => angle(turn(p), turn(was[i])))) < 1, `${s}: the palm is turned as it was`);
  const jump = (l) => most(l.slice(1).map((p, i) => angle(p.rot[`hand.${s}`], l[i].rot[`hand.${s}`])));
  check(jump(now) < jump(was) + 5, `${s}: no jumps from frame to frame (${jump(now).toFixed(0)}°, ${jump(was).toFixed(0)}° as filmed)`);
}
check(was.every((p, i) => Object.keys(p.rot).every((b) => /hand|\d/.test(b) || p.rot[b].every((v, k) => v === now[i].rot[b][k])) && p.root.every((v, k) => v === now[i].root[k])), 'nothing but the hands is touched');
{
  const arm = (by) => ({ root: [0, 0, 0], rot: { 'lowerArm.L': q.axisAngle([0, 1, 0], -by), 'hand.L': q.ident(), 'lowerArm.R': q.axisAngle([0, 1, 0], by), 'hand.R': q.ident() } });
  const curled = (p, s = 'L') => angle(p.rot[`middle1.${s}`], q.ident());
  const of = (by, h = DM.Hands.USUAL) => DM.Hands.fix(arm(by), h);
  const steps = [0, 0.5, 1, 1.5].map((b) => curled(of(b)));
  check(steps.every((v, i) => !i || v > steps[i - 1]) && steps[0] < 4 && steps[3] > 15, `fingers straighten as the arm does (${steps.map((v) => v.toFixed(0)).join('°, ')}°)`);
  check(Math.abs(curled(of(0.7)) - curled(of(0.7), 'R')) < 1e-3, 'both hands alike');
  check(Math.abs(curled(of(0, { wrist: 1, curl: 1, point: 0 })) - curled(of(1.5))) < 1e-3, 'not when pointing is off');
}
{
  const how = { start: 0.2, bpm: 120, beats: 4, repeats: false };
  const move = DM.ClipMove.bake(take, how, 'm');
  const [a, b] = [DM.ClipMove.pose(move, 1.3), DM.ClipMove.pose({ ...move, hands: DM.Hands.USUAL }, 1.3)];
  check(bend(b, 'L') < 1 && bend(a, 'L') > 1 && b.rot['index1.L'] && !a.rot['index1.L'], 'the same in a move, which keeps its hands as filmed underneath');
}
console.log(failures ? `${failures} failed` : 'All good.');
process.exit(failures ? 1 : 0);
