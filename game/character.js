// A character made from a model: one smooth skin that bends with the skeleton
// (the shape avatar, game/avatar.js, is separate rigid parts). Both offer the same
// things to the scene: skel, fit(pose), draw, casters, pick.
//
//   DM.Character.load(renderer, url)   a promise of a character from a rigged .glb
//                                      (made by tools/rig_character.py)
//
// A character keeps its own proportions. Dances are stored for the standard skeleton
// (engine/rig.js), so fit(pose) moves the body to suit: steps scale with the legs, and
// the lowest foot is as far off the floor as the standard dancer's would be.
// Bone order is the standard skeleton's, so bone indices are the same for everyone.
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3, q, m4 } = DM.Math;
  const TWIST = 'twist.';

  function Character(renderer, model) {
    this.renderer = renderer;
    const { skin, nodes } = model;
    const place = {}; // where each bone's joint is at rest
    const at = (i) => (nodes[i].parent < 0 ? nodes[i].translation : v3.add(at(nodes[i].parent), nodes[i].translation));
    nodes.forEach((n, i) => (place[n.name] = at(i)));
    const tips = (skin.extras && skin.extras.tips) || {};
    this.skel = DM.Rig.createSkeleton(DM.Rig.BIPED.map((b) => {
      if (!place[b.name]) throw new Error(`This character has no “${b.name}” bone.`);
      return { name: b.name, parent: b.parent, head: place[b.name], tail: tips[b.name] || v3.add(place[b.name], v3.sub(b.tail, b.head)) };
    }));
    this.standard = DM.Rig.createSkeleton();
    this.soles = (skin.extras && skin.extras.soles) || null; // points on the floor at rest, from the foot joint
    const legs = (s) => s.bones[s.index['upperLeg.L']].head[1] - s.bones[s.index['foot.L']].head[1];
    this.stride = legs(this.skel) / legs(this.standard);

    this.joints = skin.joints.map((name, i) => {
      const twist = name.startsWith(TWIST) ? name.slice(TWIST.length) : null;
      const bone = this.skel.index[twist || name];
      if (bone === undefined) throw new Error(`This character has a bone the app doesn’t know: “${name}”.`);
      return { bone, twist, inverse: skin.inverseBind[i] };
    });
    if (this.joints.length > DM.Renderer.MAX_BONES) throw new Error('This character has too many bones.');
    this.bones = new Float32Array(this.joints.length * 12); // three rows of a matrix each
    this.pose = null;
    this.meshes = [];
  }

  Character.load = async function (renderer, url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('The dancer couldn’t be loaded.');
    const model = DM.GLB.parse(await res.arrayBuffer());
    if (!model.skin) throw new Error('This model has no skeleton.');
    const c = new Character(renderer, model);
    const textures = await Promise.all(model.images.map(async (im) => renderer.texture(await DM.GLB.picture(im))));
    for (const m of model.meshes) {
      if (!m.joints) continue;
      c.meshes.push({ gpu: renderer.upload(m), colour: m.colour, texture: m.image === null ? null : textures[m.image] });
    }
    return c;
  };

  // The lowest sole point's height for a pose.
  Character.prototype.lowest = function (pose) {
    const mats = DM.Rig.worldMatrices(this.skel, pose);
    let low = Infinity;
    for (const foot of ['foot.L', 'foot.R']) {
      const i = this.skel.index[foot];
      const b = this.skel.bones[i];
      for (const p of (this.soles && this.soles[foot]) || [v3.sub(b.tail, b.head)]) low = Math.min(low, m4.point(mats[i], p)[1]);
    }
    return low;
  };

  // The pose for this body: the same turns, with the body moved to suit its legs.
  Character.prototype.fit = function (pose) {
    const root = pose.root || [0, 0, 0];
    const off = -DM.Retarget.groundOffset(this.standard, pose); // how far the standard dancer's feet are off the floor
    const out = { root: [root[0] * this.stride, 0, root[2] * this.stride], rot: pose.rot };
    out.root[1] = off - this.lowest(out);
    this.pose = out;
    return out;
  };

  // How far a turn goes round the arm's own length (x): the rest of it is the swing.
  function twistOf(r) {
    if (!r) return [0, 0, 0, 1];
    const l = Math.hypot(r[0], r[3]);
    if (l < 1e-4) return [0, 0, 0, 1];
    const s = (r[3] < 0 ? -1 : 1) / l;
    return [r[0] * s, 0, 0, r[3] * s];
  }

  // Work out where every joint has moved the skin to. An arm's twist is shared along it:
  // the shoulder end of the upper arm doesn't twist, the wrist end of the forearm goes
  // with the hand.
  Character.prototype.update = function (mats) {
    const rot = (this.pose && this.pose.rot) || {};
    this.joints.forEach((j, i) => {
      let m = mats[j.bone];
      if (j.twist) {
        const upper = j.twist.startsWith('upperArm');
        const t = twistOf(rot[upper ? j.twist : 'hand' + j.twist.slice(-2)]);
        if (upper) t[0] = -t[0];
        m = m4.mul(m, m4.fromRT(t, [0, 0, 0]));
      }
      m = m4.mul(m, j.inverse);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) this.bones[i * 12 + r * 4 + c] = m[c * 4 + r];
    });
  };

  Character.prototype.casters = function (mats) {
    this.update(mats);
    return this.meshes.map((m) => ({ gpu: m.gpu, model: m4.ident(), bones: this.bones }));
  };
  Character.prototype.draw = function (mats) {
    this.update(mats);
    for (const m of this.meshes) this.renderer.draw(m.gpu, m4.ident(), m.colour, { bones: this.bones, texture: m.texture });
  };
  Character.prototype.pick = () => null; // one piece: nothing to pick yet

  DM.Character = Character;
})();
