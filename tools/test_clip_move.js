// Moves made from clips: the right part at the right speed, smooth where they go round, facing the front, an ending
// that holds, the same once kept, and in a routine. node tools/test_clip_move.js
const fs = require('fs');
const path = require('path');
global.window = global;
window.DM = {};
DM.DB = { tx: () => Promise.resolve([]), req: (x) => x };
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
for (const f of ['saved-data-migrations.js', 'engine/math.js', 'engine/rig.js', 'game/storage.js', 'game/fingers.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js', 'game/moves.js', 'game/routines.js', 'game/takes.js', 'game/clip-move.js']) (0, eval)(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
const { q } = DM.Math;
const C = DM.ClipMove;
let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${name}${more !== '' ? ` (${more})` : ''}`);
};
const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));
const apart = (a, b) => Math.max(...Object.keys(a.rot).map((k) => angle(a.rot[k], b.rot[k] || q.ident())), Math.hypot(...a.root.map((v, i) => v - b.root[i])));

// A 12 second clip at 100 beats a minute: a move that never quite repeats, wandering off to one side, turned `yaw` round.
const BPM = 100;
const skel = DM.Rig.createSkeleton();
function clip(yaw = 0, wander = 0.1) {
  const rec = new DM.Takes.Recorder(skel, { source: 'bvh' });
  const turn = q.axisAngle([0, 1, 0], yaw);
  for (let i = 0; i <= 360; i++) {
    const t = i / 30;
    const p = DM.Moves.pose(DM.Moves.get('test.robot'), (t * BPM) / 60);
    p.rot = { ...p.rot, chest: q.mul(p.rot.chest || q.ident(), q.euler(0, 0.05 * t, 0)) };
    p.rot.hips = q.mul(turn, p.rot.hips || q.ident());
    p.root = q.rotate(turn, [p.root[0] + wander * t, p.root[1], p.root[2]]);
    rec.add(t, p, []);
  }
  return rec.toTake('A clip');
}

const take = clip();
const how = { start: 2.4, bpm: BPM, beats: 8, repeats: true };
const live = C.plan(take, how);
const at = (b) => DM.Takes.sample(take, 2.4 + (b * 60) / BPM);
check('beat for beat, it is that part of the clip', [0, 1.3, 4, 6.5].every((b) => Object.keys(live(b).rot).every((k) => angle(live(b).rot[k], at(b).rot[k]) < 1e-3)));
let worst = 0;
let usual = 0;
let own = 0;
for (let b = 0; b < 8; b += 0.05) own = Math.max(own, apart(at(b), at(b + 0.05)));
for (let b = 0; b < 8; b += 0.05) usual = Math.max(usual, apart(live(b), live(b + 0.05 > 7.99 ? 7.99 : b + 0.05)));
worst = apart(live(7.999), live(0));
check('its end meets its start', worst < 0.02, worst.toFixed(4));
check('the clip itself doesn’t', apart(at(7.999), at(0)) > 0.2, apart(at(7.999), at(0)).toFixed(2));
check('no jump the clip hasn’t got', usual < own * 1.1, `${usual.toFixed(2)}, ${own.toFixed(2)}`);
const xs = Array.from({ length: 80 }, (_, i) => live(i / 10).root[0]);
check('it stays in the middle, where the clip wandered', Math.abs(xs.reduce((a, b) => a + b) / 80) < 0.03 && Math.max(...xs) - Math.min(...xs) < 0.25, (Math.max(...xs) - Math.min(...xs)).toFixed(2));

const kept = C.bake(take, how, 'Mine');
let off = 0;
for (let b = 0; b < 16; b += 0.13) off = Math.max(off, apart(live(b), C.pose(kept, b)));
check('kept, it moves the same', off < 0.12, off.toFixed(3));
check('and is small', kept.root.byteLength + kept.rot.byteLength < 40000, `${((kept.root.byteLength + kept.rot.byteLength) / 1000).toFixed(0)} KB`);
take.poses.fill(0);
check('it doesn’t need the clip any more', apart(C.pose(kept, 1), C.pose(kept, 5)) > 0.1);

const side = clip(1.8);
check('turned to face the front', Math.abs(C.heading(C.plan(side, { ...how, front: true })(0))) < 0.01 && Math.abs(C.heading(C.plan(side, how)(0))) > 1);
const end = C.bake(side, { ...how, repeats: false }, 'End');
check('an ending holds its last pose, and starts in the middle', apart(C.pose(end, 8), C.pose(end, 30)) < 1e-6 && Math.hypot(C.pose(end, 0).root[0], C.pose(end, 0).root[2]) < 0.001);
check('past the end of the clip, it holds still rather than breaking', Number.isFinite(C.plan(side, { ...how, start: 11 })(7).root[0]));

// Kept nearer the middle: a clip that walks out 1.5 m and back, swaying on every beat.
const walk = clip(0, 0);
const stride = 3 + walk.bones.length * 4;
for (let i = 0; i < walk.times.length; i++) {
  walk.poses[i * stride] = 1.5 * Math.sin((walk.times[i] / 6) * Math.PI) + 0.06 * Math.sin((walk.times[i] * BPM * 2 * Math.PI) / 60);
  walk.poses[i * stride + 2] = 0;
}
const wide = (fn, n = 8) => {
  const v = Array.from({ length: n * 20 }, (_, i) => fn(i / 20).root[0]);
  return Math.max(...v) - Math.min(...v);
};
const widths = [1, 0.35, 0].map((roam) => wide(C.plan(walk, { ...how, start: 0, roam })));
check('moving around: all of it, a little, on the spot (the sway is kept)', widths[0] > 1 && widths[1] < widths[0] * 0.5 && widths[2] < 0.2 && widths[2] > 0.08, widths.map((w) => w.toFixed(2)).join(', '));
check('and still smooth going round', apart(C.plan(walk, { ...how, roam: 0 })(7.999), C.plan(walk, { ...how, roam: 0 })(0)) < 0.02);
const calmClip = C.redo(walk, { roam: 0 });
const inClip = (t) => wide((s) => DM.Takes.sample(t, s), 12);
check('the clip itself, on the spot', inClip(walk) > 2.5 && inClip(calmClip) < 0.2, inClip(calmClip).toFixed(2));
check('and put back exactly', C.redo(calmClip, { roam: 1 }).poses.every((v, i) => Math.abs(v - walk.poses[i]) < 1e-6));
const slow = C.redo(walk, { speed: 0.5 });
check('kept at half speed: twice as long, the same poses, and back', Math.abs(slow.duration - walk.duration * 2) < 1e-3 && apart(DM.Takes.sample(slow, 6), DM.Takes.sample(walk, 3)) < 1e-3 && Math.abs(C.redo(slow, { speed: 1 }).duration - walk.duration) < 1e-3);

const a = C.activity(clip());
check('how much it moves, from 0 to 1', a.data.length === 360 && Math.max(...a.data) === 1 && Math.min(...a.data) >= 0);
const g = C.guess(a);
check('the tempo is found from the movement (or half or double)', [0.5, 1, 2].some((k) => Math.abs(g / k - BPM) < 3), g);

// In a routine, mirrored and between other moves.
DM.Moves.setMade([{ id: 'move-1', name: 'Mine', beats: 8, colour: '#fff', hold: false, make: (b) => Object.assign(C.pose(kept, b), { air: 0, absolute: true }) }]);
const r = DM.Routines.tidy({ id: 'r', name: 'R', blocks: [{ moveId: 'test.sway', beat: 0, beats: 8 }, { moveId: 'move-1', beat: 8, beats: 16 }, { moveId: 'move-1', beat: 24, beats: 8, mirror: true }, { moveId: 'move-gone', beat: 32, beats: 4 }] });
check('a routine keeps it, and one that isn’t there', r.blocks.length === 4 && DM.Routines.info(r.blocks[3]).name === 'Missing move');
check('danced as it is kept', apart(DM.Routines.sample(r, 12), C.pose(kept, 4)) < 1e-6);
check('mirrored', apart(DM.Routines.sample(r, 28), DM.Rig.mirrorPose(C.pose(kept, 4))) < 1e-6);
let jump = 0;
for (let b = 0; b < 36; b += 0.02) jump = Math.max(jump, apart(DM.Routines.sample(r, b), DM.Routines.sample(r, b + 0.02)));
check('no jumps going in, round and out', jump < own * 0.7, jump.toFixed(2));
console.log(bad ? `${bad} failed` : 'All clip to move checks passed.');
process.exit(bad ? 1 : 0);
