// Skeleton and poses.
// A rig is a list of bones, each with a head (joint) and tail position in
// metres, in the rest pose. Rest orientation is the world axes, so a bone's
// local space at rest is just "world space moved to its head".
// Bone names follow the usual biped convention (hips, spine, upperArm.L …)
// so motion from other sources can be mapped onto it later.
//
// A pose is { root: [x, y, z], rot: { boneName: quaternion } }.
// Missing bones use the rest rotation.
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3, q, m4 } = DM.Math;

  // Rest pose is a T-pose, facing +Z (character's left is +X).
  const BIPED = [
    { name: 'hips', parent: null, head: [0, 0.68, 0], tail: [0, 0.8, 0] },
    { name: 'spine', parent: 'hips', head: [0, 0.8, 0], tail: [0, 0.95, 0] },
    { name: 'chest', parent: 'spine', head: [0, 0.95, 0], tail: [0, 1.1, 0] },
    { name: 'neck', parent: 'chest', head: [0, 1.1, 0], tail: [0, 1.16, 0] },
    { name: 'head', parent: 'neck', head: [0, 1.16, 0], tail: [0, 1.44, 0] },
    { name: 'upperArm.L', parent: 'chest', head: [0.14, 1.07, 0], tail: [0.38, 1.07, 0] },
    { name: 'lowerArm.L', parent: 'upperArm.L', head: [0.38, 1.07, 0], tail: [0.6, 1.07, 0] },
    { name: 'hand.L', parent: 'lowerArm.L', head: [0.6, 1.07, 0], tail: [0.69, 1.07, 0] },
    { name: 'upperArm.R', parent: 'chest', head: [-0.14, 1.07, 0], tail: [-0.38, 1.07, 0] },
    { name: 'lowerArm.R', parent: 'upperArm.R', head: [-0.38, 1.07, 0], tail: [-0.6, 1.07, 0] },
    { name: 'hand.R', parent: 'lowerArm.R', head: [-0.6, 1.07, 0], tail: [-0.69, 1.07, 0] },
    { name: 'upperLeg.L', parent: 'hips', head: [0.08, 0.66, 0], tail: [0.08, 0.38, 0] },
    { name: 'lowerLeg.L', parent: 'upperLeg.L', head: [0.08, 0.38, 0], tail: [0.08, 0.08, 0] },
    { name: 'foot.L', parent: 'lowerLeg.L', head: [0.08, 0.08, 0], tail: [0.08, 0.02, 0.14] },
    { name: 'upperLeg.R', parent: 'hips', head: [-0.08, 0.66, 0], tail: [-0.08, 0.38, 0] },
    { name: 'lowerLeg.R', parent: 'upperLeg.R', head: [-0.08, 0.38, 0], tail: [-0.08, 0.08, 0] },
    { name: 'foot.R', parent: 'lowerLeg.R', head: [-0.08, 0.08, 0], tail: [-0.08, 0.02, 0.14] },
  ];

  function createSkeleton(def = BIPED) {
    const index = {};
    const bones = def.map((b, i) => {
      index[b.name] = i;
      return { name: b.name, head: b.head.slice(), tail: b.tail.slice(), parent: -1, offset: b.head.slice() };
    });
    def.forEach((b, i) => {
      if (b.parent === null) return;
      const p = index[b.parent];
      if (p === undefined || p >= i) throw new Error(`Bone ${b.name} needs its parent listed first.`);
      bones[i].parent = p;
      bones[i].offset = v3.sub(b.head, def[p].head);
    });
    return { bones, index };
  }

  // One world matrix per bone, mapping bone space (origin at the head,
  // rest-pose axes) to world space.
  function worldMatrices(skel, pose) {
    const out = new Array(skel.bones.length);
    const root = (pose && pose.root) || [0, 0, 0];
    const rot = (pose && pose.rot) || {};
    skel.bones.forEach((b, i) => {
      const r = rot[b.name] || [0, 0, 0, 1];
      if (b.parent < 0) {
        out[i] = m4.fromRT(r, v3.add(b.head, root));
      } else {
        out[i] = m4.mul(out[b.parent], m4.fromRT(r, b.offset));
      }
    });
    return out;
  }

  // The other side's bone name: upperArm.L <-> upperArm.R.
  function sideSwap(name) {
    if (name.endsWith('.L')) return name.slice(0, -2) + '.R';
    if (name.endsWith('.R')) return name.slice(0, -2) + '.L';
    return name;
  }

  // Mirror a pose left to right (reflect across the X = 0 plane).
  function mirrorPose(pose) {
    const rot = {};
    for (const [name, r] of Object.entries(pose.rot || {})) rot[sideSwap(name)] = [r[0], -r[1], -r[2], r[3]];
    const root = pose.root || [0, 0, 0];
    return { root: [-root[0], root[1], root[2]], rot };
  }

  // Blend two poses (t = 0 gives a, 1 gives b). REST: how a bone lies when a pose leaves it out, if not straight
  // (game/fingers.js fills it in).
  const REST = {};
  function blendPoses(a, b, t) {
    const rot = {};
    const names = new Set([...Object.keys(a.rot || {}), ...Object.keys(b.rot || {})]);
    for (const n of names) rot[n] = q.slerp((a.rot || {})[n] || REST[n] || q.ident(), (b.rot || {})[n] || REST[n] || q.ident(), t);
    return { root: v3.lerp(a.root || [0, 0, 0], b.root || [0, 0, 0], t), rot };
  }

  DM.Rig = { REST, BIPED, createSkeleton, worldMatrices, mirrorPose, blendPoses, sideSwap };
})();
