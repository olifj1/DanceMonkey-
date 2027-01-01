// A character made from a model: one smooth skin that bends with the skeleton
// (the shape avatar, game/avatar.js, is separate rigid parts). Both offer the same
// things to the scene: skel, fit(pose), draw, casters, pick.
//
//   DM.Character.load(renderer, url, zonesUrl?)   a promise of a character from a rigged .glb
//                                      (made by tools/rig_character.py); zones: what can be recoloured
//   .paint                             her paint (game/paint.js), or null
//   .colours({ hair: '#…' })           recolour her; missing ones go back to how she came
//   .tall()                           metres from the floor to the top of the hair, as dressed
//   .wear(pieces)                      pieces to draw with her (game/wardrobe.js): [{ parts: [{ gpu,
//                                      colour, texture }], positions, drop, close, swing }]; close: it lies on her
//                                      skin; swing: hair that moves (game/swing.js)
//
// A character keeps its own proportions. Dances are stored for the standard skeleton
// (engine/rig.js), so fit(pose) moves the body to suit: steps scale with the legs, and
// the lowest foot is as far off the floor as the standard dancer's would be. Each foot
// stands where the standard dancer's would (so one that is still there is still here).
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
      if (DM.Fingers.is(name)) {
        const up = nodes[nodes.findIndex((x) => x.name === name)].parent;
        const parent = skin.joints.indexOf(nodes[up].name);
        return { finger: name, parent, hand: this.skel.index['hand' + name.slice(-2)], offset: v3.sub(place[name], place[nodes[up].name]), inverse: skin.inverseBind[i] };
      }
      const bone = this.skel.index[twist || name];
      if (bone === undefined) throw new Error(`This character has a bone the app doesn’t know: “${name}”.`);
      return { bone, twist, inverse: skin.inverseBind[i] };
    });
    if (this.joints.length > DM.Renderer.MAX_BONES) throw new Error('This character has too many bones.');
    this.bones = new Float32Array(this.joints.length * 12); // three rows of a matrix each
    this.pose = null;
    this.meshes = [];
    this.pieces = [];
    this.paint = null;
    this.scale = Math.hypot(...skin.inverseBind[0].slice(0, 3)); // from the model's own size to metres
    this.drop = 0; // how far shoes put the floor below her own soles
  }

  Character.load = async function (renderer, url, zonesUrl = null) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('The dancer couldn’t be loaded.');
    const model = DM.GLB.parse(await res.arrayBuffer());
    if (!model.skin) throw new Error('This model has no skeleton.');
    const c = new Character(renderer, model);
    const pictures = await Promise.all(model.images.map((im) => DM.GLB.picture(im)));
    const textures = pictures.map((p) => renderer.texture(p));
    for (const m of model.meshes) {
      if (!m.joints) continue;
      c.meshes.push({ gpu: renderer.upload(m), colour: m.colour, texture: m.image === null ? null : textures[m.image] });
    }
    const m = model.meshes.find((x) => x.joints);
    if (zonesUrl && m && m.image !== null) {
      try {
        const z = await fetch(zonesUrl);
        if (!z.ok) throw new Error('missing');
        c.paint = DM.Paint.open(pictures[m.image], await DM.GLB.picture({ mime: 'image/png', bytes: await z.arrayBuffer() }));
      } catch (err) {
        console.warn('Her colours can’t be changed', err);
      }
    }
    c.shape = DM.PieceFit.body({
      positions: m.positions, normals: m.normals, joints: m.joints, weights: m.weights, indices: m.indices, names: model.skin.joints,
    });
    c.room = DM.ArmRoom.measure(c);
    return c;
  };

  Character.prototype.colours = function (want) {
    if (!this.paint) return;
    const key = JSON.stringify(want);
    if (key === (this.painted || '{}')) return;
    this.painted = key;
    this.renderer.texture(this.paint.colours(want), this.meshes[0].texture);
  };

  Character.prototype.wear = function (pieces) {
    this.pieces = pieces;
    this.room = DM.ArmRoom.measure(this, pieces.filter((p) => p.slot === 'top' || p.slot === 'legs'));
    this.drop = Math.max(0, ...pieces.map((p) => p.drop || 0));
    const close = pieces.filter((p) => p.close);
    if (!close.length && !this.changed) return;
    this.changed = close.length > 0;
    const s = this.changed ? DM.PieceFit.under(this.shape, close) : this.shape;
    this.renderer.reshape(this.meshes[0].gpu, s.positions, s.normals);
  };

  // Metres from the floor to the top of the hair, standing in these shoes.
  Character.prototype.tall = function () {
    const top = (p) => DM.PieceFit.boxOf(p.positions).hi[1];
    return Math.max(this.shape ? top(this.shape) : 0, ...this.pieces.map(top)) * this.scale + this.drop;
  };

  // The lowest sole point's height for a pose.
  Character.prototype.lowest = function (pose) {
    const mats = DM.Rig.worldMatrices(this.skel, pose);
    let low = Infinity;
    for (const foot of ['foot.L', 'foot.R']) {
      const i = this.skel.index[foot];
      const b = this.skel.bones[i];
      for (const p of (this.soles && this.soles[foot]) || [v3.sub(b.tail, b.head)]) low = Math.min(low, m4.point(mats[i], [p[0], p[1] - this.drop, p[2]])[1]);
    }
    return low;
  };

  // The pose for this body: the same turns, with the body moved to suit its legs.
  // Her arms are kept out of her body too (game/arm-room.js).
  // dt: seconds since the last frame, when it's one frame after another.
  Character.prototype.fit = function (pose, dt = 0) {
    if (this.room) pose = DM.ArmRoom.clear(this, this.room, pose, dt > 0 ? (this.eased = this.eased || {}) : null, dt);
    const root = pose.root || [0, 0, 0];
    const off = -DM.Retarget.groundOffset(this.standard, pose); // how far the standard dancer's feet are off the floor
    const out = { root: [root[0] * this.stride, 0, root[2] * this.stride], rot: { ...pose.rot } };
    // Each foot goes where the dance puts it: with narrower hips than the standard dancer's it would swing about as they turn.
    for (const side of ['L', 'R']) {
      const [want, is] = [DM.PathShape.leg({ root, rot: pose.rot }, side).ankle, DM.PathShape.leg(out, side, this.skel).ankle];
      DM.PathShape.reach(out, side, [want[0] * this.stride - is[0], want[2] * this.stride - is[2]], 0, this.skel);
    }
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

  // How far a wrist is bent back (radians; the palm faces down in the T-pose, so back is up).
  function bentBack(r, side) {
    return r ? Math.asin(Math.max(-1, Math.min(1, q.rotate(r, [side === 'L' ? 1 : -1, 0, 0])[1]))) : 0;
  }

  // Work out where every joint has moved the skin to. An arm's twist is shared along it:
  // the shoulder end of the upper arm doesn't twist, the wrist end of the forearm goes
  // with the hand.
  Character.prototype.update = function (mats) {
    const rot = (this.pose && this.pose.rot) || {};
    const at = []; // each finger bone's own matrix (a finger's first bone is listed before its second)
    this.joints.forEach((j, i) => {
      let m;
      if (j.finger) {
        const r = rot[j.finger] || DM.Fingers.relaxed(j.finger, bentBack(rot['hand' + j.finger.slice(-2)], j.finger.slice(-1)));
        m = at[i] = m4.mul(at[j.parent] || mats[j.hand], m4.fromRT(r, j.offset));
      } else m = mats[j.bone];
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

  // Swinging hair, once a frame; dt null: hanging still (a picture).
  Character.prototype.swing = function (mats, dt) {
    for (const p of this.pieces) if (p.swing) p.swing.step(mats, dt);
  };

  Character.prototype.casters = function (mats) {
    this.update(mats);
    const out = this.meshes.map((m) => ({ gpu: m.gpu, model: m4.ident(), bones: this.bones }));
    for (const p of this.pieces) for (const m of p.parts) out.push({ gpu: m.gpu, model: m4.ident(), bones: p.swing ? p.swing.bones : this.bones, doubleSided: true });
    return out;
  };
  Character.prototype.draw = function (mats) {
    this.update(mats);
    for (const m of this.meshes) this.renderer.draw(m.gpu, m4.ident(), m.colour, { bones: this.bones, texture: m.texture });
    for (const p of this.pieces) for (const m of p.parts) this.renderer.draw(m.gpu, m4.ident(), m.colour, { bones: p.swing ? p.swing.bones : this.bones, texture: m.texture, doubleSided: true });
  };
  Character.prototype.pick = () => null; // one piece: nothing to pick yet

  DM.Character = Character;
})();
