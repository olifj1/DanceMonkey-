// DM.QRRead: reading a QR code from a picture (a camera frame), with error correction.
// Written for Dance Monkey (no outside files), after the usual method (as in ZXing):
//   1. black and white by the local average brightness;
//   2. find the three finder squares (runs of 1:1:3:1:1, checked across and down);
//   3. the code's size from their spacing; the bottom-right alignment square for the fourth corner;
//   4. a perspective map from module positions to the picture, and one sample per module;
//   5. format and version words (closest valid word), unmask, de-interleave, Reed–Solomon correct, decode.
//
//   DM.QRRead.gray(imageData) → { w, h, data: Uint8Array }
//   DM.QRRead.decode({ w, h, data }) → { text, bytes, version, size, src, dst, mirrored } or null
//        src / dst: four module positions (finder centres, the alignment square) and where they are in the picture
//   DM.QRRead.decodeGrid(modules) → same, from a module grid (modules[y][x], true = dark) — used by tests
(function () {
  const DM = (window.DM = window.DM || {});
  const Q = () => DM.QR;

  function gray(img) {
    const { width: w, height: h, data } = img;
    const out = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
    return { w, h, data: out };
  }

  // ---- 1. Black and white -------------------------------------------------------------
  function binarise({ w, h, data }) {
    const W = w + 1;
    const sum = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += data[y * w + x];
        sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
      }
    }
    const r = Math.max(6, Math.round(Math.min(w, h) / 16));
    const out = new Uint8Array(w * h); // 1 = dark
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r);
        const x1 = Math.min(w, x + r + 1);
        const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
        out[y * w + x] = data[y * w + x] < mean - 4 ? 1 : 0;
      }
    }
    return out;
  }

  // ---- 2. Finder squares ------------------------------------------------------------------
  function ratioOk(c, tol = 0.5) {
    const total = c[0] + c[1] + c[2] + c[3] + c[4];
    if (total < 7) return false;
    const m = total / 7;
    const v = m * tol;
    return Math.abs(m - c[0]) < v && Math.abs(m - c[1]) < v && Math.abs(3 * m - c[2]) < 3 * v && Math.abs(m - c[3]) < v && Math.abs(m - c[4]) < v;
  }
  // Runs through (cx, cy) along (dx, dy); returns the centre along that line and the total, or null.
  function crossCheck(bin, w, h, cx, cy, dx, dy, maxRun) {
    const at = (k) => {
      const x = Math.round(cx + dx * k);
      const y = Math.round(cy + dy * k);
      return x < 0 || y < 0 || x >= w || y >= h ? -1 : bin[y * w + x];
    };
    if (at(0) !== 1) return null;
    const c = [0, 0, 0, 0, 0];
    let k = 0;
    while (at(k) === 1) {
      c[2]++;
      k--;
    }
    while (at(k) === 0 && c[1] <= maxRun) {
      c[1]++;
      k--;
    }
    while (at(k) === 1 && c[0] <= maxRun) {
      c[0]++;
      k--;
    }
    const start = k + 1;
    k = 1;
    while (at(k) === 1) {
      c[2]++;
      k++;
    }
    while (at(k) === 0 && c[3] <= maxRun) {
      c[3]++;
      k++;
    }
    while (at(k) === 1 && c[4] <= maxRun) {
      c[4]++;
      k++;
    }
    if (!c[0] || !c[1] || !c[3] || !c[4] || !ratioOk(c)) return null;
    const mid = start + c[0] + c[1] + c[2] / 2 - 0.5;
    return { x: cx + dx * mid, y: cy + dy * mid, total: c[0] + c[1] + c[2] + c[3] + c[4] };
  }
  function findFinders(bin, w, h) {
    const found = [];
    const step = Math.max(1, Math.floor(h / 240));
    for (let y = 0; y < h; y += step) {
      // Runs along the row, then every five in a row that start dark.
      const runs = [];
      let start = 0;
      for (let x = 1; x <= w; x++) {
        if (x === w || bin[y * w + x] !== bin[y * w + x - 1]) {
          runs.push({ dark: bin[y * w + start] === 1, start, len: x - start });
          start = x;
        }
      }
      for (let i = 0; i + 4 < runs.length; i++) {
        if (!runs[i].dark) continue;
        const c = [runs[i].len, runs[i + 1].len, runs[i + 2].len, runs[i + 3].len, runs[i + 4].len];
        check(c, runs[i + 2].start + runs[i + 2].len / 2, y);
      }
    }
    function check(c, cx, y) {
      if (!ratioOk(c)) return;
      const total = c[0] + c[1] + c[2] + c[3] + c[4];
      cx = Math.floor(cx);
      const v = crossCheck(bin, w, h, cx, y, 0, 1, total);
      if (!v) return;
      const hz = crossCheck(bin, w, h, cx, v.y, 1, 0, total);
      if (!hz) return;
      const d = crossCheck(bin, w, h, hz.x, v.y, 1, 1, total * 1.5);
      if (!d) return;
      const size = (hz.total + v.total) / 14;
      const px = hz.x;
      const py = v.y;
      for (const f of found) {
        if (Math.hypot(f.x - px, f.y - py) < Math.max(f.size, size) * 3 && Math.abs(f.size - size) < Math.max(f.size, size) * 0.6) {
          f.x = (f.x * f.n + px) / (f.n + 1);
          f.y = (f.y * f.n + py) / (f.n + 1);
          f.size = (f.size * f.n + size) / (f.n + 1);
          f.n++;
          return;
        }
      }
      found.push({ x: px, y: py, size, n: 1 });
    }
    return found;
  }

  // The three that make the best right-angled, equal-sided corner: { tl, tr, bl }.
  function pickThree(found) {
    const most = Math.max(...found.map((f) => f.n));
    const list = found.filter((f) => f.n >= Math.min(2, most) && f.n >= most * 0.25).sort((a, b) => b.n - a.n).slice(0, 8);
    let best = null;
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++)
        for (let k = j + 1; k < list.length; k++) {
          const p = [list[i], list[j], list[k]];
          const sizes = p.map((f) => f.size);
          if (Math.max(...sizes) > Math.min(...sizes) * 1.6) continue;
          const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
          const sides = [d(p[1], p[2]), d(p[0], p[2]), d(p[0], p[1])]; // opposite each
          const far = sides.indexOf(Math.max(...sides));
          const tl = p[far];
          let [tr, bl] = p.filter((_, n) => n !== far);
          const a = d(tl, tr);
          const b = d(tl, bl);
          const hyp = sides[far];
          const score = Math.abs(a - b) / Math.max(a, b) + Math.abs(hyp - Math.hypot(a, b)) / hyp + 0.3 / Math.min(...p.map((f) => f.n));
          if (score > 0.8) continue;
          if ((tr.x - tl.x) * (bl.y - tl.y) - (tr.y - tl.y) * (bl.x - tl.x) < 0) [tr, bl] = [bl, tr];
          if (!best || score < best.score) best = { tl, tr, bl, score };
        }
    return best;
  }

  // ---- 3–4. Perspective ---------------------------------------------------------------------
  // Homography from 4 source points to 4 destination points (solve 8×8).
  function homography(src, dst) {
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
      if (Math.abs(A[c][c]) < 1e-12) return null;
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
  // The alignment square near (ex, ey): a dark centre module, a light ring and a dark ring, measured
  // along the code's own axes (u, v: one module across and down). Searches wider if it isn't close.
  function findAlignment(bin, w, h, ex, ey, u, v) {
    const ms = (Math.hypot(u[0], u[1]) + Math.hypot(v[0], v[1])) / 2;
    const dark = (x, y) => {
      x = Math.round(x);
      y = Math.round(y);
      return x >= 0 && y >= 0 && x < w && y < h && bin[y * w + x] === 1;
    };
    const ring = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
    const looks = (cx, cy) => {
      if (!dark(cx, cy)) return 0;
      let ok = 0;
      for (const [a, b] of ring) {
        const dx = a * u[0] + b * v[0];
        const dy = a * u[1] + b * v[1];
        if (!dark(cx + dx, cy + dy)) ok++;
        if (dark(cx + 2 * dx, cy + 2 * dy)) ok++;
      }
      return ok;
    };
    for (const R of [4, 8, 14]) {
      const r = Math.ceil(R * ms);
      let best = null;
      const step = Math.max(1, Math.floor(ms / 3));
      for (let y = Math.round(ey - r); y <= ey + r; y += step)
        for (let x = Math.round(ex - r); x <= ex + r; x += step) {
          const score = looks(x, y);
          if (score < 15) continue;
          const dist = Math.hypot(x - ex, y - ey);
          if (!best || score > best.score || (score === best.score && dist < best.dist)) best = { x, y, score, dist };
        }
      if (best) {
        // Centre of the dark centre module.
        let sx = 0;
        let sy = 0;
        let n = 0;
        const r2 = Math.ceil(ms);
        for (let y = best.y - r2; y <= best.y + r2; y++)
          for (let x = best.x - r2; x <= best.x + r2; x++)
            if (dark(x, y) && Math.hypot(x - best.x, y - best.y) <= ms * 0.75) {
              sx += x;
              sy += y;
              n++;
            }
        return n ? { x: sx / n, y: sy / n } : best;
      }
    }
    return null;
  }

  // ---- 5. Reading the grid ---------------------------------------------------------------------
  const popcount = (x) => {
    let n = 0;
    while (x) {
      n += x & 1;
      x >>>= 1;
    }
    return n;
  };
  function readFormat(get, size) {
    let a = 0;
    let b = 0;
    const bitsA = [];
    for (let i = 0; i <= 5; i++) bitsA.push(get(8, i));
    bitsA.push(get(8, 7), get(8, 8), get(7, 8));
    for (let i = 9; i < 15; i++) bitsA.push(get(14 - i, 8));
    const bitsB = [];
    for (let i = 0; i < 8; i++) bitsB.push(get(size - 1 - i, 8));
    for (let i = 8; i < 15; i++) bitsB.push(get(8, size - 15 + i));
    bitsA.forEach((v, i) => (a |= (v ? 1 : 0) << i));
    bitsB.forEach((v, i) => (b |= (v ? 1 : 0) << i));
    let best = null;
    for (let e = 0; e < 4; e++)
      for (let m = 0; m < 8; m++) {
        const word = Q().formatWord(e, m);
        const d = Math.min(popcount(word ^ a), popcount(word ^ b));
        if (!best || d < best.d) best = { e, m, d };
      }
    return best && best.d <= 3 ? best : null;
  }
  function readVersion(get, size) {
    let a = 0;
    let b = 0;
    for (let i = 0; i < 18; i++) {
      const p = size - 11 + (i % 3);
      const q = Math.floor(i / 3);
      if (get(p, q)) a |= 1 << i;
      if (get(q, p)) b |= 1 << i;
    }
    let best = null;
    for (let v = 7; v <= 40; v++) {
      const word = Q().versionWord(v);
      const d = Math.min(popcount(word ^ a), popcount(word ^ b));
      if (!best || d < best.d) best = { v, d };
    }
    return best && best.d <= 3 ? best.v : null;
  }

  // Reed–Solomon: correct `block` (data + ecc, highest power first) in place; false if it can't.
  function rsCorrect(block, eccLen) {
    const { gf } = Q();
    const n = block.length;
    const S = [];
    let bad = false;
    for (let i = 0; i < eccLen; i++) {
      let s = 0;
      const a = gf.pow(i);
      for (let j = 0; j < n; j++) s = gf.mul(s, a) ^ block[j];
      S.push(s);
      if (s) bad = true;
    }
    if (!bad) return true;
    // Berlekamp–Massey: error locator Λ (lowest power first).
    let C = [1];
    let B = [1];
    let L = 0;
    let m = 1;
    let bb = 1;
    for (let k = 0; k < eccLen; k++) {
      let d = S[k];
      for (let i = 1; i <= L; i++) d ^= gf.mul(C[i] || 0, S[k - i]);
      if (d === 0) {
        m++;
        continue;
      }
      const T = C.slice();
      const coef = gf.div(d, bb);
      const need = B.length + m;
      while (C.length < need) C.push(0);
      for (let i = 0; i < B.length; i++) C[i + m] ^= gf.mul(coef, B[i]);
      if (2 * L <= k) {
        L = k + 1 - L;
        B = T;
        bb = d;
        m = 1;
      } else m++;
    }
    if (2 * L > eccLen) return false;
    const evalAt = (poly, x) => {
      let r = 0;
      for (let i = poly.length - 1; i >= 0; i--) r = gf.mul(r, x) ^ poly[i];
      return r;
    };
    // Ω = S·Λ mod x^eccLen
    const Om = new Array(eccLen).fill(0);
    for (let i = 0; i < eccLen; i++) for (let j = 0; j < C.length && i + j < eccLen; j++) Om[i + j] ^= gf.mul(S[i], C[j]);
    // Λ' (formal derivative: odd terms)
    const dC = [];
    for (let i = 1; i < C.length; i++) dC.push(i % 2 ? C[i] : 0);
    let fixed = 0;
    for (let j = 0; j < n; j++) {
      const p = n - 1 - j; // power of this byte
      const Xinv = gf.pow(-p);
      if (evalAt(C, Xinv) !== 0) continue;
      const X = gf.pow(p);
      const den = evalAt(dC, Xinv);
      if (!den) return false;
      block[j] ^= gf.mul(X, gf.div(evalAt(Om, Xinv), den));
      fixed++;
    }
    return fixed === L;
  }

  function decodeGrid(modules) {
    const size = modules.length;
    const get = (x, y) => modules[y][x];
    const fmt = readFormat(get, size);
    if (!fmt) return null;
    let ver = (size - 17) / 4;
    if (ver !== Math.round(ver) || ver < 1 || ver > 40) return null;
    if (ver >= 7) {
      const v = readVersion(get, size);
      if (v && v !== ver) return null;
    }
    const qr = Q();
    const { isFn } = qr.functionGrid(ver);
    const order = qr.zigzag(size, isFn);
    const mask = qr.MASKS[fmt.m];
    const rawCount = Math.floor(qr.rawModules(ver) / 8);
    const raw = new Array(rawCount).fill(0);
    for (let i = 0; i < rawCount * 8; i++) {
      const [x, y] = order[i];
      if (get(x, y) !== mask(x, y)) raw[i >> 3] |= 1 << (7 - (i & 7));
    }
    // De-interleave.
    const layout = qr.blockLayout(ver, fmt.e);
    const blocks = layout.map((b) => ({ dat: [], ecc: [], len: b.data, eccLen: b.ecc }));
    let k = 0;
    const maxData = Math.max(...layout.map((b) => b.data));
    for (let i = 0; i < maxData; i++) for (const b of blocks) if (i < b.len) b.dat.push(raw[k++]);
    for (let i = 0; i < layout[0].ecc; i++) for (const b of blocks) b.ecc.push(raw[k++]);
    const data = [];
    for (const b of blocks) {
      const all = b.dat.concat(b.ecc);
      if (!rsCorrect(all, b.eccLen)) return null;
      data.push(...all.slice(0, b.len));
    }
    return readSegments(data, ver);
  }
  const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  function readSegments(data, ver) {
    let pos = 0;
    const take = (n) => {
      let v = 0;
      for (let i = 0; i < n; i++, pos++) v = (v << 1) | ((data[pos >> 3] >> (7 - (pos & 7))) & 1);
      return v;
    };
    const total = data.length * 8;
    const bytes = [];
    let text = '';
    const flush = () => {
      if (bytes.length) text += new TextDecoder().decode(new Uint8Array(bytes.splice(0)));
    };
    const ccb = Q().charCountBits;
    while (pos + 4 <= total) {
      const mode = take(4);
      if (mode === 0) break;
      if (mode === 4) {
        const n = take(ccb('byte', ver));
        if (pos + n * 8 > total) return null;
        for (let i = 0; i < n; i++) bytes.push(take(8));
      } else if (mode === 2) {
        flush();
        let n = take(ccb('alnum', ver));
        for (; n >= 2; n -= 2) {
          const v = take(11);
          text += ALNUM[Math.floor(v / 45)] + ALNUM[v % 45];
        }
        if (n) text += ALNUM[take(6)];
      } else if (mode === 1) {
        flush();
        let n = take(ccb('numeric', ver));
        for (; n >= 3; n -= 3) text += String(take(10)).padStart(3, '0');
        if (n === 2) text += String(take(7)).padStart(2, '0');
        else if (n === 1) text += String(take(4));
      } else if (mode === 7) {
        take(8); // ECI: assume UTF-8
      } else return null;
    }
    const all = bytes.slice();
    flush();
    return { text, bytes: all, version: ver };
  }

  function decode(img) {
    const { w, h } = img;
    const bin = binarise(img);
    const found = findFinders(bin, w, h);
    if (found.length < 3) return null;
    const three = pickThree(found);
    if (!three) return null;
    const { tl, tr, bl } = three;
    const d1 = Math.hypot(tr.x - tl.x, tr.y - tl.y);
    const d2 = Math.hypot(bl.x - tl.x, bl.y - tl.y);
    // Module size measured along the code's own axes (a turned code looks wider across a row).
    const along = (f, to, d) => {
      const r = crossCheck(bin, w, h, Math.round(f.x), Math.round(f.y), (to.x - f.x) / d, (to.y - f.y) / d, f.size * 10);
      return r ? r.total / 7 : f.size;
    };
    const m1 = (along(tl, tr, d1) + along(tr, tl, d1)) / 2;
    const m2 = (along(tl, bl, d2) + along(bl, tl, d2)) / 2;
    const ms = (m1 + m2) / 2;
    const est = Math.round((d1 / m1 + d2 / m2) / 2) + 7;
    // Try the nearest sizes of the form 4v + 17.
    const sizes = [];
    for (let s = 21; s <= 177; s += 4) sizes.push(s);
    sizes.sort((a, b) => Math.abs(a - est) - Math.abs(b - est));
    for (const size of sizes.slice(0, 4)) {
      const res = tryGrid(bin, w, h, tl, tr, bl, size, ms);
      if (res) return res;
    }
    return null;
  }
  function tryGrid(bin, w, h, tl, tr, bl, size, ms) {
    const brx = tr.x - tl.x + bl.x;
    const bry = tr.y - tl.y + bl.y;
    let src = [[3.5, 3.5], [size - 3.5, 3.5], [3.5, size - 3.5], [size - 3.5, size - 3.5]];
    let dst = [[tl.x, tl.y], [tr.x, tr.y], [bl.x, bl.y], [brx, bry]];
    if (size > 21) {
      const k = 1 - 3 / (size - 7);
      const ex = tl.x + k * (brx - tl.x);
      const ey = tl.y + k * (bry - tl.y);
      const u = [(tr.x - tl.x) / (size - 7), (tr.y - tl.y) / (size - 7)];
      const v = [(bl.x - tl.x) / (size - 7), (bl.y - tl.y) / (size - 7)];
      const a = findAlignment(bin, w, h, ex, ey, u, v);
      if (a) {
        src[3] = [size - 6.5, size - 6.5];
        dst[3] = [a.x, a.y];
      }
    }
    const map = homography(src, dst);
    if (!map) return null;
    const grid = [];
    for (let y = 0; y < size; y++) {
      const row = [];
      for (let x = 0; x < size; x++) {
        const [px, py] = map(x + 0.5, y + 0.5);
        const ix = Math.round(px);
        const iy = Math.round(py);
        row.push(ix >= 0 && iy >= 0 && ix < w && iy < h && bin[iy * w + ix] === 1);
      }
      grid.push(row);
    }
    // Where the code is in the picture: module positions (src) and where they were found (dst).
    const geo = (res, mirrored) => res && Object.assign(res, { size, src, dst, mirrored });
    const res = decodeGrid(grid);
    if (res) return geo(res, false);
    // A mirrored picture (a selfie camera showing a screen): read it transposed.
    return geo(decodeGrid(grid[0].map((_, x) => grid.map((r) => r[x]))), true);
  }

  DM.QRRead = { gray, decode, decodeGrid, rsCorrect, binarise, findFinders };
})();
