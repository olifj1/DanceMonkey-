// Moves carrying on from each other: no jumps at the joins or going round, travel as it was filmed, turns, flips, gaps, and
// everything as before in routines that don't. Also finding which clip an older move came from.
//   node tools/test_carry_on.js [a mocap file]
const fs = require('fs');
const path = require('path');
global.window = global;
window.DM = {};
DM.DB = { tx: () => Promise.resolve([]), req: (x) => x };
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
for (const f of ['saved-data-migrations.js', 'engine/math.js', 'engine/rig.js', 'game/storage.js', 'game/fingers.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js', 'game/moves.js', 'game/routines.js', 'game/takes.js', 'game/foot-lock.js', 'game/path-shape.js', 'game/block-path.js', 'game/clip-move.js', 'game/go-round.js', 'game/bvh.js', 'game/travel-lines.js']) (0, eval)(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
const C = DM.ClipMove;
const R = DM.Routines;
let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${name}${more !== '' ? ` (${more})` : ''}`);
};
const { q } = DM.Math;
const spot = (p) => [p.root[0], p.root[2]];
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const near = (a, b, by = 0.02) => gap(a, b) < by;

// Real mocap: salsa, going about the floor. Two moves of 8 beats from it, and one that turns a quarter each time.
const file = process.argv[2] || path.join(__dirname, 'fixtures/cmu_60_01_start.bvh');
const take = { ...DM.BVH.toTake(DM.BVH.parse(fs.readFileSync(file, 'utf8')), DM.Rig.createSkeleton(), path.basename(file, '.bvh')), id: 'clip' };
const how = (start, more) => ({ start, bpm: 130, beats: 8, repeats: true, centre: true, ...more });
const rec = new DM.Takes.Recorder(DM.Rig.createSkeleton(), { source: 'bvh' });
for (let i = 0; i <= 150; i++) {
  const t = i / 30;
  const p = DM.Moves.pose(DM.Moves.get('test.robot'), t * 2);
  p.root = [Math.sin((t / 4) * (Math.PI / 2)) * 0.6, p.root[1], Math.cos((t / 4) * (Math.PI / 2)) * 0.6];
  p.rot = { ...p.rot, hips: q.mul(q.axisAngle([0, 1, 0], (t / 4) * (Math.PI / 2)), p.rot.hips || q.ident()) };
  rec.add(t, p, []);
}
const arc = rec.toTake('arc');
const made = { a: C.bake(take, how(1), 'a'), b: C.bake(take, how(3), 'b'), arc: C.bake(arc, { ...how(0), bpm: 120 }, 'arc'), end: C.bake(take, how(2, { repeats: false }), 'end') };
DM.Moves.setMade(Object.entries(made).map(([id, m]) => ({ id: `move-${id}`, name: id, beats: m.beats, colour: '#fff', hold: m.hold, travel: m.step ? { step: m.step, turn: m.turn } : null, make: (b) => Object.assign(C.pose(m, b), { air: 0, absolute: true }) })));
const block = (id, beat, beats, more) => ({ moveId: /\./.test(id) ? id : `move-${id}`, beat, beats, mirror: false, ...more });
const at = (r, b) => spot(R.sample(r, b));
const true8 = (start) => {
  const fn = C.plan(take, { ...how(start), repeats: false });
  return [spot(fn(0)), spot(fn(8))];
};

const [s1, e1] = true8(1);
check('a move knows how far it really goes', near(made.a.step, [e1[0] - s1[0], e1[1] - s1[1]], 0.001) && !made.end.step, `${Math.hypot(...made.a.step).toFixed(2)} m`);
const one = { travel: 'carry', blocks: [block('a', 0, 24)] };
const fn1 = C.plan(take, { ...how(1), repeats: false });
check('it goes where it was filmed', [2, 5, 6.9].every((b) => near(at(one, b), spot(fn1(b)), 0.005)));
check('each time round from where the last ended', [8, 16, 23.999].every((b, i) => near(at(one, b), [0, 1].map((k) => s1[k] + made.a.step[k] * (i + 1)), 0.01)));

const all = { travel: 'carry', blocks: [block('test.sway', 0, 8), block('a', 8, 16), block('b', 24, 8, { mirror: true }), block('arc', 36, 16, { travel: 'turn' }), block('b', 52, 6, { travel: 'turn' }), block('test.robot', 58, 8), block('end', 66, 8), block('a', 74, 8)] };
const quick = (r, from, to) => {
  let most = 0;
  let where = 0;
  for (let b = from; b < to; b += 0.05) {
    const d = gap(at(r, b), at(r, b + 0.05));
    if (d > most) [most, where] = [d, b];
  }
  return [most, where];
};
const [most, where] = quick(all, 0, 90);
const usual = Math.max(quick(one, 0, 7)[0], quick({ blocks: [block('b', 0, 8)] }, 1, 6.9)[0], 0.02);
check('no slides or jumps anywhere along a routine', most < usual * 1.6, `${(most * 100).toFixed(1)} cm in 1/20 beat at ${where.toFixed(1)}, the dancing itself ${(usual * 100).toFixed(1)}`);
const places = R.places(all);
check('every block starts where the one before ended', all.blocks.every((b, i) => !i || near(places[i].from, spot(R.placed(all, i - 1, all.blocks[i - 1].beat + all.blocks[i - 1].beats)), 1e-6)));
check('in a gap the dancer waits where the last one ended', near(at(all, 34), places[3].from, 0.06));
const arcs = { travel: 'carry', blocks: [block('arc', 0, 32, { travel: 'turn' })] };
check('turned too: a quarter each time comes round in four', near(at(arcs, 0), at(arcs, 31.999), 0.05) && Math.abs(Math.abs(C.heading(R.sample(arcs, 16))) - Math.PI) < 0.1, gap(at(arcs, 0), at(arcs, 31.999)).toFixed(3));
check('only the place: it faces the front again', Math.abs(C.heading(R.sample({ travel: 'carry', blocks: [block('arc', 0, 32)] }, 16))) < 0.05);
const pair = { travel: 'carry', blocks: [block('b', 0, 8), block('b', 8, 8, { mirror: true })] };
check('flipped, it brings the dancer back sideways', Math.abs(at(pair, 15.999)[0] - at(pair, 0)[0]) < 0.02);

const old = { blocks: all.blocks.map(({ travel, ...b }) => b) };
check('a routine from before: every move in its own place, as it was', [10, 23.9, 30, 40, 56].every((b) => {
  const x = old.blocks.find((v) => b >= v.beat && b < v.beat + v.beats);
  const p = DM.Moves.pose(DM.Moves.get(x.moveId), b - x.beat);
  return near(at(old, b), x.mirror ? [-p.root[0], p.root[2]] : spot(p), 1e-6);
}));
check('one block may keep its own place', near(spot(R.placed({ travel: 'carry', blocks: [block('a', 0, 8), block('b', 8, 8, { travel: 'own' })] }, 1, 8)), spot(C.pose(made.b, 0)), 1e-6));
const lines = DM.TravelLines.paths(all, 1.75);
check('the lines join up, with no pulls', lines.every((l, i) => !l.from && !l.back && (!i || near(lines[i - 1].line.at(-1).at, l.start, 0.03))));
check('and show the pull of one that keeps its own place', !!DM.TravelLines.paths({ travel: 'carry', blocks: [block('a', 0, 24), block('b', 24, 8, { travel: 'own' })] })[1].from);

const found = C.find(made.b, take);
check('an older move finds its place in its clip', !!found && Math.abs(found.start - 3) < 0.01 && Math.abs(found.bpm - 130) < 0.6 && found.centre, found && `${found.start.toFixed(3)} s, ${found.bpm.toFixed(1)}`);
const again = new DM.Takes.Recorder(DM.Rig.createSkeleton(), { source: 'bvh' });
for (let i = 0; i <= 300; i++) again.add(i / 30, DM.Moves.pose(DM.Moves.get('test.robot'), (i / 30) * (100 / 60)), []);
const over = again.toTake('over and over');
const step = C.find(C.bake(over, { ...how(2.4), bpm: 100, beats: 4 }, 'x'), over);
check('also in a clip of one step over and over', !!step && Math.abs(step.bpm - 100) < 1 && Math.abs(((step.start / 2.4) % 1) - Math.round((step.start / 2.4) % 1)) < 0.03, step && `${step.start.toFixed(2)} s, ${step.bpm.toFixed(1)}`);
check('but not in another clip', C.find(made.arc, take) === null && C.find(made.a, arc) === null);
console.log(bad ? `${bad} failed` : 'All good.');
process.exit(bad ? 1 : 0);
