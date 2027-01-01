// Moves made from clips: the right part at the right speed, smooth where they go round, facing the front, an ending
// that holds, the same once kept, and in a routine. node tools/test_clip_move.js
const fs = require('fs');
const path = require('path');
global.window = global;
window.DM = {};
DM.DB = { tx: () => Promise.resolve([]), req: (x) => x };
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
for (const f of ['saved-data-migrations.js', 'engine/math.js', 'engine/rig.js', 'game/storage.js', 'game/fingers.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js', 'game/moves.js', 'game/routines.js', 'game/takes.js', 'game/clip-move.js', 'game/foot-lock.js', 'game/go-round.js', 'game/path-shape.js']) (0, eval)(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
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
check('it goes where the clip went', Math.max(...xs) - Math.min(...xs) > 0.35, (Math.max(...xs) - Math.min(...xs)).toFixed(2));

for (const blend of [0.5, 2, 4]) {
  const long = C.plan(take, { ...how, blend });
  const same = 8 - blend;
  check(`a blend of ${blend} beats: as the clip until then, and round smoothly`, apart(long(same - 0.01), at(same - 0.01)) < 1e-3 && apart(long(7.999), long(0)) < 0.02 && apart(long(8 - blend / 2), at(8 - blend / 2)) > 0.01);
  const m = C.bake(take, { ...how, blend }, 'B');
  let d = 0;
  for (let b = 0; b < 8; b += 0.13) d = Math.max(d, apart(long(b), C.pose(m, b)));
  check('  kept the same', m.blend === blend && d < 0.15, d.toFixed(3));
}
const kept = C.bake(take, how, 'Mine');
let off = 0;
for (let b = 0; b < 16; b += 0.13) off = Math.max(off, apart(live(b), C.pose(kept, b)));
check('kept, it moves the same', off < 0.12, off.toFixed(3));
check('and is small', kept.root.byteLength + kept.rot.byteLength < 40000, `${((kept.root.byteLength + kept.rot.byteLength) / 1000).toFixed(0)} KB`);
take.poses.fill(0);
check('it doesn’t need the clip any more', apart(C.pose(kept, 1), C.pose(kept, 5)) > 0.1);

const side = clip(1.8);
const end = C.bake(side, { ...how, repeats: false, centre: true }, 'End');
check('an ending holds its last pose, and starts in the middle', apart(C.pose(end, 8), C.pose(end, 30)) < 1e-6 && Math.hypot(C.pose(end, 0).root[0], C.pose(end, 0).root[2]) < 0.001);
check('past the end of the clip, it holds still rather than breaking', Number.isFinite(C.plan(side, { ...how, start: 11 })(7).root[0]));

// Put in the middle, facing the front: moved and turned as one, so nothing about the dancing itself changes.
const aside = clip(1.8, 0.2);
for (let i = 0, s = 3 + aside.bones.length * 4; i < aside.times.length; i++) aside.poses[i * s] += 0.9;
const own2 = { ...how, repeats: false };
const as = C.plan(aside, own2);
const mid = C.plan(aside, { ...own2, centre: true });
check('as the clip is, until it is centred', Math.abs(as(0).root[0]) > 0.5 && Math.abs(C.heading(as(0))) > 1.5);
check('centred, it starts in the middle facing the front', Math.hypot(mid(0).root[0], mid(0).root[2]) < 1e-6 && Math.abs(C.heading(mid(0))) < 0.01);
const far = (fn, a, b) => Math.hypot(fn(a).root[0] - fn(b).root[0], fn(a).root[2] - fn(b).root[2]);
check('and travels as far as it was filmed', far(as, 0, 8) > 0.8 && [1, 3, 5, 8].every((b) => Math.abs(far(mid, 0, b) - far(as, 0, b)) < 1e-5), far(mid, 0, 8).toFixed(2));
check('its limbs the same', Object.keys(as(3).rot).every((k) => k === 'hips' || angle(as(3).rot[k], mid(3).rot[k]) < 1e-3));
const round = C.plan(aside, { ...how, centre: true });
check('going round, as filmed until its last beat, then back to the start', far(round, 0, 6.9) > 0.6 && apart(round(5), mid(5)) < 1e-6 && apart(round(7.999), round(0)) < 0.02);
const walk = clip();
const slow = C.redo(walk, { speed: 0.5 });
check('kept at half speed: twice as long, the same poses, and back', Math.abs(slow.duration - walk.duration * 2) < 1e-3 && apart(DM.Takes.sample(slow, 6), DM.Takes.sample(walk, 3)) < 1e-3 && Math.abs(C.redo(slow, { speed: 1 }).duration - walk.duration) < 1e-3);
// One 0.54.0 kept nearer the middle.
const kept54 = Object.assign({}, walk, { roam: 0, poses: walk.poses.slice(), path: new Float32Array(walk.times.length * 2) });
for (let i = 0, s = 3 + walk.bones.length * 4; i < walk.times.length; i++) for (const [k, j] of [[0, 0], [1, 2]]) {
  kept54.path[i * 2 + k] = walk.poses[i * s + j];
  kept54.poses[i * s + j] = 0;
}
const back54 = C.redo(kept54, { asFilmed: true });
check('a clip kept nearer the middle by 0.54.0 can be put back', back54.roam === 1 && !back54.path && back54.poses.every((v, i) => v === walk.poses[i]));

// Opened again as it was left, also when the clip's own speed was changed since.
const src = { ...clip(1.8, 0.2), id: 'take-x' };
const left = { start: 2.4, bpm: BPM, beats: 8, repeats: true, centre: true, lock: true, grid: 0.6, songBeat: 32, song: { id: 's' } };
const from = JSON.parse(JSON.stringify(C.source(src, left)));
const back2 = C.again(from, src);
check('where a move came from, and back', from.clip === 'take-x' && from.song === 's' && Object.keys(back2).every((k) => back2[k] === left[k]));
const slower = C.redo(src, { speed: 0.5 });
const twice = C.again(from, slower);
check('the same move from a clip since kept at half speed', twice.grid === 1.2 && [0, 2.5, 5].every((b) => apart(C.plan(src, left)(b), C.plan(slower, twice)(b)) < 1e-3));

// Its clip gone: the kept move is a clip of its own.
const alone = C.asTake(kept, 120);
const whole = { start: 0, bpm: 120, beats: 8, repeats: true };
const worstOf = (f, g) => Math.max(...Array.from({ length: 80 }, (_, i) => apart(f(i / 10), g(i / 10))));
check('a move from itself is the same move', Math.abs(alone.duration - 4) < 1e-9 && worstOf(C.plan(alone, whole), (b) => C.pose(kept, b)) < 0.01);
check('and again once kept', worstOf((b) => C.pose(C.bake(alone, whole, 'Again'), b), (b) => C.pose(kept, b)) < 0.12);
const later = C.plan(alone, { ...whole, start: 1.5, centre: true });
check('it can begin anywhere in it, in the middle, and still goes round', worstOf((b) => ({ root: [0, 0, 0], rot: { head: later(b).rot.head } }), (b) => ({ root: [0, 0, 0], rot: { head: C.pose(kept, b + 3).rot.head } })) < 0.01 && Math.hypot(later(0).root[0], later(0).root[2]) < 1e-6 && apart(later(7.999), later(0)) < 0.02);
const alone2 = C.asTake(end, 120);
check('an ending too', !alone2.round && worstOf(C.plan(alone2, { ...whole, repeats: false }), (b) => C.pose(end, b)) < 0.01);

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
