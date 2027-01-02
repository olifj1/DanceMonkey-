// How moves go over into each other (game/joins.js), on real mocap: the feet lined up, held still, and looped moves begun on another
// beat. Less sliding, no jumps, nothing changed away from the joins or with all of it off.
//   node tools/test_joins.js [file.bvh]
const fs = require('fs');
const path = require('path');
global.window = global;
window.DM = {};
DM.DB = { tx: () => Promise.resolve([]), req: (x) => x };
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
for (const f of ['saved-data-migrations.js', 'engine/math.js', 'engine/rig.js', 'game/storage.js', 'game/fingers.js', 'game/hands.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js', 'game/moves.js', 'game/cues.js', 'game/joins.js', 'game/routines.js', 'game/takes.js', 'game/foot-lock.js', 'game/go-round.js', 'game/path-shape.js', 'game/block-path.js', 'game/feet.js', 'game/clip-move.js', 'game/bvh.js']) (0, eval)(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
let bad = 0;
const check = (ok, what) => {
  console.log(ok ? 'ok  ' : 'FAIL', what);
  if (!ok) bad++;
};
const C = DM.ClipMove;
const R = DM.Routines;
const file = process.argv[2] || path.join(__dirname, 'fixtures/cmu_60_01_start.bvh');
const take = { ...DM.BVH.toTake(DM.BVH.parse(fs.readFileSync(file, 'utf8')), DM.Rig.createSkeleton(), path.basename(file)), id: 'clip' };
const bpm = take.duration > 20 ? 122 : 130;
const long = (8 * 60) / bpm;
const many = take.duration > 20 ? 10 : 5;
const made = Array.from({ length: many }, (_, i) => ({ ...C.bake(take, { start: 0.3 + (i * (take.duration - long - 0.6)) / (many - 1), bpm, beats: 8, repeats: i !== 2, centre: true, blend: i === 2 ? undefined : 2 }, `m${i}`), feet: DM.Feet.USUAL }));
DM.Moves.setMade(made.map((m, i) => ({ id: `move-${i}`, name: `m${i}`, beats: 8, colour: '#fff', hold: m.hold, travel: m.step ? { step: m.step, turn: m.turn, blend: m.blend } : null, make: (b) => Object.assign(C.pose(m, b), { air: 0, absolute: true }) })));
const order = [];
for (let a = 0; a < many; a++) for (let b = 0; b < many; b++) if (a !== b && order[order.length - 1] !== a) order.push(a, b);
const clean = order.filter((v, i) => v !== order[i - 1]).slice(0, take.duration > 20 ? 60 : 20);
const routine = (joins, more = {}) => ({ id: 'r', travel: 'carry', blocks: clean.map((m, i) => ({ moveId: `move-${m}`, beat: i * 8, beats: 8, mirror: i % 7 === 6, ...(i ? joins : {}) })), ...more });
const mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
const top = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length * 0.9)];
const slides = (r) => r.blocks.slice(1).map((_, i) => DM.Joins.at(r, i + 1));
const plain = routine();
const res = {};
for (const [name, j] of Object.entries({ 'as it was': null, 'lined up': { line: true }, held: { hold: true }, matched: { match: true }, 'lined up and held': { line: true, hold: true }, 'all three': { line: true, hold: true, match: true } })) {
  const t = Date.now();
  const s = slides(routine(j));
  res[name] = [mid(s), top(s)];
  console.log(`     ${name}: usually ${mid(s).toFixed(1)} cm, at worst ${top(s).toFixed(1)} (${((Date.now() - t) / clean.length).toFixed(0)} ms a join)`);
}
check(res['lined up'][0] < res['as it was'][0] * 0.75, 'lining the feet up helps');
check(res.matched[0] < res['as it was'][0], 'beginning on another beat helps');
check(res['lined up and held'][0] < res['as it was'][0] * 0.45, 'lined up and held, most of the slide is gone');
check(res['all three'][0] <= res['lined up and held'][0] + 0.5, 'all three are no worse');

