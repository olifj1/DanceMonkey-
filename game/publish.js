// Publishing: a dance made on this phone, put in one file that can be built into the app for everyone.
//
//   await DM.Publish.pack(dance, { id, name, difficulty })   { file (the object), notes: [what was left out] }
//        id: a built-in dance to take the place of; missing: one of its own, the same every time this dance goes
//   DM.Publish.clip(json)      a take again, from content/clips/<id>.json (game/takes.js)
//
// The file: { format 'dancemonkey.publish', version 1, made, dance, clips: [...], beat? }
//   dance   like the ones in content/dances.json. Saved lights and cameras of the player's own go inside it, so
//           does the dancer; names of things that only this phone knows never do.
//   clips   only the movement, and only the part the dance uses: never the video, nor the tracker's own points.
//           { id 'pub-…' (made from what's in it), name, bones, head, duration, times, root, rot }: base64, times in
//           seconds (Float32), root in metres × ROOT and turns × TURN (Int16)
//   beat    { songId, bpm, offset } if the built-in song's beat was put right on this phone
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
    const c = { name: take.name, bones: take.bones.slice(), head: take.head || 1, duration: times[n - 1], times: to64(times), root: to64(root), rot: to64(rot) };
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
    return { id: c.id, name: c.name, builtIn: true, version: 1, source: 'built-in', bones: c.bones, times, poses, landmarks: new Float32Array(0), duration: c.duration, head: c.head };
  }

  async function pack(dance, { id = `dance.${dance.id}`, name = dance.name, difficulty = 'easy' } = {}) {
    const notes = [];
    const R = DM.Routines;
    const song = dance.songId ? await DM.Songs.get(dance.songId) : null;
    if (dance.songId && !song) throw new Error('This dance’s song isn’t on this phone any more.');
    if (song && !song.builtIn) throw new Error(`“${song.name}” is a song you added, so it isn’t in the app. It has to be built in first, and only music we’re allowed to share can be.`);
    if (!dance.blocks.length) throw new Error('This dance has no moves yet.');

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
      const take = await DM.Takes.get(takeId);
      if (!take) throw new Error('A clip in this dance isn’t on this phone any more. Take it out of the dance first.');
      clips.set(takeId, await cut(take, p.from, p.to));
    }

    const out = { id, name, songId: dance.songId || null, difficulty };
    const setup = DM.StageSetup.of(dance);
    const known = DM.Lights.get(setup.look);
    out.look = known && known.builtIn ? setup.look : DM.Lights.FIRST;
    if (setup.changed || !(known && known.builtIn)) out.lighting = setup.lighting;
    out.blocks = dance.blocks.map((b) => {
      const { alts, ...rest } = copy(b);
      if (!R.isTake(b)) return rest;
      const c = clips.get(R.takeId(b));
      return { ...rest, moveId: `take:${c.clip.id}`, takeFrom: Math.round(((b.takeFrom || 0) - c.start) * 1e4) / 1e4 };
    });
    if (dance.lights && dance.lights.length) {
      out.lights = dance.lights.map((b) => {
        const l = b.id && DM.Lights.get(b.id);
        return l && !l.builtIn ? { ...copy(b), id: null, name: l.name, lighting: DM.Lights.lighting(b.id) } : copy(b);
      });
    }
    if (dance.cams && dance.cams.length) {
      out.cams = dance.cams.map((b) => {
        const s = b.id && DM.Shots.get(b.id);
        return s && !s.builtIn ? { ...copy(b), id: null, name: s.name, shot: copy({ how: s.how, view: s.view }) } : copy(b);
      });
    }
    if (dance.dancer) {
      const { wear, bald, colours, paints } = copy(DM.DanceDancer.of(dance));
      const ours = (p) => DM.Wardrobe.get(p) && DM.Wardrobe.get(p).builtIn;
      const left = wear.filter((p) => !ours(p));
      for (const p of left) {
        const item = DM.Wardrobe.get(p);
        if (item) notes.push(`${item.name} isn’t in the app, so the dancer goes without it`);
        delete paints[p];
      }
      out.dancer = { wear: wear.filter(ours), bald: !!bald, colours, paints };
    }
    const file = { format: 'dancemonkey.publish', version: 1, made: new Date().toISOString(), dance: out, clips: [...clips.values()].map((c) => c.clip) };
    if (song && song.edited) file.beat = { songId: song.id, bpm: song.bpm, offset: song.offset };
    return { file, notes };
  }

  DM.Publish = { pack, clip };
})();
