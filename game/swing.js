// Hair that swings: a chain of points hanging from her head, each trailing behind the last.
// Nothing about it is stored in a dance: it's worked out as she moves.
//
//   DM.Swing.tail(mesh, { tip, length })  which points of a piece belong to its tail, found by walking over
//                                         the surface from its tip: { along, joints, weights }
//   new DM.Swing(character, tail, positions)
//   .step(mats, dt)     move it on by dt seconds; dt null: hanging still in this pose (pictures)
//   .bones              what to draw the piece with: her head, then each link
//
// A piece says so in wardrobe/library.json: "swing": { "tip": [x, y, z], "length": metres of tail }.
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3, q } = DM.Math;
  const LINKS = 5;
  const STEP = 1 / 120;
  const PULL = [15.5, 11.5, 9, 7.5, 6.5]; // how firmly each link goes back to its own shape (radians a second)
  const DAMP = 0.44; // how soon it stops swinging (1: at once). Under about 0.3, small bounces on the beat build up into big flicks
  const GRAVITY = 9.8;
  const BEND = [1.0, 0.5, 0.45, 0.45, 0.45]; // most each link turns from the one before (radians), so it curves and never crumples
  const TELEPORT = 0.35; // metres in one frame: she was moved, she didn't dance there
  // What it can't go through: her bones as rounded rods (from, to, radius in metres). Not her arms: they'd
  // scoop it up, and brushing through it looks better.
  const RODS = [
    ['skull', 'crown', 0.11],
    ['neck', 'head', 0.05],
    ['upperArm.L', 'upperArm.R', 0.06],
    ['chest', 'spine', 0.09],
    ['spine', 'hips', 0.09],
  ];

  function tail(mesh, { tip, length }) {
    const { of, count } = DM.PieceFit.welded(mesh);
    const P = mesh.positions;
    const at = new Int32Array(count);
    for (let i = 0; i < of.length; i++) at[of[i]] = i;
    const next = Array.from({ length: count }, () => []);
    for (let t = 0; t < mesh.indices.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const a = of[mesh.indices[t + k]];
        const b = of[mesh.indices[t + ((k + 1) % 3)]];
        const i = at[a] * 3;
        const j = at[b] * 3;
        const d = Math.hypot(P[i] - P[j], P[i + 1] - P[j + 1], P[i + 2] - P[j + 2]);
        next[a].push(b, d);
        next[b].push(a, d);
      }
    }
    let start = 0;
    let best = Infinity;
    for (let a = 0; a < count; a++) {
      const i = at[a] * 3;
      const d = Math.hypot(P[i] - tip[0], P[i + 1] - tip[1], P[i + 2] - tip[2]);
      if (d < best) [best, start] = [d, a];
    }
    // Shortest ways over the surface, a band at a time.
    const far = new Float32Array(count).fill(Infinity);
    far[start] = 0;
    const BAND = 0.004;
    const bands = [[start]];
    for (let b = 0; b < bands.length; b++) {
      const list = bands[b] || [];
      for (let n = 0; n < list.length; n++) {
        const a = list[n];
        if (Math.floor(far[a] / BAND) < b) continue; // done already, by a shorter way
        for (let k = 0; k < next[a].length; k += 2) {
          const d = far[a] + next[a][k + 1];
          if (d >= far[next[a][k]] - 1e-7 || d > length) continue;
          far[next[a][k]] = d;
          const into = Math.max(b, Math.floor(d / BAND));
          (bands[into] = bands[into] || []).push(next[a][k]);
        }
      }
    }
    // Where each point is down the tail (0 at the hair tie, LINKS at the tip), and which links it follows.
    const n = of.length;
    const along = new Float32Array(n);
    const joints = new Uint8Array(n * 4);
    const weights = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const s = Math.max(0, (1 - far[of[i]] / length) * LINKS);
      along[i] = far[of[i]] < length ? s : -1;
      const x = along[i] < 0 ? 0 : Math.min(LINKS, s + 0.5); // 0: her head; k: link k
      const k = Math.min(LINKS - 1, Math.floor(x));
      const f = along[i] < 0 ? 0 : along[i] < 0.5 ? s * 2 : x - k;
      const first = along[i] >= 0 && along[i] < 0.5 ? 0 : k;
      joints[i * 4] = first;
      joints[i * 4 + 1] = first + 1;
      weights[i * 4] = 1 - f;
      weights[i * 4 + 1] = f;
    }
    return { along, joints, weights };
  }

  function Swing(character, t, positions) {
    this.who = character;
    // The middle of the tail at each joint of the chain, and how thick it is there.
    const nodes = [];
    this.radius = [];
    for (let k = 0; k <= LINKS; k++) {
      const c = [0, 0, 0];
      let total = 0;
      const each = (fn) => {
        for (let i = 0; i < t.along.length; i++) {
          if (t.along[i] < 0) continue;
          const w = Math.max(0, 1 - Math.abs(t.along[i] - k) / 0.6);
          if (w) fn(i * 3, w);
        }
      };
      each((i, w) => {
        total += w;
        for (let a = 0; a < 3; a++) c[a] += w * positions[i + a];
      });
      const mid = c.map((v) => v / Math.max(total, 1e-6));
      let r = 0;
      each((i, w) => (r += w * Math.hypot(positions[i] - mid[0], positions[i + 2] - mid[2])));
      nodes.push(mid);
      this.radius.push((r / Math.max(total, 1e-6)) * character.scale * 0.8);
    }
    this.nodes = nodes;
    this.bones = new Float32Array((LINKS + 1) * 12);
    this.at = null;
    // As she stands it may lie closer to her than its own thickness: that much is always allowed.
    const rest = DM.Rig.worldMatrices(character.skel, { root: [0, 0, 0], rot: {} });
    this.shape(rest);
    const rods = this.rods(rest);
    this.gap = this.want.map((p, k) => rods.map(([a, b, r]) => Math.min(r + this.radius[k], v3.len(v3.sub(p, nearest(p, a, b))))));
  }

  function nearest(p, a, b) {
    const ab = v3.sub(b, a);
    const t = Math.max(0, Math.min(1, v3.dot(v3.sub(p, a), ab) / Math.max(1e-9, v3.dot(ab, ab))));
    return v3.add(a, v3.scale(ab, t));
  }

  Swing.prototype.rods = function (mats) {
    const { index, bones } = this.who.skel;
    const head = bones[index.head];
    const inHead = (k) => DM.Math.m4.point(mats[index.head], v3.scale(v3.sub(head.tail, head.head), k));
    const where = (name) => (name === 'skull' ? inHead(0.45) : name === 'crown' ? inHead(0.65) : Array.from(mats[index[name]].slice(12, 15)));
    return RODS.map(([a, b, r]) => [where(a), where(b), r]);
  };

  // Where her head alone would carry it.
  Swing.prototype.shape = function (mats) {
    const j = this.who.joints.find((x) => !x.twist && x.bone === this.who.skel.index.head);
    this.head = DM.Math.m4.mul(mats[j.bone], j.inverse);
    this.want = this.nodes.map((p) => DM.Math.m4.point(this.head, p));
    this.down = v3.norm([-this.head[4], -this.head[5], -this.head[6]]);
  };

  Swing.prototype.step = function (mats, dt) {
    let before = this.want;
    this.shape(mats);
    const still = dt === null;
    if (still || !this.at || v3.len(v3.sub(this.want[0], before[0])) > TELEPORT) {
      this.at = this.want.map((p) => p.slice());
      this.speed = this.want.map(() => [0, 0, 0]);
      before = this.want;
    }
    const rods = this.rods(mats);
    const from = before;
    const time = still ? 1.5 : dt;
    const n = Math.max(1, Math.ceil(time / STEP));
    const h = time / n;
    // The shape it came in already hangs: only the change in which way is down pulls on it.
    const fall = v3.scale(v3.sub([0, -1, 0], this.down), GRAVITY);
    for (let s = 1; s <= n && h > 0; s++) {
      const want = this.want.map((p, k) => v3.add(from[k], v3.scale(v3.sub(p, from[k]), s / n)));
      const move = this.want.map((p, k) => (still ? [0, 0, 0] : v3.scale(v3.sub(p, from[k]), 1 / time)));
      const old = this.at.map((p) => p.slice());
      const from0 = this.at[0];
      this.at[0] = want[0];
      let turned = [0, 0, 0, 1]; // how far the link before has swung
      for (let k = 1; k <= LINKS; k++) {
        const w = PULL[k - 1];
        const v = this.speed[k];
        const damp = still ? 1 : DAMP;
        for (let a = 0; a < 3; a++) {
          v[a] += (w * w * (want[k][a] - this.at[k][a]) - 2 * damp * w * (v[a] - 0.5 * move[k][a]) + fall[a]) * h;
          this.at[k][a] += v[a] * h;
        }
        for (let round = 0; round < 2; round++) {
          rods.forEach(([p0, p1], i) => {
            const c = nearest(this.at[k], p0, p1);
            const out = v3.sub(this.at[k], c);
            const d = v3.len(out);
            if (d < this.gap[k][i] && d > 1e-5) this.at[k] = v3.add(c, v3.scale(out, this.gap[k][i] / d));
          });
          // Hair doesn't stretch.
          const shape = v3.sub(want[k], want[k - 1]);
          const length = v3.len(shape);
          let along = v3.sub(this.at[k], this.at[k - 1]);
          const straight = q.rotate(turned, shape);
          const angle = Math.acos(Math.max(-1, Math.min(1, v3.dot(straight, along) / Math.max(1e-9, length * v3.len(along)))));
          if (angle > BEND[k - 1]) along = q.rotate(q.slerp([0, 0, 0, 1], q.fromTo(straight, along), BEND[k - 1] / angle), straight);
          this.at[k] = v3.add(this.at[k - 1], v3.scale(along, length / Math.max(1e-5, v3.len(along))));
        }
        // Being pushed or held back never makes it faster.
        const most = v3.len(v) + v3.len(v3.scale(v3.sub(want[0], from0), 1 / h));
        const now = v3.scale(v3.sub(this.at[k], old[k]), 1 / h);
        this.speed[k] = v3.scale(now, Math.min(1, most / Math.max(1e-6, v3.len(now))));
        turned = q.fromTo(v3.sub(want[k], want[k - 1]), v3.sub(this.at[k], this.at[k - 1]));
      }
    }
    this.pose();
  };

  // Each link turns from where her head points it to where it hangs.
  Swing.prototype.pose = function () {
    const H = this.head;
    const put = (i, m) => {
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) this.bones[i * 12 + r * 4 + c] = m[c * 4 + r];
    };
    put(0, H);
    for (let k = 0; k < LINKS; k++) {
      const turn = q.fromTo(v3.sub(this.want[k + 1], this.want[k]), v3.sub(this.at[k + 1], this.at[k]));
      const m = new Array(16).fill(0);
      for (let c = 0; c < 3; c++) {
        const col = q.rotate(turn, [H[c * 4], H[c * 4 + 1], H[c * 4 + 2]]);
        for (let r = 0; r < 3; r++) m[c * 4 + r] = col[r];
      }
      const o = v3.add(this.at[k], q.rotate(turn, v3.sub([H[12], H[13], H[14]], this.want[k])));
      for (let r = 0; r < 3; r++) m[12 + r] = o[r];
      put(k + 1, m);
    }
  };

  Swing.tail = tail;
  Swing.LINKS = LINKS;
  DM.Swing = Swing;
})();