const turned = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((n, v, i) => n + v * b[i], 0)))) * 57.3;
const BONES = ['hips', 'upperLeg.L', 'upperLeg.R', 'lowerLeg.L', 'lowerLeg.R', 'foot.L', 'foot.R'];
const quickest = (r) => {
  let [turn, go] = [0, 0];
  let was = null;
  for (let b = 0.1; b < clean.length * 8 - 0.1; b += 1 / 30) {
    const p = R.sample(r, b);
    if (was) {
      for (const n of BONES) turn = Math.max(turn, turned(p.rot[n], was.rot[n]));
      go = Math.max(go, Math.hypot(...p.root.map((v, i) => v - was.root[i])) * 100);
    }
    was = p;
  }
  return [turn, go];
};
const [a, b] = [quickest(plain), quickest(routine({ line: true, hold: true, match: true }))];
check(b[0] < a[0] * 1.5 + 3 && b[1] < a[1] * 1.6 + 1, `no jumps (at most ${b[0].toFixed(0)}° and ${b[1].toFixed(1)} cm a picture; ${a[0].toFixed(0)}° and ${a[1].toFixed(1)} without)`);
const all = routine({ line: true, hold: true, match: true });
const places = R.places(all);
check(places.every((p, i) => Number.isInteger(p.begin) && (!p.begin || R.turnsRound(all.blocks[i]))) && places.some((p) => p.begin), 'whole beats, and only what goes round');
{
  // From 0.73.0, when it was for the whole routine at once: each block gets its own, and it's danced just the same.
  const old = { ...routine(), joins: { line: true, hold: true, match: true } };
  check(R.settle(old) && !old.joins && old.blocks.slice(1).every((x) => x.line && x.hold && !x.match && (Number.isFinite(x.begin) || !R.turnsRound(x))) && !R.settle(old), 'joins of a whole routine become each block’s own');
  check([9, 16.2, 40.1].every((x) => JSON.stringify(R.sample(old, x).root.map((v) => v.toFixed(4))) === JSON.stringify(R.sample(all, x).root.map((v) => v.toFixed(4)))), 'and it is danced as it was');
  // One changed: the ones before it stay as they were.
  const one = { ...plain, blocks: plain.blocks.map((x, i) => (i === 4 ? { ...x, begin: 3 } : x)) };
  const s0 = slides(plain);
  const s1 = slides(one);
  check(s0.every((v, i) => i === 3 || i === 4 || Math.abs(v - s1[i]) < 0.01), 'one begun on another beat: only its own join changes, and where it ends');
  check(Math.abs(DM.Joins.at(plain, 4, { begin: 3 }) - s1[3]) < 0.01, 'what it would be is what it is');
}
const by = { ...plain, blocks: plain.blocks.map((x, i) => (i === 1 ? { ...x, begin: 3 } : x)) };
const own = R.sample(by, 8 + 2).rot['upperArm.L'];
const want = C.pose(made[clean[1]], 5).rot['upperArm.L'];
check(turned(own, want) < 0.5, 'a beat chosen by hand: the move begins there');
const round = (b) => R.sample({ ...by, blocks: [by.blocks[0], { ...by.blocks[1], beats: 16 }] }, b).root;
check(Math.hypot(...[0, 2].map((i) => round(8 + 5.001)[i] - round(8 + 4.999)[i])) < 0.01, 'and it goes round from there without a jump');
check([3.3, 5, 12].every((x) => JSON.stringify(R.sample(plain, x)) === JSON.stringify(R.sample(routine({}), x))), 'all of it off: as it was');
{
  // Moves that turn, begun on any beat (the owner, 2 Jan 2027: a huge jump between moves): nobody is flung round or moved, where it begins
  // or where it ends; as filmed, and with the path that Loop joins up, each way a move can carry on.
  const P = DM.PathShape;
  const loops = made.filter((m) => !m.hold);
  const joinedUp = (m) => {
    const path = { ...P.fresh(8), join: true };
    const src = { pose: (b) => C.pose(m, b), beats: 8, step: m.step, turn: m.turn, blend: m.blend };
    P.join(path.points, P.loop(src, path).base);
    return P.loop(src, path);
  };
  for (const [what, make] of [['as filmed', (m) => ({ pose: (b) => C.pose(m, b), step: m.step, turn: m.turn })], ['joined up', joinedUp]]) {
    const all = loops.map(make);
    DM.Moves.setMade(all.map((m, i) => ({ id: `move-${i}`, name: `m${i}`, beats: 8, colour: '#fff', travel: { step: m.step, turn: m.turn, blend: 2 }, make: (b) => Object.assign(m.pose(b), { air: 0, absolute: true }) })));
    R.stale();
    for (const travel of ['carry', 'turn', undefined]) {
      const worst = (begins) => {
        let [turn, go] = [0, 0];
        for (let i = 0; i < all.length; i++) for (const k of begins) {
          const r = { id: 'r', travel, blocks: [i + 1, i, i + 2].map((m, n) => ({ moveId: `move-${m % all.length}`, beat: n * 8, beats: 8, mirror: false, ...(n === 1 && k ? { begin: k } : {}) })) };
          for (const at of [8, 16]) for (let b = at - 0.3, was = null; b < at + 0.8; b += 1 / 30) {
            const p = R.sample(r, b);
            if (was) {
              turn = Math.max(turn, turned(p.rot.hips, was.rot.hips));
              go = Math.max(go, Math.hypot(p.root[0] - was.root[0], p.root[2] - was.root[2]) * 100);
            }
            was = p;
          }
        }
        return [turn, go];
      };
      const [x, y] = [worst([0]), worst([1, 2, 3, 4, 5, 6, 7])];
      check(y[0] < Math.max(20, x[0] * 1.6) && y[1] < Math.max(travel ? 5 : 6, x[1] * 1.6), `begun on any beat, ${what}, ${travel || 'its own place'}: no jump (${y[0].toFixed(0)}° and ${y[1].toFixed(1)} cm a picture; ${x[0].toFixed(0)}° and ${x[1].toFixed(1)} from its start)`);
    }
  }
  DM.Moves.setMade(made.map((m, i) => ({ id: `move-${i}`, name: `m${i}`, beats: 8, colour: '#fff', hold: m.hold, travel: m.step ? { step: m.step, turn: m.turn, blend: m.blend } : null, make: (b) => Object.assign(C.pose(m, b), { air: 0, absolute: true }) })));
  R.stale();
}
{
  // How long a join takes (the owner, 2 Jan 2027): longer, shorter, begun before the move does. No jumps, and nothing else changes.
  const same = (r, s, x) => JSON.stringify(R.sample(r, x)) === JSON.stringify(R.sample(s, x));
  const as = routine({ blend: [0, 0.5] });
  check([7.9, 8.1, 8.4, 9, 20.2].every((x) => BONES.every((n) => turned(R.sample(plain, x).rot[n], R.sample(as, x).rot[n]) < 3)), 'half a beat after the join is what it was');
  const path = { points: [{ k: 0 }, { k: 0.5, at: [0.6, -0.3] }, { k: 1, at: [0.2, 0.5] }] };
  for (const travel of ['carry', 'turn', undefined]) {
    const base = quickest({ ...routine(), travel });
    for (const blend of [[0, 0.25], [0, 2], [0, 4], [1, 0], [1, 1], [4, 4]]) {
      const [turn, go] = quickest({ ...routine({ blend }), travel });
      const quick = blend[0] + blend[1] < 0.5 ? 2.5 : 1.3;
      check(turn < base[0] * quick + 3 && go < base[1] * quick + 1, `${blend[0]} before and ${blend[1]} after, ${travel || 'its own place'}: no jump (${turn.toFixed(0)}° and ${go.toFixed(1)} cm; ${base[0].toFixed(0)}° and ${base[1].toFixed(1)})`);
    }
  }
  const bent = (blend) => quickest({ ...plain, blocks: plain.blocks.map((x, i) => (i ? { ...x, begin: i % 4, path, ...(blend ? { blend } : {}) } : x)) });
  const [b0, b1, b2] = [bent(null), bent([2, 2]), bent([0, 4])];
  check(Math.max(b1[0], b2[0]) < b0[0] * 1.3 + 3 && Math.max(b1[1], b2[1]) < b0[1] * 1.3 + 1, `with changed paths and other beats too (${b1[0].toFixed(0)}° and ${b1[1].toFixed(1)} cm, ${b2[0].toFixed(0)}° and ${b2[1].toFixed(1)}; ${b0[0].toFixed(0)}° and ${b0[1].toFixed(1)})`);
  const one = { ...plain, blocks: plain.blocks.map((x, i) => (i === 2 ? { ...x, blend: [2, 1] } : x)) };
  check([8.2, 13.9, 17.1, 24.2].every((x) => same(plain, one, x)) && !same(plain, one, 15) && !same(plain, one, 16.6), 'only round that join');
  check(JSON.stringify(R.blendOf({ blocks: [{ beat: 0, beats: 2 }, { beat: 2, beats: 4, blend: [4, 4] }] }, 1)) === '[1,2]' && JSON.stringify(R.blendOf({ blocks: [{ beat: 0, beats: 2 }, { beat: 4, beats: 4, blend: [4, 4] }] }, 1)) === '[0,0.5]', 'never more than half of either move, and only where they meet');
  const held = quickest(routine({ line: true, hold: true, blend: [1, 1] }));
  const free = quickest(routine({ blend: [1, 1] }));
  check(held[0] < free[0] * 1.5 + 3 && held[1] < free[1] * 1.6 + 1, `and with the feet kept still (${held[0].toFixed(0)}° and ${held[1].toFixed(1)} cm)`);
}
const far = routine({ hold: true });
check(JSON.stringify(R.sample(plain, 4)) === JSON.stringify(R.sample(far, 4)), 'in the middle of a move nothing is held');
let n = 0;
while (R.warm(far) && n < 999) n++;
check(n >= clean.length - 2 && !R.warm(far), 'every join can be worked out ahead');
console.log(bad ? `${bad} failed` : 'All good.');
process.exit(bad ? 1 : 0);
