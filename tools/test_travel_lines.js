// Travel lines: where each block goes, what is out past the ring, and where the dancer is pulled from one move to the
// next. node tools/test_travel_lines.js
const fs = require('fs');
const path = require('path');
global.window = global;
window.DM = {};
DM.DB = { tx: () => Promise.resolve([]), req: (x) => x };
global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
for (const f of ['saved-data-migrations.js', 'engine/math.js', 'engine/rig.js', 'game/storage.js', 'game/fingers.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js', 'game/moves.js', 'game/routines.js', 'game/takes.js', 'game/foot-lock.js', 'game/path-shape.js', 'game/block-path.js', 'game/travel-lines.js']) (0, eval)(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${name}${more !== '' ? ` (${more})` : ''}`);
};
const near = (a, b, by = 0.02) => a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < by;

// Moves that walk to a place in 8 beats, swaying 5 cm on every beat.
const walk = (id, x, z) => ({ id: `move-${id}`, name: id, beats: 8, colour: '#123456', hold: true, make: (b) => ({ root: [(x * b) / 8 + 0.05 * Math.sin(b * Math.PI * 2), 0.9, (z * b) / 8], rot: {}, air: 0, absolute: true }) });
DM.Moves.setMade([walk('right', 1, 0), walk('near', 0, 1), walk('far', -3, 0)]);
const block = (id, beat, more) => ({ moveId: id, beat, beats: 8, mirror: false, ...more });
const r = { blocks: [block('move-right', 0), block('move-near', 8), block('move-far', 16), block('move-right', 28, { mirror: true })] };
const p = DM.TravelLines.paths(r, 1.75);
const end = (x) => x.line[x.line.length - 1].at;

check('a line for each block, in its colour', p.length === 4 && p.every((x, i) => x.block === r.blocks[i] && x.colour === '#123456'));
check('from where it starts to where it ends', near(p[0].start, [0, 0]) && near(end(p[0]), [1, 0]) && near(end(p[1]), [0, 1]));
check('without the sway', p[0].line.slice(8, -8).every(({ at }, i) => Math.abs(at[0] - (i + 8) / 64) < 0.012));
check('flipped, it goes the other way', near(end(p[3]), [-1, 0]));
check('no pull into the first', p[0].from === null);
check('pulled from the end of one to the start of the next', near(p[1].from, [1, 0]) && near(p[2].from, [0, 1]));
check('back to the middle in a gap, and at the end', near(p[2].back, [-3, 0], 0.03) && p[3].from === null && near(p[3].back, [-1, 0]) && !p[0].back);
check('past the ring only where it is', p[0].line.every((v) => !v.out) && p[2].line.every((v) => v.out === Math.abs(v.at[0]) > 1.75) && p[2].line.some((v) => v.out));
check('how far it goes', Math.abs(DM.TravelLines.furthest(r) - 3) < 0.03);
const still = DM.TravelLines.paths(DM.Routines.demo('', null, 200, 1), 1.75);
check('the test moves stay inside the ring', still.length > 5 && still.every((x) => x.line.every((v) => !v.out)) , `${still.filter((x) => x.from).length} pulls`);
const one = DM.TravelLines.line({ colour: '#fff', beats: 8, at: (b) => [b < 4 ? b * 0.1 : 0.4 + (b - 4) * 0.3, 0] }, 1.5);
const apart = one.dots.slice(1).map((d, i) => d.at[0] - one.dots[i].at[0]);
check('one move: a dot each half beat, further apart where it is faster', one.dots.length === 16 && one.dots.filter((d) => d.beat).length === 8 && Math.abs(apart[2] - 0.05) < 1e-6 && Math.abs(apart[12] - 0.15) < 1e-6);
check('from its start to its end, red past the ring', near(one.start, [0, 0]) && near(one.line.at(-1).at, [1.6, 0]) && one.line.at(-1).out && !one.line[0].out);
check('none for an empty routine', DM.TravelLines.paths({ blocks: [] }).length === 0);
console.log(bad ? `${bad} failed` : 'All good.');
process.exit(bad ? 1 : 0);
