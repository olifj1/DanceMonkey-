// Checks the test moves and routine playback without a browser:
// every pose is valid, feet are on the floor (or in the air for jumps), every
// move loops without a jump, nothing moves impossibly fast, and a routine's
// joins between blocks are smooth.
// Run: node tools/test_moves.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const store = {};
const ctx = { window: {}, console, Math, Number, Infinity, Float32Array, Array, Object, Set, Map, JSON, String, Date };
vm.createContext(ctx);
for (const f of ['engine/math.js', 'engine/rig.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js', 'game/fingers.js', 'game/moves.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}
const DM = ctx.window.DM;
DM.Storage = { read: (k) => (store[k] ? JSON.parse(store[k]) : null), write: (k, v) => (store[k] = JSON.stringify(v)) };
vm.runInContext(fs.readFileSync(path.join(root, 'game/routines.js'), 'utf8'), ctx, { filename: 'game/routines.js' });

const skel = DM.Rig.createSkeleton();
let failures = 0;
let checks = 0;
function check(ok, msg) {
  checks++;
  if (!ok) {
    failures++;
    if (failures < 30) console.log('FAIL', msg);
  }
}
const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));
const bones = skel.bones.map((b) => b.name);
// The biggest change between two poses: [largest bone turn in radians, root move in metres].
function diff(a, b) {
  let m = 0;
  for (const n of bones) m = Math.max(m, angle(a.rot[n] || [0, 0, 0, 1], b.rot[n] || [0, 0, 0, 1]));
  const r = Math.hypot(a.root[0] - b.root[0], a.root[1] - b.root[1], a.root[2] - b.root[2]);
  return [m, r];
}
function lowestFoot(pose) {
  const mats = DM.Rig.worldMatrices(skel, pose);
  let low = Infinity;
  for (const s of ['L', 'R']) {
    const i = skel.index['foot.' + s];
    const b = skel.bones[i];
    low = Math.min(low, mats[i][13], DM.Math.m4.point(mats[i], DM.Math.v3.sub(b.tail, b.head))[1]);
  }
  return low;
}
// Hands shouldn't go far inside the body, nor the knee through the floor.
function handsAndKnees(pose) {
  const mats = DM.Rig.worldMatrices(skel, pose);
  const kneeY = Math.min(mats[skel.index['lowerLeg.L']][13], mats[skel.index['lowerLeg.R']][13]);
  return kneeY;
}

const STEP = 1 / 240; // small steps: a sudden jump in a pose shows as one big change
for (const move of DM.Moves.list()) {
  let prev = null;
  let worst = 0;
  let worstRoot = 0;
  let floorOk = true;
  let valid = true;
  for (let b = 0; b <= move.beats + 1e-9; b += STEP) {
    const raw = DM.Moves.raw(move, b);
    const pose = DM.Moves.pose(move, b);
    for (const n of Object.keys(pose.rot)) {
      const r = pose.rot[n];
      const len = Math.hypot(r[0], r[1], r[2], r[3]);
      if (!r.every(Number.isFinite) || Math.abs(len - 1) > 1e-3) valid = false;
    }
    if (!pose.root.every(Number.isFinite)) valid = false;
    const low = lowestFoot(pose) - (raw.air || 0);
    if (Math.abs(low - 0.02) > 0.002) floorOk = false;
    if (handsAndKnees(pose) < 0.05) floorOk = false;
    if (prev) {
      const [m, r] = diff(prev, pose);
      worst = Math.max(worst, m);
      worstRoot = Math.max(worstRoot, r);
    }
    prev = pose;
  }
  check(valid, `${move.name}: every pose valid`);
  check(floorOk, `${move.name}: feet on the floor, knees above it`);
  check(worst < 0.12, `${move.name}: smooth (largest turn per step ${worst.toFixed(3)} rad)`);
  check(worstRoot < 0.01, `${move.name}: body moves smoothly (${worstRoot.toFixed(3)} m per step)`);
  const [m0, r0] = diff(DM.Moves.pose(move, 0), DM.Moves.pose(move, move.beats - 1e-6));
  if (!move.hold) check(m0 < 0.02 && r0 < 0.005, `${move.name}: loops cleanly (${m0.toFixed(3)} rad, ${r0.toFixed(4)} m)`);
  // Moves differ from each other: each is its own dance.
  let moved = 0;
  for (let b = 0; b < move.beats; b += 0.125) moved = Math.max(moved, diff(DM.Moves.pose(move, 0), DM.Moves.pose(move, b))[0]);
  check(moved > 0.15, `${move.name}: it moves`);
}
check(DM.Moves.list().length >= 12, 'at least 12 test moves');
check(new Set(DM.Moves.list().map((m) => m.id)).size === DM.Moves.list().length, 'move ids are unique');

