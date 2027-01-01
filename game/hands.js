// Hands worked out from the arms, for clips whose own hands are poor (motion capture often has one wrist stuck bent up and the
// other down). As hands go: the palm carries on the way the forearm goes, the fingers curl a little, and straighten to a
// point as the arm stretches out. Nothing kept is changed: it's done as the clip or move is danced, from `hands` on it.
//
//   hands: { wrist (0 as filmed, 1 in line with the forearm), curl (1: as a hand rests; 0: straight; null: fingers as filmed),
//            point (0 to 1: how much they straighten as the arm does) }, or null
//   DM.Hands.USUAL              what switching it on gives
//   DM.Hands.fix(pose, hands)   the pose with its hands like that (a new one; the same if `hands` is null)
//   DM.Hands.stretch(pose, side)  0 (elbow well bent) to 1 (arm straight)
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3, q } = DM.Math;
  const USUAL = { wrist: 1, curl: 1, point: 1 };
  const STRAIGHT = 0.35; // radians of bend at the elbow: as good as straight
  const BENT = 1.5;
  const along = { L: [1, 0, 0], R: [-1, 0, 0] };
  const back = (r) => [-r[0], -r[1], -r[2], r[3]];

  function stretch(pose, side) {
    const bend = Math.acos(Math.max(-1, Math.min(1, v3.dot(q.rotate(pose.rot[`lowerArm.${side}`] || q.ident(), along[side]), along[side]))));
    const k = Math.max(0, Math.min(1, (BENT - bend) / (BENT - STRAIGHT)));
    return k * k * (3 - 2 * k);
  }

  function fix(pose, hands) {
    if (!hands || !pose) return pose;
    const rot = { ...pose.rot };
    for (const side of ['L', 'R']) {
      const name = `hand.${side}`;
      const r = rot[name];
      if (r && hands.wrist) {
        // Its bend (where it points) and its turn about the forearm: only the bend goes.
        const bend = q.fromTo(along[side], q.rotate(r, along[side]));
        const turn = q.mul(back(bend), r);
        rot[name] = q.normalise(q.mul(q.slerp(bend, q.ident(), hands.wrist), turn));
      }
      if (hands.curl === null || hands.curl === undefined) continue;
      const curl = hands.curl * (1 - 0.9 * (hands.point || 0) * stretch(pose, side));
      for (const finger of DM.Fingers.all(side)) {
        const [, which, joint] = /^([a-z]+)(\d)/.exec(finger);
        rot[finger] = DM.Fingers.curl(finger, DM.Fingers.SHAPES.relaxed[which][joint - 1] * curl);
      }
    }
    return { ...pose, rot };
  }

  DM.Hands = { USUAL, fix, stretch };
})();
