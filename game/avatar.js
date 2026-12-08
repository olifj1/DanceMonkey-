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

  // highlight: Set of part ids to tint (selected), pulse 0..1
  Avatar.prototype.draw = function (worldMats, highlight, pulse = 0) {
    for (const p of this.parts) {
      if (p.show === false) continue;
      const b = this.built.get(p.id);
      if (!b) continue;
      this.renderer.draw(b.gpu, worldMats[b.boneIndex], b.colour, {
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
