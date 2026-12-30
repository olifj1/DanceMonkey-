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
for (const f of ['engine/math.js', 'engine/rig.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js', 'game/db.js', 'game/takes.js', 'game/fingers.js', 'game/bvh.js']) {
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
const each = DM.BVH.frameTime(bvh, path.basename(file, '.bvh'));
console.log(`${path.basename(file)}: ${bvh.joints.length} joints, ${bvh.frameCount} frames at ${Math.round(1 / bvh.frameTime)} fps -> take of ${take.times.length} frames, ${take.duration.toFixed(1)} s, in ${ms} ms`);

check(take.times.length >= bvh.frameCount / Math.round(1 / each / 30) - 1, 'about 30 frames a second');
// Subjects 60 and 61 say 120 frames a second but were captured at 60; other names and rates are left alone.
check(['60_01', '61_04', '61_04 2', 'cmu_60_01_start'].every((n) => DM.BVH.frameTime({ frameTime: 1 / 120 }, n) === 1 / 60), 'the real speed of files that say the wrong one');
check(['62_01', '160_01', '61_041', 'dance', ''].every((n) => DM.BVH.frameTime({ frameTime: 1 / 120 }, n) === 1 / 120) && DM.BVH.frameTime({ frameTime: 1 / 60 }, '61_04') === 1 / 60, 'other files as they say');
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
const step = Math.max(1, Math.round(1 / each / 30));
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

// A palm that turns in the file turns on ours: this file's, and a made-up one with whole fingers (Mixamo's names).
{
  const { q } = DM.Math;
  const rolls = (t) => {
    let lo = 9;
    let hi = -9;
    for (let f = 0; f < t.times.length; f++) {
      const r = DM.Takes.sample(t, t.times[f]).rot['hand.L'];
      const a = 2 * Math.atan2(r[0] * Math.sign(r[3] || 1), Math.abs(r[3]));
      lo = Math.min(lo, a);
      hi = Math.max(hi, a);
    }
    return hi - lo;
  };
  if (!process.argv[2]) check(rolls(take) > 0.6, `palms turn (${rolls(take).toFixed(2)} rad)`);
  const joint = (name, at, inside, end) => `JOINT ${name}\n{\nOFFSET ${at.join(' ')}\nCHANNELS 3 Zrotation Xrotation Yrotation\n${inside || `End Site\n{\nOFFSET ${end.join(' ')}\n}\n`}}\n`;
  const order = [];
  const j = (name, at, kids = [], end = [0, 10, 0]) => {
    const here = order.push(name) - 1;
    const text = kids.map((k) => j(...k)).join('');
    void here;
    return joint(name, at, text, end);
  };
  const side = (S, s) => [
    [`${S}Arm`, [15 * s, 0, 0], [[`${S}ForeArm`, [28 * s, 0, 0], [[`${S}Hand`, [26 * s, 0, 0], [
      ...['Index', 'Middle', 'Ring', 'Pinky'].map((f, k) => [`${S}Hand${f}1`, [9 * s, 0, 3 - 2 * k], [[`${S}Hand${f}2`, [3 * s, 0, 0], [[`${S}Hand${f}3`, [2 * s, 0, 0], [], [2 * s, 0, 0]]]]]]),
      [`${S}HandThumb1`, [2 * s, 0, 3], [[`${S}HandThumb2`, [3 * s, 0, 2], [[`${S}HandThumb3`, [2 * s, 0, 1], [], [2 * s, 0, 1]]]]]],
    ]]]]]],
  ];
  const leg = (S, s) => [`${S}UpLeg`, [9 * s, -5, 0], [[`${S}Leg`, [0, -42, 0], [[`${S}Foot`, [0, -40, 0], [], [0, -6, 14]]]]]];
  const kids = [['Spine', [0, 20, 0], [['Head', [0, 40, 0], [], [0, 18, 0]], ...side('Left', 1).map((x) => [x[0], [x[1][0], 28, 0], x[2]]), ...side('Right', -1).map((x) => [x[0], [x[1][0], 28, 0], x[2]])]], leg('Left', 1), leg('Right', -1)];
  const tree = kids.map((k) => j(...k)).join('');
  // Frames: a straight hand, a curled index finger, the palm turned a quarter round.
  const frames = [{}, { LeftHandIndex1: [-60, 0, 0], LeftHandIndex2: [-50, 0, 0], LeftHandIndex3: [-20, 0, 0], RightHandIndex1: [60, 0, 0] }, { LeftHand: [0, 90, 0] }];
  const rows = frames.map((f) => ['0 95 0 0 0 0', ...order.map((n) => (f[n] || [0, 0, 0]).join(' '))].join(' '));
  const text = `HIERARCHY\nROOT Hips\n{\nOFFSET 0 0 0\nCHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation\n${tree}}\nMOTION\nFrames: 3\nFrame Time: 0.0333333\n${rows.join('\n')}\n`;
  const t = DM.BVH.toTake(DM.BVH.parse(text), skel, 'fingers');
  const at = (f) => DM.Takes.sample(t, t.times[f]).rot;
  const bent = (r) => (2 * Math.acos(Math.min(1, Math.abs(r[3]))) * 180) / Math.PI;
  check(bent(at(0)['index1.L']) < 1 && bent(at(0)['pinky2.R']) < 1, 'a straight hand stays straight');
  check(Math.abs(bent(at(1)['index1.L']) - 60) < 2 && Math.abs(bent(at(1)['index2.L']) - 70) < 2 && bent(at(1)['middle1.L']) < 1, `a curled finger curls (${bent(at(1)['index1.L']).toFixed(0)}°, ${bent(at(1)['index2.L']).toFixed(0)}°), the others don't`);
  check(q.rotate(at(1)['index1.L'], [1, 0, 0])[1] < -0.8 && q.rotate(at(1)['index1.R'], [-1, 0, 0])[1] < -0.8, 'towards the palm, on both hands');
  check(Math.abs(bent(at(2)['hand.L']) - 90) < 2, `a quarter turn of the palm is one (${bent(at(2)['hand.L']).toFixed(0)}°)`);
}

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
