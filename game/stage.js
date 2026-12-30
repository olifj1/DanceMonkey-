// The stage: a round cyclorama (a floor that curves smoothly up into a wall
// all the way round, so there is never a corner or an edge behind the dancer)
// and a lamp for each spotlight, hung from a pole. On the floor: a glowing ring, a faint grid out to it and a mark in
// the middle, so it's plain where the dancer is and how far they go. All in the ring's colour.
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3, q, m4 } = DM.Math;
  const S = DM.Shapes;

  const CYC = { floor: 4.2, curve: 1.6, height: 8 };

  function cycloramaMesh() {
    const prof = [];
    // Floor, normal up.
    for (const r of [0, 1, 2, 3, CYC.floor]) prof.push({ r, y: 0, nr: 0, ny: 1 });
    // The curve, normals pointing inwards.
    for (let k = 1; k <= 12; k++) {
      const a = (k / 12) * (Math.PI / 2);
      prof.push({ r: CYC.floor + CYC.curve * Math.sin(a), y: CYC.curve - CYC.curve * Math.cos(a), nr: -Math.sin(a), ny: Math.cos(a) });
    }
    // The wall.
    for (const y of [3, 5, CYC.height]) prof.push({ r: CYC.floor + CYC.curve, y, nr: -1, ny: 0 });
    return S.lathe(prof, 72);
  }

  function Stage(renderer) {
    this.renderer = renderer;
    this.cyc = renderer.upload(cycloramaMesh());
    this.body = renderer.upload(S.capsule(0.085, 0.11, 0.24, 16, 4));
    this.lens = renderer.upload(S.ellipsoid(0.085, 0.012, 0.085, 20, 6));
    this.bodyColour = DM.Renderer.hex('#2b2734');
    this.offColour = DM.Renderer.hex('#5a5566');
    this.backdrop = DM.Renderer.hex('#e4dff0');
    this.lamps = [];
    // The accent detail: a thin glowing ring on the floor in the screen's colour.
    this.ring = renderer.upload(ringMesh(RING.r, RING.w));
    this.ringColour = DM.Renderer.hex('#ff5c8a');
    this.grid = renderer.upload(gridMesh());
    this.mark = renderer.upload(markMesh());
  }

  const RING = { r: 1.75, w: 0.035 };
  function ringMesh(r, w) {
    const prof = [];
    for (const rr of [r - w, r + w]) prof.push({ r: rr, y: 0.004, nr: 0, ny: 1 });
    return S.lathe(prof, 96);
  }

  // Flat strips on the floor: [x0, z0, x1, z1].
  function strips(list, y) {
    const mesh = { positions: [], normals: [], indices: [] };
    for (const [x0, z0, x1, z1] of list) {
      const n = mesh.positions.length / 3;
      mesh.positions.push(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0);
      for (let i = 0; i < 4; i++) mesh.normals.push(0, 1, 0);
      mesh.indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    return mesh;
  }
  const GRID = { squares: 5, w: 0.004, alpha: 0.2 }; // squares from the middle to the ring; half a line's width
  const MARK = { r: 0.1, arm: 0.17, w: 0.007, alpha: 0.6 };
  function gridMesh() {
    const list = [];
    const end = RING.r - RING.w;
    for (let i = 1 - GRID.squares; i < GRID.squares; i++) {
      const at = (i / GRID.squares) * RING.r;
      const far = Math.sqrt(end * end - at * at);
      list.push([at - GRID.w, -far, at + GRID.w, far], [-far, at - GRID.w, far, at + GRID.w]);
    }
    return strips(list, 0.002);
  }
  // A small circle with a cross through it.
  function markMesh() {
    const { r, arm, w } = MARK;
    const mesh = strips([[-arm, -w, arm, w], [-w, -arm, w, arm]], 0.003);
    const circle = S.lathe([r - w, r + w].map((rr) => ({ r: rr, y: 0.003, nr: 0, ny: 1 })), 40);
    const n = mesh.positions.length / 3;
    mesh.positions.push(...circle.positions);
    mesh.normals.push(...circle.normals);
    for (const i of circle.indices) mesh.indices.push(i + n);
    return mesh;
  }

  Stage.prototype.setAccent = function (hex) {
    // A little softer than the interface colour, so it glows without shouting.
    const c = DM.Renderer.hex(hex);
    this.ringColour = [c[0] * 0.85, c[1] * 0.85, c[2] * 0.85];
  };

  // Work out where each lamp sits; call when the lighting changes.
  Stage.prototype.setLighting = function (lighting) {
    this.backdrop = DM.Renderer.hex(lighting.backdrop);
    // Lights that fade along the song come here every frame: a pole is only made again if its length changed.
    const before = this.lamps;
    this.lamps = lighting.lights.map((l, i) => {
      const dir = v3.norm(v3.sub(l.aim, l.pos));
      const poleLen = Math.max(0.05, CYC.height - l.pos[1]);
      const was = before[i];
      const keep = was && was.poleLen === poleLen;
      if (was && !keep) this.renderer.release(was.pole);
      return {
        id: l.id,
        on: l.on,
        pos: l.pos.slice(),
        bodyModel: m4.fromRT(q.fromTo([0, 1, 0], v3.scale(dir, -1)), l.pos),
        lensModel: m4.fromRT(q.fromTo([0, 1, 0], dir), v3.add(l.pos, v3.scale(dir, 0.01))),
        poleLen,
        pole: keep ? was.pole : this.renderer.upload(S.capsule(0.014, 0.014, poleLen, 8, 2)),
        poleModel: m4.fromRT([0, 0, 0, 1], v3.add(l.pos, [0, 0.12, 0])),
        colour: DM.Renderer.hex(l.colour),
      };
    });
    for (const l of before.slice(this.lamps.length)) this.renderer.release(l.pole);
  };

  Stage.prototype.draw = function (selectedId, pulse = 0) {
    const r = this.renderer;
    r.draw(this.cyc, m4.ident(), this.backdrop);
    // Where lines cross, the depth test keeps the second from being drawn over the first, so they stay as faint.
    r.draw(this.mark, m4.ident(), this.ringColour, { unlit: true, receive: false, alpha: MARK.alpha });
    r.draw(this.grid, m4.ident(), this.ringColour, { unlit: true, receive: false, alpha: GRID.alpha });
    r.draw(this.ring, m4.ident(), this.ringColour, { unlit: true, receive: false });
    for (const l of this.lamps) {
      const highlight = l.id === selectedId ? 0.25 + 0.3 * pulse : 0;
      r.draw(this.body, l.bodyModel, this.bodyColour, { highlight, receive: false });
      r.draw(l.pole, l.poleModel, this.bodyColour, { receive: false });
      r.draw(this.lens, l.lensModel, l.on ? l.colour : this.offColour, { unlit: l.on, highlight });
    }
  };

  // The lamp a ray hits, if any.
  Stage.prototype.pick = function (ray) {
    let best = null;
    let bestT = Infinity;
    for (const l of this.lamps) {
      const oc = v3.sub(l.pos, ray.origin);
      const t = v3.dot(oc, ray.dir);
      if (t <= 0) continue;
      const d2 = v3.dot(oc, oc) - t * t;
      if (d2 < 0.25 * 0.25 && t < bestT) {
        bestT = t;
        best = l.id;
      }
    }
    return best;
  };

  DM.Stage = Stage;
  DM.Stage.CYC = CYC;
  DM.Stage.RING = RING;
})();
