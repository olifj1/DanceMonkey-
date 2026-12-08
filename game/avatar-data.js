// The avatar: a list of simple shapes, each fixed to one bone.
//
// Part fields:
//   id, name, group ('Body' | 'Face' | 'Hair' | 'Clothes'), bone, colour, show
//   pair     id of the other side's copy (left/right parts edit together)
//   kind     'limb'  along the bone: r1 (at the start), r2 (at the end),
//                    start and end as fractions of the bone (0 = joint, 1 = tip)
//            'blob'  ellipsoid: rx, ry, rz
//            'box'   rounded box: hx, hy, hz (half sizes), round
//            'flare' open cone hanging down: rTop, rBottom, length
//   at       [x, y, z] metres from the bone's joint (blob, box, flare)
//
// Saved in localStorage 'dancemonkey.avatar.v1' as { version, parts }.
// Saved parts win; parts added to the defaults later are added on load.
(function () {
  const DM = (window.DM = window.DM || {});
  const KEY = 'dancemonkey.avatar.v1';

  const C = {
    skin: '#f2c4a0',
    top: '#5b8def',
    shorts: '#34407a',
    skirt: '#ff6fae',
    shoes: '#ffffff',
    hair: '#6b3b1f',
    eyes: '#2b2b3a',
    cheeks: '#ff9aa8',
    mouth: '#b0485a',
  };

  // Make a left part and its mirrored right copy.
  function pairOf(left) {
    const right = JSON.parse(JSON.stringify(left));
    right.id = left.id.replace(/\.L$/, '.R');
    right.name = left.name.replace('(left)', '(right)');
    right.bone = DM.Rig.sideSwap(left.bone);
    if (right.at) right.at[0] = -right.at[0];
    left.pair = right.id;
    right.pair = left.id;
    return [left, right];
  }

  function defaults() {
    const P = [
      { id: 'head', name: 'Head', group: 'Body', bone: 'head', kind: 'blob', colour: C.skin, rx: 0.155, ry: 0.165, rz: 0.15, at: [0, 0.13, 0] },
      { id: 'neck', name: 'Neck', group: 'Body', bone: 'neck', kind: 'limb', colour: C.skin, r1: 0.045, r2: 0.045, start: 0, end: 1 },
      ...pairOf({ id: 'upperArm.L', name: 'Upper arm (left)', group: 'Body', bone: 'upperArm.L', kind: 'limb', colour: C.skin, r1: 0.045, r2: 0.042, start: 0, end: 1 }),
      ...pairOf({ id: 'lowerArm.L', name: 'Lower arm (left)', group: 'Body', bone: 'lowerArm.L', kind: 'limb', colour: C.skin, r1: 0.041, r2: 0.036, start: 0, end: 1 }),
      ...pairOf({ id: 'hand.L', name: 'Hand (left)', group: 'Body', bone: 'hand.L', kind: 'blob', colour: C.skin, rx: 0.05, ry: 0.042, rz: 0.032, at: [0.05, 0, 0] }),
      ...pairOf({ id: 'upperLeg.L', name: 'Upper leg (left)', group: 'Body', bone: 'upperLeg.L', kind: 'limb', colour: C.skin, r1: 0.062, r2: 0.054, start: 0, end: 1 }),
      ...pairOf({ id: 'lowerLeg.L', name: 'Lower leg (left)', group: 'Body', bone: 'lowerLeg.L', kind: 'limb', colour: C.skin, r1: 0.052, r2: 0.044, start: 0, end: 1 }),

      ...pairOf({ id: 'eye.L', name: 'Eye (left)', group: 'Face', bone: 'head', kind: 'blob', colour: C.eyes, rx: 0.024, ry: 0.032, rz: 0.014, at: [0.055, 0.15, 0.138] }),
      ...pairOf({ id: 'cheek.L', name: 'Cheek (left)', group: 'Face', bone: 'head', kind: 'blob', colour: C.cheeks, rx: 0.03, ry: 0.018, rz: 0.012, at: [0.085, 0.095, 0.12] }),
      { id: 'mouth', name: 'Mouth', group: 'Face', bone: 'head', kind: 'blob', colour: C.mouth, rx: 0.026, ry: 0.009, rz: 0.01, at: [0, 0.075, 0.136] },

      { id: 'hair', name: 'Hair', group: 'Hair', bone: 'head', kind: 'blob', colour: C.hair, rx: 0.165, ry: 0.14, rz: 0.15, at: [0, 0.19, -0.03] },
      { id: 'fringe', name: 'Fringe', group: 'Hair', bone: 'head', kind: 'blob', colour: C.hair, rx: 0.12, ry: 0.05, rz: 0.06, at: [0, 0.24, 0.08] },
      { id: 'bun', name: 'Hair band', group: 'Hair', bone: 'head', kind: 'blob', colour: C.hair, rx: 0.06, ry: 0.06, rz: 0.06, at: [0, 0.22, -0.19] },
      { id: 'ponytail', name: 'Ponytail', group: 'Hair', bone: 'head', kind: 'blob', colour: C.hair, rx: 0.055, ry: 0.11, rz: 0.05, at: [0, 0.1, -0.22] },

      { id: 'top', name: 'Top', group: 'Clothes', bone: 'chest', kind: 'box', colour: C.top, hx: 0.15, hy: 0.12, hz: 0.1, round: 0.07, at: [0, 0.03, 0] },
      { id: 'belly', name: 'Top (waist)', group: 'Clothes', bone: 'spine', kind: 'blob', colour: C.top, rx: 0.135, ry: 0.11, rz: 0.1, at: [0, 0.06, 0] },
      ...pairOf({ id: 'sleeve.L', name: 'Sleeve (left)', group: 'Clothes', bone: 'upperArm.L', kind: 'limb', colour: C.top, r1: 0.058, r2: 0.052, start: 0, end: 0.55 }),
      { id: 'shorts', name: 'Shorts', group: 'Clothes', bone: 'hips', kind: 'box', colour: C.shorts, hx: 0.145, hy: 0.07, hz: 0.1, round: 0.06, at: [0, -0.01, 0] },
      ...pairOf({ id: 'shortsLeg.L', name: 'Shorts leg (left)', group: 'Clothes', bone: 'upperLeg.L', kind: 'limb', colour: C.shorts, r1: 0.075, r2: 0.068, start: 0, end: 0.4 }),
      { id: 'skirt', name: 'Skirt', group: 'Clothes', bone: 'hips', kind: 'flare', colour: C.skirt, rTop: 0.15, rBottom: 0.25, length: 0.22, at: [0, 0.02, 0] },
      ...pairOf({ id: 'shoe.L', name: 'Shoe (left)', group: 'Clothes', bone: 'foot.L', kind: 'box', colour: C.shoes, hx: 0.055, hy: 0.035, hz: 0.1, round: 0.03, at: [0, -0.03, 0.05] }),
    ];
    P.forEach((p) => (p.show = true));
    return P;
  }

  function load() {
    const base = defaults();
    const saved = DM.Storage.read(KEY);
    if (!saved || !Array.isArray(saved.parts)) return base;
    const byId = new Map(saved.parts.filter((p) => p && p.id).map((p) => [p.id, p]));
    const parts = base.map((d) => (byId.has(d.id) ? Object.assign({}, d, byId.get(d.id)) : d));
    // Keep saved parts the defaults don't know (made in a newer version).
    for (const p of saved.parts) if (p && p.id && !base.some((d) => d.id === p.id)) parts.push(p);
    return parts;
  }

  const saver = DM.Storage.debounced(KEY);
  function save(parts) {
    saver.save(() => ({ version: 1, parts }));
  }
  function reset() {
    saver.flush();
    DM.Storage.remove(KEY);
    return defaults();
  }

  DM.AvatarData = { KEY, defaults, load, save, reset };
})();
