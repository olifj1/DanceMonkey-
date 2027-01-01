// A move that goes round, made from real salsa where the start and the end are not alike: with everything on (repeats, a blend,
// the path joined, turning with the path, planted feet) there is no jump, flick or spin anywhere, above all not where it goes
// round.   node tools/test_loop.js [a mocap file] [all]
const fs = require('fs');
const path = require('path');
global.window = global;
window.DM = {};
DM.DB = { tx: () => Promise.resolve([]), req: (x) => x };
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
for (const f of ['saved-data-migrations.js', 'engine/math.js', 'engine/rig.js', 'game/storage.js', 'game/fingers.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js', 'game/moves.js', 'game/routines.js', 'game/takes.js', 'game/foot-lock.js', 'game/clip-move.js', 'game/go-round.js', 'game/path-shape.js', 'game/bvh.js']) (0, eval)(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
const S = DM.PathShape;
const C = DM.ClipMove;
const { q } = DM.Math;
let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${name}${more !== '' ? ` (${more})` : ''}`);
};
const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, v, i) => s + v * b[i], 0))));
const deg = (r) => `${Math.round((r * 180) / Math.PI)}°`;
const file = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2] : path.join(__dirname, 'fixtures/cmu_60_01_start.bvh');
const all = process.argv.includes('all');
const skel = DM.Rig.createSkeleton();
const take = { ...DM.BVH.toTake(DM.BVH.parse(fs.readFileSync(file, 'utf8')), skel, path.basename(file, '.bvh')), id: 'clip' };
if (!process.argv[2] || process.argv[2] === 'all') {
  // The clip in the repository never ends facing another way: here it is danced on a stage that turns, so it does.
  const s = 3 + take.bones.length * 4;
  const hips = 3 + take.bones.indexOf('hips') * 4;
  take.poses = Float32Array.from(take.poses);
  take.times.forEach((t, i) => {
    const y = q.axisAngle([0, 1, 0], t * 0.45);
    const p = take.poses;
    p.set(q.rotate(y, [...p.subarray(i * s, i * s + 3)]), i * s);
    p.set(q.mul(y, [...p.subarray(i * s + hips, i * s + hips + 4)]), i * s + hips);
  });
}
const BONES = take.bones.filter((b) => !/\d/.test(b));
const DT = 1 / 30; // beats: 60 pictures a second at 120 bpm

// What the eye sees: every bone as it stands in the world, and where the dancer is, one picture to the next.
const world = (p) => {
  const out = {};
  for (const b of skel.bones) {
    const r = p.rot[b.name] || [0, 0, 0, 1];
    out[b.name] = b.parent >= 0 ? q.mul(out[skel.bones[b.parent].name], r) : r;
  }
  return out;
};
// A flick: how much faster or slower something turns from one picture to the next. Dancing has some of it; a pop has far more.
function flicks(at, from, to) {
  let most = [0];
  let fast = [0];
  let root = [0];
  let [a, b] = [null, null];
  for (let x = from; x <= to; x += DT) {
    const p = at(x);
    const c = { rot: world(p), root: p.root };
    if (a) {
      for (const n of BONES) {
        const v1 = q.mul(b.rot[n], a.rot[n].map((v, i) => (i < 3 ? -v : v)));
        const v2 = q.mul(c.rot[n], b.rot[n].map((v, i) => (i < 3 ? -v : v)));
        const change = angle(v1, v2);
        if (change > most[0]) most = [change, n, x];
        const turned = angle(c.rot[n], b.rot[n]);
        if (turned > fast[0]) fast = [turned, n, x];
      }
      const j = Math.hypot(...[0, 1, 2].map((k) => c.root[k] - 2 * b.root[k] + a.root[k]));
      if (j > root[0]) root = [j, x];
    }
    [a, b] = [b, c];
  }
  return { most, fast, root };
}
// How far the feet slide while they are on the floor, going round.
function slides(at, from, to) {
  const list = [];
  const seen = [];
  for (let x = from; x <= to; x += 1 / 16) seen.push(at(x));
  const on = DM.FootLock.contacts(skel, seen.map((p, i) => ({ t: i / 32, pose: p })));
  for (const side of ['L', 'R']) {
    let start = null;
    seen.forEach((p, i) => {
      const a = S.ankle(p, side);
      if (!on[i][side]) start = null;
      else if (!start) start = list[list.push({ far: 0, a, n: 0 }) - 1];
      else {
        start.n++;
        start.far = Math.max(start.far, Math.hypot(a[0] - start.a[0], a[2] - start.a[2]));
      }
    });
  }
  return list.filter((l) => l.n > 2).map((l) => l.far);
}

const spb = 0.5;
const filmed = flicks((b) => DM.Takes.sample(take, b * spb), 0.5, take.duration / spb - 0.5);
console.log(`   ${path.basename(file)}: ${take.duration.toFixed(1)} s. As filmed, the quickest flick is ${deg(filmed.most[0])} a picture, the quickest turn ${deg(filmed.fast[0])}`);
const beats = +process.env.BEATS || 8;
const rows = [];
const long = beats * spb;
const starts = [];
for (let t = 0.1; t + long < take.duration - 0.1; t += all ? 0.25 : Math.max(0.35, (take.duration - long) / 14)) starts.push(t);
for (const start of starts) for (const blend of all ? [0.5, 1, 2, 4] : [1, 2, 4]) for (const along of [false, true]) {
  const plan = C.plan(take, { start, bpm: 120, beats, repeats: true, centre: true, blend });
  const { step, turn } = plan.travel;
  const bare = S.loop({ pose: plan, beats, step, turn, blend }, S.fresh(beats));
  const shape = { points: S.fresh(beats).points, along };
  S.join(shape.points, bare.base);
  const made = S.loop({ pose: plan, beats, step, turn, blend }, shape);
  const at = (b) => made.real(((b % beats) + beats) % beats);
  rows.push({ start, blend, along, turn, ...flicks(at, 2, beats + 2), slide: slides(at, 2, beats + 2) });
}
const mean = (l) => l.reduce((s, v) => s + v, 0) / Math.max(1, l.length);
if (all || process.env.SHOW) {
  for (const b of [0.5, 1, 2, 4]) for (const along of [false, true]) {
    const r = rows.filter((x) => x.blend === b && x.along === along);
    if (r.length) console.log(`   blend ${b}${along ? ', along' : ''}: flick worst ${deg(Math.max(...r.map((x) => x.most[0])))}, usual ${deg(mean(r.map((x) => x.most[0])))}; jump ${(Math.max(...r.map((x) => x.root[0])) * 100).toFixed(1)} cm; quickest turn ${deg(Math.max(...r.map((x) => x.fast[0])))}; slide ${(mean(r.flatMap((x) => x.slide)) * 100).toFixed(1)} cm`);
  }
  for (const x of rows.slice().sort((a, b) => b.most[0] - a.most[0]).slice(0, 8)) console.log(`     start ${x.start.toFixed(2)} blend ${x.blend}${x.along ? ' along' : ''} turned ${deg(x.turn)}: ${deg(x.most[0])} ${x.most[1]} at beat ${(x.most[2] % beats).toFixed(2)}`);
}
const ends = rows.filter((x) => Math.abs(x.turn) > 0.7).length;
check('there are moves that end facing another way', ends > 3, `${ends} of ${rows.length}`);
const worst = rows.reduce((a, b) => (b.most[0] > a.most[0] ? b : a));
check('no flicks', worst.most[0] < filmed.most[0] * 1.25 + 0.05, `worst ${deg(worst.most[0])}`);
check('no jumps', Math.max(...rows.map((x) => x.root[0])) < filmed.root[0] * 1.5 + 0.004, `${(Math.max(...rows.map((x) => x.root[0])) * 100).toFixed(1)} cm, filmed ${(filmed.root[0] * 100).toFixed(1)}`);

// The same kept as a move and repeated in a routine: staying put, carrying on, and carrying on turned as well.
const kept = [];
for (const start of starts.filter((s, i) => i % (all ? 6 : 3) === 0)) for (const blend of [1, 2]) {
  const m = C.bake(take, { start, bpm: 120, beats, repeats: true, centre: true, blend }, 'kept');
  DM.Moves.setMade([{ id: 'move-kept', name: 'kept', beats, colour: '#fff', hold: false, travel: { step: m.step, turn: m.turn, blend: m.blend }, make: (b) => Object.assign(C.pose(m, b), { air: 0, absolute: true }) }]);
  DM.Routines.stale();
  for (const travel of ['own', 'carry', 'turn']) {
    const r = { travel: 'carry', blocks: [{ moveId: 'move-kept', beat: 0, beats: beats * 3, mirror: false, travel }] };
    kept.push({ start, blend, travel, turn: m.turn, ...flicks((b) => DM.Routines.sample(r, b), beats - 3, beats * 2 + 1), slide: slides((b) => DM.Routines.sample(r, b), beats - 3, beats * 2 + 1) });
  }
}
for (const travel of ['own', 'carry', 'turn']) {
  const l = kept.filter((x) => x.travel === travel);
  const top = l.reduce((a, b) => (b.most[0] > a.most[0] ? b : a));
  const slid = l.flatMap((x) => x.slide);
  check(`in a routine (${travel}): no flicks`, top.most[0] < filmed.most[0] * 1.25 + 0.05, `worst ${deg(top.most[0])} ${top.most[1]} at ${top.most[2].toFixed(2)}, start ${top.start.toFixed(2)}`);
  console.log(`   feet slide ${(mean(slid) * 100).toFixed(1)} cm, at most ${(Math.max(...slid) * 100).toFixed(1)}`);
}
// Which way it turns can be chosen, and the long way round is smooth too.
{
  const far = rows.filter((x) => x.blend === 2 && Math.abs(x.turn) > 1.2);
  const way = [];
  for (const { start } of far.slice(0, 12)) for (const side of ['left', 'right']) {
    const plan = C.plan(take, { start, bpm: 120, beats, repeats: true, centre: true, blend: 2, way: side });
    const made = S.loop({ pose: plan, beats, ...plan.travel, blend: 2 }, S.fresh(beats));
    way.push({ start, side, lean: plan.round.seen, ...flicks((b) => made.real(((b % beats) + beats) % beats), beats - 2.5, beats + 0.5) });
  }
  check('left and right turn it left and right', way.length > 3 && way.every((x) => (x.side === 'right') === x.lean > 0), `${way.length}`);
  const top = way.reduce((a, b) => (b.most[0] > a.most[0] ? b : a));
  check('no flicks that way either', top.most[0] < filmed.most[0] * 1.25 + 0.05, `worst ${deg(top.most[0])}, turned ${deg(top.lean)}`);
}
console.log(bad ? `${bad} failed` : 'All good.');
process.exit(bad ? 1 : 0);