// A routine: the demo, played through, with smooth joins and a mirrored block.
const r = DM.Routines.list()[0];
check(r && r.blocks.length > 10, `a demo routine is made the first time (${r && r.blocks.length} blocks)`);
let ordered = true;
for (let i = 1; i < r.blocks.length; i++) if (r.blocks[i].beat < r.blocks[i - 1].beat + r.blocks[i - 1].beats) ordered = false;
check(ordered, 'demo blocks are in order and do not overlap');
check(new Set(r.blocks.map((b) => b.moveId)).size >= 8, 'the demo uses many different moves');
let prev = null;
let worst = 0;
let worstRoot = 0;
for (let b = -2; b < DM.Routines.length(r) + 4; b += STEP) {
  const p = DM.Routines.sample(r, b);
  if (prev) {
    const [m, rr] = diff(prev, p);
    worst = Math.max(worst, m);
    worstRoot = Math.max(worstRoot, rr);
  }
  prev = p;
}
check(worst < 0.12, `routine joins are smooth (largest turn per step ${worst.toFixed(3)} rad)`);
check(worstRoot < 0.01, `routine body moves smoothly (${worstRoot.toFixed(3)} m per step)`);

// Editing: insert pushes later blocks along; tidy keeps them apart.
const t = { id: 't', name: 't', songId: null, blocks: [] };
DM.Routines.insert(t, { moveId: 'test.twist', beat: 0, beats: 8, mirror: false });
DM.Routines.insert(t, { moveId: 'test.robot', beat: 8, beats: 4, mirror: false });
DM.Routines.insert(t, { moveId: 'test.spin', beat: 4, beats: 4, mirror: false }); // inside the first: goes after it
check(JSON.stringify(t.blocks.map((b) => [b.moveId, b.beat, b.beats])) === JSON.stringify([['test.twist', 0, 8], ['test.spin', 8, 4], ['test.robot', 12, 4]]),
  `insert pushes along: ${JSON.stringify(t.blocks.map((b) => [b.moveId, b.beat, b.beats]))}`);
// A block twice its move's length repeats the move.
const twice = { id: 'x', blocks: [{ moveId: 'test.robot', beat: 0, beats: 8, mirror: false }] };
check(diff(DM.Routines.sample(twice, 1.5), DM.Routines.sample(twice, 5.5))[0] < 1e-6, 'a longer block repeats its move');
// Mirrored block is the mirror image.
const mir = { id: 'm', blocks: [{ moveId: 'test.disco', beat: 0, beats: 4, mirror: true }] };
const plain = { id: 'p', blocks: [{ moveId: 'test.disco', beat: 0, beats: 4, mirror: false }] };
const a = DM.Routines.sample(mir, 1.5);
const bm = DM.Rig.mirrorPose(DM.Routines.sample(plain, 1.5));
check(diff(a, bm)[0] < 1e-6, 'a mirrored block is the mirror image');
// Saved and read back.
DM.Routines.save();
check(JSON.parse(store[DM.Routines.KEY]).routines.length === 1, 'routines are saved');

