// Backup: the zip file, records to files and back, and putting a backup together with what's on the phone.
// node tools/test_backup.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
global.window = global;
window.DM = {};
for (const f of ['game/zip.js', 'game/backup.js']) eval(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
const { Zip, Backup } = DM;
let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${name}${more ? ` (${more})` : ''}`);
};
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const throws = async (fn) => fn().then(() => null, (e) => e.message);

(async () => {
  check('crc32 of "123456789"', Zip.crc(new TextEncoder().encode('123456789')) === 0xcbf43926);
  const big = new Uint8Array(9 << 20).map((_, i) => (i * 7919) >> 3);
  const blob = await Zip.make([['a.txt', 'héllo'], ['files/0', new Blob([big])], ['empty', '']]);
  const zip = await Zip.open(blob);
  check('zip: names and text come back', eq([...zip.keys()], ['a.txt', 'files/0', 'empty']) && (await (await zip.get('a.txt')()).text()) === 'héllo');
  check('zip: 9 MB comes back the same', Buffer.compare(Buffer.from(await (await zip.get('files/0')()).arrayBuffer()), Buffer.from(big)) === 0);
  const tmp = path.join(require('os').tmpdir(), 'dm-test.zip');
  fs.writeFileSync(tmp, Buffer.from(await blob.arrayBuffer()));
  const listed = require('child_process').spawnSync('python3', ['-I', '-c', `import zipfile;z=zipfile.ZipFile(${JSON.stringify(tmp)});print(z.testzip(),z.namelist())`]).stdout.toString();
  check('zip: other programs can open it', listed.startsWith('None'), listed.trim());
  require('child_process').spawnSync('python3', ['-I', '-c', `import zipfile;z=zipfile.ZipFile(${JSON.stringify(tmp)},'w',zipfile.ZIP_DEFLATED);z.writestr('Folder/a.txt','squeezed '*500);z.close()`]);
  check('zip: a squeezed one is read', (await (await (await Zip.open(new Blob([fs.readFileSync(tmp)]))).get('Folder/a.txt')()).text()).length === 4500);
  const broken = Buffer.from(await blob.arrayBuffer());
  broken[1000] ^= 1;
  check('zip: damage is noticed', /damaged/.test(await throws(async () => (await Zip.open(new Blob([broken]))).get('files/0')())));
  check('zip: something else is refused', /zip/.test(await throws(() => Zip.open(new Blob(['hello there'])))));

  const files = [];
  const take = { id: 't', times: new Float32Array([0, 0.5, 1.25]), raw: { a: new Int16Array([1, -2]) }, list: [1, null, 'x'], blob: new Blob(['song'], { type: 'audio/mpeg' }), when: new Date(5) };
  const back = await Backup.unpack(JSON.parse(JSON.stringify(Backup.pack(take, files))), async (i) => files[i]);
  check('a recording comes back the same', back.times instanceof Float32Array && eq([...back.times], [0, 0.5, 1.25]) && back.raw.a instanceof Int16Array && back.raw.a[1] === -2 && eq(back.list, take.list)
    && back.blob.type === 'audio/mpeg' && (await back.blob.text()) === 'song' && +back.when === 5);

  const [R, L, K] = Backup.KEYS;
  const dance = (id, name, more = {}) => ({ id, name, songId: null, blocks: [], ...more });
  const theirs = {
    [R]: { version: 1, current: 'a', routines: [dance('a', 'One'), dance('b', 'Two', { look: 'l1', cams: [{ id: 's1', beat: 0, beats: 4 }] }), dance('d1', 'Demo'), dance('m', 'Seize', { from: 'x' })] },
    [L]: { version: 1, lights: [{ id: 'l1', name: 'Red', lighting: { ambient: 1 } }] },
    'dancemonkey.cameras.v1': { version: 1, shots: [{ id: 's1', name: 'Mine', how: 'still' }] },
    [K]: { version: 1, looks: { native: { colours: { skin: '#111111' }, wear: [], outfits: [{ id: 'o1', name: 'Party' }] } } },
    'dancemonkey.games.best.v1': { catch: 10, face: 3 },
  };
  const fresh = Backup.merge({}, theirs);
  check('an empty phone gets everything as it was', Object.keys(theirs).every((k) => eq(fresh.local[k], theirs[k])) && eq(fresh.added, { dances: 4, looks: 1, lights: 1, cameras: 1 }), JSON.stringify(fresh.added));
  const again = Backup.merge(theirs, theirs);
  check('the same backup twice changes nothing', Object.keys(theirs).every((k) => eq(again.local[k], theirs[k])) && eq(again.added, { dances: 0, looks: 0, lights: 0, cameras: 0 }));
  const mine = {
    [R]: { version: 1, current: 'b', routines: [dance('b', 'Two, newer'), dance('d2', 'Demo'), dance('n', 'My Seize', { from: 'x' })] },
    [L]: { version: 1, base: 'l1', lights: [{ id: 'l1', name: 'Red', lighting: { ambient: 0.2 } }] },
    'dancemonkey.cameras.v1': { version: 1, shots: [{ id: 's1', name: 'Mine', how: 'in' }] },
    [K]: { version: 1, looks: { native: { colours: { skin: '#222222' }, wear: [] } } },
    'dancemonkey.games.best.v1': { catch: 4, face: 9 },
  };
  const was = JSON.stringify(mine);
  const both = Backup.merge(mine, theirs);
  const names = both.local[R].routines.map((r) => r.name);
  check('nothing on the phone is changed', eq(both.local[R].routines.slice(0, 3), mine[R].routines) && both.local[R].current === 'b' && JSON.stringify(mine) === was);
  check('missing dances come back, different ones beside, the demo once', eq(names, ['Two, newer', 'Demo', 'My Seize', 'One', 'Two (backup)', 'Seize (backup)']), names.join(', '));
  const two = both.local[R].routines.find((r) => r.name === 'Two (backup)');
  const third = Backup.merge(both.local, theirs);
  check('put back a second time, nothing doubles', eq(third.added, { dances: 0, looks: 0, lights: 0, cameras: 0 }), JSON.stringify(third.added));
  const red = both.local[L].lights.find((l) => l.id === two.look);
  check('its dance keeps its own light', red && red.lighting.ambient === 1 && red.name === 'Red (backup)' && both.local[L].lights.length === 2);
  const shots = both.local['dancemonkey.cameras.v1'].shots;
  check('and its own camera', shots.length === 2 && shots.find((x) => x.id === two.cams[0].id).how === 'still');
  check('one version of a built-in dance', both.local[R].routines.filter((r) => r.from).length === 1);
  check('saved looks come back; what is worn now stays', both.local[K].looks.native.outfits.length === 1 && both.local[K].looks.native.colours.skin === '#222222');
  check('best scores: the higher of each', eq(both.local['dancemonkey.games.best.v1'], { catch: 10, face: 9 }));
  // Every key the notes say a backup carries is carried.
  const notes = fs.readFileSync(path.join(__dirname, '../docs/EXPORT_COVERAGE.md'), 'utf8').split('\n').filter((l) => l.startsWith('| ')).map((l) => l.split('|').map((c) => c.trim()));
  const yes = notes.filter((c) => /^(yes|optional)/.test(c[4])).map((c) => (c[1].match(/→ `(\w+)`/) || c[1].match(/`([^`]+)`/))[1]);
  const missing = yes.filter((k) => !Backup.KEYS.includes(k) && !Backup.STORES.includes(k));
  check('everything docs/EXPORT_COVERAGE.md says goes in does', yes.length > 10 && !missing.length, missing.join(', ') || `${yes.length} kinds`);
  console.log(bad ? `${bad} FAILED` : 'All passed');
  process.exit(bad ? 1 : 0);
})();
