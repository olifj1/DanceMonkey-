// Routines: moves laid along a song on a beat timeline.
//
// A routine is { id, name, songId, blocks: [{ moveId, beat, beats, mirror }] }.
// Positions are in beats from the song's first beat (beat 0 = the first "1"),
// so a routine follows the song if its tempo is corrected. A block shorter or
// longer than its move cuts it short or repeats it. Blocks never overlap and
// are kept in order. Between blocks the dancer bounces on the spot, and every
// change blends over half a beat.
//
// Take blocks: { moveId: 'take:<takeId>', beat, beats, takeFrom, bpm, alts?, mirror } play a recorded
// take (a clip) from `takeFrom` seconds into it, at the tempo it was placed with (`bpm`); `alts` are
// earlier takes of the same bit, to swap back. Takes are loaded into a cache first (`loadTakes`);
// until then a take block shows the bounce.
//
// Lights along the song are beside the blocks, in `lights` (game/cues.js).
//
// Saved in localStorage (dancemonkey.routines.v1): { version: 1, seeded, current, routines: [...] }
// (current: the routine last open in the Routines tab).
(function () {
  const DM = (window.DM = window.DM || {});
  const KEY = 'dancemonkey.routines.v1';
  const BLEND = 0.5; // beats

  let data = null;
  function load() {
    if (data) return data;
    data = DM.Storage.read(KEY) || { version: 1, routines: [] };
    if (!Array.isArray(data.routines)) data.routines = [];
    if (!data.seeded) {
      // The first time: a demo routine to play with.
      data.routines.push(demo('Demo routine', 'builtin.seize-the-day', 200, 1));
      data.seeded = true;
      save();
    }
    return data;
  }
  function save() {
    for (const r of data.routines) tidy(r);
    DM.Storage.write(KEY, data);
  }

  const newId = () => `routine-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  // Keep blocks in order, whole-beat lengths, not overlapping.
  function tidy(r) {
    r.blocks = (r.blocks || []).filter((b) => DM.Moves.get(b.moveId) || DM.Moves.isMade(String(b.moveId)) || String(b.moveId).startsWith('take:'));
    if (DM.Cues) for (const k of DM.Cues.TRACKS) if (r[k]) r[k] = DM.Cues.tidy(r[k]);
    r.blocks.sort((a, b) => a.beat - b.beat);
    for (let i = 0; i < r.blocks.length; i++) {
      const b = r.blocks[i];
      b.beat = Math.max(0, Math.round(b.beat * 4) / 4);
      b.beats = Math.max(1, Math.round(b.beats * 4) / 4);
      const next = r.blocks[i + 1];
      if (next && b.beat + b.beats > next.beat) b.beats = Math.max(1, next.beat - b.beat);
      if (next && next.beat < b.beat + b.beats) next.beat = b.beat + b.beats;
    }
    return r;
  }

  // A made-up routine that fills a song: phrases of 8-beat blocks, a calm start,
  // a star pose at the end. `seed` picks the variation.
  // New dances start in the player's chosen light.
  const lit = () => (DM.Lights && DM.Lights.base() !== DM.Lights.FIRST ? { look: DM.Lights.base() } : {});
  function demo(name, songId, beats, seed = 1) {
    let s = seed * 9301 + 49297;
    const rand = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    const moves = DM.Moves.list().filter((m) => !['test.sway', 'test.star-pose'].includes(m.id));
    const blocks = [{ moveId: 'test.sway', beat: 0, beats: 8, mirror: false }];
    let beat = 8;
    const end = Math.max(16, Math.floor((beats - 8) / 4) * 4);
    let last = null;
    while (beat + 8 <= end) {
      let m;
      do m = moves[Math.floor(rand() * moves.length)];
      while (m === last && moves.length > 1);
      last = m;
      const len = rand() < 0.25 ? 16 : 8;
      const room = Math.min(len, end - beat);
      blocks.push({ moveId: m.id, beat, beats: room, mirror: rand() < 0.3 });
      beat += room;
      // Now and then a breath between phrases.
      if (rand() < 0.15 && beat + 12 <= end) beat += 4;
    }
    blocks.push({ moveId: 'test.star-pose', beat, beats: 4, mirror: false });
    return tidy({ id: newId(), name, songId, blocks });
  }

  // ---- Takes in routines ----------------------------------------------------------
  const takeCache = new Map(); // take id -> take
  const isTake = (block) => String(block.moveId).startsWith('take:');
  const takeId = (block) => String(block.moveId).slice(5);
  // Load the takes a routine's blocks use (the ones not already loaded).
  async function loadTakes(routine) {
    if (!DM.Takes) return;
    const ids = new Set();
    for (const b of routine.blocks) if (isTake(b)) ids.add(takeId(b));
    for (const id of ids) {
      if (takeCache.has(id)) continue;
      try {
        const t = await DM.Takes.get(id);
        if (t) takeCache.set(id, t);
      } catch (err) {
        /* a missing take plays as the bounce */
      }
    }
  }
  // What a block shows on the timeline: { name, colour, beats (the move's own length), hold, take }.
  function info(block) {
    if (isTake(block)) {
      const t = takeCache.get(takeId(block));
      return { name: t ? t.name : 'Take', colour: '#38bdf8', beats: block.beats, hold: true, take: true };
    }
    const m = DM.Moves.get(block.moveId);
    if (!m && DM.Moves.isMade(String(block.moveId))) return { name: 'Missing move', colour: '#6b7280', beats: block.beats, hold: true, take: false };
    return m ? { name: m.name, colour: m.colour, beats: m.beats, hold: !!m.hold, take: false } : null;
  }
  // A take's pose for a beat in its block (already on the floor: marked absolute).
  function takeRaw(block, beat) {
    const take = takeCache.get(takeId(block));
    if (!take) return null;
    const t = (block.takeFrom || 0) + ((beat - block.beat) * 60) / (block.bpm || 120);
    const p = DM.Takes.sample(take, t);
    if (!p) return null;
    const out = block.mirror ? DM.Rig.mirrorPose(p) : p;
    return { root: out.root.slice(), rot: out.rot, air: 0, absolute: true };
  }

  // ---- Playing a routine ---------------------------------------------------------
  function blockRaw(block, beat) {
    if (isTake(block)) return takeRaw(block, beat) || DM.Moves.raw(DM.Moves.IDLE, beat);
    const move = DM.Moves.get(block.moveId);
    if (!move) return DM.Moves.raw(DM.Moves.IDLE, beat);
    const p = DM.Moves.raw(move, beat - block.beat);
    if (!block.mirror) return p;
    const m = DM.Rig.mirrorPose(p);
    m.air = p.air;
    m.absolute = p.absolute;
    return m;
  }
  const idle = (beat) => DM.Moves.raw(DM.Moves.IDLE, beat);

  function blendRaw(a, b, t) {
    const out = DM.Rig.blendPoses(a, b, t);
    out.air = (a.air || 0) + ((b.air || 0) - (a.air || 0)) * t;
    return out;
  }

  // Where in the routine `beat` is: the block playing (or null in a gap), and
  // what played just before it started.
  function at(routine, beat) {
    const blocks = routine.blocks;
    let i = -1;
    for (let k = 0; k < blocks.length && blocks[k].beat <= beat; k++) i = k;
    const b = i >= 0 ? blocks[i] : null;
    if (b && beat < b.beat + b.beats) {
      const prev = i > 0 && blocks[i - 1].beat + blocks[i - 1].beats >= b.beat ? blocks[i - 1] : null;
      return { block: b, index: i, start: b.beat, prev, prevIdle: !prev };
    }
    // A gap (or after the end): the bounce, coming out of the last block.
    return { block: null, index: i, start: b ? b.beat + b.beats : -Infinity, prev: b, prevIdle: false };
  }

  // The pose at `beat`, feet on the floor.
  function sample(routine, beat) {
    const where = at(routine, beat);
    let p = where.block ? blockRaw(where.block, beat) : idle(beat);
    const since = beat - where.start;
    if (since < BLEND && (where.prev || where.prevIdle)) {
      const before = where.prev ? blockRaw(where.prev, beat) : idle(beat);
      const t = since / BLEND;
      const k = t * t * (3 - 2 * t);
      // A take is already on the floor: put the other pose on the floor too, then blend.
      if (before.absolute || p.absolute) {
        const a = before.absolute ? before : DM.Moves.grounded(before);
        const b = p.absolute ? p : DM.Moves.grounded(p);
        return DM.Rig.blendPoses(a, b, k);
      }
      p = blendRaw(before, p, k);
    }
    return p.absolute ? { root: p.root, rot: p.rot } : DM.Moves.grounded(p);
  }

  // Put a take in over [from, to) beats: blocks inside go, blocks across the edges are cut
  // back. A take block already on exactly that range is replaced (its take kept in `alts`).
  function placeTake(routine, take, from, to, { bpm, takeFrom }) {
    const old = routine.blocks.find((b) => isTake(b) && b.beat === from && b.beats === to - from);
    const alts = old ? [...new Set([takeId(old), ...(old.alts || [])])].filter((id) => id !== take.id) : [];
    const kept = [];
    for (const b of routine.blocks) {
      const end = b.beat + b.beats;
      if (end <= from || b.beat >= to) kept.push(b);
      else if (b.beat < from && end > to) {
        // Across the whole range: keep the bit before and the bit after.
        const after = Object.assign({}, b, { beat: to, beats: end - to });
        if (isTake(b)) after.takeFrom = (b.takeFrom || 0) + ((to - b.beat) * 60) / (b.bpm || 120);
        b.beats = from - b.beat;
        kept.push(b, after);
      } else if (b.beat < from) {
        b.beats = from - b.beat;
        kept.push(b);
      } else if (end > to) {
        if (isTake(b)) b.takeFrom = (b.takeFrom || 0) + ((to - b.beat) * 60) / (b.bpm || 120);
        b.beats = end - to;
        b.beat = to;
        kept.push(b);
      }
    }
    takeCache.set(take.id, take);
    const block = { moveId: 'take:' + take.id, beat: from, beats: to - from, mirror: false, takeFrom, bpm };
    if (alts.length) block.alts = alts;
    kept.push(block);
    routine.blocks = kept;
    tidy(routine);
    return block;
  }

  // Swap a take block to another of its takes (from `alts`).
  function swapTake(block, take) {
    const cur = takeId(block);
    const alts = new Set([cur, ...(block.alts || [])]);
    alts.delete(take.id);
    takeCache.set(take.id, take);
    block.moveId = 'take:' + take.id;
    block.alts = [...alts];
  }

  const length = (routine) => routine.blocks.reduce((m, b) => Math.max(m, b.beat + b.beats), 0);

  // ---- Editing -----------------------------------------------------------------
  // Put a move in at `beat`, pushing later blocks along to make room.
  // A take is being deleted: use the take it replaced, or take its block out.
  function dropTake(id) {
    for (const r of load().routines) {
      r.blocks = r.blocks.filter((b) => {
        if (b.alts) b.alts = b.alts.filter((x) => x !== id);
        if (!isTake(b) || takeId(b) !== id) return true;
        if (!b.alts || !b.alts.length) return false;
        b.moveId = 'take:' + b.alts.shift();
        return true;
      });
    }
    takeCache.delete(id);
    save();
  }
  // A take was changed (`k` times slower): its blocks still begin at the same pose.
  function redoneTake(take, k = 1) {
    if (k !== 1) {
      for (const r of load().routines) for (const b of r.blocks) if (isTake(b) && takeId(b) === take.id) b.takeFrom = (b.takeFrom || 0) * k;
      save();
    }
    if (takeCache.has(take.id)) takeCache.set(take.id, take);
  }
  // The names of the dances a take is in ('' if none).
  const usesTake = (id) => load().routines.filter((r) => r.blocks.some((b) => isTake(b) && takeId(b) === id)).map((r) => `“${r.name}”`).join(' and ');
  function insert(routine, block) {
    const blocks = routine.blocks;
    // Inside a block: go after it.
    const inside = blocks.find((b) => block.beat > b.beat && block.beat < b.beat + b.beats);
    if (inside) block.beat = inside.beat + inside.beats;
    const after = blocks.filter((b) => b.beat >= block.beat).sort((a, b) => a.beat - b.beat);
    if (after.length) {
      const push = block.beat + block.beats - after[0].beat;
      if (push > 0) for (const b of after) b.beat += push;
    }
    blocks.push(block);
    tidy(routine);
    return block;
  }

  DM.Routines = {
    KEY,
    BLEND,
    list: () => load().routines,
    get: (id) => load().routines.find((r) => r.id === id) || null,
    save() {
      load();
      save();
    },
    create(name, songId) {
      const r = { id: newId(), name, songId: songId || null, blocks: [], ...lit() };
      load().routines.push(r);
      save();
      return r;
    },
    createDemo(name, songId, beats, seed) {
      const r = Object.assign(demo(name, songId, beats, seed), lit());
      load().routines.push(r);
      save();
      return r;
    },
    demo,
    // The demo every phone starts with, never touched.
    isDemo: (r) => !r.from && !(r.lights || []).length && !(r.cams || []).length && !r.dancer && !r.lighting && JSON.stringify(r.blocks) === JSON.stringify(demo('', r.songId, 200, 1).blocks),
    // A copy of a routine (a new project to try things in), saved.
    duplicate(id) {
      const src = load().routines.find((r) => r.id === id);
      if (!src) return null;
      const copy = JSON.parse(JSON.stringify(src));
      copy.id = newId();
      copy.name = `${src.name} (copy)`;
      delete copy.from; // a dance of its own, not another version of the built-in one
      load().routines.push(copy);
      save();
      return copy;
    },
    // The routine open in the Routines tab (the first if none was chosen).
    current() {
      const d = load();
      return d.routines.find((r) => r.id === d.current) || d.routines[0] || null;
    },
    setCurrent(id) {
      load().current = id;
      save();
    },
    remove(id) {
      const d = load();
      d.routines = d.routines.filter((r) => r.id !== id);
      save();
    },
    tidy,
    insert,
    loadTakes,
    info,
    isTake,
    takeId,
    placeTake,
    swapTake,
    dropTake,
    usesTake,
    redoneTake,
    takeCache,
    at,
    poseOf: blockRaw, // a block's own pose at a beat of the song, without what comes before it
    sample,
    length,
  };
})();