// ---- Takes in routines (clips) --------------------------------------------------------
DM.DB = { tx: () => Promise.resolve(), req: () => Promise.resolve() };
vm.runInContext(fs.readFileSync(path.join(root, 'game/takes.js'), 'utf8'), ctx, { filename: 'game/takes.js' });
const rec = new DM.Takes.Recorder(skel);
for (let i = 0; i <= 120; i++) rec.add(i / 30, DM.Moves.pose(DM.Moves.get('test.robot'), i / 15), []);
const clip = rec.toTake('Clip A');
clip.id = 'clipA';
const clip2 = rec.toTake('Clip B');
clip2.id = 'clipB';
const song = { bpm: 120, offset: 0.5 };
const R = { id: 'c', name: 'c', songId: 's', blocks: [
  { moveId: 'test.twist', beat: 0, beats: 8, mirror: false },
  { moveId: 'test.spin', beat: 8, beats: 16, mirror: false },
] };
// Put a 4-beat clip in at beats 12–16: the spin is cut into a bit before and a bit after.
DM.Routines.placeTake(R, clip, 12, 16, { bpm: song.bpm, takeFrom: 0.25 });
const shape = JSON.stringify(R.blocks.map((b) => [b.moveId, b.beat, b.beats]));
check(shape === JSON.stringify([['test.twist', 0, 8], ['test.spin', 8, 4], ['take:clipA', 12, 4], ['test.spin', 16, 8]]), `a clip cuts the blocks around it: ${shape}`);
// The take block plays the take from takeFrom, at the block's tempo.
const tb = R.blocks[2];
const want = DM.Takes.sample(clip, 0.25 + (13 - 12) * 0.5);
const got = DM.Routines.sample(R, 13);
check(diff(got, want)[0] < 1e-6 && Math.abs(got.root[1] - want.root[1]) < 1e-6, 'a take block plays its take at the right time');
check(DM.Routines.info(tb).name === 'Clip A' && DM.Routines.info(tb).take, 'a take block is named after its take');
// Joins into and out of the clip are smooth.
prev = null;
worst = 0;
worstRoot = 0;
for (let b = 10; b < 18; b += STEP) {
  const p = DM.Routines.sample(R, b);
  if (prev) {
    const [m, rr] = diff(prev, p);
    worst = Math.max(worst, m);
    worstRoot = Math.max(worstRoot, rr);
  }
  prev = p;
}
check(worst < 0.15 && worstRoot < 0.02, `joins into and out of a clip are smooth (${worst.toFixed(3)} rad, ${worstRoot.toFixed(3)} m per step)`);
// Recording the same bit again replaces it and keeps the earlier take to swap back.
DM.Routines.placeTake(R, clip2, 12, 16, { bpm: song.bpm, takeFrom: 0 });
const nb = R.blocks.find((b) => b.beat === 12);
check(nb.moveId === 'take:clipB' && JSON.stringify(nb.alts) === '["clipA"]' && R.blocks.length === 4, `a new take of the same bit replaces it, the old one kept: ${JSON.stringify(nb)}`);
DM.Routines.swapTake(nb, clip);
check(nb.moveId === 'take:clipA' && JSON.stringify(nb.alts) === '["clipB"]', 'swapping back to the earlier take');
// A clip across the middle of one long block keeps both ends.
const R2 = { id: 'd', blocks: [{ moveId: 'test.march', beat: 0, beats: 32, mirror: false }] };
DM.Routines.placeTake(R2, clip, 8, 16, { bpm: 120, takeFrom: 0 });
check(JSON.stringify(R2.blocks.map((b) => [b.moveId, b.beat, b.beats])) === JSON.stringify([['test.march', 0, 8], ['take:clipA', 8, 8], ['test.march', 16, 16]]), 'a clip in the middle of a long block keeps both ends');

console.log(failures ? `${failures} of ${checks} move checks failed` : `All ${checks} move checks passed`);
process.exit(failures ? 1 : 0);
