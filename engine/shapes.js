// Shape generators. Each returns a plain mesh:
//   { positions: number[], normals: number[], indices: number[] }
// Shapes are made in their own space and moved with transform().
// Everything is built from a lathe (a profile spun round the Y axis)
// except the rounded box.
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3, q } = DM.Math;

  // profile: [{ r, y, nr?, ny? }] from bottom to top. nr/ny is the 2D
  // outward normal; if missing it is worked out from the neighbours.
  function lathe(profile, segs = 24) {
    const n = profile.length;
    const pts = profile.map((p, i) => {
      if (p.nr !== undefined) return p;
      const a = profile[Math.max(0, i - 1)];
      const b = profile[Math.min(n - 1, i + 1)];
      const tr = b.r - a.r;
      const ty = b.y - a.y;
      const l = Math.hypot(tr, ty) || 1;
      return { r: p.r, y: p.y, nr: ty / l, ny: -tr / l };
    });
    const positions = [];
    const normals = [];
    const indices = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= segs; j++) {
        const phi = (j / segs) * Math.PI * 2;
        const c = Math.cos(phi);
        const s = Math.sin(phi);
        positions.push(pts[i].r * c, pts[i].y, pts[i].r * s);
        normals.push(pts[i].nr * c, pts[i].ny, pts[i].nr * s);
      }
    }
    const row = segs + 1;
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < segs; j++) {
        const a = i * row + j;
        const b = a + row;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    return orient({ positions, normals, indices });
  }

  // A capsule from y=0 (radius r1) to y=len (radius r2).
  function capsule(r1, r2, len, segs = 20, rings = 6) {
    const a = Math.asin(DM.Math.clamp((r1 - r2) / Math.max(len, 1e-4), -1, 1));
    const prof = [];
    for (let k = 0; k <= rings; k++) {
      const t = -Math.PI / 2 + (a + Math.PI / 2) * (k / rings);
      prof.push({ r: r1 * Math.cos(t), y: r1 * Math.sin(t), nr: Math.cos(t), ny: Math.sin(t) });
    }
    for (let k = 0; k <= rings; k++) {
      const t = a + (Math.PI / 2 - a) * (k / rings);
      prof.push({ r: r2 * Math.cos(t), y: len + r2 * Math.sin(t), nr: Math.cos(t), ny: Math.sin(t) });
    }
    return lathe(prof, segs);
  }

  function ellipsoid(rx, ry, rz, segs = 24, rings = 14) {
    const prof = [];
    for (let k = 0; k <= rings; k++) {
      const t = -Math.PI / 2 + Math.PI * (k / rings);
      prof.push({ r: Math.cos(t), y: Math.sin(t), nr: Math.cos(t), ny: Math.sin(t) });
    }
    return scale(lathe(prof, segs), [rx, ry, rz]);
  }

  // An open cone, top radius at y=0 down to bottom radius at y=-len.
  // Good for skirts, sleeves and brims. Draw it double-sided.
  function flare(rTop, rBottom, len, segs = 28, rings = 4) {
    const prof = [];
    for (let k = 0; k <= rings; k++) {
      const t = k / rings;
      prof.push({ r: rBottom + (rTop - rBottom) * t, y: -len + len * t });
    }
    return lathe(prof, segs);
  }

  // Box with half sizes hx, hy, hz and rounded edges of radius r.
  function roundedBox(hx, hy, hz, r, edgeSteps = 4, flatSteps = 2) {
    const h = [hx, hy, hz];
    r = Math.max(0.001, Math.min(r, hx, hy, hz));
    const inner = h.map((v) => v - r);
    // Coordinates along one axis, spaced so the rounded edge gets even angles.
    const coords = (axis) => {
      const hi = inner[axis];
      const out = [];
      for (let k = edgeSteps; k >= 1; k--) out.push(-hi - r * Math.tan((Math.PI / 4) * (k / edgeSteps)));
      for (let k = 0; k <= flatSteps; k++) out.push(-hi + (2 * hi * k) / flatSteps);
      for (let k = 1; k <= edgeSteps; k++) out.push(hi + r * Math.tan((Math.PI / 4) * (k / edgeSteps)));
      return out;
    };
    const positions = [];
    const normals = [];
    const indices = [];
    for (let axis = 0; axis < 3; axis++) {
      const u = (axis + 1) % 3;
      const w = (axis + 2) % 3;
      const cu = coords(u);
      const cw = coords(w);
      for (const sign of [-1, 1]) {
        const base = positions.length / 3;
        for (const a of cu) {
          for (const b of cw) {
            const v = [0, 0, 0];
            v[axis] = sign * h[axis];
            v[u] = a;
            v[w] = b;
            const inn = v.map((x, i) => DM.Math.clamp(x, -inner[i], inner[i]));
            let nrm = v3.sub(v, inn);
            if (v3.len(nrm) < 1e-9) nrm[axis] = sign;
            nrm = v3.norm(nrm);
            positions.push(inn[0] + nrm[0] * r, inn[1] + nrm[1] * r, inn[2] + nrm[2] * r);
            normals.push(nrm[0], nrm[1], nrm[2]);
          }
        }
        const row = cw.length;
        for (let i = 0; i < cu.length - 1; i++) {
          for (let j = 0; j < row - 1; j++) {
            const a = base + i * row + j;
            indices.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
          }
        }
      }
    }
    return orient({ positions, normals, indices });
  }

  // A flat disc facing up, for floors and shadows.
  function disc(radius, segs = 48) {
    const positions = [0, 0, 0];
    const normals = [0, 1, 0];
    const indices = [];
    for (let j = 0; j <= segs; j++) {
      const phi = (j / segs) * Math.PI * 2;
      positions.push(Math.cos(phi) * radius, 0, Math.sin(phi) * radius);
      normals.push(0, 1, 0);
      if (j > 0) indices.push(0, j, j + 1);
    }
    return orient({ positions, normals, indices });
  }

  // Make every triangle wind anticlockwise when seen from its normals' side.
  function orient(mesh) {
    const P = mesh.positions;
    const N = mesh.normals;
    const I = mesh.indices;
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = [I[t], I[t + 1], I[t + 2]];
      const pa = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]];
      const e1 = v3.sub([P[b * 3], P[b * 3 + 1], P[b * 3 + 2]], pa);
      const e2 = v3.sub([P[c * 3], P[c * 3 + 1], P[c * 3 + 2]], pa);
      const fn = v3.cross(e1, e2);
      const vn = [
        N[a * 3] + N[b * 3] + N[c * 3],
        N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1],
        N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2],
      ];
      if (v3.dot(fn, vn) < 0) {
        I[t + 1] = c;
        I[t + 2] = b;
      }
    }
    return mesh;
  }

  function scale(mesh, s) {
    const P = mesh.positions;
    const N = mesh.normals;
    for (let i = 0; i < P.length; i += 3) {
      P[i] *= s[0];
      P[i + 1] *= s[1];
      P[i + 2] *= s[2];
      const n = v3.norm([N[i] / s[0], N[i + 1] / s[1], N[i + 2] / s[2]]);
      N[i] = n[0];
      N[i + 1] = n[1];
      N[i + 2] = n[2];
    }
    return orient(mesh);
  }

  // Rotate (quaternion) then move.
  function transform(mesh, rot, move) {
    const P = mesh.positions;
    const N = mesh.normals;
    for (let i = 0; i < P.length; i += 3) {
      const p = q.rotate(rot, [P[i], P[i + 1], P[i + 2]]);
      const n = q.rotate(rot, [N[i], N[i + 1], N[i + 2]]);
      P[i] = p[0] + move[0];
      P[i + 1] = p[1] + move[1];
      P[i + 2] = p[2] + move[2];
      N[i] = n[0];
      N[i + 1] = n[1];
      N[i + 2] = n[2];
    }
    return mesh;
  }

  // Centre and radius of a sphere that holds the mesh (for tap picking).
  function bounds(mesh) {
    const P = mesh.positions;
    const n = P.length / 3 || 1;
    let c = [0, 0, 0];
    for (let i = 0; i < P.length; i += 3) c = v3.add(c, [P[i], P[i + 1], P[i + 2]]);
    c = v3.scale(c, 1 / n);
    let r = 0;
    for (let i = 0; i < P.length; i += 3) r = Math.max(r, v3.len(v3.sub([P[i], P[i + 1], P[i + 2]], c)));
    return { centre: c, radius: r };
  }

  DM.Shapes = { lathe, capsule, ellipsoid, flare, roundedBox, disc, transform, scale, bounds };
})();
