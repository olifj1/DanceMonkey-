// The native dancer: its file, its skeleton, and dances fitted to its proportions.
// node tools/test_character.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = { console, TextDecoder };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['engine/math.js', 'engine/rig.js', 'engine/glb.js', 'game/head-track.js', 'game/retarget.js', 'game/test-poses.js', 'game/moves.js', 'game/fingers.js', 'game/path-shape.js', 'game/arm-room.js', 'game/character.js']) {
  if (f === 'game/character.js') ctx.DM.Renderer = { MAX_BONES: 44 };
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
}
const DM = ctx.DM;
let checks = 0;
let bad = 0;
const ok = (yes, what) => {
  checks++;
  if (!yes) {
    bad++;
    console.log('FAILED', what);
  }
};

const lib = JSON.parse(fs.readFileSync(path.join(root, 'characters/library.json')));
for (const entry of lib.characters) {
  const file = fs.readFileSync(path.join(root, entry.file.split('?')[0]));
  ok(file.length < 2.5e6, `${entry.id}: under 2.5 MB`);
  ok(fs.readFileSync(path.join(root, 'sw.js'), 'utf8').includes(`./${entry.file}`), `${entry.id}: kept for offline (sw.js has the same address)`);
  const buffer = new ArrayBuffer(file.length);
  new Uint8Array(buffer).set(file);
  const model = DM.GLB.parse(vm.runInContext('(b) => { const o = new ArrayBuffer(b.length); new Uint8Array(o).set(b); return o; }', ctx)(new Uint8Array(buffer)));
  const mesh = model.meshes[0];
  const n = mesh.positions.length / 3;
  ok(n < 65536 && Math.max(...mesh.indices) < n, `${entry.id}: indices fit`);
  let worst = 0;
  for (let i = 0; i < n; i++) worst = Math.max(worst, Math.abs(1 - mesh.weights[i * 4] - mesh.weights[i * 4 + 1] - mesh.weights[i * 4 + 2] - mesh.weights[i * 4 + 3]));
  ok(worst < 0.001, `${entry.id}: weights add up to 1 (${worst})`);

  const c = new DM.Character({}, model);
  const { bones, index } = c.skel;
  ok(bones.length === 17 && bones.every((b, i) => b.name === DM.Rig.BIPED[i].name), `${entry.id}: the standard bones, in order`);
  for (const b of bones) {
    if (!b.name.endsWith('.L')) continue;
    const r = bones[index[b.name.slice(0, -1) + 'R']];
    ok(Math.abs(b.head[0] + r.head[0]) < 0.002 && Math.abs(b.head[1] - r.head[1]) < 0.002, `${entry.id}: ${b.name} matches the right side`);
  }

  // The head is stiff: from the jaw up (hair and earrings too) only the head bone, or the face warps.
  // The neck bends, and nothing of the chest reaches past it.
  const at0 = JSON.parse(fs.readFileSync(path.join(root, entry.file.split('?')[0].replace('.glb', '.joints.json')))).joints;
  const share = (i, name) => [0, 1, 2, 3].reduce((s, k) => s + (model.skin.joints[mesh.joints[i * 4 + k]] === name ? mesh.weights[i * 4 + k] : 0), 0);
  let loose = 0;
  let necks = 0;
  let leaks = 0;
  for (let i = 0; i < n; i++) {
    const [y, z] = [mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]];
    const up = y > at0.head[1] + 0.035;
    const chin = y > at0.neck[1] + 0.03 && z > 0.12;
    if ((up || chin) && share(i, 'head') < 0.999) loose++;
    if (share(i, 'neck') > 0.9) necks++;
    if (y > at0.neck[1] + 0.03 && share(i, 'head') + share(i, 'neck') < 0.999) leaks++;
  }
  ok(loose === 0, `${entry.id}: the face and head follow only the head bone (${loose} points don't)`);
  ok(necks > 20 && leaks === 0, `${entry.id}: the neck bends, and nothing else pulls on it (${necks} neck points, ${leaks} pulled)`);

  // Bend the whole skin as the phone does, and see where it ends up.
  const step = 7;
  const skinned = (pose) => {
    const fit = c.fit(pose);
    c.update(DM.Rig.worldMatrices(c.skel, fit));
    const out = [];
    for (let i = 0; i < n; i += step) {
      const p = [0, 0, 0];
      for (let k = 0; k < 4; k++) {
        const w = mesh.weights[i * 4 + k];
        const j = mesh.joints[i * 4 + k] * 12;
        for (let r = 0; r < 3; r++) p[r] += w * (c.bones[j + r * 4] * mesh.positions[i * 3] + c.bones[j + r * 4 + 1] * mesh.positions[i * 3 + 1] + c.bones[j + r * 4 + 2] * mesh.positions[i * 3 + 2] + c.bones[j + r * 4 + 3]);
      }
      out.push(p);
    }
    return out;
  };
  const low = (pts) => Math.min(...pts.map((p) => p[1]));
  ok(Math.abs(low(skinned(DM.TestPoses.tpose()))) < 0.01, `${entry.id}: stands on the floor`);
  for (const move of DM.Moves.list()) {
    let under = 0;
    let over = 0;
    for (let b = 0; b < move.beats; b += 0.25) {
      const pose = DM.Moves.pose(move, b);
      const air = -DM.Retarget.groundOffset(DM.Rig.createSkeleton(), pose);
      const h = low(skinned(pose)) - air;
      under = Math.min(under, h);
      over = Math.max(over, h);
    }
    ok(under > -0.03 && over < 0.03, `${entry.id}: feet on the floor in ${move.name} (${(under * 100).toFixed(1)} to ${(over * 100).toFixed(1)} cm)`);
  }
  // A pose is changed only in where the body is: saved dances stay as they are.
  const p = DM.Moves.pose(DM.Moves.list()[0], 1);
  const before = JSON.stringify(p);
  c.fit(p);
  ok(JSON.stringify(p) === before, `${entry.id}: fitting leaves the dance alone`);
  // Fingers: two bones each, and a fist brings every fingertip near the palm.
  ok(['L', 'R'].every((s) => DM.Fingers.all(s).every((f) => model.skin.joints.includes(f))), `${entry.id}: all ten fingers have bones`);
  c.shape = { positions: mesh.positions, main: Array.from({ length: n }, (_, i) => model.skin.joints[mesh.joints[i * 4 + [0, 1, 2, 3].reduce((a, k) => (mesh.weights[i * 4 + k] > mesh.weights[i * 4 + a] ? k : a), 0)]]) };
  c.room = null;
  const reach = (shape, side) => {
    const pose = DM.TestPoses.tpose();
    DM.Fingers.set(pose.rot, side, shape);
    const mats = DM.Rig.worldMatrices(c.skel, c.fit(pose));
    c.update(mats);
    const wrist = Array.from(mats[c.skel.index['hand.' + side]].slice(12, 15));
    let far = 0;
    for (let i = 0; i < n; i++) {
      if (!/^(index|middle|ring|pinky)2/.test(c.shape.main[i]) || !c.shape.main[i].endsWith(side)) continue;
      const p = [0, 0, 0];
      for (let k = 0; k < 4; k++) for (let r = 0; r < 3; r++) {
        const j = mesh.joints[i * 4 + k] * 12 + r * 4;
        p[r] += mesh.weights[i * 4 + k] * (c.bones[j] * mesh.positions[i * 3] + c.bones[j + 1] * mesh.positions[i * 3 + 1] + c.bones[j + 2] * mesh.positions[i * 3 + 2] + c.bones[j + 3]);
      }
      far = Math.max(far, Math.hypot(p[0] - wrist[0], p[1] - wrist[1], p[2] - wrist[2]));
    }
    return far;
  };
  for (const s of ['L', 'R']) ok(reach('fist', s) < 0.75 * reach('open', s), `${entry.id}: the ${s} hand makes a fist (${reach('fist', s).toFixed(3)} against ${reach('open', s).toFixed(3)} m)`);

  // Arms stay out of her body: an arm sent through her tummy and one pressed into her side.
  c.room = DM.ArmRoom.measure(c);
  const depth = (pose, room) => {
    // How far into her slices the arm goes: what's still left to clear, as a turn.
    const again = DM.ArmRoom.clear(c, room, pose);
    return ['L', 'R'].reduce((m, s) => {
      const [a, b] = [pose, again].map((p) => p.rot['upperArm.' + s] || [0, 0, 0, 1]);
      return Math.max(m, 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))));
    }, 0);
  };
  const { arm } = DM.Moves.helpers;
  for (const [name, up, lo] of [['through her tummy', [0.05, -1, 0.05], [-0.95, 0.1, 0.1]], ['pressed to her side', [-0.15, -1, 0], [-0.1, -1, 0]], ['behind her', [0.05, -0.9, -0.3], [-0.9, -0.1, 0.2]]]) {
    const pose = DM.TestPoses.stand();
    arm(pose.rot, 'L', up, lo);
    const was = depth(pose, c.room);
    const left = depth(DM.ArmRoom.clear(c, c.room, pose), c.room);
    ok(was > 0.08 && left < 0.06, `${entry.id}: an arm ${name} comes out (${was.toFixed(2)}, then ${left.toFixed(2)} rad to go)`);
  }
  const free = DM.TestPoses.tpose();
  ok(DM.ArmRoom.clear(c, c.room, free) === free, `${entry.id}: arms already clear are left alone`);

  // Twisting the hand twists the wrist end of the forearm with it.
  const hand = { root: [0, 0, 0], rot: { 'hand.L': DM.Math.q.axisAngle([1, 0, 0], 1.2) } };
  c.fit(hand);
  c.update(DM.Rig.worldMatrices(c.skel, c.pose));
  const at = (name) => Array.from(c.bones.slice(model.skin.joints.indexOf(name) * 12, model.skin.joints.indexOf(name) * 12 + 12));
  const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
  ok(!same(at('twist.lowerArm.L'), at('lowerArm.L')) && same(at('twist.lowerArm.R'), at('lowerArm.R')), `${entry.id}: the forearm twists with the hand`);
}
let refused = '';
try {
  DM.GLB.parse(vm.runInContext('new ArrayBuffer(40)', ctx));
} catch (err) {
  refused = err.message;
}
ok(/isn’t a \.glb/.test(refused), 'something else is refused plainly');
console.log(bad ? `${bad} of ${checks} character checks FAILED` : `All ${checks} character checks passed`);
process.exit(bad ? 1 : 0);
