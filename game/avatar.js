// Builds each avatar part's mesh in its bone's space and draws it with the
// bone's world matrix. Parts are rigid for now (no skin blending).
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3, q, m4 } = DM.Math;
  const S = DM.Shapes;

  function partMesh(part, skel) {
    const bi = skel.index[part.bone];
    if (bi === undefined) return null;
    const bone = skel.bones[bi];
    const at = part.at || [0, 0, 0];
    switch (part.kind) {
      case 'limb': {
        const vec = v3.sub(bone.tail, bone.head);
        const len = v3.len(vec);
        const s = part.start ?? 0;
        const e = part.end ?? 1;
        const mesh = S.capsule(part.r1, part.r2, Math.max(0.001, len * (e - s)));
        return S.transform(mesh, q.fromTo([0, 1, 0], vec), v3.scale(vec, s));
      }
      case 'blob':
        return S.transform(S.ellipsoid(part.rx, part.ry, part.rz), q.ident(), at);
      case 'box':
        return S.transform(S.roundedBox(part.hx, part.hy, part.hz, part.round), q.ident(), at);
      case 'flare':
        return S.transform(S.flare(part.rTop, part.rBottom, part.length), q.ident(), at);
      default:
        return null;
    }
  }

  function Avatar(renderer, skel, parts) {
    this.renderer = renderer;
    this.skel = skel;
    this.parts = parts;
    this.built = new Map(); // id -> { gpu, bounds, colour, boneIndex }
    parts.forEach((p) => this.rebuild(p));
  }

  // Dances are made for this skeleton, so a pose fits as it is.
  Avatar.prototype.fit = (pose) => pose;

  Avatar.prototype.rebuild = function (part) {
    const old = this.built.get(part.id);
    if (old) this.renderer.release(old.gpu);
    const mesh = partMesh(part, this.skel);
    if (!mesh) {
      this.built.delete(part.id);
      return;
    }
    this.built.set(part.id, {
      gpu: this.renderer.upload(mesh),
      bounds: S.bounds(mesh),
      colour: DM.Renderer.hex(part.colour),
      boneIndex: this.skel.index[part.bone],
    });
  };

  Avatar.prototype.recolour = function (part) {
    const b = this.built.get(part.id);
    if (b) b.colour = DM.Renderer.hex(part.colour);
  };

  // How a face part moves with an expression (see game/face.js): scale around
  // the part's own centre, and a small lift for eyebrows. Returns a matrix to
  // put between the bone and the part, or null for no change.
  function faceMove(part, e) {
    const at = part.at || [0, 0, 0];
    const left = at[0] >= 0;
    let sx = 1;
    let sy = 1;
    let lift = 0;
    let tilt = 0; // turn in the face's plane (radians)
    if (part.face === 'eye') {
      // Eyes close when blinking and narrow a little in a big smile.
      sy = Math.max(0.12, (1 - (left ? e.blinkL : e.blinkR)) * (1 - 0.3 * e.smile));
    } else if (part.face === 'mouth') {
      sx = 1 + 0.55 * e.smile - 0.45 * e.pucker + 0.15 * e.jaw;
      sy = 1 + 0.6 * e.smile + 4.5 * e.jaw + 1.2 * e.pucker;
      lift = 0.003 * e.smile - 0.012 * e.jaw;
    } else if (part.face === 'brow') {
      const up = left ? e.browUpL : e.browUpR;
      const down = left ? e.browDownL : e.browDownR;
      lift = 0.018 * up - 0.01 * down;
      // Cross: the inner ends drop. Surprised: they rise a little.
      tilt = (left ? 1 : -1) * (0.45 * down - 0.15 * up);
    } else {
      return null;
    }
    if (sx === 1 && sy === 1 && lift === 0 && tilt === 0) return null;
    // Around the part's own centre: move to it, turn, stretch, move back.
    const c = Math.cos(tilt);
    const n = Math.sin(tilt);
    const m = m4.ident();
    m[0] = c * sx;
    m[1] = n * sx;
    m[4] = -n * sy;
    m[5] = c * sy;
    m[12] = at[0] - (m[0] * at[0] + m[4] * at[1]);
    m[13] = at[1] - (m[1] * at[0] + m[5] * at[1]) + lift;
    return m;
  }

  // highlight: Set of part ids to tint (selected), pulse 0..1,
  // expression: the face's expression or null.
  Avatar.prototype.draw = function (worldMats, highlight, pulse = 0, expression = null) {
    for (const p of this.parts) {
      if (p.show === false) continue;
      const b = this.built.get(p.id);
      if (!b) continue;
      let model = worldMats[b.boneIndex];
      if (expression && p.face) {
        const move = faceMove(p, expression);
        if (move) model = m4.mul(model, move);
      }
      this.renderer.draw(b.gpu, model, b.colour, {
        doubleSided: p.kind === 'flare',
        highlight: highlight && highlight.has(p.id) ? 0.15 + 0.2 * pulse : 0,
      });
    }
  };

  // What casts shadows: every shown part, on its bone.
  Avatar.prototype.casters = function (worldMats) {
    const out = [];
    for (const p of this.parts) {
      if (p.show === false) continue;
      const b = this.built.get(p.id);
      if (b) out.push({ gpu: b.gpu, model: worldMats[b.boneIndex], doubleSided: p.kind === 'flare' });
    }
    return out;
  };

  // Nearest shown part hit by a ray, using each part's bounding sphere.
  Avatar.prototype.pick = function (ray, worldMats) {
    let best = null;
    let bestT = Infinity;
    for (const p of this.parts) {
      if (p.show === false) continue;
      const b = this.built.get(p.id);
      if (!b) continue;
      const c = m4.point(worldMats[b.boneIndex], b.bounds.centre);
      const oc = v3.sub(c, ray.origin);
      const t = v3.dot(oc, ray.dir);
      if (t <= 0) continue;
      const d2 = v3.dot(oc, oc) - t * t;
      const r = b.bounds.radius;
      if (d2 > r * r) continue;
      // Prefer small parts (eyes on a head) by scoring on how central the hit is.
      const score = t - Math.sqrt(r * r - d2) + r * 0.5;
      if (score < bestT) {
        bestT = score;
        best = p;
      }
    }
    return best;
  };

  DM.Avatar = Avatar;
})();
