// Arms that stay outside the body. A dance only says which way each arm bone points, and the dancer isn't
// built like whoever danced it, so an arm that rested on their hip can end up inside hers. This swings an
// arm out from its shoulder, just enough to clear her chest, waist, hips, thighs and head.
//
//   room = DM.ArmRoom.measure(character, pieces)   her shape: slices of each part, with what she wears
//   DM.ArmRoom.clear(character, room, pose, last?, dt?)   the pose with its arms clear (the pose given isn't
//                                                  changed); last {} and dt: ease from frame to frame
//
// Only how she's drawn changes, never the dance (game/character.js, fit).
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3, q, m4 } = DM.Math;
  const PARTS = ['hips', 'spine', 'chest', 'upperLeg.L', 'upperLeg.R', 'head'];
  const SLICE = 0.02; // metres
  const TAPER = 0.03; // past a part's ends it narrows to nothing over this much
  const SOFT = 0.012; // starts to ease away this close, so an arm glides along her instead of stopping dead
  const DEEPEST = 0.1;
  const CLOTH = 0.5; // cloth gives way: only this much of its thickness counts…
  const CLOTH_MOST = 0.015; // …and no more than this
  const EASE = 0.06; // seconds the correction takes to change
  // Along the arm: from (0 elbow, 1 wrist, 2 fingertips) and how thick it is there.
  const ARM = [[0, 0.03], [0.4, 0.03], [0.75, 0.025], [1, 0.02], [1.45, 0.016], [1.9, 0.01]];

  function measure(character, pieces = []) {
    const room = {};
    const { index } = character.skel;
    const inverse = {};
    for (const j of character.joints) if (!j.twist && !j.finger) inverse[j.bone] = j.inverse;
    for (const name of PARTS) {
      const slices = new Map();
      const add = (P, main, slices) => {
        for (let i = 0; i < main.length; i++) {
          if (main[i] !== name) continue;
          const p = m4.point(inverse[index[name]], [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
          const k = Math.round(p[1] / SLICE);
          const s = slices.get(k) || slices.set(k, { x0: 9, x1: -9, z0: 9, z1: -9 }).get(k);
          s.x0 = Math.min(s.x0, p[0]);
          s.x1 = Math.max(s.x1, p[0]);
          s.z0 = Math.min(s.z0, p[2]);
          s.z1 = Math.max(s.z1, p[2]);
        }
      };
      if (character.shape) add(character.shape.positions, character.shape.main, slices);
      const cloth = new Map();
      for (const p of pieces) if (p.main && name !== 'head') add(p.positions, p.main, cloth);
      for (const [k, s] of slices) {
        const c = cloth.get(k);
        if (!c) continue;
        const more = (d) => Math.min(CLOTH_MOST, Math.max(0, d) * CLOTH);
        s.x0 -= more(s.x0 - c.x0);
        s.x1 += more(c.x1 - s.x1);
        s.z0 -= more(s.z0 - c.z0);
        s.z1 += more(c.z1 - s.z1);
      }
      const keys = [...slices.keys()].sort((a, b) => a - b);
      if (!keys.length) continue;
      const list = [];
      for (let k = keys[0]; k <= keys[keys.length - 1]; k++) {
        const s = slices.get(k) || list[list.length - 1];
        list.push('x' in s ? s : { x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2, a: Math.max(0.01, (s.x1 - s.x0) / 2), c: Math.max(0.01, (s.z1 - s.z0) / 2) });
      }
      room[name] = { from: keys[0], list };
    }
    return room;
  }

  // The push (in the part's own space) that takes a point of this thickness out of one part, or null.
  function out(part, p, thick) {
    const at = p[1] / SLICE - part.from;
    const last = part.list.length - 1;
    const past = Math.max(0, -at, at - last) * SLICE;
    if (past > TAPER) return null;
    const i = Math.max(0, Math.min(last, Math.floor(at)));
    const f = Math.max(0, Math.min(1, at - i));
    const s = part.list[i];
    const t = part.list[Math.min(last, i + 1)];
    const mix = (k) => s[k] + (t[k] - s[k]) * f;
    const narrow = Math.sqrt(1 - (past / TAPER) ** 2);
    const a = mix('a') * narrow + thick;
    const c = mix('c') * narrow + thick;
    const x = p[0] - mix('x');
    const z = p[2] - mix('z');
    const e = Math.hypot(x / a, z / c);
    if (e > 1.6) return null;
    const g = [x / (a * a), 0, z / (c * c)];
    const steep = v3.len(g);
    if (steep < 1e-6) return null;
    const d = Math.max(-DEEPEST, ((e - 1) * e) / steep);
    if (d >= SOFT) return null;
    const push = SOFT * Math.exp(d / SOFT - 1) - d;
    return v3.scale(g, push / steep);
  }

  function clear(character, room, pose, last = null, dt = 0) {
    const { skel } = character;
    const mats = DM.Rig.worldMatrices(skel, pose);
    const parts = Object.entries(room).map(([name, part]) => ({ part, m: mats[skel.index[name]] }));
    const point = (m) => [m[12], m[13], m[14]];
    let rot = null;
    for (const side of ['L', 'R']) {
      const S = point(mats[skel.index['upperArm.' + side]]);
      const E = point(mats[skel.index['lowerArm.' + side]]);
      const hand = skel.bones[skel.index['hand.' + side]];
      const W = point(mats[skel.index['hand.' + side]]);
      const T = m4.point(mats[skel.index['hand.' + side]], v3.sub(hand.tail, hand.head));
      const spots = ARM.map(([k, r]) => [k <= 1 ? v3.lerp(E, W, k) : v3.lerp(W, T, k - 1), r]);
      let turn = null;
      for (let round = 0; round < 4; round++) {
        let moved = false;
        for (const [p0, r] of spots) {
          let p = turn ? v3.add(S, q.rotate(turn, v3.sub(p0, S))) : p0;
          for (const { part, m } of parts) {
            const d = [p[0] - m[12], p[1] - m[13], p[2] - m[14]];
            const local = [d[0] * m[0] + d[1] * m[1] + d[2] * m[2], d[0] * m[4] + d[1] * m[5] + d[2] * m[6], d[0] * m[8] + d[1] * m[9] + d[2] * m[10]];
            const push = out(part, local, r);
            if (!push || v3.len(push) < 5e-4) continue;
            const w = [push[0] * m[0] + push[2] * m[8], push[0] * m[1] + push[2] * m[9], push[0] * m[2] + push[2] * m[10]];
            const from = v3.sub(p, S);
            const step = q.fromTo(from, v3.add(from, w));
            turn = turn ? q.normalise(q.mul(step, turn)) : step;
            p = v3.add(S, q.rotate(step, from));
            moved = true;
          }
        }
        if (!moved) break;
      }
      if (last) {
        const k = dt > 0 && dt < 0.2 && last[side] ? 1 - Math.exp(-dt / EASE) : 1;
        turn = q.slerp(last[side] || q.ident(), turn || q.ident(), k);
        last[side] = turn;
        if (Math.abs(turn[3]) > 0.999999) continue;
      }
      if (!turn) continue;
      // The same turn, seen from the chest.
      rot = rot || { ...pose.rot };
      let chest = q.ident();
      for (let i = skel.bones[skel.index['upperArm.' + side]].parent; i >= 0; i = skel.bones[i].parent) chest = q.mul(pose.rot[skel.bones[i].name] || q.ident(), chest);
      const back = [-chest[0], -chest[1], -chest[2], chest[3]];
      const name = 'upperArm.' + side;
      rot[name] = q.normalise(q.mul(q.mul(back, q.mul(turn, chest)), pose.rot[name] || q.ident()));
    }
    return rot ? { ...pose, rot } : pose;
  }

  DM.ArmRoom = { measure, clear };
})();
