// QR codes: making them (engine/qr.js) and reading them back (engine/qr-read.js).
// Round trips through the module grid with errors added, Reed–Solomon on its own, and
// made-up camera pictures: turned, in perspective, small, blurred, noisy, unevenly lit.
//   node tools/test_qr.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const ctx = { console, TextEncoder, TextDecoder, Math };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['engine/qr.js', 'engine/qr-read.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
const { QR, QRRead } = ctx.DM;

let checks = 0;
let failures = 0;
function check(ok, what) {
  checks++;
  if (!ok) {
    failures++;
    console.log('FAIL', what);
  }
}
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const text = (n) => Array.from({ length: n }, () => 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_'[Math.floor(rand() * 64)]).join('');

// 1. Grid round trips, every level, many lengths (versions 1 to 40).
for (const n of [1, 5, 17, 40, 100, 180, 260, 400, 700, 1200, 2000, 2900]) {
  for (const ecl of ['L', 'M', 'Q', 'H']) {
    const t = text(n);
    let q;
    try {
      q = QR.encode(t, { ecl });
    } catch (e) {
      continue;
    }
    const r = QRRead.decodeGrid(q.modules);
    check(r && r.text === t, `grid round trip ${n} chars, ${ecl} (version ${q.version})`);
  }
}
// Every mask.
for (let m = 0; m < 8; m++) {
  const q = QR.encode('mask test ' + m, { mask: m });
  check(q.mask === m && QRRead.decodeGrid(q.modules).text === 'mask test ' + m, `mask ${m}`);
}
// UTF-8 text.
{
  const t = 'Tänzer — “dance” 💃';
  check(QRRead.decodeGrid(QR.encode(t).modules).text === t, 'UTF-8 text');
}

// 2. Reed–Solomon: up to half the error codewords fixed, more refused (not mis-corrected silently).
{
  const div = QR.rsDivisor(20);
  let fixedAll = true;
  let refused = 0;
  for (let trial = 0; trial < 200; trial++) {
    const data = Array.from({ length: 40 }, () => Math.floor(rand() * 256));
    const block = data.concat(QR.rsRemainder(data, div));
    const bad = block.slice();
    const nErr = 1 + (trial % 10);
    const where = new Set();
    while (where.size < nErr) where.add(Math.floor(rand() * bad.length));
    for (const i of where) bad[i] ^= 1 + Math.floor(rand() * 255);
    const ok = QRRead.rsCorrect(bad, 20);
    if (!ok || bad.join() !== block.join()) fixedAll = false;
    const worse = block.slice();
    const w2 = new Set();
    while (w2.size < 14) w2.add(Math.floor(rand() * worse.length));
    for (const i of w2) worse[i] ^= 1 + Math.floor(rand() * 255);
    if (!QRRead.rsCorrect(worse, 20) || worse.join() !== block.join()) refused++;
  }
  check(fixedAll, 'Reed–Solomon fixes up to 10 wrong bytes of 20');
  check(refused === 200, `Reed–Solomon never claims to fix 14 wrong bytes (${refused}/200 refused)`);
}
// Modules flipped in the grid (a smudge): still read.
{
  const t = text(150);
  const q = QR.encode(t, { ecl: 'M' });
  const g = q.modules.map((r) => r.slice());
  for (let i = 0; i < 25; i++) {
    const x = 9 + Math.floor(rand() * (q.size - 18));
    const y = 9 + Math.floor(rand() * (q.size - 18));
    g[y][x] = !g[y][x];
  }
  const r = QRRead.decodeGrid(g);
  check(r && r.text === t, 'grid with 25 flipped modules');
}

// 3. Pictures. `place(u, v)` maps the code's square (0–1 including the quiet zone) onto the picture.
function picture(q, W, H, corners, { blur = 0, noise = 0, light = 0, quiet = 4 } = {}) {
  const n = q.size + quiet * 2;
  // bilinear map of the square onto the quadrilateral (corners tl, tr, br, bl) — inverse by search is slow,
  // so solve the homography for the inverse directly.
  const H8 = solve(
    [[W * corners[0][0], H * corners[0][1]], [W * corners[1][0], H * corners[1][1]], [W * corners[2][0], H * corners[2][1]], [W * corners[3][0], H * corners[3][1]]],
    [[0, 0], [n, 0], [n, n], [0, n]]
  );
  const img = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let acc = 0;
      const ss = 2;
      for (let a = 0; a < ss; a++)
        for (let b = 0; b < ss; b++) {
          const [u, v] = H8(x + (a + 0.5) / ss, y + (b + 0.5) / ss);
          const mx = Math.floor(u) - quiet;
          const my = Math.floor(v) - quiet;
          let dark = false;
          if (u >= 0 && v >= 0 && u < n && v < n) dark = mx >= 0 && my >= 0 && mx < q.size && my < q.size && q.modules[my][mx];
          else dark = ((x >> 4) + (y >> 4)) % 2 === 0 && rand() < 0.5; // busy background
          acc += dark ? 30 : 220;
        }
      let v = acc / (ss * ss);
      v = v * (1 - light * (x / W)) + (rand() - 0.5) * noise;
      img[y * W + x] = Math.max(0, Math.min(255, v));
    }
  if (blur) {
    const out = new Uint8Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let s = 0;
        let c = 0;
        for (let dy = -blur; dy <= blur; dy++)
          for (let dx = -blur; dx <= blur; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < W && yy < H) {
              s += img[yy * W + xx];
              c++;
            }
          }
        out[y * W + x] = s / c;
      }
    return { w: W, h: H, data: out };
  }
  return { w: W, h: H, data: img };
}
function solve(src, dst) {
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const h = b.map((v, i) => v / A[i][i]);
  return (x, y) => {
    const z = h[6] * x + h[7] * y + 1;
    return [(h[0] * x + h[1] * y + h[2]) / z, (h[3] * x + h[4] * y + h[5]) / z];
  };
}
const rot = (deg, s = 0.7, cx = 0.5, cy = 0.5, aspect = 1) => {
  const a = (deg * Math.PI) / 180;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [cx + ((x * Math.cos(a) - y * Math.sin(a)) * s) / 2 / aspect, cy + ((x * Math.sin(a) + y * Math.cos(a)) * s) / 2]);
};
const pairing = 'https://olifj1.github.io/DanceMonkey-/play.html?pair=' + text(160);
const scenes = [
  ['straight', 'M', 480, 480, rot(0), {}],
  ['turned 90°', 'M', 480, 480, rot(90), {}],
  ['turned 30°', 'M', 480, 480, rot(30, 0.6), {}],
  ['turned 200°', 'M', 480, 480, rot(200, 0.6), {}],
  ['perspective', 'M', 640, 480, [[0.3, 0.12], [0.72, 0.2], [0.7, 0.85], [0.28, 0.9]], {}],
  ['strong perspective', 'M', 640, 480, [[0.25, 0.15], [0.7, 0.05], [0.74, 0.95], [0.27, 0.82]], {}],
  ['small (≈3 px modules)', 'M', 480, 360, rot(8, 0.55, 0.5, 0.5, 360 / 480 / (360 / 480)), {}],
  ['blurred and noisy', 'M', 480, 480, rot(12, 0.75), { blur: 1, noise: 50 }],
  ['uneven light', 'M', 480, 480, rot(-15, 0.75), { light: 0.6, noise: 20 }],
  ['short text, level H', 'H', 320, 240, rot(5, 0.6, 0.5, 0.5, 320 / 240), {}],
];
for (const [name, ecl, W, H, corners, opts] of scenes) {
  const t = name === 'short text, level H' ? 'Dance!' : pairing;
  const q = QR.encode(t, { ecl });
  const img = picture(q, W, H, corners, opts);
  const t0 = Date.now();
  const r = QRRead.decode(img);
  const ms = Date.now() - t0;
  check(r && r.text === t, `picture: ${name} (version ${q.version}, ${ms} ms)`);
  if (process.argv.includes('-v')) console.log(name, q.version, r ? 'read' : 'not read', ms + ' ms');
}
// Nothing there: no result, no crash.
{
  const W = 320;
  const H = 240;
  const data = new Uint8Array(W * H).map(() => Math.floor(rand() * 255));
  check(QRRead.decode({ w: W, h: H, data }) === null, 'noise reads as nothing');
}

console.log(failures ? `${failures} of ${checks} QR checks failed` : `All ${checks} QR checks passed`);
process.exit(failures ? 1 : 0);
