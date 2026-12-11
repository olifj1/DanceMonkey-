// Checks BVH import on a real CMU clip (the start of 60_01, salsa):
// parses it, converts it to a take, and checks the avatar's limbs point the
// same way as the mocap skeleton's in every frame.
// Run: node tools/test_bvh.js [another.bvh]
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const ctx = { window: {}, console, Math, Number, Infinity, Float32Array, Array, Object, Set, Map, JSON, String, Date };
vm.createContext(ctx);
for (const f of ['engine/math.js', 'engine/rig.js', 'game/test-poses.js', 'game/retarget.js', 'game/db.js', 'game/takes.js', 'game/bvh.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}
const DM = ctx.window.DM;
const { v3, m4 } = DM.Math;
const skel = DM.Rig.createSkeleton();

const file = process.argv[2] || path.join(__dirname, 'fixtures', 'cmu_60_01_start.bvh');
let failures = 0;
let checks = 0;
const check = (ok, msg) => {
  checks++;
  if (!ok) {
    failures++;
    if (failures < 25) console.log('FAIL', msg);
  }
};
const angle = (a, b) => (Math.acos(Math.max(-1, Math.min(1, v3.dot(v3.norm(a), v3.norm(b))))) * 180) / Math.PI;

const t0 = Date.now();
const bvh = DM.BVH.parse(fs.readFileSync(file, 'utf8'));
check(bvh.frameCount > 0 && bvh.joints.length > 10, 'parsed');
const take = DM.BVH.toTake(bvh, skel, path.basename(file, '.bvh'));
const ms = Date.now() - t0;
console.log(`${path.basename(file)}: ${bvh.joints.length} joints, ${bvh.frameCount} frames at ${Math.round(1 / bvh.frameTime)} fps -> take of ${take.times.length} frames, ${take.duration.toFixed(1)} s, in ${ms} ms`);

check(take.times.length >= bvh.frameCount / Math.round(1 / bvh.frameTime / 30) - 1, 'about 30 frames a second');
check(take.poses.every(Number.isFinite), 'no broken numbers in poses');
check(take.landmarks.every(Number.isFinite), 'no broken numbers in body points');

// Limb directions: mocap skeleton vs our avatar, frame by frame.
const J = DM.BVH.findJoints(bvh);
const pairs = [
  ['upperArm.L', 'shoulderL', 'elbowL'], ['lowerArm.L', 'elbowL', 'wristL'],
  ['upperArm.R', 'shoulderR', 'elbowR'], ['lowerArm.R', 'elbowR', 'wristR'],
  ['upperLeg.L', 'hipL', 'kneeL'], ['lowerLeg.L', 'kneeL', 'ankleL'],
  ['upperLeg.R', 'hipR', 'kneeR'], ['lowerLeg.R', 'kneeR', 'ankleR'],
];
const step = Math.max(1, Math.round(1 / bvh.frameTime / 30));
let worst = 0;
let maxTravel = 0;
for (let k = 0; k < take.times.length; k++) {
  const W = DM.BVH.pose(bvh, k * step);
  const pose = DM.Takes.sample(take, take.times[k]);
  const mats = DM.Rig.worldMatrices(skel, pose);
  for (const [bone, a, b] of pairs) {
    const i = skel.index[bone];
    const bb = skel.bones[i];
    const ours = v3.sub(m4.point(mats[i], v3.sub(bb.tail, bb.head)), m4.point(mats[i], [0, 0, 0]));
    const theirs = v3.sub(W[J[b]].pos, W[J[a]].pos);
    const err = angle(ours, theirs);
    worst = Math.max(worst, err);
    check(err < 2, `frame ${k}: ${bone} off by ${err.toFixed(2)}°`);
  }
  // Feet stay on the floor.
  const low = Math.min(mats[skel.index['foot.L']][13], mats[skel.index['foot.R']][13]);
  check(low > -0.01 && low < 0.2, `frame ${k}: lowest ankle at ${low.toFixed(3)} m`);
  maxTravel = Math.max(maxTravel, Math.hypot(pose.root[0], pose.root[2]));
}
check(maxTravel < 3, `travel stays on the stage (${maxTravel.toFixed(2)} m)`);
console.log(`worst limb direction error ${worst.toFixed(2)}°, furthest from centre ${maxTravel.toFixed(2)} m`);

// Bad files give a clear message.
let msg = '';
try {
  DM.BVH.parse('not a bvh');
} catch (err) {
  msg = err.message;
}
check(/BVH/.test(msg), 'a non-BVH file gives a clear message');

console.log(failures ? `${failures} of ${checks} checks failed` : `All ${checks} BVH checks passed`);
process.exit(failures ? 1 : 0);
