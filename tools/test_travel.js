// Checks moving around without a camera: a pretend camera films a standing
// person (pinhole maths), they step sideways, walk towards and away, and jump,
// and the travel estimate must follow. Run: node tools/test_travel.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = { window: {}, console, Math, Number, Infinity, Array, Object, JSON };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'game/travel.js'), 'utf8'), ctx, { filename: 'game/travel.js' });
const DM = ctx.window.DM;

const ASPECT = 4 / 3;
let CAM_H = 0.8; // camera height, metres (the checks run at several heights)
const START = 2.5; // person's distance at the start
const F = 0.5 / Math.tan((55 * Math.PI) / 360); // focal length in picture heights (55° vertical view)

// Body points (our axes: Y up, facing the camera at +Z) for a person standing at (px, lift, pz).
function body(px, lift, pz) {
  const pts = {
    11: [0.18, 1.35, 0], 12: [-0.18, 1.35, 0], 23: [0.1, 0.85, 0], 24: [-0.1, 0.85, 0],
    27: [0.1, 0.07, 0], 28: [-0.1, 0.07, 0],
  };
  const out = {};
  for (const [k, p] of Object.entries(pts)) out[k] = [p[0] + px, p[1] + lift, p[2] + pz];
  return out;
}
function frame(px, lift, pz) {
  const b = body(px, lift, pz);
  const image = new Array(33).fill(null).map(() => ({ x: 0.5, y: 0.5, visibility: 0 }));
  const world = new Array(33).fill(null).map(() => ({ x: 0, y: 0, z: 0, visibility: 0 }));
  const hipMid = [(b[23][0] + b[24][0]) / 2, (b[23][1] + b[24][1]) / 2, (b[23][2] + b[24][2]) / 2];
  for (const [k, p] of Object.entries(b)) {
    const depth = START - p[2]; // camera sits at z = START, looking towards -Z
    image[k] = { x: 0.5 + (F * p[0]) / depth / ASPECT, y: 0.5 - (F * (p[1] - CAM_H)) / depth, visibility: 1 };
    world[k] = { x: p[0] - hipMid[0], y: -(p[1] - hipMid[1]), z: -(p[2] - hipMid[2]), visibility: 1 };
  }
  return { image, world };
}

let failures = 0;
let checks = 0;
const check = (ok, msg) => {
  checks++;
  if (!ok) {
    failures++;
    console.log('FAIL', msg);
  }
};

function run(path, seconds, fps = 30) {
  const tr = new DM.Travel();
  const outs = [];
  for (let i = 0; i <= seconds * fps; i++) {
    const t = i / fps;
    const [px, lift, pz] = path(t);
    const { image, world } = frame(px, lift, pz);
    outs.push({ t, want: [px, lift, pz], got: tr.update(image, world, t, ASPECT) });
  }
  return outs;
}
const last = (outs) => outs[outs.length - 1].got;

for (const h of [0.4, 0.8, 1.4]) {
  CAM_H = h;
  const check2 = (ok, msg) => check(ok, `camera at ${h} m: ${msg}`);
  // Standing still: nothing moves.
  let o = run(() => [0, 0, 0], 2);
  check2(Math.abs(last(o).x) < 0.01 && Math.abs(last(o).z) < 0.01 && last(o).y === 0, `still: ${JSON.stringify(last(o))}`);

  // Step 0.6 m to the side over a second, then hold.
  o = run((t) => [Math.min(1, t) * 0.6, 0, 0], 2.5);
  check2(Math.abs(last(o).x - 0.6) < 0.06, `sideways 0.6 m -> ${last(o).x.toFixed(3)}`);
  check2(o.every((f) => f.got.y === 0), 'stepping sideways is not a jump');

  // Walk 1 m towards the camera, then 1 m away (back past the start).
  o = run((t) => [0, 0, Math.min(1, t / 1.5)], 3);
  check2(Math.abs(last(o).z - 1) < 0.12, `towards 1 m -> ${last(o).z.toFixed(3)}`);
  check2(o.every((f) => f.got.y === 0), 'walking towards is not a jump');
  o = run((t) => [0, 0, -Math.min(1, t / 1.5)], 3);
  check2(Math.abs(last(o).z + 1) < 0.12, `away 1 m -> ${last(o).z.toFixed(3)}`);
  const falseLift = Math.max(...o.map((f) => f.got.y));
  check2(falseLift === 0, `walking away is not a jump (lift ${falseLift.toFixed(3)})`);

  // A longer session: walk about, then jump.
  o = run((t) => {
    const z = t < 1.5 ? t / 1.5 : t < 4.5 ? 1 - (t - 1.5) / 1.5 : -1;
    return [0, t > 5 && t < 5.45 ? 0.25 * Math.sin((Math.PI * (t - 5)) / 0.45) : 0, z];
  }, 6);
  const walkLift = Math.max(...o.filter((f) => f.t < 5).map((f) => f.got.y));
  const laterPeak = Math.max(...o.filter((f) => f.t >= 5).map((f) => f.got.y));
  check2(walkLift === 0, `walking about is not a jump (lift ${walkLift.toFixed(3)})`);
  check2(laterPeak > 0.15, `jump after walking about -> peak ${laterPeak.toFixed(3)}`);

  // Jump: 0.25 m high, 0.45 s in the air, after standing a second.
  const jump = (t) => {
    const a = t - 1;
    return a > 0 && a < 0.45 ? 0.25 * Math.sin((Math.PI * a) / 0.45) : 0;
  };
  o = run((t) => [0, jump(t), 0], 2.2);
  const peak = Math.max(...o.map((f) => f.got.y));
  check2(peak > 0.15 && peak < 0.32, `jump of 0.25 m -> peak ${peak.toFixed(3)}`);
  check2(last(o).y === 0, 'back on the floor after the jump');

  // Jump while further away.
  o = run((t) => [0, jump(t), t < 1 ? -t : -1], 2.2);
  const peak2 = Math.max(...o.map((f) => f.got.y));
  check2(peak2 > 0.13, `jump further away -> peak ${peak2.toFixed(3)}`);

  // Amount: twice as far on the stage.
  const tr2 = new DM.Travel({ amount: 2 });
  let g;
  for (let i = 0; i <= 60; i++) {
    const f = frame(i < 30 ? (i / 30) * 0.5 : 0.5, 0, 0);
    g = tr2.update(f.image, f.world, i / 30, ASPECT);
  }
  check2(Math.abs(g.x - 1) < 0.1, `amount 2: 0.5 m step -> ${g.x.toFixed(3)}`);

}

console.log(failures ? `${failures} of ${checks} checks failed` : `All ${checks} travel checks passed`);
process.exit(failures ? 1 : 0);
