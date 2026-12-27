// Two views into one dance (game/fusion.js), with made-up cameras and tracker readings:
// a dance that travels and jumps, seen by two cameras 70° apart, the second running 0.4 s behind, with
// jitter, a wrist lost in one view, and stretches where the second view's tracker mixed up left and right.
// Checks the 3D points with the true cameras and with cameras found from the body alone, and the take
// (true travel and jumps).   node tools/test_fusion.js [-v]
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = { console, Math, Number, Infinity, Float32Array, Array, Object, Set, Map, JSON, String, Date, TextEncoder, TextDecoder };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['engine/math.js', 'engine/rig.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js', 'game/travel.js', 'game/db.js', 'game/takes.js', 'game/video-process.js', 'game/foot-lock.js', 'game/calibrate.js', 'game/fusion.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}
const DM = ctx.DM;
const { v3, m4 } = DM.Math;
const M = DM.Calibrate.m;
const skel = DM.Rig.createSkeleton();
const LM = DM.Retarget.LM;
let checks = 0;
let failures = 0;
const verbose = process.argv.includes('-v');
const check = (ok, what) => {
  checks++;
  if (!ok) failures++;
  if (!ok || verbose) console.log(ok ? 'ok  ' : 'FAIL', what);
};
let seed = 5;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const noise = (s) => s * Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());

// The dance: the test dance, travelling in a curve, with a jump at 3 s.
function poseAt(t) {
  const p = DM.TestPoses.testDance(t * 2);
  p.root = [0.6 * Math.sin(t * 0.8), p.root[1], 0.4 * Math.sin(t * 0.5)];
  const jump = t > 3 && t < 3.4 ? Math.sin(((t - 3) / 0.4) * Math.PI) * 0.25 : 0;
  p.root[1] += jump;
  return p;
}
function bodyPoints(pose) {
  const mats = DM.Rig.worldMatrices(skel, pose);
  const at = (bone, local) => m4.point(mats[skel.index[bone]], local);
  const head = (bone) => at(bone, [0, 0, 0]);
  const tail = (bone) => {
    const b = skel.bones[skel.index[bone]];
    return at(bone, v3.sub(b.tail, b.head));
  };
  const pts = new Array(33).fill(null).map(() => [0, 0, 0]);
  pts[LM.nose] = at('head', [0, 0.1, 0.15]);
  pts[LM.earL] = at('head', [0.15, 0.13, 0]);
  pts[LM.earR] = at('head', [-0.15, 0.13, 0]);
  for (let i = 1; i <= 10; i++) if (i !== LM.earL && i !== LM.earR) pts[i] = at('head', [i % 2 ? 0.05 : -0.05, 0.15, 0.13]);
  for (const s of ['L', 'R']) {
    pts[LM['shoulder' + s]] = head('upperArm.' + s);
    pts[LM['elbow' + s]] = head('lowerArm.' + s);
    pts[LM['wrist' + s]] = head('hand.' + s);
    pts[LM['index' + s]] = tail('hand.' + s);
    pts[LM['pinky' + s]] = at('hand.' + s, [0, -0.03, 0]);
    pts[17 + (s === 'L' ? 4 : 5)] = tail('hand.' + s); // thumbs
    pts[LM['hip' + s]] = head('upperLeg.' + s);
    pts[LM['knee' + s]] = head('lowerLeg.' + s);
    pts[LM['ankle' + s]] = head('foot.' + s);
    pts[LM['heel' + s]] = at('foot.' + s, [0, -0.04, -0.05]);
    pts[LM['toe' + s]] = tail('foot.' + s);
  }
  return pts;
}
function camera(pos, target, f, w, h) {
  const z = M.unit(M.sub(target, pos));
  const x = M.unit(M.cross(z, [0, 1, 0]));
  const y = M.cross(z, x);
  const R = [x, y, z];
  return { R, t: M.scale(M.mulMV(R, pos), -1), f, cx: w / 2, cy: h / 2, w, h };
}
// What a camera's tracker reports at one moment.
function reading(cam, pts, lost = []) {
  const hip = M.scale(M.add(pts[23], pts[24]), 0.5);
  const world = [];
  const image = [];
  pts.forEach((p, i) => {
    const d = M.mulMV(cam.R, M.sub(p, hip));
    const v = lost.includes(i) ? 0.1 : 0.95;
    world.push({ x: d[0] + noise(0.015), y: d[1] + noise(0.015), z: d[2] + noise(0.03), visibility: v });
    const [u, vv] = DM.Calibrate.project(cam, p);
    image.push({ x: (u + noise(2)) / cam.w, y: (vv + noise(2)) / cam.h, z: 0, visibility: v });
  });
  return { world, image };
}
const swapIn = (r, group) => {
  for (const [a, b] of DM.Fusion.GROUPS[group]) {
    [r.world[a], r.world[b]] = [r.world[b], r.world[a]];
    [r.image[a], r.image[b]] = [r.image[b], r.image[a]];
  }
};

