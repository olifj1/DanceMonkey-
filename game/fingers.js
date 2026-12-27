// Fingers: two bones each (thumb1.L, thumb2.L, index1.L … pinky2.R), only on characters that have them.
//
//   DM.Fingers.set(rot, side, shape, amount?)  bend a hand's fingers into a shape (SHAPES) in a pose's rot
//   DM.Fingers.curl(name, a, b?)               one finger bone's turn: a radians towards the palm, b sideways
//   DM.Fingers.relaxed(name, bend)             what a finger does when the dance doesn't say: gently curled,
//                                              more so as the wrist bends back (as real hands do)
//
// They aren't in the standard skeleton (engine/rig.js): a dance without fingers simply leaves them out.
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3, q } = DM.Math;
  const NAMES = ['thumb', 'index', 'middle', 'ring', 'pinky'];
  const FINGER = /^(thumb|index|middle|ring|pinky)([12])\.([LR])$/;
  // Towards the palm in the T-pose (palm down): fingers turn about the knuckle line, the thumb swings across.
  const ACROSS = v3.norm([0.55, 0.85, 0]);
  const SPREAD = { thumb: 0, index: 1, middle: 0.25, ring: -0.45, pinky: -1.2 };

  // [knuckle, middle joint] for each finger, in radians; spread: fingers apart.
  const SHAPES = {
    relaxed: { thumb: [0.12, 0.15], index: [0.22, 0.32], middle: [0.32, 0.42], ring: [0.4, 0.48], pinky: [0.42, 0.5] },
    open: { thumb: [-0.25, -0.05], index: [-0.08, 0], middle: [-0.08, 0], ring: [-0.08, 0], pinky: [-0.08, 0], spread: 0.16 },
    flat: { thumb: [0, 0], index: [0, 0.03], middle: [0, 0.03], ring: [0, 0.03], pinky: [0, 0.03] },
    fist: { thumb: [0.75, 0.75], index: [1.4, 1.65], middle: [1.4, 1.7], ring: [1.4, 1.7], pinky: [1.4, 1.65] },
    point: { thumb: [0.7, 0.7], index: [0, 0.04], middle: [1.35, 1.65], ring: [1.4, 1.7], pinky: [1.4, 1.65] },
    peace: { thumb: [0.8, 0.75], index: [0, 0.03], middle: [0, 0.03], ring: [1.4, 1.65], pinky: [1.4, 1.65], spread: 0.22 },
  };

  function curl(name, a, b = 0) {
    const [, finger, , side] = FINGER.exec(name);
    const r = finger === 'thumb' ? q.axisAngle(ACROSS, a) : q.mul(q.axisAngle([0, 1, 0], -b), q.axisAngle([0, 0, 1], -a));
    return side === 'L' ? r : [r[0], -r[1], -r[2], r[3]];
  }
  function shapeOf(name, shape) {
    const [, finger, joint] = FINGER.exec(name);
    const s = SHAPES[shape];
    return [s[finger][joint - 1], joint === '1' ? (s.spread || 0) * SPREAD[finger] : 0];
  }

  const Fingers = {
    NAMES,
    SHAPES,
    is: (name) => FINGER.test(name),
    all: (side) => NAMES.flatMap((f) => [`${f}1.${side}`, `${f}2.${side}`]),
    curl,
    set(rot, side, shape, amount = 1) {
      for (const name of Fingers.all(side)) {
        const [a, b] = shapeOf(name, shape);
        const [ra] = shapeOf(name, 'relaxed');
        rot[name] = curl(name, ra + (a - ra) * amount, b * amount);
      }
    },
    relaxed(name, bend = 0) {
      const [a] = shapeOf(name, 'relaxed');
      return curl(name, a * Math.max(0.35, Math.min(2, 1 + 0.9 * bend)));
    },
  };
  // Blending a dance that has fingers with one that doesn't goes by way of the relaxed hand.
  for (const side of ['L', 'R']) for (const name of Fingers.all(side)) DM.Rig.REST[name] = Fingers.relaxed(name);
  DM.Fingers = Fingers;
})();
