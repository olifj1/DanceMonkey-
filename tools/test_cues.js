// The tracks beside the moves: placing blocks, and how lights blend. node tools/test_cues.js
const fs = require('fs');
const path = require('path');
global.window = global;
window.DM = {};
DM.Storage = { read: () => null, write: () => true, debounced: () => ({ save() {}, flush() {} }) };
global.addEventListener = () => {};
global.document = { addEventListener() {} };
for (const f of ['game/looks.js', 'game/lighting-data.js', 'game/lights.js', 'game/stage-setup.js', 'game/cues.js', 'game/shots.js']) eval(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${name}${more !== '' ? ` (${more})` : ''}`);
};
const C = DM.Cues;
const b = (id, beat, beats, fade = 1) => ({ id, beat, beats, fade });
const show = (list) => list.map((x) => `${x.id}@${x.beat}+${x.beats}`).join(' ');

check('put in a gap', show(C.place([b('a', 0, 8)], b('b', 8, 8))) === 'a@0+8 b@8+8');
check('cuts back what it covers', show(C.place([b('a', 0, 8), b('c', 8, 8)], b('b', 4, 8))) === 'a@0+4 b@4+8 c@12+4');
check('in the middle of one: that goes on after it', show(C.place([b('a', 0, 16)], b('b', 4, 4))) === 'a@0+4 b@4+4 a@8+8');
check('covers one whole: it goes', show(C.place([b('a', 4, 4)], b('b', 0, 16))) === 'b@0+16');
const list = [b('a', 0, 8)];
const longer = Object.assign(list[0], { beats: 20 });
check('made longer in place', show(C.place([longer, b('b', 8, 4), b('c', 16, 8)], longer)) === 'a@0+20 c@20+4');

{
  // Dragged over others: to the nearest place it fits whole.
  const q = [b('a', 0, 8), b('b', 8, 8), b('c', 24, 4), b('d', 40, 8)];
  const go = (want, way) => C.spot(q, q[0], want, 64, way);
  check('over others into an empty space that fits', go(12) === 16 && go(17) === 16 && go(20) === 16 && go(27) === 28 && go(99) === 56, [go(12), go(17), go(20), go(27), go(99)]);
  check('it stays if that is nearer', go(3) === 0);
  check('later: the next one', go(4, 1) === 16 && go(-4, -1) === null);
}
const at = (beat, l) => {
  const w = C.at(l, beat);
  return `${w.prev ? w.prev.id : '-'}>${w.block ? w.block.id : '-'} ${w.t.toFixed(2)}`;
};
const l = [b('a', 4, 4, 2), b('b', 8, 4, 0), b('c', 16, 4, 1)];
check('before the first beat of the song: what is there at that beat', C.at([{ id: 'z', beat: 0, beats: 4, fade: 0 }], -1).index === 0);
check('at the very start there is nothing to fade in from', [-1, 0, 0.3].every((x) => C.at([{ id: 'z', beat: 0, beats: 4, fade: 2 }], x).t === 1));
check('before the first', at(1, l) === '->- 1.00');
check('coming in from a gap', at(5, l) === '->a 0.50', at(5, l));
check('a straight cut', at(8, l) === 'a>b 1.00');
check('after a cut, the gap comes straight back', at(12.01, l) === 'b>- 1.00');
check('coming in after a gap', at(16.5, l) === '->c 0.50');
check('and going', at(20.5, l) === 'c>- 0.50');

const r = { id: 'r', look: 'ocean', lights: [b('sunset', 4, 4, 1), b('violet', 8, 4, 0)] };
const lit = (beat) => {
  const x = C.lightsAt(r, beat);
  return x && x.lighting();
};
const [sunset, ocean, violet] = ['sunset', 'ocean', 'violet'].map(DM.Lights.lighting);
const same = (a, z) => JSON.stringify(a) === JSON.stringify(z);
check('the dance’s own lights where there are none', lit(0) === null && lit(14) === null);
check('the block’s lights in it', same(lit(6), sunset) && same(lit(9), violet));
const half = lit(4.5);
const mid = (k) => Math.abs(parseInt(half[k].slice(1, 3), 16) - (parseInt(ocean[k].slice(1, 3), 16) + parseInt(sunset[k].slice(1, 3), 16)) / 2) <= 1;
check('half way between, half way in', mid('backdrop') && mid('ring') && mid('ambientColour') && half.lights.length === 2, half.backdrop);
check('the key changes only while blending', C.lightsAt(r, 6).key === C.lightsAt(r, 7).key && C.lightsAt(r, 4.2).key !== C.lightsAt(r, 4.4).key);
const off = JSON.parse(JSON.stringify(sunset));
off.lights[0].on = false;
const dim = C.mixLighting(sunset, off, 0.5).lights[0];
check('a lamp going off dims, in its own colour', dim.on && Math.abs(dim.brightness - 0.75) < 1e-9 && dim.colour === sunset.lights[0].colour);
let worst = 0;
let before = null;
for (let beat = 3; beat < 8; beat += 1 / 60) {
  const now = parseInt((lit(beat) || ocean).backdrop.slice(1, 3), 16);
  if (before !== null) worst = Math.max(worst, Math.abs(now - before));
  before = now;
}
check('a blend has no jumps', worst <= 6, worst);
// ---- Cameras
const S = DM.Shots;
const near = (a, z, by = 1e-6) => Math.abs(a - z) < by;
const front = { yaw: 0, pitch: 0.1, dist: 3, fov: 0.75, target: [1, 0.74, 2] };
const film = { id: 'f', cams: [b('close', 0, 4, 0), b('round', 4, 8, 0), b('in', 16, 4, 2)] };
const see = (beat, r = film) => S.viewAt(r, beat, [1, 2], front);
check('no cameras: Dance cam looks from the front as ever', S.viewAt({ cams: [] }, 0, [0, 0], front) === null && S.viewAt({}, 0, [0, 0], front) === null);
check('a camera keeps with the dancer', near(see(1).target[0], 1) && near(see(1).target[2], 2) && see(1).dist === S.get('close').view.dist);
check('one that stays put doesn’t', S.look({ how: 'still', view: S.get('close').view }, { at: [1, 2] }).target[0] === 0);
check('going round: a whole turn in 8 bars', near(see(8).yaw - see(4).yaw, Math.PI / 4));
check('a gap looks from the front', see(13) === front);
check('the usual camera where there is none, and with none at all', S.viewAt({ cams: [b('close', 8, 4, 0)], cam: { id: 'side' }, blocks: [] }, 2, [0, 0], front).yaw === S.get('side').view.yaw && S.viewAt({ cam: { id: 'side' }, blocks: [] }, 2, [0, 0], front).yaw === S.get('side').view.yaw);
check('moving in: closer at its end', see(19.9).dist < see(18.1).dist * 0.8);
check('half way through a blend is half way between', near(see(17).pitch, (front.pitch + S.get('in').view.pitch) / 2, 1e-3));
const turned = S.mix({ ...front, yaw: 3 }, { ...front, yaw: -3 }, 0.5).yaw;
check('blends turn the short way round', near(Math.abs(turned), Math.PI, 0.01), turned.toFixed(2));
const flat = { yaw: 0.4, pitch: 0, dist: 2, fov: 0.6, target: [0, 1, 0] };
const added = S.add('Mine', 'circle', flat);
const gone = { id: 'g', cams: [b(added.id, 0, 4, 0)] };
DM.Routines = { list: () => [gone], save() {} };
S.remove(added.id);
check('a deleted camera stays in the dance', S.get(added.id) === null && gone.cams[0].name === 'Mine' && see(0, gone).dist === 2);
console.log(bad ? `${bad} FAILED` : 'All passed');
process.exit(bad ? 1 : 0);
