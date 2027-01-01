// Checks processing a video afterwards against live tracking, without a
// camera: a dance is turned into the readings a tracker would give, with
// jitter, a lost wrist now and then and the odd missing frame. Both the live
// path (smoothing that can only look back) and the after-filming path (gap
// filling, smoothing both ways) turn it back into a dance; the after-filming
// one must be closer to the real dance. Run: node tools/test_video_process.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = { window: {}, console, Math, Number, Infinity, Float32Array, Array, Object, Set, Map, JSON, String, Date };
vm.createContext(ctx);
for (const f of ['engine/math.js', 'engine/rig.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js', 'game/travel.js', 'game/picture-fit.js', 'game/footing.js', 'game/path-shape.js', 'game/db.js', 'game/takes.js', 'game/video-process.js', 'game/foot-lock.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}
const DM = ctx.window.DM;
const { v3, m4 } = DM.Math;
const skel = DM.Rig.createSkeleton();
const LM = DM.Retarget.LM;

// A repeatable random number source, and bell-shaped noise.
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const noise = (s) => s * Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());

// Body points for a pose, in our axes (absolute).
function bodyPoints(pose) {
  const mats = DM.Rig.worldMatrices(skel, pose);
  const at = (bone, local) => m4.point(mats[skel.index[bone]], local);
  const head = (bone) => at(bone, [0, 0, 0]);
  const tail = (bone) => {
    const b = skel.bones[skel.index[bone]];
    return at(bone, v3.sub(b.tail, b.head));
  };
  const pts = new Array(33).fill(null).map(() => [0, 0, 0]);
  const dy = 0.15 * Math.tan(0.3);
  pts[LM.nose] = at('head', [0, 0.13 - dy, 0.15]);
  pts[LM.earL] = at('head', [0.15, 0.13, 0]);
  pts[LM.earR] = at('head', [-0.15, 0.13, 0]);
  for (const s of ['L', 'R']) {
    pts[LM['shoulder' + s]] = head('upperArm.' + s);
    pts[LM['elbow' + s]] = head('lowerArm.' + s);
    pts[LM['wrist' + s]] = head('hand.' + s);
    pts[LM['index' + s]] = tail('hand.' + s);
    pts[LM['pinky' + s]] = tail('hand.' + s);
    pts[LM['hip' + s]] = head('upperLeg.' + s);
    pts[LM['knee' + s]] = head('lowerLeg.' + s);
    pts[LM['ankle' + s]] = head('foot.' + s);
    pts[LM['heel' + s]] = at('foot.' + s, [0, -0.04, -0.05]);
    pts[LM['toe' + s]] = tail('foot.' + s);
  }
  return pts;
}

// What a tracker would report for one frame, with jitter and losses.
const ASPECT = 4 / 3;
const F = 0.5 / Math.tan((55 * Math.PI) / 360);
function trackerFrame(pose, t, i) {
  if (i % 61 === 30) return { t, world: null, image: null }; // a missed frame
  const pts = bodyPoints(pose);
  const mid = v3.scale(v3.add(pts[LM.hipL], pts[LM.hipR]), 0.5);
  const lostWrist = i % 60 >= 10 && i % 60 < 18; // the left wrist goes missing for a moment
  const world = [];
  const image = [];
  pts.forEach((p, k) => {
    const lost = lostWrist && (k === LM.wristL || k === LM.indexL || k === LM.pinkyL);
    const r = v3.sub(p, mid);
    world.push({ x: r[0] + noise(0.015), y: -(r[1] + noise(0.015)), z: -(r[2] + noise(0.025)), visibility: lost ? 0.1 : 0.95 });
    const depth = 2.5 - p[2];
    image.push({ x: 0.5 + (F * p[0]) / depth / ASPECT + noise(0.002), y: 0.5 - (F * (p[1] - 0.8)) / depth + noise(0.002), z: 0, visibility: lost ? 0.1 : 0.95 });
  });
  return { t, world, image };
}

// The real dance, and its readings.
const SECONDS = 8;
const BPM = 110;
const truth = [];
const frames = [];
for (let i = 0; i < SECONDS * 30; i++) {
  const t = i / 30;
  const pose = DM.TestPoses.testDance((t * BPM) / 60);
  truth.push(pose);
  frames.push(trackerFrame(pose, t, i));
}

// How far apart two poses' limbs point, on average (degrees).
const LIMBS = ['upperArm.L', 'lowerArm.L', 'upperArm.R', 'lowerArm.R', 'upperLeg.L', 'lowerLeg.L', 'upperLeg.R', 'lowerLeg.R'];
function limbError(a, b) {
  const ma = DM.Rig.worldMatrices(skel, a);
  const mb = DM.Rig.worldMatrices(skel, b);
  let sum = 0;
  for (const name of LIMBS) {
    const i = skel.index[name];
    const bone = skel.bones[i];
    const d = v3.sub(bone.tail, bone.head);
    const da = v3.sub(m4.point(ma[i], d), m4.point(ma[i], [0, 0, 0]));
    const db = v3.sub(m4.point(mb[i], d), m4.point(mb[i], [0, 0, 0]));
    sum += (Math.acos(Math.max(-1, Math.min(1, v3.dot(v3.norm(da), v3.norm(db))))) * 180) / Math.PI;
  }
  return sum / LIMBS.length;
}

// Live: smoothing that can only look back, one frame at a time.
const smoother = new DM.Retarget.Smoother('medium');
const live = new DM.Retarget.Retargeter(skel, DM.TestPoses.stand());
let liveSum = 0;
let liveN = 0;
let liveLast = null;
frames.forEach((f, i) => {
  if (f.world) {
    const pose = live.pose(smoother.apply(DM.Retarget.convert(f.world), f.t));
    if (pose) liveLast = pose;
  }
  if (liveLast && i > 15) {
    liveSum += limbError(liveLast, truth[i]);
    liveN++;
  }
});

// After filming.
const t0 = Date.now();
const take = DM.VideoProcess.toTake(frames, skel, 'Test', { aspect: ASPECT });
const ms = Date.now() - t0;
let offSum = 0;
let offN = 0;
frames.forEach((f, i) => {
  if (i <= 15) return;
  offSum += limbError(DM.Takes.sample(take, f.t), truth[i]);
  offN++;
});

const liveErr = liveSum / liveN;
const offErr = offSum / offN;
console.log(`${frames.length} frames: live ${liveErr.toFixed(2)}° average limb error, after filming ${offErr.toFixed(2)}° (processing took ${ms} ms)`);

let failures = 0;
let checks = 0;
const check = (ok, msg) => {
  checks++;
  if (!ok) {
    failures++;
    console.log('FAIL', msg);
  }
};
check(offErr < liveErr * 0.8, `after filming should be clearly closer to the real dance than live (${offErr.toFixed(2)}° vs ${liveErr.toFixed(2)}°)`);
check(offErr < 6, `after-filming error should be small (${offErr.toFixed(2)}°)`);
check(take.source === 'video' && take.model === 'heavy', 'the take says it came from a video');
check(take.landmarks.length === take.times.length * 33 * 4, 'raw readings are kept for every frame');

// The lost wrist is filled in, not dropped to a resting arm.
const lostT = frames[14].t; // inside the first lost-wrist stretch
const armErr = (() => {
  const a = DM.Takes.sample(take, lostT);
  const ma = DM.Rig.worldMatrices(skel, a);
  const mb = DM.Rig.worldMatrices(skel, truth[14]);
  const i = skel.index['lowerArm.L'];
  const bone = skel.bones[i];
  const d = v3.sub(bone.tail, bone.head);
  const da = v3.sub(m4.point(ma[i], d), m4.point(ma[i], [0, 0, 0]));
  const db = v3.sub(m4.point(mb[i], d), m4.point(mb[i], [0, 0, 0]));
  return (Math.acos(Math.max(-1, Math.min(1, v3.dot(v3.norm(da), v3.norm(db))))) * 180) / Math.PI;
})();
check(armErr < 12, `a briefly lost forearm is filled in (${armErr.toFixed(1)}° off)`);

// A video with nobody in it gives a clear message.
let msg = '';
try {
  DM.VideoProcess.toTake(frames.map((f) => ({ t: f.t, world: null, image: null })), skel, 'Empty');
} catch (err) {
  msg = err.message;
}
check(/Nobody/.test(msg), 'an empty video gives a clear message');

console.log(failures ? `${failures} of ${checks} checks failed` : `All ${checks} video processing checks passed`);
process.exit(failures ? 1 : 0);
