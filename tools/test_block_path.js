// Paths changed in a routine: a dot placed on the stage stays there whatever comes before it, what isn't placed goes along,
// the joins are as smooth as before, and the move itself isn't touched.   node tools/test_block_path.js [a mocap file]
const fs = require('fs');
const path = require('path');
global.window = global;
window.DM = {};
DM.DB = { tx: () => Promise.resolve([]), req: (x) => x };
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
for (const f of ['saved-data-migrations.js', 'engine/math.js', 'engine/rig.js', 'game/storage.js', 'game/fingers.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js', 'game/moves.js', 'game/routines.js', 'game/takes.js', 'game/foot-lock.js', 'game/clip-move.js', 'game/go-round.js', 'game/path-shape.js', 'game/block-path.js', 'game/bvh.js', 'game/travel-lines.js']) (0, eval)(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
const R = DM.Routines;
const P = DM.BlockPath;
const C = DM.ClipMove;
let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${name}${more !== '' ? ` (${more})` : ''}`);
};
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, v, i) => s + v * b[i], 0))));
const file = process.argv[2] || path.join(__dirname, 'fixtures/cmu_60_01_start.bvh');
const take = { ...DM.BVH.toTake(DM.BVH.parse(fs.readFileSync(file, 'utf8')), DM.Rig.createSkeleton(), path.basename(file, '.bvh')), id: 'clip' };
const m = C.bake(take, { start: 1, bpm: 120, beats: 8, repeats: true, centre: true }, 'a');
const get = DM.Moves.get;
DM.Moves.get = (id) => (id === 'move-a' ? { id, name: 'A', beats: 8, colour: '#fff', hold: false, travel: { step: m.step, turn: m.turn }, make: (b) => Object.assign(C.pose(m, b), { air: 0, absolute: true }) } : get(id));
const block = (beat, more) => ({ moveId: 'move-a', beat, beats: 8, mirror: false, ...more });
const make = (travel) => ({ id: 'r', travel, blocks: [block(0), block(8, { beats: 16 }), block(24, { mirror: true }), block(32)] });
const spot = (r, b) => ((p) => [p.root[0], p.root[2]])(R.sample(r, b));
const ends = (r) => r.blocks.map((b, i) => { const p = R.placed(r, i, b.beat + b.beats - 1e-6); return [p.root[0], p.root[2]]; });
// A finger: dot n of block i goes to a place.
const drag = (r, i, n, to) => {
  const model = P.model(r, i);
  const p = model.points[n < 0 ? model.points.length + n : n];
  const f = model.filmed(p.b);
  p.d = [to[0] - f[0], to[1] - f[1]];
  delete p.free;
  delete p.loose;
  P.keep(r, i, model);
};

for (const travel of ['carry', 'turn']) {
  const plain = make(travel);
  const r = make(travel);
  const was = ends(plain);
  const model = P.model(r, 1);
  check(`${travel}: the dots are on the line`, model.points.length === 5 && model.points.every((p) => gap(model.line(p.b), spot(r, 8 + Math.min(p.b, 15.999))) < 0.12), Math.max(...model.points.map((p) => gap(model.line(p.b), spot(r, 8 + Math.min(p.b, 15.999))))).toFixed(3));
  P.keep(r, 1, model);
  check(`${travel}: nothing moved, nothing kept`, !r.blocks.some((b) => b.path));
  const there = [was[1][0] + 0.5, was[1][1] - 0.3];
  drag(r, 1, -1, there);
  let now = ends(r);
  check(`${travel}: an end put somewhere is there`, gap(now[1], there) < 0.01, gap(now[1], there).toFixed(3));
  const on = [2, 3].map((i) => [now[i][0] - was[i][0], now[i][1] - was[i][1]]);
  check(`${travel}: the ones after go along, the ones before don't`, gap(now[0], was[0]) < 1e-6 && (travel === 'turn' || on.every((d) => gap(d, [0.5, -0.3]) < 0.01)));
  drag(r, 0, -1, [was[0][0] - 0.3, was[0][1] + 0.2]);
  now = ends(r);
  check(`${travel}: moving an earlier one leaves it there`, gap(now[1], there) < 0.01 && gap(now[0], [was[0][0] - 0.3, was[0][1] + 0.2]) < 0.01);
  drag(r, 2, 0, [there[0] + 0.1, there[1]]);
  check(`${travel}: a start is where the one before ends`, gap(ends(r)[1], [there[0] + 0.1, there[1]]) < 0.01 && !r.blocks[2].path);
  drag(r, 1, 2, [0.2, 0.6]);
  const mid = P.model(r, 1);
  check(`${travel}: a dot in the middle goes through its place`, gap(mid.line(8), [0.2, 0.6]) < 1e-3 && mid.points.length === 5);
  r.blocks[1].beats = 12;
  r.blocks[2].beat -= 4;
  r.blocks[3].beat -= 4;
  check(`${travel}: a shorter block still goes through them`, gap(P.model(r, 1).line(6), [0.2, 0.6]) < 1e-3 && gap(ends(r)[1], [there[0] + 0.1, there[1]]) < 0.01);
  let jump = 0;
  for (let b = 0; b < 36; b += 0.02) jump = Math.max(jump, gap(spot(r, b), spot(r, b + 0.02)));
  check(`${travel}: no jumps`, jump < 0.05, `${(jump * 100).toFixed(1)} cm`);
  let legs = 0;
  for (let b = 0; b < 36; b += 0.02) for (const k of ['upperLeg.L', 'lowerLeg.L', 'upperLeg.R', 'lowerLeg.R']) legs = Math.max(legs, angle(R.sample(r, b).rot[k], R.sample(r, b + 0.02).rot[k]));
  check(`${travel}: no legs that jump`, legs < 0.3, legs.toFixed(2));
  const lines = DM.TravelLines.paths(r);
  check(`${travel}: the lines go there, with nothing pulled`, gap(lines[1].line[lines[1].line.length - 1].at, [there[0] + 0.1, there[1]]) < 0.01 && lines.slice(1).every((l) => !l.from));
  P.letGo(r, 2, P.model(r, 2), 0);
  check(`${travel}: a dot let go goes along again`, !(r.blocks[1].path.points || []).some((p) => p.k === 1));
  for (const b of r.blocks) P.clear(b);
  check(`${travel}: and all back as it was`, ((same) => same.every((v, i) => gap(v, ends(r)[i]) < 1e-9) && gap(ends(r)[0], was[0]) < 1e-9)(ends({ id: 'x', travel, blocks: r.blocks.map((b) => ({ ...b })) })) && !r.blocks.some((b) => b.path));
}
const first = make('carry');
drag(first, 0, 0, [0.7, 0.7]);
check('the first one starts where it is put', gap(spot(first, 0), [0.7, 0.7]) < 0.01 && gap(R.places(first)[0].from, [0.7, 0.7]) < 1e-3);
const own = make('own');
check('a move with its own place has no dots', P.model(own, 1) === null);
const code = { id: 'c', travel: 'carry', blocks: [{ moveId: 'test.robot', beat: 0, beats: 8 }, { moveId: 'test.robot', beat: 8, beats: 8 }] };
drag(code, 0, -1, [0.8, 0]);
check('a move danced on the spot can be sent across the stage', gap(spot(code, 7.99), [0.8, 0]) < 0.03 && gap(spot(code, 15), [0.8, 0]) < 0.15 && Math.abs(spot(code, 4)[0] - 0.4) < 0.1);
console.log(bad ? `${bad} failed` : 'All good.');
process.exit(bad ? 1 : 0);
