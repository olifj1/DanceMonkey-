// Checks the camera retargeting without a camera: poses the rig, makes the
// landmarks MediaPipe would report for that pose, turns them back into a pose
// and compares the bones. Run: node tools/test_retarget.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const ctx = { window: {}, console, Math, Number, Infinity, Float32Array, Array, Object, Set, Map, JSON };
vm.createContext(ctx);
for (const f of ['engine/math.js', 'engine/rig.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js']) {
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
  for (const s of [1, -1]) {
    // Eyes and mouth.
    [0.032, 0.064, 0.092].forEach((x, k) => (pts[(s > 0 ? 1 : 4) + k] = at('head', [x * s, 0.19, 0.12])));
    pts[s > 0 ? 9 : 10] = at('head', [0.048 * s, 0.03, 0.12]);
  }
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
const lo = new DM.Retarget.Retargeter(skel, DM.TestPoses.stand()).pose(DM.Retarget.convert(legsOff)); // never seen
check(lo && angle(q.rotate(lo.rot['lowerLeg.L'], [0, -1, 0]), [0, -1, 0]) < 0.01, 'unseen lower legs stay straight');

// Twist: an upper arm turned about its own length (shown by the bent elbow), and a turned hand (shown by the
// knuckles), come back turned — not just pointing the right way.
const sideErr = (pose, out, bone, side) => {
  const i = skel.index[bone];
  const a = DM.Rig.worldMatrices(skel, pose);
  const b = DM.Rig.worldMatrices(skel, out);
  return angle(v3.sub(m4.point(a[i], side), m4.point(a[i], [0, 0, 0])), v3.sub(m4.point(b[i], side), m4.point(b[i], [0, 0, 0])));
};
for (const turn of [0.6, -0.9, 1.4]) {
  const tw = DM.TestPoses.tpose();
  tw.rot['upperArm.L'] = q.axisAngle([1, 0, 0], turn);
  tw.rot['lowerArm.L'] = q.axisAngle([0, 1, 0], -1.4); // elbow bent
  tw.rot['hand.L'] = q.axisAngle([1, 0, 0], turn * 0.7);
  const out = new DM.Retarget.Retargeter(skel, DM.TestPoses.stand()).pose(DM.Retarget.convert(fakeLandmarks(tw)));
  const e1 = sideErr(tw, out, 'upperArm.L', [0, 0, 1]);
  const e2 = sideErr(tw, out, 'hand.L', [0, 0, 1]);
  check(e1 < 6, `twisted upper arm (${turn} rad) comes back turned: ${e1.toFixed(1)}° off`);
  check(e2 < 6, `twisted hand comes back turned: ${e2.toFixed(1)}° off`);
}
{
  // A thigh turned out with the knee bent.
  const kn = DM.TestPoses.stand();
  kn.rot['upperLeg.R'] = q.mul(q.axisAngle([0, 1, 0], -0.7), q.axisAngle([1, 0, 0], -0.8));
  kn.rot['lowerLeg.R'] = q.axisAngle([1, 0, 0], 1.3);
  const out = new DM.Retarget.Retargeter(skel, DM.TestPoses.stand()).pose(DM.Retarget.convert(fakeLandmarks(kn)));
  const e = sideErr(kn, out, 'upperLeg.R', [1, 0, 0]);
  check(e < 6, `turned-out thigh with a bent knee comes back turned: ${e.toFixed(1)}° off`);
}
// A limb the tracker loses keeps its pose for a moment, then eases back to standing (no snapping).
{
  const r = new DM.Retarget.Retargeter(skel, DM.TestPoses.stand());
  const bent = DM.TestPoses.testDance(0.9);
  const seenPts = fakeLandmarks(bent);
  r.pose(DM.Retarget.convert(seenPts));
  const lostPts = seenPts.map((l, i) => ([13, 15, 17, 19, 21].includes(i) ? Object.assign({}, l, { visibility: 0.1 }) : l));
  const dirOf = (pose, bone) => {
    const m = DM.Rig.worldMatrices(skel, pose)[skel.index[bone]];
    const b = skel.bones[skel.index[bone]];
    return v3.sub(m4.point(m, v3.sub(b.tail, b.head)), m4.point(m, [0, 0, 0]));
  };
  let out;
  for (let k = 0; k < 10; k++) out = r.pose(DM.Retarget.convert(lostPts));
  check(angle(dirOf(out, 'lowerArm.L'), dirOf(bent, 'lowerArm.L')) < 2, 'a lost forearm holds its last pose for a moment');
  for (let k = 0; k < 60; k++) out = r.pose(DM.Retarget.convert(lostPts));
  const restLocal = DM.TestPoses.stand().rot['upperArm.L'] || [0, 0, 0, 1];
  const d = q.mul([-out.rot['upperArm.L'][0], -out.rot['upperArm.L'][1], -out.rot['upperArm.L'][2], out.rot['upperArm.L'][3]], restLocal);
  check(Math.abs(d[3]) > 0.999, 'after a couple of seconds it has eased back to standing');
}

// The head: with the wobbly depths a camera gives, a lean in all of them, and faces lost.
{
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  const headTurn = (out) => DM.Rig.worldMatrices(skel, out)[skel.index.head];
  const facing = (m) => v3.sub(m4.point(m, [0, 0, 1]), m4.point(m, [0, 0, 0]));
  const camera = (level = null) => new DM.Retarget.Retargeter(skel, DM.TestPoses.stand(), { head: { camera: true, level } });
  const nod = (t) => {
    const p = DM.TestPoses.stand();
    p.rot.head = q.euler(0.25 * Math.sin(t * 2), 0.5 * Math.sin(t * 1.3), 0);
    return p;
  };
  // Every face point guessed too near by an amount that grows down the face: the head seems to look up 25 degrees.
  const leaning = (pose, noise) => {
    const pts = fakeLandmarks(pose);
    const y0 = (pts[7].y + pts[8].y) / 2;
    const z0 = (pts[7].z + pts[8].z) / 2;
    return pts.map((l, i) => {
      if (i > 10) return l;
      const [dy, dz] = [l.y - y0, l.z - z0];
      const [c, s] = [Math.cos(0.44), Math.sin(0.44)];
      return { ...l, y: y0 + dy * c + dz * s + rnd() * noise * 0.3, z: z0 + dz * c - dy * s + rnd() * noise };
    });
  };
  const list = Array.from({ length: 300 }, (_, i) => DM.Retarget.convert(leaning(nod(i / 30), 0.03)));
  const level = DM.Retarget.headLevel(list);
  check(level < -0.3 && level > -0.6, `a steady lean is found (${((level * 180) / Math.PI).toFixed(0)}°)`);
  for (const [name, r] of [['video', camera(level)], ['live', camera()]]) {
    let sum = 0;
    let n = 0;
    list.forEach((pts, i) => {
      const e = angle(facing(headTurn(r.pose(pts))), facing(headTurn(nod(i / 30))));
      if (i > 90) {
        sum += e;
        n++;
      }
    });
    check(sum / n < 9, `${name}: the head follows, without the lean (${(sum / n).toFixed(1)}° off on average)`);
  }
  // Nonsense never folds a neck.
  const r = camera(0);
  let back = 0;
  for (let i = 0; i < 200; i++) {
    const wild = fakeLandmarks(DM.TestPoses.stand()).map((l, k) => (k > 10 ? l : { ...l, x: l.x + rnd() * 0.1, y: l.y + rnd() * 0.1, z: l.z + rnd() * 0.3 }));
    const out = r.pose(DM.Retarget.convert(wild));
    if (out) back = Math.max(back, (Math.asin(Math.max(-1, Math.min(1, facing(headTurn(out))[1]))) * 180) / Math.PI);
  }
  check(back <= 30, `wild guesses never fold the head back (${back.toFixed(0)}° at most)`);
  // Out of the picture: held, then upright.
  const lost = camera(0);
  const tipped = nod(0.6);
  const pts = fakeLandmarks(tipped);
  lost.pose(DM.Retarget.convert(pts));
  const image = pts.map((_, i) => ({ x: 0.5, y: i <= 10 ? -0.1 : 0.5 }));
  let out;
  for (let i = 0; i < 10; i++) out = lost.pose(DM.Retarget.convert(pts, image));
  check(angle(facing(headTurn(out)), facing(headTurn(tipped))) < 4, 'a head out of the picture keeps still at first');
  for (let i = 0; i < 40; i++) out = lost.pose(DM.Retarget.convert(pts, image));
  check(angle(facing(headTurn(out)), [0, 0, 1]) < 2, 'then it eases upright');
}

// Smoothing settles on a still point and follows a move.
const sm = new DM.Retarget.Smoother('medium');
let last;
for (let k = 0; k < 60; k++) last = sm.apply([{ p: [k < 30 ? 0 : 1, 0, 0], v: 1 }], k / 30);
check(Math.abs(last[0].p[0] - 1) < 0.05, `smoother should reach a new position, got ${last[0].p[0].toFixed(3)}`);

console.log(failures ? `${failures} of ${checks} checks failed` : `All ${checks} retarget checks passed`);
process.exit(failures ? 1 : 0);
