// Where the cameras are (game/calibrate.js): the printed sheet seen by made-up cameras on the floor at different
// places, heights and lenses; and the no-sheet fallback from the same body seen by two cameras.
//   node tools/test_calibrate.js [-v]
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = { console, Math, TextEncoder, TextDecoder };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['engine/qr.js', 'engine/qr-read.js', 'game/calibrate.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
const { Calibrate: C } = ctx.DM;
const M = C.m;
let checks = 0;
let failures = 0;
const verbose = process.argv.includes('-v');
const check = (ok, what) => {
  checks++;
  if (!ok) failures++;
  if (!ok || verbose) console.log(ok ? 'ok  ' : 'FAIL', what);
};
let seed = 11;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

// A camera at `pos` looking at `target` (world, y up). R: world → camera (x right, y down, z forwards).
function camera(pos, target, f, w, h, roll = 0) {
  const z = M.unit(M.sub(target, pos));
  let x = M.unit(M.cross(z, [0, 1, 0])); // right
  let y = M.cross(z, x); // down
  if (roll) {
    const c = Math.cos(roll);
    const s = Math.sin(roll);
    [x, y] = [M.add(M.scale(x, c), M.scale(y, s)), M.sub(M.scale(y, c), M.scale(x, s))];
  }
  const R = [x, y, z];
  return { R, t: M.scale(M.mulMV(R, pos), -1), f, cx: w / 2, cy: h / 2, w, h, position: pos };
}
// The sheet held up straight, its centre at the origin, facing +z (towards whoever reads it), as this camera sees it.
function render(cam, qr) {
  const { w, h } = cam;
  const side = C.SHEET.qr / 1000;
  const [iw, ih] = C.SHEET.inner.map((v) => v / 1000);
  const band = C.SHEET.band / 1000;
  const Rt = M.transpose(cam.R);
  const img = new Uint8Array(w * h);
  const pageW = 0.21;
  const pageH = 0.297;
  for (let v = 0; v < h; v++)
    for (let u = 0; u < w; u++) {
      let acc = 0;
      for (const [du, dv] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const ray = M.mulMV(Rt, [(u + du - cam.cx) / cam.f, (v + dv - cam.cy) / cam.f, 1]);
        let val = 90 + 40 * Math.sin(u / 50) * Math.sin(v / 70); // the room
        if (ray[2] < -1e-6 && cam.position[2] > 0) {
          const k = -cam.position[2] / ray[2];
          const X = cam.position[0] + ray[0] * k;
          const Y = -(cam.position[1] + ray[1] * k); // down the page
          if (Math.abs(X) < pageW / 2 && Math.abs(Y) < pageH / 2) {
            val = 235;
            const inside = Math.abs(X) < iw / 2 && Math.abs(Y) < ih / 2;
            const inBand = Math.abs(X) < iw / 2 + band && Math.abs(Y) < ih / 2 + band;
            if (!inside && inBand) val = 25;
            const mx = Math.floor((X / side + 0.5) * qr.size);
            const my = Math.floor((Y / side + 0.5) * qr.size);
            if (mx >= 0 && my >= 0 && mx < qr.size && my < qr.size && qr.modules[my][mx]) val = 25;
          }
        }
        acc += val;
      }
      img[v * w + u] = Math.max(0, Math.min(255, acc / 4 + (rand() - 0.5) * 16));
    }
  return { w, h, data: img };
}
const qr = C.sheetCode();
check(qr.version >= 2, `the sheet's code has an alignment square (version ${qr.version})`);
// Phones about 2–3 m away at 1080p, the sheet held at chest height (camera heights are relative to it).
const W = 1920;
const H = 1080;
const views = [
  ['straight in front, 2.5 m', [0, -0.2, 2.5], 0.82 * W],
  ['45° to the side, 2.5 m', [1.77, -0.1, 1.77], 0.82 * W],
  ['60° to the other side, 2 m, higher', [-1.73, 0.4, 1.0], 0.82 * W],
  ['30° side, 2.8 m', [1.4, -0.3, 2.4], 0.82 * W],
  ['tilted phone (rolled 10°), 2.2 m', [-1.1, 0.1, 1.9], 0.82 * W, 0.17],
];
for (const [name, pos, f, roll] of views) {
  const truth = camera(pos, [0, 0, 0], f, W, H, roll || 0);
  const img = render(truth, qr);
  const t0 = Date.now();
  const cam = C.fromImage(img);
  const ms = Date.now() - t0;
  if (!cam) {
    check(false, `${name}: the sheet was found`);
    continue;
  }
  const posErr = M.norm(M.sub(cam.position, pos));
  const dist = M.norm(pos);
  const fErr = Math.abs(cam.f - f) / f;
  // Turn error: the angle between the true and found viewing directions.
  const dirErr = (Math.acos(Math.min(1, M.dot(cam.R[2], truth.R[2]))) * 180) / Math.PI;
  check(cam.frame, `${name}: the frame was found`);
  check(posErr < 0.06 * dist, `${name}: position within ${(posErr * 100).toFixed(1)} cm of ${(dist * 100).toFixed(0)} cm (focal ${cam.focalFrom}, ${(fErr * 100).toFixed(1)}% off; looking ${dirErr.toFixed(2)}° off; ${ms} ms)`);
  check(Math.abs(cam.position[1] - pos[1]) < 0.06 * dist, `${name}: the camera's height found (${cam.position[1].toFixed(2)} m, truly ${pos[1]} m)`);
  // Where a point 50 cm in front of the sheet's centre shows (true camera and found), within a few pixels.
  const p = [0.2, -0.3, 0.5];
  const a = C.project(truth, p);
  const b = C.project(cam, p);
  check(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.02 * W, `${name}: a point in front of the sheet lands ${Math.hypot(a[0] - b[0], a[1] - b[1]).toFixed(1)} px from the truth`);
}
// Not the sheet: an ordinary QR code isn't taken for it.
{
  const other = ctx.DM.QR.encode('https://example.org', { ecl: 'M' });
  const cam = camera([0, 0, 2], [0, 0, 0], 0.82 * W, W, H);
  check(C.fromImage(render(cam, other)) === null, 'another QR code is not the sheet');
}

// ---- Without the sheet: a body seen by two cameras ----------------------------------------------------
// A made-up body (33 points like the tracker's) moving about near the middle of the floor.
function body(t) {
  const pts = [];
  const hip = [0.3 * Math.sin(t), 0.95, 0.2 * Math.cos(t * 0.7)];
  const turn = 0.6 * Math.sin(t * 0.5);
  const local = (x, y, z) => {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    return [hip[0] + c * x + s * z, hip[1] + y, hip[2] - s * x + c * z];
  };
  for (let i = 0; i < 33; i++) pts.push(local(0, 0, 0));
  const set = (i, x, y, z) => (pts[i] = local(x, y, z));
  set(0, 0, 0.62, 0.08);
  set(11, 0.18, 0.5, 0);
  set(12, -0.18, 0.5, 0);
  set(13, 0.3 + 0.1 * Math.sin(t * 3), 0.3, 0.1);
  set(14, -0.3, 0.3 + 0.1 * Math.cos(t * 2), 0.1);
  set(15, 0.35, 0.1 + 0.3 * Math.sin(t * 3), 0.2);
  set(16, -0.35, 0.1, 0.25 + 0.2 * Math.cos(t * 2));
  set(23, 0.1, 0, 0);
  set(24, -0.1, 0, 0);
  set(25, 0.12, -0.45, 0.05 * Math.sin(t * 4));
  set(26, -0.12, -0.45, 0.05);
  set(27, 0.12, -0.9, 0);
  set(28, -0.12, -0.9, 0.1 * Math.sin(t * 4));
  return pts;
}
// What a camera's tracker reports: world points hip-centred in the camera's axes (x right, y down, z away), and
// picture points (0–1), with noise.
function seen(cam, pts, noise) {
  const hip = M.scale(M.add(pts[23], pts[24]), 0.5);
  const world = pts.map((p) => {
    const d = M.mulMV(cam.R, M.sub(p, hip));
    return { x: d[0] + noise * (rand() - 0.5), y: d[1] + noise * (rand() - 0.5), z: d[2] + 2 * noise * (rand() - 0.5), visibility: 0.9 };
  });
  const img = pts.map((p) => {
    const [u, v] = C.project(cam, p);
    return { x: u / cam.w + 0.002 * (rand() - 0.5), y: v / cam.h + 0.002 * (rand() - 0.5) };
  });
  return { world, img };
}
const camA = camera([0, 1.1, 2.6], [0, 0.9, 0], C.guessFocal(W, H), W, H);
const camB = camera([2.3, 1.0, 0.9], [0, 0.9, 0], C.guessFocal(W, H), W, H);
const frames = [];
for (let k = 0; k < 90; k++) {
  const pts = body(k / 15);
  const a = seen(camA, pts, 0.03);
  const b = seen(camB, pts, 0.03);
  frames.push({ a: a.world, b: b.world, ai: a.img, bi: b.img });
}
const rel = C.fromBodies(frames, { wA: W, hA: H, wB: W, hB: H });
// Truth: camera B's axes in A's axes = R_A R_Bᵀ; B's position in A's axes = R_A (posB − posA).
const Rtrue = M.mulMM(camA.R, M.transpose(camB.R));
const tTrue = M.mulMV(camA.R, M.sub(camB.position, camA.position));
let angle = 0;
{
  const D = M.mulMM(rel.R, M.transpose(Rtrue));
  angle = (Math.acos(Math.max(-1, Math.min(1, (D[0][0] + D[1][1] + D[2][2] - 1) / 2))) * 180) / Math.PI;
}
const tErr = M.norm(M.sub(rel.t, tTrue));
check(angle < 3, `no sheet: camera B's turn found within ${angle.toFixed(2)}° (3 cm noise on the body)`);
check(tErr < 0.25 * M.norm(tTrue), `no sheet: camera B's place within ${(tErr * 100).toFixed(0)} cm of ${(M.norm(tTrue) * 100).toFixed(0)} cm`);

console.log(failures ? `${failures} of ${checks} calibration checks failed` : `All ${checks} calibration checks passed`);
process.exit(failures ? 1 : 0);
