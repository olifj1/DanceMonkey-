// Publishing: dances, lights, cameras, looks, fits and beats packed (game/publish.js), built into a copy of the app
// (tools/bake_dance.py), and its clip read back. node tools/test_publish.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
global.window = global;
window.DM = {};
const root = path.join(__dirname, '..');
for (const f of ['engine/math.js', 'engine/rig.js', 'game/clip-move.js', 'game/foot-lock.js', 'game/go-round.js', 'game/path-shape.js', 'game/publish.js']) (0, eval)(fs.readFileSync(path.join(root, f), 'utf8'));
let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${name}${more !== '' ? ` (${more})` : ''}`);
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// A 10 second clip of two bones, moving.
const n = 301;
const bones = ['hips', 'spine'];
const times = new Float32Array(n).map((_, i) => i / 30);
const poses = new Float32Array(n * 11);
for (let i = 0; i < n; i++) {
  const a = i / 40;
  poses.set([Math.sin(a), 0.9, -a / 4, 0, Math.sin(a / 2), 0, Math.cos(a / 2), Math.sin(-a), 0, 0, Math.cos(a)], i * 11);
}
const take = { id: 'take-1', name: 'My clip', bones, times, poses, landmarks: new Float32Array(9), duration: 10, head: 2, videoId: 'video-1' };
const pieces = { 'builtin.dance-trousers': { name: 'Dance trousers', builtIn: true }, 'piece-9': { name: 'Hat', builtIn: false } };
const lamp = { on: true, colour: '#ffffff', brightness: 1, beam: 27, softness: 0.4, pos: [1, 2, 3], aim: [0, 1, 0] };
const lighting = (ambient) => ({ ambient, backdrop: '#112233', ring: '#ffffff', lights: [lamp] });
const view = { yaw: 0, pitch: 0.1, dist: 2, fov: 0.6, target: [0, 1, 0] };
const mine = {
  lights: [{ id: 'light-1', name: 'Mine', lighting: lighting(0.3) }, { id: 'light-2', name: 'Other', lighting: lighting(0.5) }],
  shots: [{ id: 'shot-1', name: 'Mine', how: 'still', view }],
  outfits: [{ id: 'outfit-1', name: 'Party', picture: 'data:image/jpeg;base64,AAAA', wear: ['builtin.dance-trousers', 'piece-9'], bald: false, colours: { hair: '#112233', skin: null }, paints: { 'builtin.dance-trousers': { colour: '#ff0000', trim: null }, 'piece-9': {} } }],
};
const beat = { bpm: 121, offset: 0.5 };
const b64 = (a) => Buffer.from(new Int16Array(a).buffer).toString('base64');
const kept = { id: 'move-a1', name: 'Mine', beats: 4, hold: false, colour: '#fb7185', source: 'bvh', bones, frames: 2, root: b64([0, 3600, 0, 40, 3600, 0]), rot: b64([0, 0, 0, 32767, 0, 0, 0, 32767, 0, 0, 0, 32767, 0, 0, 0, 32767]) };
let shipped = null; // that move, as it is in the app
let built = []; // the dances in the app
let dances = [];
const light = (id) => mine.lights.find((l) => l.id === id);
Object.assign(DM, {
  Shared: { lights: [], cameras: [], looks: [] },
  Dances: { list: async () => built },
  Routines: { list: () => dances, isDemo: (r) => r.id === 'demo', isTake: (b) => b.moveId.startsWith('take:'), takeId: (b) => b.moveId.slice(5) },
  Takes: { get: async (id) => (id === 'take-1' ? take : null) },
  Songs: {
    get: async (id) => ({ 'builtin.seize-the-day': { id, builtIn: true }, mine: { id, name: 'Mine' } })[id] || null,
    list: async () => [{ id: 'builtin.seize-the-day', name: 'Seize', builtIn: true, edited: true, ...beat, came: { bpm: 120, offset: 0.491 } }],
  },
  StageSetup: { of: (d) => ({ look: d.look, changed: !!d.lighting, lighting: d.lighting || (light(d.look) || { lighting: lighting(1) }).lighting }) },
  Lights: { FIRST: 'neon', list: () => mine.lights, get: (id) => (id === 'neon' ? { id, name: 'Neon', builtIn: true } : light(id) || null), lighting: (id) => light(id).lighting },
  Moves: { isMade: (id) => /^move-/.test(id) },
  MyMoves: { ready: null, list: () => [{ id: kept.id, name: kept.name, mine: true }], json: (id) => (id === kept.id ? kept : null), inApp: (id) => (id === kept.id ? shipped : null) },
  Shots: { list: () => mine.shots, get: (id) => (id === 'close' ? { builtIn: true } : mine.shots.find((s) => s.id === id) || null) },
  Dancers: { ready: async () => {}, isShapes: () => false },
  Wardrobe: { list: async () => [], who: () => 'native', get: (id) => pieces[id] || null, outfits: () => ({ list: mine.outfits }), refitted: () => [{ id: 'builtin.dance-trousers', name: 'Dance trousers', fit: { size: 1.1, y: 0.02 }, came: {} }] },
  DanceDancer: { of: () => mine.outfits[0] },
});
const dance = {
  id: 'routine-7', name: 'Kitchen dance', songId: 'builtin.seize-the-day', look: 'light-1', dancer: { id: 'outfit-1' },
  blocks: [{ moveId: 'test.sway', beat: 0, beats: 8, mirror: false, path: { along: true, points: [{ k: 1, at: [0.5, 0.2] }] } }, { moveId: 'take:take-1', beat: 8, beats: 4, takeFrom: 3, bpm: 120, alts: ['take-0'] }, { moveId: 'move-a1', beat: 12, beats: 8, mirror: true }],
  lights: [{ id: 'light-1', beat: 0, beats: 4, fade: 1 }, { id: 'neon', beat: 4, beats: 4, fade: 0 }],
  cams: [{ id: 'shot-1', beat: 0, beats: 4, fade: 0 }, { id: 'close', beat: 4, beats: 4, fade: 0 }],
};

(async () => {
  dances = [dance, { id: 'demo', name: 'Demo', blocks: [] }];
  const all = await DM.Publish.changes();
  check('what is new is found, the demo isn’t', eq(all.map((i) => i.key), ['dance:routine-7', 'move:move-a1', 'light:light-1', 'light:light-2', 'camera:shot-1', 'look:outfit-1', 'fit:builtin.dance-trousers', 'beat:builtin.seize-the-day']), all.map((i) => i.kind).join());
  all[0].level = 'medium';

  // The dance by itself: what only this phone has goes inside it.
  const alone = await DM.Publish.make([all[0]]);
  const d = alone.file.dances[0];
  const text = JSON.stringify(alone.file);
  check('a dance by itself names nothing only this phone knows', !/take-1|take-0|light-1|shot-1|outfit-1|video|picture|landmarks|piece-9/.test(text));
  check('its own lighting, lights and cameras go inside', d.look === 'neon' && d.lighting.ambient === 0.3 && d.lights[0].lighting.ambient === 0.3 && d.lights[0].id === null && d.lights[1].id === 'neon' && d.cams[0].shot.view.dist === 2 && d.cams[1].id === 'close');
  check('clothes that aren’t in the app stay behind, and it says so', eq(d.dancer.wear, ['builtin.dance-trousers']) && alone.notes.length === 2, alone.notes[0]);
  check('a move of its own goes with it, and mocap is pointed out', eq(alone.file.moves, [kept]) && d.blocks[2].moveId === 'move-a1' && alone.notes.some((x) => /mocap/.test(x)));
  shipped = kept;
  check('not when the app has it as it is', (await DM.Publish.make([all[0]])).file.moves.length === 0);
  shipped = null;
  // All of it: the dance names the light, camera and look that go along.
  const { file } = await DM.Publish.make(all);
  const w = file.dances[0];
  check('all together, it follows the ones that go with it', w.look === 'light-1' && !w.lighting && w.lights[0].id === 'light-1' && !w.lights[0].lighting && w.cams[0].id === 'shot-1' && w.dancer.id === 'outfit-1');
  check('the same dance makes the same clip', file.clips[0].id === alone.file.clips[0].id);
  const again = DM.Publish.clip(JSON.parse(text).clips[0]);
  check('only the part it uses', again.duration > 3 && again.duration < 3.4, `${again.duration.toFixed(2)} s of 10`);
  let worst = 0;
  const first = Math.round((3 - d.blocks[1].takeFrom) * 30);
  for (let i = 0; i < again.times.length; i++) for (let k = 0; k < 11; k++) worst = Math.max(worst, Math.abs(again.poses[i * 11 + k] - poses[(first + i) * 11 + k]));
  check('and it moves the same', worst < 3e-4, worst.toExponential(1));
  const why = async (x) => {
    dances = [{ ...dance, ...x }];
    const { why: said } = (await DM.Publish.changes())[0];
    dances = [dance];
    return said || '';
  };
  check('a song of your own is refused', (await why({ songId: 'mine' })).includes('a song you added'));
  check('a clip that’s gone is refused', (await why({ blocks: [{ moveId: 'take:gone', beat: 0, beats: 4 }] })).includes('isn’t on this phone'));

  // Built into a copy of the app.
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-publish-'));
  const FILES = ['content/dances.json', 'content/shared.js', 'content/moves.json', 'music/library.json', 'wardrobe/library.json'];
  const fresh = () => FILES.forEach((f) => fs.cpSync(path.join(root, f), path.join(app, f)));
  fresh();
  const now = (f) => fs.readFileSync(path.join(app, f), 'utf8');
  const read = () => JSON.parse(now('content/dances.json')).dances;
  const before = read();
  const bake = (f) => {
    const at = path.join(app, 'in.json');
    fs.writeFileSync(at, typeof f === 'string' ? f : JSON.stringify(f));
    const r = spawnSync('python3', ['-I', path.join(root, 'tools/bake_dance.py'), '--root', app, at], { encoding: 'utf8' });
    return { ok: r.status === 0, said: (r.stdout + r.stderr).trim() };
  };
  const clips = () => fs.readdirSync(path.join(app, 'content/clips'));
  const inApp = () => {
    (0, eval)(now('content/shared.js'));
    built = read();
    shipped = JSON.parse(now('content/moves.json')).moves[0] || null;
  };
  let r = bake(file);
  let list = read();
  check('built in at the end, the others untouched', r.ok && list.length === before.length + 1 && eq(list.slice(0, -1), before) && eq(list[list.length - 1].blocks, w.blocks), r.said.split('\n').pop());
  check('its clip is a file', eq(clips(), [`${file.clips[0].id}.json`]) && eq(JSON.parse(now(`content/clips/${clips()[0]}`)).rot, file.clips[0].rot));
  check('the song’s beat and the trousers’ fit are put right', JSON.parse(now('music/library.json')).songs[0].bpm === 121 && eq(JSON.parse(now('wardrobe/library.json')).pieces.find((p) => p.id === 'builtin.dance-trousers').fit, { size: 1.1, y: 0.02 }));
  const lines = (f) => fs.readFileSync(path.join(root, f), 'utf8').split('\n');
  check('only the trousers’ line of the wardrobe changed', now('wardrobe/library.json').split('\n').filter((l, i) => l !== lines('wardrobe/library.json')[i]).length === 1);
  inApp();
  check('the lights, camera and look are in the app', eq([DM.Shared.lights.length, DM.Shared.cameras.length, DM.Shared.looks.length], [2, 1, 1]) && DM.Shared.lights[0].lighting.ambient === 0.3);
  check('and the move', eq(shipped, kept));
  DM.Songs.list = async () => [];
  DM.Wardrobe.refitted = () => [];
  check('then nothing is left to publish', !(await DM.Publish.changes()).length);
  mine.lights[0].lighting = lighting(0.9);
  const left = await DM.Publish.changes();
  check('a changed light is the only change', eq(left.map((i) => [i.key, i.isNew]), [['light:light-1', false]]));
  dances = [{ ...dance, name: 'Kitchen dance 2', from: `dance.${dance.id}` }];
  const without = await DM.Publish.make((await DM.Publish.changes()).filter((i) => i.kind === 'dance'));
  check('a dance that goes without its changed light takes it inside', without.file.dances[0].id === 'dance.routine-7' && without.file.dances[0].lighting.ambient === 0.9);
  mine.lights[0].lighting = lighting(0.3);
  dances = [{ ...dance, name: 'Seize mine', from: before[0].id }];
  built = before;
  const version = (await DM.Publish.changes()).find((i) => i.kind === 'dance');
  const took = (await DM.Publish.make([version])).file.dances[0].id;
  version.instead = false;
  check('a version of one that came with the app: in its place, or a new one', took === before[0].id && (await DM.Publish.make([version])).file.dances[0].id === 'dance.routine-7');
  const less = { ...JSON.parse(JSON.stringify(file)), clips: [], moves: [], lights: [], cameras: [], looks: [], fits: [], beats: [] };
  const same = bake(less);
  check('a clip that is in the app already needn’t come again', same.ok && clips().length === 1);
  less.dances[0].blocks.splice(1, 1);
  const astray = JSON.parse(JSON.stringify(less));
  astray.dances[0].blocks[0].path.points[0].at = ['x', 1];
  check('a path that makes no sense is refused', !bake(astray).ok);
  r = bake(less);
  list = read();
  check('published again: changed in its place, the old clip gone', r.ok && list.length === before.length + 1 && list[list.length - 1].blocks.length === 2 && !clips().length);
  r = bake({ ...less, dances: [{ ...less.dances[0], id: before[0].id, blocks: before[0].blocks }] });
  check('one that came with the app keeps its place and picture', read()[0].name === 'Kitchen dance' && eq(read()[0].picture, before[0].picture));
  check('a file from 0.47.0 still works', bake({ format: 'dancemonkey.publish', version: 1, dance: d, clips: file.clips, moves: file.moves, beat: { songId: 'builtin.seize-the-day', ...beat } }).ok);
  const was = FILES.map(now).join();
  const F = (x) => ({ ...file, ...x });
  const wrong = [
    'nonsense', { format: 'other' }, F({ clips: [{ ...file.clips[0], id: '../../x' }] }), F({ clips: [{ ...file.clips[0], rot: 'AAAA' }] }),
    F({ dances: [{ ...w, songId: 'mine' }] }), F({ dances: [{ ...w, id: 'x/../y' }] }), F({ dances: [{ ...w, blocks: [{ moveId: 'take:pub-0000000000000000', beat: 0, beats: 4 }] }] }),
    F({ lights: [{ ...file.lights[0], lighting: {} }] }), F({ lights: [{ ...file.lights[0], lighting: { ...lighting(1), backdrop: 'url(x)' } }] }), F({ cameras: [{ ...file.cameras[0], how: 'x' }] }),
    F({ looks: [{ ...file.looks[0], picture: 'https://x' }] }), F({ looks: [{ ...file.looks[0], wear: ['piece-9'] }] }), F({ fits: [{ id: 'builtin.dance-trousers', fit: { size: 'big' } }] }), F({ lights: 'x' }),
    F({ moves: [{ ...kept, id: '../x' }] }), F({ moves: [{ ...kept, rot: 'AAAA' }] }), F({ moves: [], dances: [{ ...w, blocks: [{ moveId: 'move-gone', beat: 0, beats: 4 }] }] }),
  ].map(bake);
  check('wrong files change nothing', wrong.every((x) => !x.ok && !x.said.includes('Traceback')) && FILES.map(now).join() === was, wrong.map((x) => x.said.replace(/^in\.json: |\. Nothing.*$/g, '')).join('; '));
  // Written as it was: putting a dance back as it is changes no line of any file.
  fresh();
  bake({ ...less, dances: [before[1]] });
  check('a pull request shows only what changed', FILES.every((f) => now(f) === fs.readFileSync(path.join(root, f), 'utf8')));
  fs.rmSync(app, { recursive: true });
  process.exit(bad ? 1 : 0);
})();
