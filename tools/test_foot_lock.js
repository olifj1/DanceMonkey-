// Planted feet (game/foot-lock.js): a dancer standing and stepping, with the kind of shuffle that tracking and
// travel guesses add to the whole body. The shuffle on planted feet must mostly go; real travel (a walk, a slide)
// must stay.   node tools/test_foot_lock.js [-v]
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = { console, Math, Number, Infinity, Float32Array, Array, Object, Set, Map, JSON, String, Date };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['engine/math.js', 'engine/rig.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js', 'game/moves.js', 'game/foot-lock.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}
const DM = ctx.DM;
const skel = DM.Rig.createSkeleton();
const { m4 } = DM.Math;
let checks = 0;
let failures = 0;
const verbose = process.argv.includes('-v');
const check = (ok, what) => {
  checks++;
  if (!ok) failures++;
  if (!ok || verbose) console.log(ok ? 'ok  ' : 'FAIL', what);
};
let seed = 9;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const noise = (s) => s * Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
const clone = (p) => ({ root: p.root.slice(), rot: Object.assign({}, p.rot) });
const footAt = (pose, s) => m4.point(DM.Rig.worldMatrices(skel, pose)[skel.index['foot.' + s]], [0, 0, 0]);

// How much planted feet move about while both are down (sum of horizontal steps).
function skate(frames, from, to) {
  let d = 0;
  for (let i = from + 1; i < to; i++) {
    for (const s of ['L', 'R']) {
      const a = footAt(frames[i - 1].pose, s);
      const b = footAt(frames[i].pose, s);
      d += Math.hypot(b[0] - a[0], b[2] - a[2]);
    }
  }
  return d;
}

// 1. Standing still, with a 2 cm jitter (a camera's travel guess) and a slow wander: the feet should stay put.
{
  const stand = DM.Moves.pose(DM.Moves.get('test.sway'), 0);
  const frames = [];
  let wx = 0;
  let wz = 0;
  for (let k = 0; k < 120; k++) {
    wx += noise(0.004);
    wz += noise(0.004);
    const p = clone(stand);
    p.root[0] += wx + noise(0.01);
    p.root[2] += wz + noise(0.01);
    frames.push({ t: k / 30, pose: p });
  }
  const before = skate(frames, 0, 120);
  const on = DM.FootLock.contacts(skel, frames);
  const planted = on.filter((c) => c.L && c.R).length;
  DM.FootLock.apply(skel, frames);
  const after = skate(frames, 0, 120);
  check(planted > 100, `standing: both feet found planted (${planted} of 120 frames)`);
  check(after < before * 0.4, `standing: the shuffle on the feet drops from ${(before * 100).toFixed(0)} cm to ${(after * 100).toFixed(0)} cm`);
}
// 2. A slide across the floor at 0.6 m/s (no steps): kept.
{
  const stand = DM.Moves.pose(DM.Moves.get('test.sway'), 0);
  const frames = [];
  for (let k = 0; k < 90; k++) {
    const p = clone(stand);
    p.root[0] += (0.6 * k) / 30;
    frames.push({ t: k / 30, pose: p });
  }
  DM.FootLock.apply(skel, frames);
  const moved = frames[89].pose.root[0] - frames[0].pose.root[0];
  check(Math.abs(moved - 0.6 * 89 / 30) < 0.05, `a slide is kept (${moved.toFixed(2)} m of ${(0.6 * 89 / 30).toFixed(2)} m)`);
}
// 3. A slow walk (0.15 m/s on planted feet — like a travel guess creeping): the total travel survives within 15 cm.
{
  const stand = DM.Moves.pose(DM.Moves.get('test.sway'), 0);
  const frames = [];
  for (let k = 0; k < 150; k++) {
    const p = clone(stand);
    p.root[2] += (0.15 * k) / 30;
    frames.push({ t: k / 30, pose: p });
  }
  DM.FootLock.apply(skel, frames);
  const moved = frames[149].pose.root[2] - frames[0].pose.root[2];
  check(Math.abs(moved - 0.15 * 149 / 30) < 0.15, `slow travel isn't lost for good (${moved.toFixed(2)} m of ${(0.15 * 149 / 30).toFixed(2)} m)`);
}
// 4. A jump: feet in the air aren't planted.
{
  const stand = DM.Moves.pose(DM.Moves.get('test.sway'), 0);
  const frames = [];
  for (let k = 0; k < 30; k++) {
    const p = clone(stand);
    p.root[1] += k > 10 && k < 20 ? 0.2 : 0;
    frames.push({ t: k / 30, pose: p });
  }
  const on = DM.FootLock.contacts(skel, frames);
  check(on.slice(12, 18).every((c) => !c.L && !c.R), 'feet in the air are not planted');
}
console.log(failures ? `${failures} of ${checks} foot lock checks failed` : `All ${checks} foot lock checks passed`);
process.exit(failures ? 1 : 0);
