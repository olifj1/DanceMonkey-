// The body led by the picture (game/picture-fit.js), feet that stay where they are (game/footing.js) and timing (game/timing.js).
// A made-up camera films someone pivoting a foot, lifting a knee and jumping; its guess in 3D is as bad as a real one's: feet
// squashed towards the camera, and the whole body seeming to come nearer with every bend of the knees.
//   node tools/test_picture_fit.js [-v]
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = { console, Math, Number, Infinity, Float32Array, Array, Object, Set, Map, JSON, String, Date };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['engine/math.js', 'engine/rig.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js', 'game/travel.js', 'game/picture-fit.js', 'game/footing.js', 'game/path-shape.js', 'game/live.js', 'game/db.js', 'game/takes.js', 'game/video-process.js', 'game/timing.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}
const { DM } = ctx;
const { v3, q, m4 } = DM.Math;
const skel = DM.Rig.createSkeleton();
const LM = DM.Retarget.LM;
let checks = 0;
let failures = 0;
const check = (ok, what) => {
  checks++;
  if (!ok) failures++;
  if (!ok || process.argv.includes('-v')) console.log(ok ? 'ok  ' : 'FAIL', what);
};
let seed = 5;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const noise = (s) => s * Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
const DEG = 180 / Math.PI;

const SIZE = 1.35; // a grown-up, against the avatar
function points(pose) {
  const mats = DM.Rig.worldMatrices(skel, pose);
  const at = (bone, p) => v3.scale(m4.point(mats[skel.index[bone]], p), SIZE);
  const tail = (bone, off = [0, 0, 0]) => {
    const b = skel.bones[skel.index[bone]];
    return at(bone, v3.add(v3.sub(b.tail, b.head), off));
  };
  const pts = Array.from({ length: 33 }, () => at('head', [0, 0.13, 0.1]));
  pts[LM.nose] = at('head', [0, 0.1, 0.15]);
  pts[LM.earL] = at('head', [0.1, 0.13, 0]);
  pts[LM.earR] = at('head', [-0.1, 0.13, 0]);
  for (const s of ['L', 'R']) {
    pts[LM[`shoulder${s}`]] = at(`upperArm.${s}`, [0, 0, 0]);
    pts[LM[`elbow${s}`]] = at(`lowerArm.${s}`, [0, 0, 0]);
    pts[LM[`wrist${s}`]] = at(`hand.${s}`, [0, 0, 0]);
    pts[LM[`index${s}`]] = tail(`hand.${s}`, [0, 0, 0.02]);
    pts[LM[`pinky${s}`]] = tail(`hand.${s}`, [0, 0, -0.02]);
    pts[LM[`hip${s}`]] = at(`upperLeg.${s}`, [0, 0, 0]);
    pts[LM[`knee${s}`]] = at(`lowerLeg.${s}`, [0, 0, 0]);
    pts[LM[`ankle${s}`]] = at(`foot.${s}`, [0, 0, 0]);
    pts[LM[`heel${s}`]] = at(`foot.${s}`, [0, -0.06, -0.04]);
    pts[LM[`toe${s}`]] = tail(`foot.${s}`);
  }
  return pts;
}
const ASPECT = 0.75;
const TILT = 0.1; // the camera looks down a little
function film(pose, t) {
  const pts = points(pose);
  const mid = v3.scale(v3.add(pts[LM.hipL], pts[LM.hipR]), 0.5);
  const near = 1 + 0.05 * Math.sin(t * 2 * Math.PI); // the guessed size comes and goes
  const cam = (p) => {
    const [x, y, z] = [p[0], p[1] - 1.05, 2.2 - p[2]];
    return [x, y * Math.cos(TILT) + z * Math.sin(TILT), z * Math.cos(TILT) - y * Math.sin(TILT)];
  };
  const image = [];
  const world = [];
  const m = cam(mid);
  pts.forEach((p, i) => {
    const c = cam(p);
    image.push({ x: 0.5 + (c[0] / c[2]) * (0.816 / ASPECT) + noise(0.0015), y: 0.5 - (c[1] / c[2]) * 0.816 + noise(0.0015), visibility: 0.95 });
    const r = v3.sub(c, m);
    if (i >= 29) {
      const a = v3.sub(cam(pts[i - 2 - (i > 30 ? 2 : 0)]), m);
      r[2] = a[2] + (r[2] - a[2]) * 0.35; // feet squashed towards the camera
    }
    world.push({ x: r[0] * near + noise(0.01), y: -r[1] * near + noise(0.01), z: r[2] * near + noise(0.025), visibility: 0.95 });
  });
  return { t, world, image };
}

// The dance: 3 s standing with one foot pivoting on its heel, 3 s knees lifted in turn, two jumps.
const wave = (x) => Math.sin(x * 2 * Math.PI);
function danced(t) {
  const p = DM.TestPoses.stand();
  p.root = [0, 0, 0];
  const turn = (bone, by) => (p.rot[bone] = q.mul(p.rot[bone] || q.ident(), by));
  let air = 0;
  if (t < 4) turn('foot.L', q.axisAngle([0, 1, 0], 0.35 + 0.35 * wave(t / 2)));
  else if (t < 8) {
    const up = Math.max(0, wave(t));
    const s = Math.floor(t) % 2 ? 'L' : 'R';
    turn(`upperLeg.${s}`, q.axisAngle([1, 0, 0], -1.1 * up));
    turn(`lowerLeg.${s}`, q.axisAngle([1, 0, 0], 1.1 * up));
  } else {
    const k = ((t - 8) % 1) / 0.4;
    if (k < 1) air = 0.16 * 4 * k * (1 - k);
  }
  p.root[1] = DM.Retarget.groundOffset(skel, p) + air;
  return { pose: p, air };
}
const frames = Array.from({ length: 300 }, (_, i) => film(danced(i / 30).pose, i / 30));
const truth = frames.map((f) => danced(f.t));

const bone = (pose, name) => {
  const i = skel.index[name];
  const m = DM.Rig.worldMatrices(skel, pose)[i];
  const b = skel.bones[i];
  return [m4.point(m, [0, 0, 0]), m4.point(m, v3.sub(b.tail, b.head))];
};
const heading = (pose, s) => {
  const [a, b] = bone(pose, `foot.${s}`);
  return Math.atan2(b[0] - a[0], b[2] - a[2]);
};
const avg = (l) => l.reduce((a, b) => a + b, 0) / l.length;
function look(name, poses, { angle, still, lag }) {
  const at = (from, to) => poses.map((_, i) => i).filter((i) => frames[i].t >= from && frames[i].t < to && poses[i]);
  const wrong = avg(at(0.7, 4).map((i) => Math.abs(heading(poses[i], 'L') - heading(truth[i].pose, 'L')))) * DEG;
  check(wrong < angle, `${name}: a foot turning on its heel is followed (${wrong.toFixed(1)}° off on average)`);
  const spots = at(1, 3.6).map((i) => bone(poses[i], 'foot.R')[0]);
  const moved = Math.max(...[0, 2].map((k) => Math.max(...spots.map((p) => p[k])) - Math.min(...spots.map((p) => p[k]))));
  check(moved < still, `${name}: the other foot stays where it is meanwhile (${(moved * 100).toFixed(1)} cm)`);
  const hop = Math.max(...at(0.7, 8).map((i) => poses[i].root[1] - DM.Retarget.groundOffset(skel, { root: [0, 0, 0], rot: poses[i].rot })));
  check(hop < 0.02, `${name}: no jumps where there are none (${(hop * 100).toFixed(1)} cm)`);
  const knee = Math.max(...at(4.5, 8).map((i) => bone(poses[i], 'lowerLeg.L')[0][1]));
  const real = Math.max(...at(4.5, 8).map((i) => bone(truth[i].pose, 'lowerLeg.L')[0][1]));
  check(Math.abs(knee - real) < 0.05, `${name}: a lifted knee comes as high (${knee.toFixed(2)} for ${real.toFixed(2)} m)`);
  for (const from of [8, 9]) {
    const high = Math.max(...at(from, from + 0.7).map((i) => poses[i].root[1] - DM.Retarget.groundOffset(skel, { root: [0, 0, 0], rot: poses[i].rot })));
    check(high > 0.06 && high < 0.3, `${name}: a real jump is one (${(high * 100).toFixed(0)} cm of 16)`);
  }
}
{
  const take = DM.VideoProcess.toTake(frames, skel, 'Made up', { aspect: ASPECT });
  check(take.picture.length === take.times.length * 66 && take.fit === 2, 'the picture’s points are kept with the clip');
  look('filmed', frames.map((f) => DM.Takes.sample(take, f.t)), { angle: 9, still: 0.02 });
}
{
  const poses = [];
  const s = DM.Live.makeSession({ skel, video: { videoWidth: 480, videoHeight: 640 }, onFrame: (f) => poses.push(f && f.pose) });
  frames.forEach((f) => DM.Live.handle(s, f));
  look('live', poses, { angle: 14, still: 0.05 });
  // Where the picture says things are, and back.
  const fit = new DM.PictureFit.Fitter({ aspect: ASPECT }).solve(frames[100]);
  const off = Math.max(...[13, 15, 25, 27].map((i) => Math.hypot(fit.see(fit.pts[i].p)[0] - frames[100].image[i].x, fit.see(fit.pts[i].p)[1] - frames[100].image[i].y)));
  check(off < 0.004, `a joint is put back on the picture where it was seen (${(off * 100).toFixed(2)}% off)`);
}
{
  // Timing: someone going down on every beat, the clip begun 80 ms too early in the song.
  const song = { id: 's', bpm: 120, offset: 0.5 };
  const rec = new DM.Takes.Recorder(skel, {});
  for (let i = 0; i < 600; i++) rec.add(i / 30, { root: [0, -0.04 * Math.cos((2 * Math.PI * (i / 30 + 0.08 - 0.5)) / 0.5), 0], rot: {} }, null);
  const take = Object.assign(rec.toTake('Beat'), { song: { id: 's', start: 0 } });
  const found = DM.Timing.beat(take, song);
  check(found && Math.abs(found.by - 0.08) < 0.01, `a clip 80 ms early is found out (${found && (found.by * 1000).toFixed(0)} ms)`);
  take.song.start = 0.33; // going up on the beat: left alone
  check(DM.Timing.beat(take, song) === null, 'someone going up on the beat isn’t moved');
  const r = DM.Timing.reads();
  check(r.start(0.1) === 0.1, 'with no readings the first look counts');
  for (const k of [0, 0, 1.12, 1.35, 1.6, 2.1]) r.add(k, k ? k - 0.1 : 0.2);
  check(Math.abs(r.start(0) - 0.1) < 1e-6, 'a clock that hadn’t started yet doesn’t count');
}
console.log(failures ? `${failures} of ${checks} checks failed` : `All ${checks} picture checks passed`);
process.exit(failures ? 1 : 0);
