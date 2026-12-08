// Small vector, quaternion and matrix helpers.
// Vectors are [x, y, z]. Quaternions are [x, y, z, w].
// Matrices are column-major Float32Array(16), as WebGL expects.
// World: Y up, the character faces +Z, so its left is +X.
(function () {
  const DM = (window.DM = window.DM || {});

  const v3 = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm(a) {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  };

  const q = {
    ident: () => [0, 0, 0, 1],
    axisAngle(axis, angle) {
      const n = v3.norm(axis);
      const s = Math.sin(angle / 2);
      return [n[0] * s, n[1] * s, n[2] * s, Math.cos(angle / 2)];
    },
    mul(a, b) {
      return [
        a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
        a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
        a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
        a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
      ];
    },
    normalise(a) {
      const l = Math.hypot(a[0], a[1], a[2], a[3]) || 1;
      return [a[0] / l, a[1] / l, a[2] / l, a[3] / l];
    },
    // Radians. Applied Z first, then Y, then X (q = qx * qy * qz).
    euler(x, y, z) {
      return q.mul(q.mul(q.axisAngle([1, 0, 0], x), q.axisAngle([0, 1, 0], y)), q.axisAngle([0, 0, 1], z));
    },
    rotate(r, v) {
      const u = [r[0], r[1], r[2]];
      const t = v3.scale(v3.cross(u, v), 2);
      return v3.add(v3.add(v, v3.scale(t, r[3])), v3.cross(u, t));
    },
    // Shortest rotation taking direction a onto direction b.
    fromTo(a, b) {
      const na = v3.norm(a);
      const nb = v3.norm(b);
      const d = v3.dot(na, nb);
      if (d > 0.999999) return q.ident();
      if (d < -0.999999) {
        let axis = v3.cross([1, 0, 0], na);
        if (v3.len(axis) < 1e-6) axis = v3.cross([0, 1, 0], na);
        return q.axisAngle(axis, Math.PI);
      }
      const c = v3.cross(na, nb);
      return q.normalise([c[0], c[1], c[2], 1 + d]);
    },
    slerp(a, b, t) {
      let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
      let bb = b;
      if (d < 0) {
        d = -d;
        bb = [-b[0], -b[1], -b[2], -b[3]];
      }
      if (d > 0.9995) {
        return q.normalise([
          a[0] + (bb[0] - a[0]) * t, a[1] + (bb[1] - a[1]) * t,
          a[2] + (bb[2] - a[2]) * t, a[3] + (bb[3] - a[3]) * t,
        ]);
      }
      const th = Math.acos(d);
      const s = Math.sin(th);
      const wa = Math.sin((1 - t) * th) / s;
      const wb = Math.sin(t * th) / s;
      return [a[0] * wa + bb[0] * wb, a[1] * wa + bb[1] * wb, a[2] * wa + bb[2] * wb, a[3] * wa + bb[3] * wb];
    },
  };

  const m4 = {
    ident() {
      const m = new Float32Array(16);
      m[0] = m[5] = m[10] = m[15] = 1;
      return m;
    },
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 4; r++) {
          o[c * 4 + r] =
            a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
        }
      }
      return o;
    },
    // Rotation then translation (T * R).
    fromRT(r, t) {
      const [x, y, z, w] = r;
      const m = new Float32Array(16);
      m[0] = 1 - 2 * (y * y + z * z);
      m[1] = 2 * (x * y + w * z);
      m[2] = 2 * (x * z - w * y);
      m[4] = 2 * (x * y - w * z);
      m[5] = 1 - 2 * (x * x + z * z);
      m[6] = 2 * (y * z + w * x);
      m[8] = 2 * (x * z + w * y);
      m[9] = 2 * (y * z - w * x);
      m[10] = 1 - 2 * (x * x + y * y);
      m[12] = t[0];
      m[13] = t[1];
      m[14] = t[2];
      m[15] = 1;
      return m;
    },
    perspective(fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy / 2);
      const m = new Float32Array(16);
      m[0] = f / aspect;
      m[5] = f;
      m[10] = (far + near) / (near - far);
      m[11] = -1;
      m[14] = (2 * far * near) / (near - far);
      return m;
    },
    lookAt(eye, target, up) {
      const z = v3.norm(v3.sub(eye, target));
      const x = v3.norm(v3.cross(up, z));
      const y = v3.cross(z, x);
      const m = new Float32Array(16);
      m[0] = x[0]; m[1] = y[0]; m[2] = z[0];
      m[4] = x[1]; m[5] = y[1]; m[6] = z[1];
      m[8] = x[2]; m[9] = y[2]; m[10] = z[2];
      m[12] = -v3.dot(x, eye);
      m[13] = -v3.dot(y, eye);
      m[14] = -v3.dot(z, eye);
      m[15] = 1;
      return m;
    },
    point(m, p) {
      return [
        m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
        m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
        m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
      ];
    },
    // Upper-left 3x3, for normals (our matrices have no scale).
    normal3(m) {
      return new Float32Array([m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]);
    },
  };

  DM.Math = { v3, q, m4, clamp: (x, a, b) => Math.min(b, Math.max(a, x)) };
})();
