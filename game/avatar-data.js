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
//   face     'eye' | 'brow' | 'mouth': moves with the face tracker's expression
//            (the side comes from at[0]: + is the avatar's left)
//
// Saved in localStorage 'dancemonkey.avatar.v1' as { version, parts }.
// Saved parts win; parts added to the defaults later are added on load.
//
// `design` numbers the default look. When the defaults are redesigned
// (DESIGN goes up), a device's avatar saved under an older design is kept
// in 'dancemonkey.avatar.previous.v1' and the new look starts; the Avatar
// editor offers to bring the previous one back. Nothing is lost.
(function () {
  const DM = (window.DM = window.DM || {});
  const KEY = 'dancemonkey.avatar.v1';
  const PREVIOUS_KEY = 'dancemonkey.avatar.previous.v1';
  const DESIGN = 2; // 1: girl in a skirt (0.1.0). 2: slim, neutral, simple (0.3.0).

  const C = {
    skin: '#d9a98a',
    top: '#3fa7a3',
    trousers: '#3d4459',
    shoes: '#f2f2f2',
    hair: '#3b2a20',
    eyes: '#24242f',
    mouth: '#8c3d4a',
    brows: '#2b1d15',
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
      { id: 'head', name: 'Head', group: 'Body', bone: 'head', kind: 'blob', colour: C.skin, rx: 0.112, ry: 0.132, rz: 0.118, at: [0, 0.11, 0] },
      { id: 'neck', name: 'Neck', group: 'Body', bone: 'neck', kind: 'limb', colour: C.skin, r1: 0.034, r2: 0.034, start: -0.3, end: 1.2 },
      ...pairOf({ id: 'upperArm.L', name: 'Upper arm (left)', group: 'Body', bone: 'upperArm.L', kind: 'limb', colour: C.skin, r1: 0.032, r2: 0.029, start: 0, end: 1 }),
      ...pairOf({ id: 'lowerArm.L', name: 'Lower arm (left)', group: 'Body', bone: 'lowerArm.L', kind: 'limb', colour: C.skin, r1: 0.029, r2: 0.025, start: 0, end: 1 }),
      ...pairOf({ id: 'hand.L', name: 'Hand (left)', group: 'Body', bone: 'hand.L', kind: 'blob', colour: C.skin, rx: 0.038, ry: 0.03, rz: 0.022, at: [0.035, 0, 0] }),

      ...pairOf({ id: 'eye.L', name: 'Eye (left)', group: 'Face', face: 'eye', bone: 'head', kind: 'blob', colour: C.eyes, rx: 0.015, ry: 0.021, rz: 0.01, at: [0.04, 0.12, 0.108] }),
      ...pairOf({ id: 'brow.L', name: 'Eyebrow (left)', group: 'Face', face: 'brow', bone: 'head', kind: 'blob', colour: C.brows, rx: 0.022, ry: 0.0055, rz: 0.008, at: [0.042, 0.153, 0.104] }),
      { id: 'mouth', name: 'Mouth', group: 'Face', face: 'mouth', bone: 'head', kind: 'blob', colour: C.mouth, rx: 0.026, ry: 0.0065, rz: 0.01, at: [0, 0.062, 0.108] },

      { id: 'hair', name: 'Hair', group: 'Hair', bone: 'head', kind: 'blob', colour: C.hair, rx: 0.121, ry: 0.11, rz: 0.122, at: [0, 0.16, -0.02] },

      { id: 'top', name: 'Top', group: 'Clothes', bone: 'chest', kind: 'box', colour: C.top, hx: 0.11, hy: 0.11, hz: 0.072, round: 0.06, at: [0, 0.03, 0] },
      { id: 'waist', name: 'Top (waist)', group: 'Clothes', bone: 'spine', kind: 'blob', colour: C.top, rx: 0.098, ry: 0.1, rz: 0.068, at: [0, 0.05, 0] },
      ...pairOf({ id: 'sleeve.L', name: 'Sleeve (left)', group: 'Clothes', bone: 'upperArm.L', kind: 'limb', colour: C.top, r1: 0.04, r2: 0.036, start: 0, end: 0.5 }),
      { id: 'trousers', name: 'Trousers', group: 'Clothes', bone: 'hips', kind: 'box', colour: C.trousers, hx: 0.108, hy: 0.07, hz: 0.076, round: 0.05, at: [0, -0.01, 0] },
      ...pairOf({ id: 'trouserTop.L', name: 'Trouser leg, top (left)', group: 'Clothes', bone: 'upperLeg.L', kind: 'limb', colour: C.trousers, r1: 0.05, r2: 0.042, start: 0, end: 1 }),
      ...pairOf({ id: 'trouserBottom.L', name: 'Trouser leg, bottom (left)', group: 'Clothes', bone: 'lowerLeg.L', kind: 'limb', colour: C.trousers, r1: 0.041, r2: 0.036, start: 0, end: 1 }),
      ...pairOf({ id: 'shoe.L', name: 'Shoe (left)', group: 'Clothes', bone: 'foot.L', kind: 'box', colour: C.shoes, hx: 0.044, hy: 0.03, hz: 0.085, round: 0.026, at: [0, -0.035, 0.04] }),
    ];
    P.forEach((p) => (p.show = true));
    return P;
  }

  function merge(savedParts) {
    const base = defaults();
    const byId = new Map(savedParts.filter((p) => p && p.id).map((p) => [p.id, p]));
    const parts = base.map((d) => (byId.has(d.id) ? Object.assign({}, d, byId.get(d.id)) : d));
    // Keep saved parts the defaults don't know (made in a newer version).
    for (const p of savedParts) if (p && p.id && !base.some((d) => d.id === p.id)) parts.push(p);
    return parts;
  }

  // A restored older avatar is kept exactly as it was: no new default parts added.
  let onlySaved = false;

  function load() {
    onlySaved = false;
    const saved = DM.Storage.read(KEY);
    if (!saved || !Array.isArray(saved.parts)) return defaults();
    if ((saved.design || 1) < DESIGN) {
      // Redesigned defaults: keep the old avatar safe, start the new look.
      DM.Storage.write(PREVIOUS_KEY, saved);
      DM.Storage.remove(KEY);
      return defaults();
    }
    if (saved.onlySaved) {
      onlySaved = true;
      return saved.parts.map((p) => Object.assign({}, p));
    }
    return merge(saved.parts);
  }

  const saver = DM.Storage.debounced(KEY);
  function save(parts) {
    saver.save(() => ({ version: 1, design: DESIGN, onlySaved, parts }));
  }
  function reset() {
    onlySaved = false;
    saver.flush();
    DM.Storage.remove(KEY);
    return defaults();
  }

  // The avatar kept from before a redesign, if there is one.
  function hasPrevious() {
    const prev = DM.Storage.read(PREVIOUS_KEY);
    return !!(prev && Array.isArray(prev.parts) && prev.parts.length);
  }
  // Swap: the previous avatar becomes current and the current one is kept as previous.
  function swapPrevious(currentParts) {
    const prev = DM.Storage.read(PREVIOUS_KEY);
    if (!prev || !Array.isArray(prev.parts)) return null;
    saver.flush();
    DM.Storage.write(PREVIOUS_KEY, { version: 1, design: DESIGN, onlySaved, parts: currentParts });
    // Keep the other avatar exactly as saved (older designs had different parts).
    const parts = prev.parts.map((p) => Object.assign({}, p));
    onlySaved = true;
    DM.Storage.write(KEY, { version: 1, design: DESIGN, onlySaved: true, parts });
    return parts;
  }

  DM.AvatarData = { KEY, PREVIOUS_KEY, DESIGN, defaults, load, save, reset, hasPrevious, swapPrevious };
})();
