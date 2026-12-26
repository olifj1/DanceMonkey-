// Fitting a piece (a top, a skirt, hair, shoes …) to a character, so it moves with her
// without being rigged. Works in the character's own model space: the A-pose she was made in,
// so a piece made over that model is already in the right place.
//
//   const body = DM.PieceFit.body({ positions, normals, joints, weights, indices, names,
//                      zoneOf(a, b, c) })     zoneOf: what a triangle is painted as
//   DM.PieceFit.place(body, mesh, slot)       { scale, shift, guessed } where it goes to start with
//   DM.PieceFit.shape(mesh, start, fit)       { positions, normals } with the player's own changes
//   DM.PieceFit.weights(body, mesh, positions, slot)   { joints, weights }
//   DM.PieceFit.join(meshes), split(…), pick(…)   many meshes into one, and into drawable sizes
//   DM.PieceFit.under(body, pieces, tuck)     her own shape under what she wears: pulled in a
//                                             little under clothes; her hair tucked in under new hair
(function () {
  const DM = (window.DM = window.DM || {});
  const CELL = 0.03;
  const PULL = 0.007; // how far skin is pulled in under clothes, at least
  const BESIDE = 0.016;
  const DEEP = 0.045; // and at most, where she would stand out of them
  // Which bones a piece may follow: a skirt mustn't catch on the hands beside it.
  const FOLLOWS = {
    legs: /^(hips|spine|upperLeg|lowerLeg|foot)/,
    shoes: /^(lowerLeg|foot)/,
    top: /^(hips|spine|chest|neck|upperArm|lowerArm|hand|twist)/,
  };

  // Points in boxes, to find the near ones quickly.
  function grid(P, use) {
    const map = new Map();
    const key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512);
    const cell = (v) => Math.floor(v / CELL);
    for (let i = 0; i < P.length / 3; i++) {
      if (use && !use(i)) continue;
      const k = key(cell(P[i * 3]), cell(P[i * 3 + 1]), cell(P[i * 3 + 2]));
      const list = map.get(k);
      if (list) list.push(i);
      else map.set(k, [i]);
    }
    // Every point within `reach` boxes: fn(index, distance).
    const near = (x, y, z, reach, fn) => {
      const [cx, cy, cz] = [cell(x), cell(y), cell(z)];
      for (let a = -reach; a <= reach; a++)
        for (let b = -reach; b <= reach; b++)
          for (let c = -reach; c <= reach; c++) {
            const list = map.get(key(cx + a, cy + b, cz + c));
            if (list) for (const i of list) fn(i, Math.hypot(P[i * 3] - x, P[i * 3 + 1] - y, P[i * 3 + 2] - z));
          }
    };
    return { near, empty: !map.size };
  }

  function boxOf(P, use) {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length / 3; i++) {
      if (use && !use(i)) continue;
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], P[i * 3 + k]);
        hi[k] = Math.max(hi[k], P[i * 3 + k]);
      }
    }
    return { lo, hi, mid: lo.map((v, k) => (v + hi[k]) / 2), size: lo.map((v, k) => hi[k] - v) };
  }

  function body({ positions, normals, joints, weights, indices, zoneOf, names }) {
    const n = positions.length / 3;
    // A point is hair if any triangle it belongs to is (counting its copies along the texture's seams).
    const { of } = welded({ positions });
    const hair = new Uint8Array(n);
    const ties = new Uint8Array(n);
    for (let t = 0; t < indices.length; t += 3) {
      const z = zoneOf(indices[t], indices[t + 1], indices[t + 2]);
      if (z !== 'hair' && z !== 'ties') continue;
      for (let k = 0; k < 3; k++) (z === 'hair' ? hair : ties)[of[indices[t + k]]] = 1;
    }
    const main = Array.from({ length: n }, (_, i) => {
      let b = 0;
      for (let k = 1; k < 4; k++) if (weights[i * 4 + k] > weights[i * 4 + b]) b = k;
      return names[joints[i * 4 + b]];
    });
    const hairy = (i) => main[i] === 'head' && !!(hair[of[i]] || ties[of[i]]);
    const box = {
      hair: boxOf(positions, (i) => main[i] === 'head' && !ties[of[i]]),
      top: boxOf(positions, (i) => /^(chest|spine)/.test(main[i]) && !hairy(i)),
      legs: boxOf(positions, (i) => /^(hips|upperLeg|lowerLeg)/.test(main[i])),
      shoes: boxOf(positions, (i) => /^foot/.test(main[i])),
      all: boxOf(positions),
    };
    const grids = {};
    return {
      positions, normals, joints, weights, names, main, box, hairy,
      grid(slot) {
        const follows = FOLLOWS[slot];
        const id = follows ? slot : 'any';
        if (!grids[id]) grids[id] = grid(positions, (i) => (follows ? follows.test(main[i]) && !hairy(i) : true));
        return grids[id];
      },
    };
  }

  // Clothes cut from another figure can sit in front of or behind her. Compare the middles, slice
  // by slice up the body, and move the piece by the usual difference (none if it's near enough).
  const NEAR = 0.015;
  function seat(who, mesh, slot) {
    if (slot !== 'legs' && slot !== 'top') return [0, 0, 0];
    const bones = slot === 'legs' ? /^(hips|upperLeg|lowerLeg)/ : /^(hips|spine|chest)/;
    const reach = slot === 'legs' ? 1 : 0.16; // a top's sleeves don't count
    const H = who.positions;
    const M = mesh.positions;
    const { lo, hi } = boxOf(M);
    const off = [[], []];
    const mine = (P, y, more) => boxOf(P, (i) => Math.abs(P[i * 3 + 1] - y) < 0.02 && Math.abs(P[i * 3]) < reach && more(i));
    for (let k = 1; k < 16; k++) {
      const y = lo[1] + ((hi[1] - lo[1]) * k) / 16;
      const a = mine(H, y, (i) => bones.test(who.main[i]) && !who.hairy(i));
      const b = mine(M, y, () => true);
      if (!(a.size[0] > 0.05) || !(b.size[0] > 0.05)) continue;
      off[0].push(a.mid[0] - b.mid[0]);
      off[1].push(a.mid[2] - b.mid[2]);
    }
    const middle = (l) => (l.length ? l.sort((x, y) => x - y)[l.length >> 1] : 0);
    const [x, z] = off.map(middle).map((v) => (Math.abs(v) > NEAR ? v : 0));
    return [x, 0, z];
  }

  // Where a piece goes to start with: where it was made, if that is about the right place and
  // size; otherwise a guess that puts it over the right part of her.
  // placed: it was already put in her size and place (tools/extract_trousers.py).
  function place(who, mesh, slot, placed = false) {
    if (placed) return { scale: 1, shift: [0, 0, 0], guessed: false };
    const b = boxOf(mesh.positions);
    const goal = who.box[slot] || who.box.all;
    const big = (s) => Math.max(...s);
    const far = Math.hypot(...b.mid.map((v, k) => v - goal.mid[k]));
    const ratio = big(b.size) / big(goal.size);
    if (slot === 'extras') {
      const inside = b.mid.every((v, k) => v > who.box.all.lo[k] - 0.25 && v < who.box.all.hi[k] + 0.25);
      if (inside && ratio < 1.5) return { scale: 1, shift: [0, 0, 0], guessed: false };
      const head = who.box.hair;
      const scale = (0.6 * big(head.size)) / big(b.size);
      return { scale, shift: [head.mid[0] - b.mid[0] * scale, head.hi[1] - b.mid[1] * scale, head.mid[2] - b.mid[2] * scale], guessed: true };
    }
    if (far < 0.22 * Math.max(1, big(goal.size)) + 0.05 && ratio > 0.25 && ratio < 2.8) return { scale: 1, shift: seat(who, mesh, slot), guessed: false };
    // Tops and leggings by height, hair and shoes by width.
    const by = slot === 'top' || slot === 'legs' ? 1 : 0;
    const scale = (1.06 * goal.size[by]) / Math.max(1e-6, b.size[by]);
    return { scale, shift: goal.mid.map((v, k) => v - b.mid[k] * scale), guessed: true };
  }

  // fit: { size, x, y, z, loose } the player's changes, about the piece's own middle.
  function shape(mesh, start, fit = {}) {
    const s = start.scale * (fit.size || 1);
    const mid = boxOf(mesh.positions).mid;
    const move = [fit.x || 0, fit.y || 0, fit.z || 0];
    const P = new Float32Array(mesh.positions.length);
    for (let i = 0; i < P.length; i++) {
      const k = i % 3;
      P[i] = (mesh.positions[i] - mid[k]) * s + mid[k] * start.scale + start.shift[k] + move[k] + mesh.normals[i] * (fit.loose || 0);
    }
    return { positions: P, normals: mesh.normals };
  }

  // Points at the same place (split by the texture's seams) and who is next to whom.
  function welded(mesh) {
    const n = mesh.positions.length / 3;
    const ids = new Map();
    const of = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      const k = [0, 1, 2].map((a) => Math.round(mesh.positions[i * 3 + a] * 20000)).join();
      if (!ids.has(k)) ids.set(k, ids.size);
      of[i] = ids.get(k);
    }
    return { of, count: ids.size };
  }

  function weights(who, mesh, P, slot) {
    const n = P.length / 3;
    const joints = new Uint8Array(n * 4);
    const out = new Float32Array(n * 4);
    const bones = who.names.length;
    if (slot === 'hair') {
      const head = who.names.indexOf('head');
      for (let i = 0; i < n; i++) {
        joints[i * 4] = head;
        out[i * 4] = 1;
      }
      return { joints, weights: out };
    }
    const { of, count } = welded(mesh);
    let W = new Float32Array(count * bones);
    const done = new Uint8Array(count);
    const g = who.grid(slot);
    const hits = [];
    for (let i = 0; i < n; i++) {
      if (done[of[i]]) continue;
      done[of[i]] = 1;
      const row = of[i] * bones;
      for (let reach = 1; reach <= 24; reach = reach < 3 ? reach + 1 : reach * 2) {
        hits.length = 0;
        let best = Infinity;
        g.near(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], reach, (j, d) => {
          hits.push(j, d);
          if (d < best) best = d;
        });
        // Anything nearer than the boxes looked in is certain to have been seen.
        if (best > reach * CELL && reach < 24) continue;
        let total = 0;
        for (let h = 0; h < hits.length; h += 2) {
          const extra = (hits[h + 1] - best) / 0.012;
          if (extra > 3) continue;
          const w = Math.exp(-extra * extra);
          total += w;
          for (let k = 0; k < 4; k++) W[row + who.joints[hits[h] * 4 + k]] += w * who.weights[hits[h] * 4 + k];
        }
        if (total) for (let b = 0; b < bones; b++) W[row + b] /= total;
        break;
      }
    }
    if (slot === 'extras') {
      // A hat or an earring doesn't bend: all of it follows one bone.
      const sum = new Float32Array(bones);
      for (let i = 0; i < W.length; i++) sum[i % bones] += W[i];
      const top = sum.indexOf(Math.max(...sum));
      for (let i = 0; i < n; i++) {
        joints[i * 4] = top;
        out[i * 4] = 1;
      }
      return { joints, weights: out };
    }
    // Shared with the neighbours a few times, so cloth between the legs doesn't tear.
    const I = mesh.indices;
    for (let pass = 0; pass < (slot === 'legs' ? 10 : 4); pass++) {
      const next = W.slice();
      const by = new Float32Array(count).fill(1);
      for (let t = 0; t < I.length; t += 3) {
        for (let k = 0; k < 3; k++) {
          const a = of[I[t + k]];
          const b = of[I[t + ((k + 1) % 3)]];
          by[a] += 1;
          by[b] += 1;
          for (let x = 0; x < bones; x++) {
            next[a * bones + x] += W[b * bones + x];
            next[b * bones + x] += W[a * bones + x];
          }
        }
      }
      for (let i = 0; i < count; i++) for (let x = 0; x < bones; x++) next[i * bones + x] /= by[i];
      W = next;
    }
    for (let i = 0; i < n; i++) {
      const row = of[i] * bones;
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        let b = -1;
        for (let x = 0; x < bones; x++) {
          if (b >= 0 && W[row + x] <= W[row + b]) continue;
          let used = false;
          for (let m = 0; m < k; m++) used = used || joints[i * 4 + m] === x;
          if (!used) b = x;
        }
        joints[i * 4 + k] = b;
        out[i * 4 + k] = W[row + b];
        sum += out[i * 4 + k];
      }
      for (let k = 0; k < 4; k++) out[i * 4 + k] = sum > 0 ? out[i * 4 + k] / sum : k ? 0 : 1;
    }
    return { joints, weights: out };
  }

  // Her hair laid close to her head, so other hair can go over it.
  const SKULL = { mid: [0, 1.42, -0.018], size: [0.128, 0.152, 0.138] };
  function under(who, pieces, tuck) {
    const P = Float32Array.from(who.positions);
    const N = Float32Array.from(who.normals);
    const n = P.length / 3;
    if (tuck) {
      const { mid, size } = SKULL;
      for (let i = 0; i < n; i++) {
        if (!who.hairy(i)) continue;
        const d = [0, 1, 2].map((k) => (P[i * 3 + k] - mid[k]) / size[k]);
        const r = Math.hypot(...d);
        if (r <= 1) continue;
        const nor = d.map((v, k) => v / r / size[k]);
        const l = Math.hypot(...nor);
        for (let k = 0; k < 3; k++) {
          P[i * 3 + k] = mid[k] + (d[k] / r) * size[k];
          N[i * 3 + k] = nor[k] / l;
        }
      }
    }
    for (const p of pieces) {
      const g = grid(p.positions);
      for (let i = 0; i < n; i++) {
        if (who.hairy(i) || /^(hand|head)/.test(who.main[i])) continue;
        const at = [0, 1, 2].map((k) => who.positions[i * 3 + k]);
        const out = [0, 1, 2].map((k) => who.normals[i * 3 + k]);
        let best = Infinity;
        // How far she stands out of the cloth: over the cloth facing the same way as her, nearest first.
        let sum = 0;
        let total = 0;
        let rim = -Infinity; // how high the cloth reaches just here
        let hem = Infinity; // and how low
        g.near(at[0], at[1], at[2], 2, (j, d) => {
          if (p.positions[j * 3 + 1] > rim) rim = p.positions[j * 3 + 1];
          if (p.positions[j * 3 + 1] < hem) hem = p.positions[j * 3 + 1];
          if (d > DEEP) return;
          let facing = 0;
          let above = 0;
          for (let k = 0; k < 3; k++) {
            facing += p.normals[j * 3 + k] * out[k];
            above += (at[k] - p.positions[j * 3 + k]) * p.normals[j * 3 + k];
          }
          // Only where the cloth is over her: not beside it, past a waistband or a cuff.
          if (facing < 0.4 || Math.sqrt(Math.max(0, d * d - above * above)) > BESIDE) return;
          if (d < best) best = d;
          const w = facing / (d * d + 1e-5);
          sum += w * above;
          total += w;
        });
        // Trousers and skirts leave everything above their waistband and below their hem alone.
        if (p.slot === 'legs' && (at[1] > rim - 0.008 || at[1] < hem)) continue;
        const pull = Math.min(DEEP, Math.max(best < CELL ? PULL : 0, total ? sum / total + PULL : 0));
        // Of two pieces, the one that needs her furthest in decides.
        const now = [0, 1, 2].reduce((v, k) => v + (at[k] - P[i * 3 + k]) * out[k], 0);
        if (pull > now) for (let k = 0; k < 3; k++) P[i * 3 + k] = at[k] - out[k] * pull;
      }
    }
    return { positions: P, normals: N };
  }

  // A model's meshes as one, so they are fitted together; groups keep their own colours and pictures.
  function join(meshes) {
    const total = (f) => meshes.reduce((sum, m) => sum + f(m), 0);
    const out = {
      positions: new Float32Array(total((m) => m.positions.length)),
      normals: new Float32Array(total((m) => m.normals.length)),
      uvs: new Float32Array(total((m) => (m.positions.length / 3) * 2)),
      indices: new Uint32Array(total((m) => m.indices.length)),
      groups: [],
    };
    let at = 0;
    let from = 0;
    for (const m of meshes) {
      out.positions.set(m.positions, at * 3);
      out.normals.set(m.normals, at * 3);
      if (m.uvs) out.uvs.set(m.uvs, at * 2);
      m.indices.forEach((v, i) => (out.indices[from + i] = v + at));
      out.groups.push({ from, to: from + m.indices.length, colour: m.colour, image: m.image });
      at += m.positions.length / 3;
      from += m.indices.length;
    }
    return out;
  }

  // Part of a joined mesh in drawable sizes: no more than 65,535 points at a time.
  // points: which of the joined mesh's points each one uses.
  function split(from, to, all) {
    const parts = [];
    let seen = null;
    let points = [];
    let indices = [];
    const start = () => {
      seen = new Map();
      points = [];
      indices = [];
    };
    const end = () => points.length && parts.push({ points: Uint32Array.from(points), indices: Uint16Array.from(indices) });
    start();
    for (let t = from; t < to; t += 3) {
      if (points.length > 65530) {
        end();
        start();
      }
      for (let k = 0; k < 3; k++) {
        const v = all[t + k];
        if (!seen.has(v)) {
          seen.set(v, points.length);
          points.push(v);
        }
        indices.push(seen.get(v));
      }
    }
    end();
    return parts;
  }
  const pick = (data, points, k) => {
    const out = new data.constructor(points.length * k);
    points.forEach((p, i) => {
      for (let x = 0; x < k; x++) out[i * k + x] = data[p * k + x];
    });
    return out;
  };

  DM.PieceFit = { body, place, shape, weights, under, join, split, pick, boxOf, SKULL };
})();
