// Swinging hair (game/swing.js) on the real dancer and ponytail. node tools/test_swing.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
global.window = global;
window.DM = { Renderer: { MAX_BONES: 44 } };
for (const f of ['engine/math.js', 'engine/rig.js', 'engine/glb.js', 'game/head-track.js', 'game/retarget.js', 'game/test-poses.js', 'game/moves.js', 'game/paint.js', 'game/piece-fit.js', 'game/fingers.js', 'game/path-shape.js', 'game/arm-room.js', 'game/character.js', 'game/swing.js']) eval(fs.readFileSync(path.join(root, f), 'utf8'));
const { v3, q } = DM.Math;
const read = (f) => {
  const b = fs.readFileSync(path.join(root, f));
  return DM.GLB.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};
let count = 0;
let bad = 0;
const check = (what, yes, more = '') => {
  count++;
  if (!yes) bad++;
  console.log(yes ? 'ok ' : 'BAD', what, more === '' ? '' : `(${more})`);
};
const her = new DM.Character({}, read('characters/dancer.glb'));
const item = JSON.parse(fs.readFileSync(path.join(root, 'wardrobe/library.json'), 'utf8')).pieces.find((p) => p.swing);
const mesh = DM.PieceFit.join(read(item.file.split('?')[0]).meshes);
const tail = DM.Swing.tail(mesh, item.swing);
const N = DM.Swing.LINKS;
{
  let braids = 0;
  let hanging = 0;
  for (let i = 0; i < tail.along.length; i++) {
    const [y, z] = [mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]];
    if (z > 0 && y > 1.4 && tail.along[i] > 0.3) braids++;
    if (y < 1.28 && !(tail.along[i] > 1)) hanging++;
  }
  check('the braids stay with her head and the tail swings', braids === 0 && hanging === 0, `${braids}, ${hanging}`);
  const sums = [...Array(tail.along.length).keys()].every((i) => Math.abs(tail.weights[i * 4] + tail.weights[i * 4 + 1] - 1) < 1e-5 && tail.joints[i * 4 + 1] <= N);
  check('every point follows its links fully', sums);
}
const stand = DM.TestPoses.stand();
const matsOf = (pose) => DM.Rig.worldMatrices(her.skel, her.fit(pose));
const fresh = () => new DM.Swing(her, tail, mesh.positions);
const off = (s) => v3.len(v3.sub(s.at[N], s.want[N]));
{
  const s = fresh();
  for (let f = 0; f < 120; f++) s.step(matsOf(stand), 1 / 60);
  check('standing still it keeps its own shape and is quiet', off(s) < 0.02 && v3.len(s.speed[N]) < 0.02, `${(off(s) * 100).toFixed(1)} cm`);
}
const nod = (t, axis) => ({ ...stand, rot: { ...stand.rot, head: q.axisAngle(axis, Math.sin(t * 4)) } });
for (const [name, axis] of [['turning', [0, 1, 0]], ['tilting', [0, 0, 1]], ['nodding', [1, 0, 0]]]) {
  const s = fresh();
  let most = 0;
  let stretch = 0;
  let fast = 0;
  let sane = true;
  for (let f = 0; f < 600; f++) {
    s.step(matsOf(nod(f / 60, axis)), 1 / 60);
    most = Math.max(most, off(s));
    for (let k = 1; k <= N; k++) {
      stretch = Math.max(stretch, Math.abs(v3.len(v3.sub(s.at[k], s.at[k - 1])) - v3.len(v3.sub(s.want[k], s.want[k - 1]))));
      fast = Math.max(fast, v3.len(s.speed[k]));
    }
    sane = sane && s.bones.every(Number.isFinite);
  }
  for (let f = 0; f < 240; f++) s.step(matsOf(stand), 1 / 60);
  check(`${name} her head: it swings, doesn’t stretch, and settles`, sane && most > 0.08 && stretch < 1e-3 && fast < 12 && off(s) < 0.03, `${(most * 100).toFixed(0)} cm, ${fast.toFixed(1)} m/s, ends ${(off(s) * 100).toFixed(1)} cm`);
}
{
  // Bouncing on the beat mustn't build up, but a spin should still flick it.
  const reach = (id) => {
    const m = DM.Moves.get(id);
    const s = fresh();
    let most = 0;
    for (let f = 0; f < 480; f++) {
      s.step(matsOf(DM.Moves.pose(m, (f / 30) % m.beats)), 1 / 60);
      if (f > 60) most = Math.max(most, off(s));
    }
    return most;
  };
  const [bounce, spin] = [reach('test.groove'), reach('test.spin')];
  check('small bounces leave it calm, a spin flicks it', bounce < 0.08 && spin > 0.2, `${(bounce * 100).toFixed(0)} cm, ${(spin * 100).toFixed(0)} cm`);
}
{
  let sane = true;
  let fast = 0;
  for (const m of DM.Moves.list()) {
    const s = fresh();
    for (let f = 0; f < 240; f++) {
      s.step(matsOf(DM.Moves.pose(m, ((f / 60) * 2) % m.beats)), f % 50 === 49 ? 0.05 : 1 / 60);
      sane = sane && s.bones.every(Number.isFinite);
      fast = Math.max(fast, v3.len(s.speed[N]));
    }
  }
  check('it stays sensible in every move, slow frames too', sane && fast < 15, `${fast.toFixed(1)} m/s`);
  const s = fresh();
  s.step(matsOf(stand), 1 / 60);
  s.step(matsOf({ ...stand, root: [2, 0, 0] }), 1 / 60);
  check('moved across the stage at once, it goes with her', off(s) < 0.05);
}
console.log(`${count - bad} of ${count} passed`);
process.exit(bad ? 1 : 0);
