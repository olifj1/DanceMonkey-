// Checks the camera retargeting without a camera: poses the rig, makes the
// landmarks MediaPipe would report for that pose, turns them back into a pose
// and compares the bones. Run: node tools/test_retarget.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const ctx = { window: {}, console, Math, Number, Infinity, Float32Array, Array, Object, Set, Map, JSON };
vm.createContext(ctx);
for (const f of ['engine/math.js', 'engine/rig.js', 'game/test-poses.js', 'game/retarget.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}
const DM = ctx.window.DM;
const { v3, q, m4 } = DM.Math;
const skel = DM.Rig.createSkeleton();
const LM = DM.Retarget.LM;

// Where each landmark sits for a given pose (our axes), as MediaPipe world landmarks.
function fakeLandmarks(pose) {
  const mats = DM.Rig.worldMatrices(skel, pose);
  const at = (bone, local) => m4.point(mats[skel.index[bone]], local);
  const head = (bone) => at(bone, [0, 0, 0]);
  const tailOf = (bone) => {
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
    const hb = skel.bones[skel.index['hand.' + s]];
    pts[LM['index' + s]] = at('hand.' + s, v3.add(v3.sub(hb.tail, hb.head), [0, 0, 0.02]));
    pts[LM['pinky' + s]] = at('hand.' + s, v3.add(v3.sub(hb.tail, hb.head), [0, 0, -0.02]));
    pts[LM['hip' + s]] = head('upperLeg.' + s);
    pts[LM['knee' + s]] = head('lowerLeg.' + s);
    pts[LM['ankle' + s]] = head('foot.' + s);
    pts[LM['heel' + s]] = at('foot.' + s, [0, -0.04, -0.05]);
    pts[LM['toe' + s]] = tailOf('foot.' + s);
  }
  const midHip = v3.scale(v3.add(pts[LM.hipL], pts[LM.hipR]), 0.5);
  // Back to MediaPipe's axes: x right, y down, z away from the camera.
  return pts.map((p) => {
    const r = v3.sub(p, midHip);
    return { x: r[0], y: -r[1], z: -r[2], visibility: 1 };
  });
}

const angle = (a, b) => (Math.acos(Math.max(-1, Math.min(1, v3.dot(v3.norm(a), v3.norm(b))))) * 180) / Math.PI;
const retarget = new DM.Retarget.Retargeter(skel, DM.TestPoses.stand());
let failures = 0;
let checks = 0;
function check(ok, msg) {
  checks++;
  if (!ok) {
    failures++;
    console.log('FAIL', msg);
  }
}

const cases = [['stand', DM.TestPoses.stand()], ['T-pose', DM.TestPoses.tpose()]];
for (const beat of [0.3, 0.9, 1.5, 2.25, 3.1]) cases.push([`test dance beat ${beat}`, DM.TestPoses.testDance(beat)]);

for (const [name, pose] of cases) {
  const out = retarget.pose(DM.Retarget.convert(fakeLandmarks(pose)));
  check(!!out, `${name}: no pose`);
  if (!out) continue;
  const a = DM.Rig.worldMatrices(skel, pose);
  const b = DM.Rig.worldMatrices(skel, out);
  // Every limb bone points the same way (within 1.5 degrees).
  for (const bone of skel.bones) {
    if (!/Arm|hand|Leg|foot/.test(bone.name)) continue;
    const d = v3.sub(bone.tail, bone.head);
    const i = skel.index[bone.name];
    const da = v3.sub(m4.point(a[i], d), m4.point(a[i], [0, 0, 0]));
    const db = v3.sub(m4.point(b[i], d), m4.point(b[i], [0, 0, 0]));
    const err = angle(da, db);
    check(err < 1.5, `${name}: ${bone.name} off by ${err.toFixed(2)}°`);
  }
  // The body faces the same way (hips forward axis within 6 degrees), head within 6.
  for (const bone of ['hips', 'chest', 'head']) {
    const i = skel.index[bone];
    const fa = v3.sub(m4.point(a[i], [0, 0, 1]), m4.point(a[i], [0, 0, 0]));
    const fb = v3.sub(m4.point(b[i], [0, 0, 1]), m4.point(b[i], [0, 0, 0]));
    const err = angle(fa, fb);
    check(err < 6, `${name}: ${bone} facing off by ${err.toFixed(2)}°`);
  }
  // Feet on the floor.
  check(Math.abs(out.root[1] - pose.root[1]) < 0.02, `${name}: height ${out.root[1].toFixed(3)} vs ${pose.root[1].toFixed(3)}`);
}

// Turning round: the avatar turns too.
const turned = DM.TestPoses.stand();
turned.rot.hips = q.axisAngle([0, 1, 0], 1.2);
const tOut = retarget.pose(DM.Retarget.convert(fakeLandmarks(turned)));
const yawErr = angle(q.rotate(tOut.rot.hips, [0, 0, 1]), q.rotate(turned.rot.hips, [0, 0, 1]));
check(yawErr < 3, `turned: hips off by ${yawErr.toFixed(2)}°`);

// Nobody in view gives no pose; unseen legs stay straight.
const hidden = fakeLandmarks(DM.TestPoses.stand()).map((l) => Object.assign({}, l, { visibility: 0 }));
check(retarget.pose(DM.Retarget.convert(hidden)) === null, 'nobody in view should give no pose');
const legsOff = fakeLandmarks(DM.TestPoses.testDance(0.5)).map((l, i) => (i >= 25 ? Object.assign({}, l, { visibility: 0.1 }) : l));
const lo = retarget.pose(DM.Retarget.convert(legsOff));
check(lo && angle(q.rotate(lo.rot['lowerLeg.L'], [0, -1, 0]), [0, -1, 0]) < 0.01, 'unseen lower legs stay straight');

// Smoothing settles on a still point and follows a move.
const sm = new DM.Retarget.Smoother('medium');
let last;
for (let k = 0; k < 60; k++) last = sm.apply([{ p: [k < 30 ? 0 : 1, 0, 0], v: 1 }], k / 30);
check(Math.abs(last[0].p[0] - 1) < 0.05, `smoother should reach a new position, got ${last[0].p[0].toFixed(3)}`);

console.log(failures ? `${failures} of ${checks} checks failed` : `All ${checks} retarget checks passed`);
process.exit(failures ? 1 : 0);
