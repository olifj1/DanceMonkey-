// Publishing: what was made or changed on this phone, put in one file that can be built into the app for everyone.
//
//   await DM.Publish.changes()       what is new, or not as it is in the app: [{ kind, key, name, isNew, why?, … }]
//        kind: 'dance', 'move', 'light', 'camera', 'look', 'fit' (a built-in piece of clothing sits differently) or 'beat'
//        (a built-in song's beat was put right). why: it can't be published, and the reason.
//        a dance has level, and for a version of one that came with the app, instead: take its place (true) or be
//        a new one (false). Both can be changed before `make`.
//   await DM.Publish.make(items)     { file (the object), notes: [what was left out] }
//   DM.Publish.clip(json)            a take again, from content/clips/<id>.json (game/takes.js)
//
// The file: { format 'dancemonkey.publish', version 2, made, dances, clips, moves, lights, cameras, looks, fits, beats }
//   dances  like the ones in content/dances.json. One names a saved light, camera or look if everyone has it or it is
//           in the same file; otherwise the thing itself goes inside the dance. Nothing only this phone knows is named.
//   clips   only the movement, and only the part the dances use: never the video, nor the tracker's own points.
//           { id 'pub-…' (made from what's in it), name, bones, head, duration, times, root, rot }: base64, times in
//           seconds (Float32), root in metres × ROOT and turns × TURN (Int16)
//   moves   made from clips (DM.MyMoves.json), as in content/moves.json, under the ids they have here. One a dance uses
//           always goes with it.
//   lights, cameras, looks   as in content/shared.js, under the same ids they have here
//   fits    [{ id, name, fit }] for wardrobe/library.json;  beats [{ songId, name, bpm, offset }] for music/library.json
// tools/bake_dance.py builds it in (run by .github/workflows/publish.yml when a file is put in publish/).
(function () {
  const DM = (window.DM = window.DM || {});
  const ROOT = 4000;
  const TURN = 32767;
  const EDGE = 0.6; // seconds kept each side of what is used: moves blend into each other
  const copy = (x) => JSON.parse(JSON.stringify(x));

  function to64(array) {
    const b = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return btoa(s);
  }
  function from64(text, Type) {
    const s = atob(text);
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return new Type(b.buffer);
  }
  async function hash(text) {
    const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
    return Array.from(d.subarray(0, 8), (x) => x.toString(16).padStart(2, '0')).join('');
  }

  // The part of a take from `from` to `to` seconds, its times starting at 0.
  async function cut(take, from, to) {
    const T = take.times;
    let a = 0;
    let b = T.length - 1;
    while (a < b && T[a + 1] <= from) a++;
    while (b > a && T[b - 1] >= to) b--;
    const n = b - a + 1;
    const stride = 3 + take.bones.length * 4;
    const times = new Float32Array(n);
    const root = new Int16Array(n * 3);
    const rot = new Int16Array(n * take.bones.length * 4);
    const whole = (v) => Math.max(-32767, Math.min(32767, Math.round(v)));
    for (let i = 0; i < n; i++) {
      const o = (a + i) * stride;
      times[i] = T[a + i] - T[a];
      for (let k = 0; k < 3; k++) root[i * 3 + k] = whole(take.poses[o + k] * ROOT);
      for (let k = 3; k < stride; k++) rot[i * (stride - 3) + k - 3] = whole(take.poses[o + k] * TURN);
    }
    const c = { name: take.name, bones: take.bones.slice(), head: take.head || 1, duration: times[n - 1], times: to64(times), root: to64(root), rot: to64(rot), ...(take.hands ? { hands: take.hands } : {}), ...(take.feet ? { feet: take.feet } : {}) };
    c.id = `pub-${await hash(JSON.stringify(c))}`;
    return { clip: c, start: T[a] };
  }

  function clip(c) {
    const times = from64(c.times, Float32Array);
    const root = from64(c.root, Int16Array);
    const rot = from64(c.rot, Int16Array);
    const m = c.bones.length * 4;
    const poses = new Float32Array(times.length * (3 + m));
    for (let i = 0; i < times.length; i++) {
      const o = i * (3 + m);
      for (let k = 0; k < 3; k++) poses[o + k] = root[i * 3 + k] / ROOT;
      for (let k = 0; k < m; k += 4) {
        const at = i * m + k;
        const l = Math.hypot(rot[at], rot[at + 1], rot[at + 2], rot[at + 3]) || 1;
        for (let j = 0; j < 4; j++) poses[o + 3 + k + j] = rot[at + j] / l;
      }
    }
    return { id: c.id, name: c.name, builtIn: true, version: 1, source: 'built-in', bones: c.bones, times, poses, landmarks: new Float32Array(0), duration: c.duration, head: c.head, hands: c.hands || null, feet: c.feet || null };
  }

  // ---- What is in the app already -------------------------------------------------------------
  // As text with the fields in order, leaving out what isn't set: the same text, the same thing.
  const nothing = (v) => v === null || v === undefined || v === '' || (typeof v === 'object' && !Object.keys(v).length);
  function plain(v) {
    if (Array.isArray(v)) return v.map(plain);
    if (v === null || typeof v !== 'object') return v;
    return Object.fromEntries(Object.keys(v).sort().map((k) => [k, plain(v[k])]).filter(([, x]) => !nothing(x)));
  }
  const same = (a, b) => JSON.stringify(plain(a)) === JSON.stringify(plain(b));
  const inApp = (list, id) => ((DM.Shared && DM.Shared[list]) || []).find((x) => x.id === id) || null;

  const lightOf = (id) => ({ id, name: DM.Lights.get(id).name, lighting: DM.Lights.lighting(id) });
  const cameraOf = ({ id, name, how, view }) => copy({ id, name, how, view });
  const ours = (p) => !!(DM.Wardrobe.get(p) && DM.Wardrobe.get(p).builtIn);
  // Clothes and colours without the pieces only this phone has; notes: says which.
  function clothes({ wear, bald, colours, paints }, notes = []) {
    const out = copy({ wear: wear.filter(ours), bald: !!bald, colours, paints: Object.fromEntries(Object.entries(paints || {}).filter(([p]) => ours(p))) });
    for (const p of wear) if (!ours(p) && DM.Wardrobe.get(p)) notes.push(`${DM.Wardrobe.get(p).name} isn’t in the app, so the dancer goes without it`);
    return out;
  }
  const lookOf = (o, notes) => ({ id: o.id, name: o.name, who: DM.Wardrobe.who(), picture: o.picture, ...clothes(o, notes) });
  const sameLook = (a, b) => same({ ...a, picture: 0 }, { ...b, picture: 0 });

  // ---- A dance -------------------------------------------------------------------------------
  // named(kind, id): everyone will have that light, camera or look, so the dance can just name it.
  async function pack(dance, { id, difficulty = 'easy' }, named, notes) {
    const R = DM.Routines;
    const song = dance.songId ? await DM.Songs.get(dance.songId) : null;
    if (dance.songId && !song) throw new Error('Its song isn’t on this phone any more.');
    if (song && !song.builtIn) throw new Error(`“${song.name}” is a song you added. It has to be built in first.`);
    if (!dance.blocks.length) throw new Error('It has no moves yet.');

    // The bits of each clip it uses.
    const parts = new Map();
    for (const b of dance.blocks) {
      if (!R.isTake(b)) continue;
      const from = b.takeFrom || 0;
      const p = parts.get(R.takeId(b)) || { from: Infinity, to: -Infinity };
      parts.set(R.takeId(b), { from: Math.min(p.from, from - EDGE), to: Math.max(p.to, from + (b.beats * 60) / (b.bpm || 120) + EDGE) });
    }
    const clips = new Map();
    for (const [takeId, p] of parts) {
      if (takeId.startsWith('pub-')) continue; // it came with the app
      const take = await DM.Takes.get(takeId);
      if (!take) throw new Error('A clip in it isn’t on this phone any more.');
      clips.set(takeId, await cut(take, p.from, p.to));
    }

    const out = { id, name: dance.name, songId: dance.songId || null, difficulty };
    const setup = DM.StageSetup.of(dance);
    const known = named('light', setup.look);
    out.look = known ? setup.look : DM.Lights.FIRST;
    if (setup.changed || !known) out.lighting = setup.lighting;
    if (dance.travel) out.travel = dance.travel;
    if (dance.joins) out.joins = copy(dance.joins);
    out.blocks = dance.blocks.map((b) => {
      const { alts, ...rest } = copy(b);
      const c = R.isTake(b) && clips.get(R.takeId(b));
      return c ? { ...rest, moveId: `take:${c.clip.id}`, takeFrom: Math.round(((b.takeFrom || 0) - c.start) * 1e4) / 1e4 } : rest;
    });
    if (dance.lights && dance.lights.length) {
      out.lights = dance.lights.map((b) => {
        const l = b.id && DM.Lights.get(b.id);
        return l && !named('light', b.id) ? { ...copy(b), id: null, name: l.name, lighting: DM.Lights.lighting(b.id) } : copy(b);
      });
    }
    const camera = (b) => {
        const s = b.id && DM.Shots.get(b.id);
        return s && !named('camera', b.id) ? { ...copy(b), id: null, name: s.name, shot: copy({ how: s.how, view: s.view }) } : copy(b);
    };
    if (dance.cams && dance.cams.length) out.cams = dance.cams.map(camera);
    if (dance.cam) out.cam = camera(dance.cam);
    if (dance.dancer) {
      const look = dance.dancer.id;
      out.dancer = { ...(look && named('look', look) ? { id: look } : {}), ...clothes(DM.DanceDancer.of(dance), notes) };
    }
    const moves = [...new Set(dance.blocks.map((b) => b.moveId))].filter((x) => DM.Moves.isMade(x));
    if (moves.some((x) => !DM.MyMoves.json(x))) throw new Error('A move in it isn’t on this phone any more.');
    return { dance: out, clips: [...clips.values()].map((c) => c.clip), moves };
  }

  // ---- What's new or changed ------------------------------------------------------------------
  const lookIn = (id) => DM.Wardrobe.outfits().list.find((o) => o.id === id);
  // Is it in the app? The player's own of the same name (id) may have changed since: `asIs` says that matters.
  function published(kind, id, asIs) {
    if (kind === 'light') return DM.Lights.get(id).builtIn || (!!inApp('lights', id) && (!asIs || same(lightOf(id), inApp('lights', id))));
    if (kind === 'camera') return DM.Shots.get(id).builtIn || (!!inApp('cameras', id) && (!asIs || same(cameraOf(DM.Shots.get(id)), inApp('cameras', id))));
    const o = lookIn(id);
    return !!o && (o.builtIn || (!!inApp('looks', id) && (!asIs || sameLook(lookOf(o), inApp('looks', id)))));
  }

  async function changes() {
    await DM.Dancers.ready();
    await DM.MyMoves.ready;
    await DM.Wardrobe.list();
    const built = await DM.Dances.list();
    const out = [];
    for (const r of DM.Routines.list()) {
      if (DM.Routines.isDemo(r)) continue;
      const own = `dance.${r.id}`;
      const now = built.find((d) => d.id === own) || built.find((d) => d.id === r.from);
      const level = (now && now.difficulty) || 'easy';
      const item = { kind: 'dance', key: `dance:${r.id}`, name: r.name, dance: r, isNew: !now, level, own, from: now && now.id !== own ? now.id : null, instead: !!now && now.id !== own };
      try {
        const { dance } = await pack(r, { id: now ? now.id : own, difficulty: level }, (kind, id) => published(kind, id, false), []);
        if (now && same(dance, { ...now, builtIn: undefined, picture: undefined })) continue;
      } catch (err) {
        item.why = err.message;
      }
      out.push(item);
    }
    const add = (kind, id, name, data, was, alike = same) => (!was || !alike(data, was)) && out.push({ kind, key: `${kind}:${id}`, id, name, data, isNew: !was });
    for (const m of DM.MyMoves.list()) if (m.mine) add('move', m.id, m.name, DM.MyMoves.json(m.id), DM.MyMoves.inApp(m.id));
    for (const l of DM.Lights.list()) if (!l.builtIn) add('light', l.id, l.name, lightOf(l.id), inApp('lights', l.id));
    for (const s of DM.Shots.list()) if (!s.builtIn) add('camera', s.id, s.name, cameraOf(s), inApp('cameras', s.id));
    for (const o of DM.Wardrobe.outfits().list) if (!o.builtIn) add('look', o.id, o.name, lookOf(o), inApp('looks', o.id), sameLook);
    for (const p of DM.Wardrobe.refitted()) add('fit', p.id, p.name, { id: p.id, name: p.name, fit: copy(p.fit) }, p.came);
    for (const s of await DM.Songs.list()) {
      if (s.edited && (s.bpm !== s.came.bpm || s.offset !== s.came.offset)) add('beat', s.id, s.name, { songId: s.id, name: s.name, bpm: s.bpm, offset: s.offset }, s.came);
    }
    return out;
  }

  async function make(items) {
    const going = new Set(items.map((i) => i.key));
    const notes = new Set();
    const of = (kind) => items.filter((i) => i.kind === kind).map((i) => i.data);
    const file = { format: 'dancemonkey.publish', version: 2, made: new Date().toISOString(), dances: [], clips: [] };
    const clips = new Map();
    const moves = new Map(of('move').map((m) => [m.id, m]));
    for (const i of items.filter((x) => x.kind === 'dance')) {
      const said = [];
      const p = await pack(i.dance, { id: i.instead ? i.from : i.own, difficulty: i.level }, (kind, id) => going.has(`${kind}:${id}`) || published(kind, id, true), said);
      file.dances.push(p.dance);
      p.clips.forEach((c) => clips.set(c.id, c));
      for (const id of p.moves) {
        const m = DM.MyMoves.json(id);
        if (!moves.has(id) && !same(m, DM.MyMoves.inApp(id))) moves.set(id, m);
      }
      said.forEach((s) => notes.add(s));
    }
    file.clips = [...clips.values()];
    file.moves = [...moves.values()];
    for (const m of file.moves) if (m.source === 'bvh') notes.add(`“${m.name}” was made from a mocap file: check that you’re allowed to share it`);
    for (const i of items.filter((x) => x.kind === 'look')) {
      const said = [];
      clothes(lookIn(i.id), said);
      said.forEach((s) => notes.add(s));
    }
    Object.assign(file, { lights: of('light'), cameras: of('camera'), looks: of('look'), fits: of('fit'), beats: of('beat') });
    return { file, notes: [...notes] };
  }

  DM.Publish = { changes, make, clip };
})();
