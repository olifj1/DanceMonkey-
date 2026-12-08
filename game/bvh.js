// BVH motion files (the common mocap text format) -> takes.
//
// DM.BVH.parse(text)              -> { joints, frameCount, frameTime, data }
// DM.BVH.toTake(bvh, skel, name)  -> a take (see game/takes.js), source 'bvh'
//
// A BVH skeleton is rarely shaped like ours, so we don't copy its rotations.
// Instead we work out where its joints are in every frame, turn those into
// the same body points the camera tracker gives (shoulders, elbows, wrists,
// hips, knees, ankles, toes, ears, nose), and send them through the same
// retargeting as a camera take. Imported dances and recorded dances are then
// made, stored and played in exactly the same way.
//
// Joint names are matched loosely (CMU, Mixamo and most other conventions:
// LeftArm / LeftUpperArm / mixamorig:LeftArm …). Y is up; the file's own
// units are scaled so its hips match our rig's height.
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3, q } = DM.Math;

  // ---- Parsing ---------------------------------------------------------
  function parse(text) {
    const tokens = String(text).split(/\s+/).filter(Boolean);
    let i = 0;
    const next = () => tokens[i++];
    const expect = (word) => {
      const t = next();
      if (t !== word) throw new Error(`This doesn't look like a BVH file (expected "${word}", found "${t}").`);
    };
    const num = () => {
      const n = Number(next());
      if (!Number.isFinite(n)) throw new Error('The BVH file has a number it can’t read.');
      return n;
    };

    expect('HIERARCHY');
    const joints = [];
    let channelCount = 0;

    function joint(parent) {
      const name = next();
      expect('{');
      const j = { name, parent, offset: [0, 0, 0], channels: [], chanStart: channelCount, end: null };
      const index = joints.push(j) - 1;
      for (;;) {
        const t = next();
        if (t === 'OFFSET') j.offset = [num(), num(), num()];
        else if (t === 'CHANNELS') {
          const n = num();
          for (let k = 0; k < n; k++) j.channels.push(next());
          channelCount += n;
        } else if (t === 'JOINT') joint(index);
        else if (t === 'End') {
          expect('Site');
          expect('{');
          expect('OFFSET');
          j.end = [num(), num(), num()];
          expect('}');
        } else if (t === '}') break;
        else throw new Error(`The BVH file has something unexpected: "${t}".`);
      }
    }

    expect('ROOT');
    joint(-1);
    expect('MOTION');
    expect('Frames:');
    const frameCount = Math.floor(num());
    expect('Frame');
    expect('Time:');
    const frameTime = num();
    const data = new Float32Array(frameCount * channelCount);
    for (let k = 0; k < data.length; k++) {
      const v = Number(tokens[i++]);
      if (!Number.isFinite(v)) throw new Error('The BVH file ends early or has a damaged frame.');
      data[k] = v;
    }
    if (!frameCount || !(frameTime > 0)) throw new Error('The BVH file has no motion in it.');
    return { joints, channelCount, frameCount, frameTime, data };
  }

  // World position and rotation of every joint in one frame.
  const AXES = { Xrotation: [1, 0, 0], Yrotation: [0, 1, 0], Zrotation: [0, 0, 1] };
  function pose(bvh, frame) {
    const row = frame * bvh.channelCount;
    const out = new Array(bvh.joints.length);
    bvh.joints.forEach((j, idx) => {
      const posv = [0, 0, 0];
      let rot = q.ident();
      // Rotations apply in the order the channels are listed.
      j.channels.forEach((c, k) => {
        const v = bvh.data[row + j.chanStart + k];
        if (c === 'Xposition') posv[0] = v;
        else if (c === 'Yposition') posv[1] = v;
        else if (c === 'Zposition') posv[2] = v;
        else if (AXES[c]) rot = q.mul(rot, q.axisAngle(AXES[c], (v * Math.PI) / 180));
      });
      const move = v3.add(j.offset, posv);
      if (j.parent < 0) {
        out[idx] = { pos: move, rot };
      } else {
        const p = out[j.parent];
        out[idx] = { pos: v3.add(p.pos, q.rotate(p.rot, move)), rot: q.mul(p.rot, rot) };
      }
    });
    return out;
  }

  // Rest positions (all channels zero).
  function rest(bvh) {
    const out = [];
    bvh.joints.forEach((j, idx) => {
      out[idx] = j.parent < 0 ? [0, 0, 0] : v3.add(out[j.parent], j.offset);
    });
    return out;
  }

  // ---- Matching joint names ---------------------------------------------
  const clean = (name) => String(name).toLowerCase().replace(/^.*[:|]/, '').replace(/[\s_.-]/g, '');
  const NAMES = {
    shoulder: ['{s}arm', '{s}upperarm', '{s}uparm', '{s}humerus', 'upperarm{s}'],
    elbow: ['{s}forearm', '{s}lowerarm', '{s}elbow', 'lowerarm{s}', 'forearm{s}'],
    wrist: ['{s}hand', '{s}wrist', 'hand{s}'],
    finger: ['{s}handindex1', '{s}fingerbase', '{s}handmiddle1', '{s}index1', '{s}middle1'],
    hip: ['{s}upleg', '{s}upperleg', '{s}thigh', '{s}femur', 'upperleg{s}', 'thigh{s}'],
    knee: ['{s}leg', '{s}lowerleg', '{s}shin', '{s}knee', '{s}calf', 'lowerleg{s}', 'calf{s}'],
    ankle: ['{s}foot', '{s}ankle', 'foot{s}'],
    toe: ['{s}toebase', '{s}toe', '{s}toes', 'toe{s}'],
    head: ['head'],
  };
  const SIDES = { L: ['left', 'l'], R: ['right', 'r'] };

  function findJoints(bvh) {
    const byName = new Map(bvh.joints.map((j, i) => [clean(j.name), i]));
    const find = (key, side) => {
      for (const pattern of NAMES[key]) {
        for (const s of side ? SIDES[side] : ['']) {
          const i = byName.get(pattern.replace('{s}', s));
          if (i !== undefined) return i;
        }
      }
      return -1;
    };
    const J = { head: find('head') };
    for (const s of ['L', 'R']) {
      for (const key of ['shoulder', 'elbow', 'wrist', 'finger', 'hip', 'knee', 'ankle', 'toe']) J[key + s] = find(key, s);
    }
    const missing = Object.entries(J).filter(([k, v]) => v < 0 && k.indexOf('finger') !== 0 && k.indexOf('toe') !== 0);
    if (missing.length) {
      throw new Error(`This BVH skeleton is missing joints we need (${missing.map(([k]) => k).join(', ')}).`);
    }
    return J;
  }

  // ---- Conversion ---------------------------------------------------------
  const HEAD_PITCH = 0.3; // matches the camera retargeting: the nose sits below the ears

  function toTake(bvh, skel, name, { fps = 30 } = {}) {
    const J = findJoints(bvh);
    const LM = DM.Retarget.LM;
    const restPos = rest(bvh);

    // Scale the file's units so its standing hip height matches our rig.
    const hipMid = v3.scale(v3.add(restPos[J.hipL], restPos[J.hipR]), 0.5);
    const footLow = Math.min(restPos[J.ankleL][1], restPos[J.ankleR][1]);
    const ourHip = skel.bones[skel.index['upperLeg.L']].head[1] - skel.bones[skel.index['foot.L']].head[1];
    const scale = ourHip / Math.max(1e-6, hipMid[1] - footLow);

    // The file's rest facing, for placing ears and nose on its head.
    const side = v3.norm(v3.sub(restPos[J.shoulderL], restPos[J.shoulderR]));
    const fwd = v3.norm(v3.cross(side, [0, 1, 0]));
    const unit = 1 / scale; // one metre in the file's units

    const retargeter = new DM.Retarget.Retargeter(skel, DM.TestPoses.stand());
    const recorder = new DM.Takes.Recorder(skel, { model: null, source: 'bvh' });
    const step = Math.max(1, Math.round(1 / bvh.frameTime / fps));
    const frames = [];

    for (let f = 0; f < bvh.frameCount; f += step) {
      const W = pose(bvh, f);
      const P = (i) => W[i].pos;
      const pts = new Array(33).fill(null).map(() => ({ p: [0, 0, 0], v: 0 }));
      const put = (lm, p) => (pts[lm] = { p, v: 1 });
      for (const s of ['L', 'R']) {
        put(LM['shoulder' + s], P(J['shoulder' + s]));
        put(LM['elbow' + s], P(J['elbow' + s]));
        put(LM['wrist' + s], P(J['wrist' + s]));
        // Hand direction: towards the fingers, or along the hand joint's own end.
        const wi = J['wrist' + s];
        const wj = bvh.joints[wi];
        let tip;
        if (J['finger' + s] >= 0) tip = P(J['finger' + s]);
        else if (wj.end) tip = v3.add(P(wi), q.rotate(W[wi].rot, wj.end));
        else tip = v3.add(P(wi), v3.scale(v3.norm(v3.sub(P(wi), P(J['elbow' + s]))), 0.08 * unit));
        put(LM['index' + s], tip);
        put(LM['pinky' + s], tip);
        put(LM['hip' + s], P(J['hip' + s]));
        put(LM['knee' + s], P(J['knee' + s]));
        put(LM['ankle' + s], P(J['ankle' + s]));
        // Toes: the toe joint's end if it has one, else the toe joint, else straight ahead of the ankle.
        let toe;
        const tj = J['toe' + s] >= 0 ? bvh.joints[J['toe' + s]] : null;
        if (tj && tj.end) toe = v3.add(P(J['toe' + s]), q.rotate(W[J['toe' + s]].rot, tj.end));
        else if (tj) toe = P(J['toe' + s]);
        else toe = v3.add(P(J['ankle' + s]), q.rotate(W[J['ankle' + s]].rot, v3.scale(fwd, 0.14 * unit)));
        put(LM['toe' + s], toe);
      }
      // Ears and nose from the head joint's turn.
      const hr = W[J.head].rot;
      const hp = P(J.head);
      const around = (local) => v3.add(hp, q.rotate(hr, v3.scale(local, unit)));
      const up = [0, 1, 0];
      put(LM.earL, around(v3.add(v3.scale(side, 0.07), v3.scale(up, 0.05))));
      put(LM.earR, around(v3.add(v3.scale(side, -0.07), v3.scale(up, 0.05))));
      put(LM.nose, around(v3.add(v3.scale(fwd, 0.09), v3.scale(up, 0.05 - 0.09 * Math.tan(HEAD_PITCH)))));

      const out = retargeter.pose(pts);
      if (!out) continue;
      const mid = v3.scale(v3.add(P(J.hipL), P(J.hipR)), 0.5);
      frames.push({ t: f * bvh.frameTime, pose: out, mid, pts });
    }
    if (frames.length < 2) throw new Error('The BVH file has too little motion to use.');

    // Travel across the floor, centred so the dance stays in the middle of the stage.
    let cx = 0;
    let cz = 0;
    for (const fr of frames) {
      cx += fr.mid[0];
      cz += fr.mid[2];
    }
    cx /= frames.length;
    cz /= frames.length;
    for (const fr of frames) {
      fr.pose.root[0] = (fr.mid[0] - cx) * scale;
      fr.pose.root[2] = (fr.mid[2] - cz) * scale;
      // Keep the body points too, in the tracker's form (metres from the mid-hip, x right, y down, z away).
      const world = fr.pts.map((pt) => {
        const r = v3.scale(v3.sub(pt.p, fr.mid), scale);
        return { x: r[0], y: -r[1], z: -r[2], visibility: pt.v };
      });
      recorder.add(fr.t, fr.pose, world);
    }
    const take = recorder.toTake(name);
    take.sourceFile = name;
    take.sourceFps = Math.round(1 / bvh.frameTime);
    return take;
  }

  DM.BVH = { parse, pose, rest, findJoints, toTake };
})();
