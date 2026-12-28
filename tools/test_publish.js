// Publishing: a dance with everything in it packed (game/publish.js), built into a copy of the app
// (tools/bake_dance.py), and its clip read back. node tools/test_publish.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
global.window = global;
window.DM = {};
const root = path.join(__dirname, '..');
for (const f of ['engine/math.js', 'engine/rig.js', 'game/publish.js']) (0, eval)(fs.readFileSync(path.join(root, f), 'utf8'));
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
const wardrobe = { 'builtin.jeans': { name: 'Jeans', builtIn: true }, 'piece-9': { name: 'Hat', builtIn: false } };
Object.assign(DM, {
  Routines: { isTake: (b) => b.moveId.startsWith('take:'), takeId: (b) => b.moveId.slice(5) },
  Takes: { get: async (id) => (id === 'take-1' ? take : null) },
  Songs: { get: async (id) => ({ 'builtin.seize-the-day': { id, builtIn: true, edited: true, bpm: 121, offset: 0.5 }, mine: { id, name: 'Mine' } })[id] || null },
  StageSetup: { of: (d) => ({ look: d.look, changed: false, lighting: { ambient: 0.3, ring: '#fff' } }) },
  Lights: { FIRST: 'neon', get: (id) => ({ neon: { name: 'Neon', builtIn: true }, 'light-1': { name: 'Mine', builtIn: false } })[id] || null, lighting: () => ({ ambient: 0.7 }) },
  Shots: { get: (id) => ({ close: { builtIn: true }, 'shot-1': { name: 'Mine', how: 'still', view: { dist: 2 } } })[id] || null },
  Wardrobe: { get: (id) => wardrobe[id] || null },
  DanceDancer: { of: () => ({ id: 'outfit-1', name: 'A look', picture: 'data:…', wear: ['builtin.jeans', 'piece-9'], bald: false, colours: { hair: '#112233' }, paints: { 'builtin.jeans': {}, 'piece-9': {} } }) },
});
const dance = {
  id: 'routine-7', name: 'Kitchen dance', songId: 'builtin.seize-the-day', look: 'light-1', dancer: {},
  blocks: [{ moveId: 'test.sway', beat: 0, beats: 8, mirror: false }, { moveId: 'take:take-1', beat: 8, beats: 4, takeFrom: 3, bpm: 120, alts: ['take-0'] }],
  lights: [{ id: 'light-1', beat: 0, beats: 4, fade: 1 }, { id: 'neon', beat: 4, beats: 4, fade: 0 }],
  cams: [{ id: 'shot-1', beat: 0, beats: 4, fade: 0 }, { id: 'close', beat: 4, beats: 4, fade: 0 }],
};

