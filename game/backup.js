// Backup: everything the player made, in one file, and putting it back (on this phone or another).
//   await DM.Backup.make({ videos }, onProgress)   { blob, name, counts }
//   await DM.Backup.read(file)                     { made, counts, … }: what's in one, before putting it back
//   await DM.Backup.restore(backup, 'add' | 'replace', onProgress)   { added }: then reload the page
//   await DM.Backup.now()                          counts of what's here
//   DM.Backup.last()                               when the last one was saved (a Date), or null
//
// The file is a plain zip: backup.json (every record) and files/0, files/1 … (songs, models, videos, recordings).
// 'add' never loses anything: what is on the phone stays as it is; what is missing comes back; something that
// is on both but different comes back beside it, as "… (backup)". 'replace' makes the phone the same as the backup.
//
// What goes in is listed here and in docs/EXPORT_COVERAGE.md: a new storage key marked "yes" there goes in KEYS.
(function () {
  const DM = (window.DM = window.DM || {});
  const FORMAT = 1;
  const KEYS = [
    'dancemonkey.routines.v1', 'dancemonkey.lights.v1', 'dancemonkey.look.v1', 'dancemonkey.dancer.v1', 'dancemonkey.games.best.v1',
    'dancemonkey.avatar.v1', 'dancemonkey.avatar.previous.v1', 'dancemonkey.lighting.v1',
    'dancemonkey.cameras.v1',
  ];
  const STORES = ['takes', 'takeInfo', 'songs', 'pieces', 'moves', 'videos'];
  const LAST = 'dancemonkey.backup.v1'; // { at }
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // ---- Records to JSON and files, and back -------------------------------------------------
  const ARRAYS = { Float32Array, Float64Array, Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array };
  function pack(v, files) {
    if (v === null || typeof v !== 'object') return v;
    const keep = (blob, extra) => ({ $file: files.push(blob) - 1, ...extra });
    if (v instanceof Blob) return keep(v, { type: 'Blob', mime: v.type, name: v.name });
    if (v instanceof ArrayBuffer) return keep(new Blob([v]), { type: 'ArrayBuffer' });
    if (v instanceof Date) return { $date: v.toISOString() };
    for (const type of Object.keys(ARRAYS)) if (v instanceof ARRAYS[type]) return keep(new Blob([v]), { type });
    if (Array.isArray(v)) return v.map((x) => pack(x, files));
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pack(x, files)]));
  }
  async function unpack(v, file) {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) {
      const out = [];
      for (const x of v) out.push(await unpack(x, file));
      return out;
    }
    if (v.$date) return new Date(v.$date);
    if (typeof v.$file === 'number') {
      const blob = await file(v.$file);
      // A copy of its own, not a piece of the backup file, which may be gone tomorrow.
      const data = await blob.arrayBuffer();
      if (v.type === 'Blob') return new Blob([data], { type: v.mime || '' });
      return v.type === 'ArrayBuffer' ? data : new ARRAYS[v.type](data);
    }
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = await unpack(x, file);
    return out;
  }

  // ---- Putting two sets of saved data together (no page needed: tools/test_backup.js) ----------
  // Lists of named things: theirs are added; one that's here but different comes in under a new id.
  function mergeList(mine, theirs, ids) {
    const out = mine.slice();
    let added = 0;
    for (const t of theirs) {
      const here = out.find((m) => m.id === t.id);
      if (here && same(here, t)) continue;
      // Here already under another id: the demo dance every phone starts with, or put back beside before.
      const bare = (x) => ({ ...x, id: 0, from: undefined, name: String(x.name).replace(/ \(backup\)$/, '') });
      const twin = out.find((m) => same(bare(m), bare(t)));
      if (twin) {
        ids.set(t.id, twin.id);
        continue;
      }
      const n = copy(t);
      if (here) {
        n.id = `${t.id}-b${Math.random().toString(36).slice(2, 6)}`;
        n.name = `${t.name} (backup)`;
        ids.set(t.id, n.id);
      }
      out.push(n);
      added++;
    }
    return { out, added };
  }
  function merge(mine, theirs) {
    const local = {};
    const added = { dances: 0, looks: 0, lights: 0, cameras: 0 };
    const [ROUTINES, LIGHTS, LOOK, , BEST] = KEYS;
    const CAMERAS = 'dancemonkey.cameras.v1';
    // Whatever this phone has never saved comes back as it was.
    for (const k of KEYS) if (theirs[k] != null) local[k] = mine[k] == null ? copy(theirs[k]) : copy(mine[k]);
    const moved = new Map(); // a light's or camera's id in the backup -> its id here
    for (const [key, list, kind] of [[LIGHTS, 'lights', 'lights'], [CAMERAS, 'shots', 'cameras']]) {
      if (!theirs[key]) continue;
      const m = mergeList((mine[key] || {})[list] || [], theirs[key][list] || [], moved);
      local[key][list] = m.out;
      added[kind] = m.added;
    }
    if (theirs[ROUTINES]) {
      const list = copy(theirs[ROUTINES].routines);
      for (const r of list) {
        if (moved.has(r.look)) r.look = moved.get(r.look);
        for (const b of [...(r.lights || []), ...(r.cams || [])]) if (moved.has(b.id)) b.id = moved.get(b.id);
      }
      if (mine[ROUTINES]) {
        const before = mine[ROUTINES].routines;
        const m = mergeList(before, list, new Map());
        // One version of a built-in dance: the one here keeps its place.
        for (const r of m.out.slice(before.length)) if (r.from && before.some((x) => x.from === r.from)) {
          delete r.from;
          if (!r.name.endsWith('(backup)')) r.name += ' (backup)';
        }
        local[ROUTINES].routines = m.out;
        added.dances = m.added;
      } else {
        local[ROUTINES].routines = list;
        added.dances = list.length;
      }
    }
    const looksOf = (l) => Object.values((l && l.looks) || {}).reduce((n, x) => n + (x.outfits || []).length, 0);
    if (mine[LOOK] && theirs[LOOK]) {
      for (const [who, l] of Object.entries(theirs[LOOK].looks || {})) {
        const here = local[LOOK].looks[who];
        if (!here) local[LOOK].looks[who] = copy(l);
        else here.outfits = mergeList(here.outfits || [], l.outfits || [], new Map()).out;
      }
    }
    added.looks = looksOf(local[LOOK]) - looksOf(mine[LOOK]);
    if (mine[BEST] && theirs[BEST]) for (const [g, n] of Object.entries(theirs[BEST])) if (!(local[BEST][g] >= n)) local[BEST][g] = n;
    return { local, added };
  }

  // ---- This phone's data ------------------------------------------------------------------
  const { tx, req } = DM.DB || {};
  const ids = (store) => tx([store], 'readonly', (t) => req(t.objectStore(store).getAllKeys()));
  const one = (store, id) => tx([store], 'readonly', (t) => req(t.objectStore(store).get(id)));
  const here = () => Object.fromEntries(KEYS.map((k) => [k, DM.Storage.read(k)]));
  // Changes made in the last moment are written a little later: let them land.
  const settle = () => new Promise((r) => setTimeout(r, 600));

  function count(local, stores) {
    const looks = Object.values((local['dancemonkey.look.v1'] || {}).looks || {});
    return {
      dances: ((local['dancemonkey.routines.v1'] || {}).routines || []).length,
      looks: looks.reduce((n, l) => n + (l.outfits || []).length, 0),
      lights: ((local['dancemonkey.lights.v1'] || {}).lights || []).length,
      cameras: ((local['dancemonkey.cameras.v1'] || {}).shots || []).length,
      moves: stores.moves.length,
      clips: stores.takeInfo.length,
      songs: stores.songs.filter((s) => !s.builtIn).length,
      clothes: stores.pieces.filter((p) => !p.builtIn).length,
      videos: stores.videos.length,
    };
  }
  async function now() {
    const all = (store) => tx([store], 'readonly', (t) => req(t.objectStore(store).getAll()));
    const [takeInfo, songs, pieces, moves, videos] = await Promise.all(['takeInfo', 'songs', 'pieces', 'moves', 'videos'].map(all));
    const c = count(here(), { takeInfo, songs, pieces, moves, videos });
    c.videoBytes = videos.reduce((n, v) => n + (v.blob ? v.blob.size : 0), 0);
    return c;
  }

  async function make({ videos = false } = {}, onProgress = () => {}) {
    await settle();
    const files = [];
    const data = { app: 'dancemonkey', format: FORMAT, made: new Date().toISOString(), local: here(), stores: {} };
    const wanted = STORES.filter((s) => videos || s !== 'videos');
    for (const s of STORES) data.stores[s] = [];
    for (let i = 0; i < wanted.length; i++) {
      for (const id of await ids(wanted[i])) data.stores[wanted[i]].push(pack(await one(wanted[i], id), files));
      onProgress((i + 1) / wanted.length / 2);
    }
    data.counts = count(data.local, data.stores);
    const blob = await DM.Zip.make([['backup.json', JSON.stringify(data)], ...files.map((f, i) => [`files/${i}`, f])], (p) => onProgress(0.5 + p / 2));
    const day = new Date();
    const date = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    return { blob, name: `DanceBreak backup ${date}.zip`, counts: data.counts };
  }

  async function read(file) {
    const zip = await DM.Zip.open(file);
    // Unzipped and zipped again, everything is inside a folder.
    const main = [...zip.keys()].find((n) => /(^|\/)backup\.json$/.test(n) && !n.startsWith('__MACOSX'));
    const wrong = () => new Error('This isn’t a DanceBreak backup.');
    if (!main) throw wrong();
    const data = JSON.parse(await (await zip.get(main)()).text());
    if (data.app !== 'dancemonkey' || !data.local || !data.stores) throw wrong();
    if (data.format > FORMAT) throw new Error('This backup is from a newer version of the app. Update the app first.');
    const folder = main.slice(0, -'backup.json'.length);
    return {
      made: new Date(data.made),
      counts: data.counts,
      data,
      file(i) {
        const get = zip.get(`${folder}files/${i}`);
        if (!get) throw new Error('Part of this backup is missing.');
        return get();
      },
    };
  }

  async function restore({ data, file }, how, onProgress = () => {}) {
    await settle();
    const theirs = Object.fromEntries(KEYS.map((k) => [k, data.local[k] == null ? null : DM.Migrations.upgrade(k, data.local[k])]));
    const total = STORES.reduce((n, s) => n + (data.stores[s] || []).length, 0) || 1;
    let done = 0;
    const added = { clips: 0, songs: 0, clothes: 0, moves: 0, videos: 0 };
    const label = { takeInfo: 'clips', songs: 'songs', pieces: 'clothes', moves: 'moves', videos: 'videos' };
    // Recordings first: if the phone runs out of room, the dances here haven't been touched yet.
    for (const s of STORES) {
      const had = new Set(await ids(s));
      const rows = data.stores[s] || [];
      for (const row of rows) {
        if (how === 'replace' || !had.has(row.id)) {
          const value = await unpack(row, file);
          await tx([s], 'readwrite', (t) => void t.objectStore(s).put(value));
          if (!had.has(row.id) && label[s] && !row.builtIn) added[label[s]]++;
        }
        onProgress(++done / total);
      }
      // Videos left out of the backup stay.
      if (how === 'replace' && !(s === 'videos' && !rows.length)) {
        const keep = new Set(rows.map((r) => r.id));
        await tx([s], 'readwrite', (t) => void [...had].forEach((id) => !keep.has(id) && t.objectStore(s).delete(id)));
      }
    }
    const m = how === 'replace' ? { local: theirs, added: {} } : merge(here(), theirs);
    for (const k of KEYS) {
      if (m.local[k] != null) {
        if (!DM.Storage.write(k, m.local[k])) throw new Error('There isn’t enough room on this phone.');
      } else if (how === 'replace') DM.Storage.remove(k);
    }
    return { added: { ...added, ...m.added } };
  }

  DM.Backup = {
    KEYS, STORES, make, read, restore, merge, now, pack, unpack,
    last() {
      const l = DM.Storage.read(LAST);
      return l && l.at ? new Date(l.at) : null;
    },
    saved: () => DM.Storage.write(LAST, { at: new Date().toISOString() }),
  };
})();