const W = 640;
const H = 480;
const WB = 1920;
const HB = 1080;
const camA = camera([0, 1.1, 3.0], [0, 0.9, 0], 0.816 * W, W, H);
const camB = camera([2.6, 1.3, 1.0], [0, 0.9, 0], 0.816 * WB, WB, HB);
const LAG = 0.4;
const N = 180;
const framesA = [];
const framesB = [];
const truth = [];
for (let k = 0; k < N; k++) {
  const t = k / 30;
  const pts = bodyPoints(poseAt(t));
  truth.push(pts);
  const lost = k >= 70 && k < 80 ? [15, 17, 19, 21] : [];
  framesA.push(Object.assign({ t }, reading(camA, pts, lost)));
  // B's frame k shows the moment A calls t + LAG... so B time tB = A time − LAG.
  const ptsB = bodyPoints(poseAt(t + LAG));
  const rb = reading(camB, ptsB);
  if (k >= 40 && k < 60) swapIn(rb, 'legs');
  if (k >= 100 && k < 110) swapIn(rb, 'arms');
  framesB.push(Object.assign({ t }, rb));
}
// fuse() takes lag = "first-video time = second-video time + lag": B frame at tB shows A time tB + LAG.
const errors = (fused, align = (p) => p) => {
  const e = [];
  fused.forEach((f, k) => {
    if (!f.pts) return;
    f.pts.forEach((p, i) => {
      if (p && i >= 11) e.push(M.norm(M.sub(align(p), truth[k][i])));
    });
  });
  e.sort((a, b) => a - b);
  return { median: e[Math.floor(e.length / 2)], p95: e[Math.floor(e.length * 0.95)], n: e.length };
};

// 1. With the true cameras (as the sheet gives).
const fused = DM.Fusion.fuse(framesA, framesB.map((f) => Object.assign({}, f, { t: f.t })), { camA, camB, lag: LAG });
const e1 = errors(fused);
check(e1.median < 0.02 && e1.p95 < 0.05, `with the sheet's cameras: points within ${(e1.median * 100).toFixed(1)} cm (95%: ${(e1.p95 * 100).toFixed(1)} cm), ${e1.n} points`);
check(fused.swaps.legs >= 18 && fused.swaps.arms >= 9 && fused.swaps.legs <= 22 && fused.swaps.arms <= 12, `left / right mix-ups caught: legs ${fused.swaps.legs} of 20, arms ${fused.swaps.arms} of 10`);
const wristLost = fused.slice(70, 80).every((f) => f.pts && f.pts[15]);
check(wristLost, 'a wrist lost in one view is still placed (from the other)');
// Wrong line-up (no lag): clearly worse — the line-up matters.
const e0 = errors(DM.Fusion.fuse(framesA, framesB, { camA, camB, lag: 0 }));
check(e0.median > e1.median * 2, `without the line-up the points are worse (${(e0.median * 100).toFixed(1)} cm)`);

// 2. Cameras from the body alone (no sheet).
const cams = DM.Fusion.cameras({ calib: null, sizeA: [W, H], sizeB: [WB, HB], framesA, framesB, lag: LAG });
let fb = DM.Fusion.fuse(framesA, framesB, { camA: cams.camA, camB: cams.camB, lag: LAG });
fb = DM.Fusion.level(fb, DM.Fusion.bodyAxes(fb));
// Compare after the best fit of position and turn (the body fallback can't know where the room is).
const P = [];
const Q = [];
fb.forEach((f, k) => f.pts && [11, 12, 23, 24, 25, 26, 27, 28].forEach((i) => f.pts[i] && (P.push(f.pts[i]), Q.push(truth[k][i]))));
const mean = (a) => M.scale(a.reduce((s, p) => M.add(s, p), [0, 0, 0]), 1 / a.length);
const mp = mean(P);
const mq = mean(Q);
const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
P.forEach((p, i) => {
  const a = M.sub(p, mp);
  const b = M.sub(Q[i], mq);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r][c] += a[r] * b[c];
});
const Rfit = DM.Calibrate.hornRotation(S);
const e2 = errors(fb, (p) => M.add(M.mulMV(Rfit, M.sub(p, mp)), mq));
check(cams.by === 'body' && e2.median < 0.06, `from the body alone: points within ${(e2.median * 100).toFixed(1)} cm after lining the room up (95%: ${(e2.p95 * 100).toFixed(1)} cm)`);
const upErr = (Math.acos(Math.min(1, Rfit[1][1])) * 180) / Math.PI;
check(upErr < 5, `from the body alone: up is up (${upErr.toFixed(1)}° off)`);

// 3. The take: travel and the jump.
const leveled = DM.Fusion.level(fused);
const take = DM.Fusion.toTake(leveled, skel, 'Two views');
check(take.source === 'multi' && take.times.length > 150, `a take (${take.times.length} frames, source ${take.source})`);
let travelErr = 0;
let jumpTop = 0;
let still = 0;
for (let k = 10; k < N - 10; k += 5) {
  const t = k / 30;
  const pose = DM.Takes.sample(take, t - take.from);
  const real = poseAt(t).root;
  travelErr = Math.max(travelErr, Math.hypot(pose.root[0] - real[0], pose.root[2] - real[2]));
  if (t > 3.1 && t < 3.3) jumpTop = Math.max(jumpTop, pose.root[1] - DM.Takes.sample(take, 2.5 - take.from).root[1]);
  if (t > 1 && t < 2.5) still = Math.max(still, Math.abs(pose.root[1] - DM.Takes.sample(take, 2.5 - take.from).root[1]));
}
check(travelErr < 0.07, `true travel: the hips follow the dancer within ${(travelErr * 100).toFixed(1)} cm`);
check(jumpTop > 0.12, `the jump shows (${(jumpTop * 100).toFixed(0)} cm up; the real one was 25 cm)`);
check(still < 0.06, `no false jumps elsewhere (${(still * 100).toFixed(1)} cm)`);

console.log(failures ? `${failures} of ${checks} fusion checks failed` : `All ${checks} fusion checks passed`);
process.exit(failures ? 1 : 0);