(async () => {
  const { file, notes } = await DM.Publish.pack(dance, { difficulty: 'medium' });
  const d = file.dance;
  const text = JSON.stringify(file);
  check('nothing only this phone knows goes', !/take-1|take-0|light-1|shot-1|outfit-1|video|picture|landmarks|piece-9/.test(text));
  check('its own lighting, lights and cameras go inside', d.look === 'neon' && d.lighting.ambient === 0.3 && eq(d.lights[0].lighting, { ambient: 0.7 }) && d.lights[0].id === null && d.lights[1].id === 'neon' && d.cams[0].shot.view.dist === 2 && d.cams[1].id === 'close');
  check('clothes that aren’t in the app stay behind, and it says so', eq(d.dancer.wear, ['builtin.jeans']) && notes.length === 1, notes[0]);
  check('the same dance makes the same clip', (await DM.Publish.pack(dance)).file.clips[0].id === file.clips[0].id);
  const again = DM.Publish.clip(JSON.parse(text).clips[0]);
  check('only the part it uses', again.duration > 3 && again.duration < 3.4, `${again.duration.toFixed(2)} s of 10`);
  let worst = 0;
  const first = Math.round((3 - d.blocks[1].takeFrom) * 30);
  for (let i = 0; i < again.times.length; i++) for (let k = 0; k < 11; k++) worst = Math.max(worst, Math.abs(again.poses[i * 11 + k] - poses[(first + i) * 11 + k]));
  check('and it moves the same', worst < 3e-4, worst.toExponential(1));
  const why = (x) => DM.Publish.pack({ ...dance, ...x }).then(() => '', (e) => e.message);
  check('a song of your own is refused', (await why({ songId: 'mine' })).includes('isn’t in the app'));
  check('a clip that’s gone is refused', (await why({ blocks: [{ moveId: 'take:gone', beat: 0, beats: 4 }] })).includes('isn’t on this phone'));

  // Built into a copy of the app.
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-publish-'));
  for (const f of ['content/dances.json', 'music/library.json']) fs.cpSync(path.join(root, f), path.join(app, f));
  const read = () => JSON.parse(fs.readFileSync(path.join(app, 'content/dances.json'), 'utf8'));
  const before = read().dances;
  const bake = (f) => {
    const at = path.join(app, 'in.json');
    fs.writeFileSync(at, typeof f === 'string' ? f : JSON.stringify(f));
    const r = spawnSync('python3', ['-I', path.join(root, 'tools/bake_dance.py'), '--root', app, at], { encoding: 'utf8' });
    return { ok: r.status === 0, said: (r.stdout + r.stderr).trim() };
  };
  const clips = () => fs.readdirSync(path.join(app, 'content/clips'));
  let r = bake(file);
  let now = read().dances;
  check('built in at the end, the others untouched', r.ok && now.length === before.length + 1 && eq(now.slice(0, -1), before) && eq(now[now.length - 1].blocks, d.blocks), r.said.split('\n')[0]);
  check('its clip is a file', eq(clips(), [`${file.clips[0].id}.json`]) && eq(JSON.parse(fs.readFileSync(path.join(app, 'content/clips', clips()[0]), 'utf8')).rot, file.clips[0].rot));
  check('the song’s beat is put right', JSON.parse(fs.readFileSync(path.join(app, 'music/library.json'), 'utf8')).songs[0].bpm === 121);
  const less = JSON.parse(text);
  Object.assign(less, { clips: [] });
  less.dance.blocks.pop();
  r = bake(less);
  now = read().dances;
  check('published again: changed in its place, the old clip gone', r.ok && now.length === before.length + 1 && now[now.length - 1].blocks.length === 1 && !clips().length);
  const swap = { ...less, dance: { ...less.dance, id: before[0].id, blocks: before[0].blocks } };
  r = bake(swap);
  check('one that came with the app keeps its place and picture', read().dances[0].name === 'Kitchen dance' && eq(read().dances[0].picture, before[0].picture));
  const was = fs.readFileSync(path.join(app, 'content/dances.json'), 'utf8');
  const wrong = [
    'nonsense', { format: 'other' }, { ...file, clips: [] }, { ...file, clips: [{ ...file.clips[0], id: '../../x' }] },
    { ...file, clips: [{ ...file.clips[0], rot: 'AAAA' }] }, { ...file, dance: { ...d, songId: 'mine' } }, { ...file, dance: { ...d, id: 'x/../y' } },
  ].map(bake);
  check('wrong files change nothing', wrong.every((x) => !x.ok && !x.said.includes('Traceback')) && fs.readFileSync(path.join(app, 'content/dances.json'), 'utf8') === was, wrong.map((x) => x.said.replace(/^in\.json: |\. Nothing.*$/g, '')).join('; '));
  // Written as it was: putting a dance back as it is changes no line of the file.
  fs.cpSync(path.join(root, 'content/dances.json'), path.join(app, 'content/dances.json'));
  bake({ ...less, dance: before[1] });
  check('a pull request shows only what changed', fs.readFileSync(path.join(app, 'content/dances.json'), 'utf8') === fs.readFileSync(path.join(root, 'content/dances.json'), 'utf8'));
  fs.rmSync(app, { recursive: true });
  process.exit(bad ? 1 : 0);
})();
