// DM.Calibrate: where a camera is, for filming with two phones.
//
// With the sheet: a printed QR code of known size (`SHEET`, print/calibration.html), held up straight where the
// dancer will be, facing between the two phones (lying on the floor it would look too thin from a phone a few
// metres away to read). Each phone finds it (DM.QRRead gives four points of the code in the picture), and from the
// plane's homography we get the camera's focal length (when the view is slanted enough) and its position and turn
// relative to the sheet. The sheet's centre is the world's origin, y is up (the page's top edge level); the floor
// is found later from the feet.
//
// Without the sheet (`fromBodies`): the tracker's 3D body points are in each camera's own axes, so lining up the
// same body seen by both cameras gives how one camera is turned from the other, and the body's size in the picture
// gives how far away it is.
//
//   DM.Calibrate.SHEET                         { mm, text }
//   DM.Calibrate.sheetCode()                   the QR code for the sheet (DM.QR.encode result)
//   DM.Calibrate.fromImage(gray) → cam | null  cam = { f, cx, cy, w, h, R (world→camera rows), t, position, focalFrom }
//   DM.Calibrate.fromQR(read, w, h) → cam      the same, from a DM.QRRead result
//   DM.Calibrate.project(cam, [x, y, z]) → [u, v]     a world point in the picture (pixels)
//   DM.Calibrate.fromBodies(frames, { fA, fB }) → { R, t, n }   camera B's axes and position in camera A's (metres)
//   DM.Calibrate.guessFocal(w, h)              a phone's usual focal length in pixels
// Camera axes: x right in the picture, y down, z forwards (into the scene).
(function () {
  const DM = (window.DM = window.DM || {});

  // The sheet (A4, mm): a QR code (it says what the sheet is and its sizes) in the middle of a thick
  // black frame. The code finds the sheet; the frame's inside edge, much bigger and with long straight edges to fit
  // lines to, gives its exact place. Both are centred on the page.
  const SHEET = { qr: 150, inner: [176, 263], band: 10, text: 'DMCAL2:150:176:263' };
  const sheetCode = () => DM.QR.encode(SHEET.text, { ecl: 'M' });
  function sheetFrom(text) {
    const m = String(text).match(/^DMCAL2:(\d+):(\d+):(\d+)$/);
    return m ? { qr: +m[1] / 1000, inner: [+m[2] / 1000, +m[3] / 1000] } : null;
  }
  // A phone's main camera films about 63° across the long side of a 16:9 video.
  const guessFocal = (w, h) => 0.816 * Math.max(w, h);

  // ---- Small linear algebra ---------------------------------------------------------------------
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => Math.hypot(a[0], a[1], a[2]);
  const unit = (a) => scale(a, 1 / (norm(a) || 1));
  const mulMV = (M, v) => [dot(M[0], v), dot(M[1], v), dot(M[2], v)];
  const transpose = (M) => [0, 1, 2].map((i) => [M[0][i], M[1][i], M[2][i]]);
  const mulMM = (A, B) => {
    const Bt = transpose(B);
    return A.map((r) => Bt.map((c) => dot(r, c)));
  };

  // Homography (3×3, h33 = 1) from four or more point pairs, least squares through the normal equations.
  function homography(src, dst) {
    const AtA = Array.from({ length: 8 }, () => new Array(8).fill(0));
    const Atb = new Array(8).fill(0);
    const addRow = (row, b) => {
      for (let i = 0; i < 8; i++) {
        Atb[i] += row[i] * b;
        for (let j = 0; j < 8; j++) AtA[i][j] += row[i] * row[j];
      }
    };
    for (let i = 0; i < src.length; i++) {
      const [x, y] = src[i];
      const [u, v] = dst[i];
      addRow([x, y, 1, 0, 0, 0, -u * x, -u * y], u);
      addRow([0, 0, 0, x, y, 1, -v * x, -v * y], v);
    }
    const h = solve(AtA, Atb);
    if (!h) return null;
    return [
      [h[0], h[1], h[2]],
      [h[3], h[4], h[5]],
      [h[6], h[7], 1],
    ];
  }
  function solve(A, b) {
    const n = b.length;
    const M = A.map((r, i) => r.concat([b[i]]));
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = M[r][c] / M[c][c];
        for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    return M.map((r, i) => r[n] / r[i]);
  }

  // ---- From the sheet -------------------------------------------------------------------------
  // Sheet axes (metres): X along the page's top edge, Y down the page, Z into the page.
  // World: x = X, y = −Y (up), z = −Z (out of the page, towards whoever reads it).
  const SHEET_TO_WORLD = [
    [1, 0, 0],
    [0, -1, 0],
    [0, 0, -1],
  ];
  function fromQR(read, w, h, { focal = null, gray = null } = {}) {
    const sheet = read && sheetFrom(read.text);
    if (!sheet) return null;
    const side = sheet.qr;
    const size = read.size;
    let src = read.src.map(([x, y]) => (read.mirrored ? [y, x] : [x, y])).map(([x, y]) => [(x / size - 0.5) * side, (y / size - 0.5) * side]);
    let pix = read.dst;
    // The frame's inside corners, found exactly (when the picture is given).
    if (gray) {
      const [fw, fh] = sheet.inner;
      const box = [[-fw / 2, -fh / 2], [fw / 2, -fh / 2], [fw / 2, fh / 2], [-fw / 2, fh / 2]];
      // Twice: the second time from where the first found the frame (closer than the code's guess).
      let corners = findFrame(gray, homography(src, pix), sheet.inner, 12);
      if (corners) corners = findFrame(gray, homography(box, corners), sheet.inner, 4) || corners;
      if (corners) {
        const [fw, fh] = sheet.inner;
        src = [[-fw / 2, -fh / 2], [fw / 2, -fh / 2], [fw / 2, fh / 2], [-fw / 2, fh / 2]];
        pix = corners;
      }
    }
    const cx = w / 2;
    const cy = h / 2;
    const dst = pix.map(([u, v]) => [u - cx, v - cy]);
    const H = homography(src, dst);
    if (!H) return null;
    // Focal length from the plane (square pixels, centred): h1ᵀωh2 = 0 and h1ᵀωh1 = h2ᵀωh2, ω = diag(a, a, 1).
    const [h1, h2] = [0, 1].map((c) => [H[0][c], H[1][c], H[2][c]]);
    const c1 = h1[0] * h2[0] + h1[1] * h2[1];
    const d1 = h1[2] * h2[2];
    const c2 = h1[0] * h1[0] + h1[1] * h1[1] - h2[0] * h2[0] - h2[1] * h2[1];
    const d2 = h1[2] * h1[2] - h2[2] * h2[2];
    const a = -(c1 * d1 + c2 * d2) / (c1 * c1 + c2 * c2);
    let f = focal;
    let focalFrom = focal ? 'given' : 'guess';
    if (!f) {
      // The plane only tells the focal length when it's seen at a slant (straight on, any focal length fits):
      // use it past 30° (judged with the usual focal length), otherwise the usual one.
      const est = a > 0 ? 1 / Math.sqrt(a) : 0;
      const long = Math.max(w, h);
      f = guessFocal(w, h);
      const n = unit(cross([h1[0] / f, h1[1] / f, h1[2]], [h2[0] / f, h2[1] / f, h2[2]]));
      const slant = (Math.acos(Math.abs(n[2])) * 180) / Math.PI;
      if (slant > 30 && est > 0.45 * long && est < 1.8 * long) {
        f = est;
        focalFrom = 'sheet';
      }
    }
    // K⁻¹H = λ[r1 r2 t]
    const Kinv = (col) => [col[0] / f, col[1] / f, col[2]];
    const b1 = Kinv(h1);
    const b2 = Kinv(h2);
    const b3 = Kinv([H[0][2], H[1][2], H[2][2]]);
    let lambda = 2 / (norm(b1) + norm(b2));
    if (b3[2] * lambda < 0) lambda = -lambda; // the sheet is in front of the camera
    let r1 = scale(b1, lambda);
    let r2 = scale(b2, lambda);
    const t = scale(b3, lambda);
    // Make the turn exactly a rotation (split the error between the two columns).
    const mid = unit(add(unit(r1), unit(r2)));
    const perp = unit(cross(mid, cross(r1, r2)));
    r1 = unit(add(mid, perp));
    r2 = unit(sub(mid, perp));
    const r3 = cross(r1, r2);
    const Rs = [
      [r1[0], r2[0], r3[0]],
      [r1[1], r2[1], r3[1]],
      [r1[2], r2[2], r3[2]],
    ]; // sheet → camera
    const R = mulMM(Rs, transpose(SHEET_TO_WORLD)); // world → camera
    const position = scale(mulMV(transpose(R), t), -1);
    const cam = { f, cx, cy, w, h, R, t, position, focalFrom, frame: pix.length === 4 && src[0][0] !== src[1][0] && gray ? true : false };
    let e = 0;
    src.forEach((p, i) => {
      const [u, v] = project(cam, mulMV(SHEET_TO_WORLD, [p[0], p[1], 0]));
      e = Math.max(e, Math.hypot(u - pix[i][0], v - pix[i][1]));
    });
    cam.error = e;
    return cam;
  }

  // The frame's inside edge: from where the code says it should be, look across each side for the step from black
  // (outside) to white (inside), fit a straight line to each side, and meet the lines at the corners.
  function findFrame(gray, H0, [fw, fh], searchMM = 7) {
    if (!H0) return null;
    const map = (x, y) => {
      const z = H0[2][0] * x + H0[2][1] * y + H0[2][2];
      return [(H0[0][0] * x + H0[0][1] * y + H0[0][2]) / z, (H0[1][0] * x + H0[1][1] * y + H0[1][2]) / z];
    };
    const { w, h, data } = gray;
    const at = (x, y) => {
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      if (x0 < 0 || y0 < 0 || x0 + 1 >= w || y0 + 1 >= h) return null;
      const fx = x - x0;
      const fy = y - y0;
      const i = y0 * w + x0;
      return (data[i] * (1 - fx) + data[i + 1] * fx) * (1 - fy) + (data[i + w] * (1 - fx) + data[i + w + 1] * fx) * fy;
    };
    const sides = [
      [[-fw / 2, -fh / 2], [fw / 2, -fh / 2], [0, -1]], // top: outwards is up the page
      [[fw / 2, -fh / 2], [fw / 2, fh / 2], [1, 0]],
      [[fw / 2, fh / 2], [-fw / 2, fh / 2], [0, 1]],
      [[-fw / 2, fh / 2], [-fw / 2, -fh / 2], [-1, 0]],
    ];
    const lines = [];
    for (const [a, b, out] of sides) {
      const pts = [];
      for (let k = 1; k < 24; k++) {
        const s = k / 24;
        const x = a[0] + (b[0] - a[0]) * s;
        const y = a[1] + (b[1] - a[1]) * s;
        const p = map(x, y);
        const q = map(x + out[0] * 0.005, y + out[1] * 0.005); // 5 mm outwards
        let n = [q[0] - p[0], q[1] - p[1]];
        const mmPx = Math.hypot(n[0], n[1]) / 5; // pixels per mm across this side
        if (!(mmPx > 0.05)) continue;
        n = [n[0] / (mmPx * 5), n[1] / (mmPx * 5)];
        const R = Math.max(4, Math.min(60, mmPx * searchMM)); // search ± so many mm
        let best = 0;
        let bestS = null;
        const d = [];
        for (let t = -R; t <= R; t += 0.5) {
          const g1 = at(p[0] + n[0] * (t - 1), p[1] + n[1] * (t - 1));
          const g2 = at(p[0] + n[0] * (t + 1), p[1] + n[1] * (t + 1));
          const v = g1 === null || g2 === null ? 0 : g1 - g2; // brighter inside, darker outside
          d.push(v);
          if (v > best) {
            best = v;
            bestS = d.length - 1;
          }
        }
        if (bestS === null || best < 30 || bestS === 0 || bestS === d.length - 1) continue;
        const y0 = d[bestS - 1];
        const y2 = d[bestS + 1];
        const den = y0 - 2 * best + y2;
        const sub = den < 0 ? (0.5 * (y0 - y2)) / den : 0;
        const t = -R + (bestS + sub) * 0.5;
        pts.push([p[0] + n[0] * t, p[1] + n[1] * t]);
      }
      const line = fitLine(pts);
      if (!line) return null;
      lines.push(line);
    }
    const corners = [];
    for (let i = 0; i < 4; i++) {
      const c = meet(lines[(i + 3) % 4], lines[i]);
      if (!c) return null;
      corners.push(c);
    }
    // top-left, top-right, bottom-right, bottom-left
    return corners;
  }
  // A straight line through points (least squares across the line), dropping stray points once: { p, d } (a point, a direction).
  function fitLine(pts) {
    const fit = (ps) => {
      if (ps.length < 5) return null;
      let mx = 0;
      let my = 0;
      for (const [x, y] of ps) {
        mx += x;
        my += y;
      }
      mx /= ps.length;
      my /= ps.length;
      let sxx = 0;
      let sxy = 0;
      let syy = 0;
      for (const [x, y] of ps) {
        sxx += (x - mx) * (x - mx);
        sxy += (x - mx) * (y - my);
        syy += (y - my) * (y - my);
      }
      const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
      return { p: [mx, my], d: [Math.cos(ang), Math.sin(ang)] };
    };
    let l = fit(pts);
    if (!l) return null;
    const dist = (q) => Math.abs((q[0] - l.p[0]) * l.d[1] - (q[1] - l.p[1]) * l.d[0]);
    const kept = pts.filter((q) => dist(q) < 1.5);
    return kept.length >= pts.length * 0.6 ? fit(kept) : l;
  }
  function meet(a, b) {
    const den = a.d[0] * b.d[1] - a.d[1] * b.d[0];
    if (Math.abs(den) < 1e-9) return null;
    const s = ((b.p[0] - a.p[0]) * b.d[1] - (b.p[1] - a.p[1]) * b.d[0]) / den;
    return [a.p[0] + a.d[0] * s, a.p[1] + a.d[1] * s];
  }
  function project(cam, p) {
    const c = add(mulMV(cam.R, p), cam.t);
    return [cam.cx + (cam.f * c[0]) / c[2], cam.cy + (cam.f * c[1]) / c[2]];
  }
  function fromImage(gray, opts) {
    const read = DM.QRRead.decode(gray);
    return read ? fromQR(read, gray.w, gray.h, Object.assign({ gray }, opts)) : null;
  }

  // ---- From the dancer's body ----------------------------------------------------------------------
  // frames: [{ a: world points seen by A, b: by B, ai: picture points of A, bi: of B }], each 33 points like the
  // tracker's ({ x, y, z, visibility }; world in metres from the hips, x right, y down, z away; picture 0–1).
  // A turn that best maps B's body onto A's (Horn's method, all frames together), then where B is.
  const TORSO = [11, 12, 23, 24];
  const USE = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
  function fromBodies(frames, { fA, fB, wA = 1, hA = 1, wB = 1, hB = 1 } = {}) {
    const S = Array.from({ length: 3 }, () => [0, 0, 0]);
    let n = 0;
    for (const fr of frames) {
      for (const i of USE) {
        const p = fr.a[i];
        const q = fr.b[i];
        if (!p || !q || (p.visibility ?? 1) < 0.6 || (q.visibility ?? 1) < 0.6) continue;
        const pa = [p.x, p.y, p.z];
        const qb = [q.x, q.y, q.z];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r][c] += qb[r] * pa[c];
        n++;
      }
    }
    if (n < 20) return null;
    const R = hornRotation(S); // camera B axes → camera A axes
    // Where the hips are in each camera, from the body's size in the picture.
    const ts = [];
    const fa = fA || guessFocal(wA, hA);
    const fb = fB || guessFocal(wB, hB);
    for (const fr of frames) {
      const pa = hipsInCamera(fr.a, fr.ai, fa, wA, hA);
      const pb = hipsInCamera(fr.b, fr.bi, fb, wB, hB);
      if (pa && pb) ts.push(sub(pa, mulMV(R, pb)));
    }
    if (!ts.length) return null;
    const med = (k) => ts.map((t) => t[k]).sort((x, y) => x - y)[Math.floor(ts.length / 2)];
    return { R, t: [med(0), med(1), med(2)], n: ts.length };
  }
  // The hips' position in camera axes: their direction in the picture, at the distance the body's size says.
  function hipsInCamera(world, img, f, w, h) {
    const ok = (i) => world[i] && img[i] && (world[i].visibility ?? 1) > 0.6;
    if (!TORSO.every(ok)) return null;
    const mid = (pts, a, b) => [(pts[a].x + pts[b].x) / 2, (pts[a].y + pts[b].y) / 2, ((pts[a].z || 0) + (pts[b].z || 0)) / 2];
    const lenW = norm(sub(mid(world, 11, 12), mid(world, 23, 24)));
    const si = mid(img, 11, 12);
    const hi = mid(img, 23, 24);
    const lenPx = Math.hypot((si[0] - hi[0]) * w, (si[1] - hi[1]) * h);
    if (lenPx < 1) return null;
    const d = (f * lenW) / lenPx;
    const ray = [(hi[0] * w - w / 2) / f, (hi[1] * h - h / 2) / f, 1];
    return scale(ray, d);
  }
  // Horn's closed form: the rotation R maximising Σ pᵀ R q, from S = Σ q pᵀ.
  function hornRotation(S) {
    const [[Sxx, Sxy, Sxz], [Syx, Syy, Syz], [Szx, Szy, Szz]] = S;
    const N = [
      [Sxx + Syy + Szz, Syz - Szy, Szx - Sxz, Sxy - Syx],
      [Syz - Szy, Sxx - Syy - Szz, Sxy + Syx, Szx + Sxz],
      [Szx - Sxz, Sxy + Syx, -Sxx + Syy - Szz, Syz + Szy],
      [Sxy - Syx, Szx + Sxz, Syz + Szy, -Sxx - Syy + Szz],
    ];
    const q = topEigenvector(N); // [w, x, y, z]
    const [w, x, y, z] = q;
    return [
      [w * w + x * x - y * y - z * z, 2 * (x * y - w * z), 2 * (x * z + w * y)],
      [2 * (x * y + w * z), w * w - x * x + y * y - z * z, 2 * (y * z - w * x)],
      [2 * (x * z - w * y), 2 * (y * z + w * x), w * w - x * x - y * y + z * z],
    ];
  }
  // Jacobi eigen-decomposition of a symmetric 4×4; the eigenvector of the largest eigenvalue.
  function topEigenvector(A0) {
    const A = A0.map((r) => r.slice());
    const V = [0, 1, 2, 3].map((i) => [0, 1, 2, 3].map((j) => (i === j ? 1 : 0)));
    for (let sweep = 0; sweep < 50; sweep++) {
      let off = 0;
      for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) off += A[p][q] * A[p][q];
      if (off < 1e-20) break;
      for (let p = 0; p < 4; p++)
        for (let q = p + 1; q < 4; q++) {
          if (Math.abs(A[p][q]) < 1e-15) continue;
          const theta = (A[q][q] - A[p][p]) / (2 * A[p][q]);
          const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
          const c = 1 / Math.sqrt(t * t + 1);
          const s = t * c;
          for (let k = 0; k < 4; k++) {
            const akp = A[k][p];
            const akq = A[k][q];
            A[k][p] = c * akp - s * akq;
            A[k][q] = s * akp + c * akq;
          }
          for (let k = 0; k < 4; k++) {
            const apk = A[p][k];
            const aqk = A[q][k];
            A[p][k] = c * apk - s * aqk;
            A[q][k] = s * apk + c * aqk;
          }
          for (let k = 0; k < 4; k++) {
            const vkp = V[k][p];
            const vkq = V[k][q];
            V[k][p] = c * vkp - s * vkq;
            V[k][q] = s * vkp + c * vkq;
          }
        }
    }
    let best = 0;
    for (let i = 1; i < 4; i++) if (A[i][i] > A[best][best]) best = i;
    return unit4([V[0][best], V[1][best], V[2][best], V[3][best]]);
  }
  const unit4 = (q) => {
    const l = Math.hypot(...q) || 1;
    return q.map((x) => x / l);
  };

  // Look for the sheet in a playing <video> for up to `seconds`; the camera found, with its focal length also as a
  // share of the picture's width (`fx`), so it fits the same camera filming at another size.
  async function search(video, { seconds = 6, isCancelled = () => false } = {}) {
    const canvas = document.createElement('canvas');
    const g = canvas.getContext('2d', { willReadFrequently: true });
    const until = performance.now() + seconds * 1000;
    while (performance.now() < until && !isCancelled()) {
      if (video.videoWidth) {
        const w = video.videoWidth;
        const h = video.videoHeight;
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        g.drawImage(video, 0, 0, w, h);
        const cam = fromImage(DM.QRRead.gray(g.getImageData(0, 0, w, h)));
        if (cam && cam.frame) return Object.assign(cam, { fx: cam.f / w });
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    return null;
  }
  // How two found cameras stand: the distance between them and the angle between where they look.
  function between(a, b) {
    const d = norm(sub(a.position, b.position));
    const ang = (Math.acos(Math.max(-1, Math.min(1, dot(a.R[2], b.R[2])))) * 180) / Math.PI;
    return { distance: d, angle: ang };
  }

  DM.Calibrate = {
    search,
    between,
    SHEET,
    sheetCode,
    sheetFrom,
    guessFocal,
    fromImage,
    fromQR,
    project,
    fromBodies,
    homography,
    hornRotation,
    SHEET_TO_WORLD,
    m: { mulMV, mulMM, transpose, cross, dot, unit, sub, add, scale, norm },
  };
})();
