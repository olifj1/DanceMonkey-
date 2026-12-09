// Faces: turns the face tracker's readings into the avatar's expression and
// head turn, and checks whether a face matches a target (Copy the face).
//
// Readings ("blendshapes") are 0..1 values named the way Apple names them:
// eyeBlinkLeft, jawOpen, mouthSmileLeft, mouthPucker, browInnerUp,
// browDownLeft, browOuterUpLeft … Left / Right are taken to mean the
// person's own left and right (OWN_SIDE). If a wink on the phone shows on
// the wrong eye, flip OWN_SIDE.
//
// Four extra readings come from the head's turn: headTurnLeft / Right
// (turned 25° = 1) and headTiltUp / Down.
//
// Expression for the avatar (all 0..1, own sides):
//   { blinkL, blinkR, jaw, smile, pucker, browUpL, browUpR, browDownL, browDownR }
(function () {
  const DM = (window.DM = window.DM || {});
  const { q, v3, clamp } = DM.Math;

  const OWN_SIDE = true;
  const TURN_FULL = (25 * Math.PI) / 180;
  const HEAD_FOLLOW = 0.9; // how much of the head turn the avatar copies
  const HEAD_LIMIT = (55 * Math.PI) / 180;

  // ---- Head turn from the 4×4 transform -------------------------------------
  // Camera space: x to the picture's right (the person's left, as the front
  // camera's picture isn't flipped), y up, z towards the camera. A face looking
  // at the camera has no turn, which is exactly our avatar's resting head.
  function headTurn(matrix) {
    if (!matrix || matrix.length < 16) return q.ident();
    const X = v3.norm([matrix[0], matrix[1], matrix[2]]);
    const Y0 = [matrix[4], matrix[5], matrix[6]];
    const Z = v3.norm(v3.cross(X, Y0));
    const Y = v3.cross(Z, X);
    let r = DM.Retarget.fromBasis(X, Y, Z);
    // Copy most of the turn, and never more than a neck can manage.
    const angle = 2 * Math.acos(clamp(r[3], -1, 1));
    if (angle > 1e-4) {
      const s = Math.sin(angle / 2);
      const axis = [r[0] / s, r[1] / s, r[2] / s];
      r = q.axisAngle(axis, Math.min(HEAD_LIMIT, angle * HEAD_FOLLOW));
    }
    return r;
  }

  function turnReadings(headQ) {
    const f = q.rotate(headQ, [0, 0, 1]);
    const yaw = Math.atan2(f[0], f[2]); // + = towards the person's left
    const pitch = Math.asin(clamp(f[1], -1, 1)); // + = looking up
    return {
      headTurnLeft: clamp(yaw / TURN_FULL, 0, 1),
      headTurnRight: clamp(-yaw / TURN_FULL, 0, 1),
      headTiltUp: clamp(pitch / TURN_FULL, 0, 1),
      headTiltDown: clamp(-pitch / TURN_FULL, 0, 1),
    };
  }

  // ---- Readings -> values, expression -------------------------------------
  // All readings with sides made "own side", plus the head-turn readings.
  function values(blend, headQ) {
    const out = {};
    for (const [k, v] of Object.entries(blend || {})) {
      let name = k;
      if (!OWN_SIDE) name = k.replace(/Left$/, '\u0000').replace(/Right$/, 'Left').replace('\u0000', 'Right');
      out[name] = v;
    }
    return Object.assign(out, turnReadings(headQ || q.ident()));
  }

  const g = (v, k) => v[k] || 0;
  function expression(v) {
    return {
      blinkL: g(v, 'eyeBlinkLeft'),
      blinkR: g(v, 'eyeBlinkRight'),
      jaw: g(v, 'jawOpen'),
      smile: (g(v, 'mouthSmileLeft') + g(v, 'mouthSmileRight')) / 2,
      pucker: g(v, 'mouthPucker'),
      browUpL: Math.max(g(v, 'browOuterUpLeft'), g(v, 'browInnerUp')),
      browUpR: Math.max(g(v, 'browOuterUpRight'), g(v, 'browInnerUp')),
      browDownL: g(v, 'browDownLeft'),
      browDownR: g(v, 'browDownRight'),
    };
  }

  // Seen like a mirror: the avatar's left shows your right.
  function mirrorExpression(e) {
    return Object.assign({}, e, {
      blinkL: e.blinkR, blinkR: e.blinkL,
      browUpL: e.browUpR, browUpR: e.browUpL,
      browDownL: e.browDownR, browDownR: e.browDownL,
    });
  }
  function mirrorTurn(r) {
    return [r[0], -r[1], -r[2], r[3]];
  }

  // Gentle smoothing: quick enough for blinks, steady enough not to flicker.
  function Smoother(k = 0.55) {
    this.k = k;
    this.v = null;
    this.head = null;
  }
  Smoother.prototype.apply = function (vals, headQ) {
    if (!this.v) this.v = Object.assign({}, vals);
    else for (const [name, x] of Object.entries(vals)) this.v[name] = (this.v[name] ?? x) + (x - (this.v[name] ?? x)) * this.k;
    this.head = this.head ? q.slerp(this.head, headQ, this.k) : headQ;
    return { values: this.v, head: this.head };
  };

  // ---- Targets for Copy the face ------------------------------------------
  // match: alternatives (any one will do); each is a list of [reading, min, max?].
  const TARGETS = [
    { id: 'smile', name: 'Big smile', emoji: '😁', match: [[['mouthSmileLeft', 0.5], ['mouthSmileRight', 0.5]]] },
    { id: 'surprised', name: 'Surprised', emoji: '😮', match: [[['jawOpen', 0.35], ['browInnerUp', 0.35]]] },
    { id: 'wink', name: 'Wink', emoji: '😉', match: [[['eyeBlinkLeft', 0.55], ['eyeBlinkRight', 0, 0.3]], [['eyeBlinkRight', 0.55], ['eyeBlinkLeft', 0, 0.3]]] },
    { id: 'kiss', name: 'Kiss', emoji: '😗', match: [[['mouthPucker', 0.6]]] },
    { id: 'cross', name: 'Cross face', emoji: '😠', match: [[['browDownLeft', 0.3], ['browDownRight', 0.3]]] },
    { id: 'sleepy', name: 'Eyes shut', emoji: '😴', match: [[['eyeBlinkLeft', 0.6], ['eyeBlinkRight', 0.6]]] },
    { id: 'roar', name: 'Roar like a lion', emoji: '🦁', match: [[['jawOpen', 0.6]]] },
    { id: 'eyebrows', name: 'Eyebrows up', emoji: '🤨', match: [[['browOuterUpLeft', 0.35], ['browOuterUpRight', 0.35], ['jawOpen', 0, 0.25]]] },
    { id: 'turn', name: 'Turn your head', emoji: '↔️', match: [[['headTurnLeft', 0.7]], [['headTurnRight', 0.7]]] },
    { id: 'nod', name: 'Look up', emoji: '⬆️', match: [[['headTiltUp', 0.6]]] },
  ];

  const LABELS = {
    mouthSmileLeft: 'Smile (left)', mouthSmileRight: 'Smile (right)', jawOpen: 'Mouth open',
    browInnerUp: 'Eyebrows up (middle)', eyeBlinkLeft: 'Left eye shut', eyeBlinkRight: 'Right eye shut',
    mouthPucker: 'Lips pushed out', browDownLeft: 'Left eyebrow down', browDownRight: 'Right eyebrow down',
    browOuterUpLeft: 'Left eyebrow up', browOuterUpRight: 'Right eyebrow up',
    headTurnLeft: 'Head turned left', headTurnRight: 'Head turned right', headTiltUp: 'Looking up', headTiltDown: 'Looking down',
  };

  // How well values match a target. ease < 1 makes it easier (lower minimums,
  // higher maximums). Returns { score 0..1, met, parts: [{ name, label, value, min, max, ok }] }.
  function match(target, vals, ease = 1) {
    let best = null;
    for (const alt of target.match) {
      const parts = alt.map(([name, min, max]) => {
        const lo = min * ease;
        const hi = max === undefined ? undefined : Math.min(1, max / ease);
        const value = vals[name] || 0;
        const okLo = value >= lo;
        const okHi = hi === undefined || value <= hi;
        // Partial credit: how far towards the minimum, or how far below the maximum.
        let part = okLo ? 1 : lo > 0 ? value / lo : 1;
        if (!okHi) part = Math.min(part, Math.max(0, 1 - (value - hi) / Math.max(0.01, 1 - hi)));
        return { name, label: LABELS[name] || name, value, min: lo, max: hi, ok: okLo && okHi, part };
      });
      const score = parts.reduce((s, p) => s + p.part, 0) / parts.length;
      const met = parts.every((p) => p.ok);
      if (!best || met > best.met || (met === best.met && score > best.score)) best = { score, met, parts };
    }
    return best;
  }

  DM.Face = { OWN_SIDE, TARGETS, LABELS, headTurn, turnReadings, values, expression, mirrorExpression, mirrorTurn, Smoother, match };
})();
