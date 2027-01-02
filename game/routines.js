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
// Where a block is danced (`travel`, on the block, or on the routine for all that don't say):
//   'carry'  from where the last one ended, and each time round from where the one before ended; still facing the front
//   'turn'   the same, and facing the way the last one ended
//   (with `path`, a block's way over the floor is changed, for this routine only: game/block-path.js)
//   'own'    in its own place, coming back to it each time round (routines from before 0.60.0, which have none)
//
// How a block comes out of the one before (game/joins.js), each on its own: `begin` (the beat of a looped move it begins on), `line` and
// `hold` (the feet lined up, and held still). `joins` on a routine is from 0.73.0, when it was for all of them at once: see `settle`.
//
// Lights along the song are beside the blocks, in `lights` (game/cues.js).
//
// Saved in localStorage (dancemonkey.routines.v1): { version: 1, seeded, current, routines: [...] }
// (current: the routine last open in the Routines tab).
(function () {
  const DM = (window.DM = window.DM || {});
  const KEY = 'dancemonkey.routines.v1';
  const BLEND = 0.5; // beats
  const LONGEST = 4; // beats either side of a join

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
        if (t) takeCache.set(id, t), stale();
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
  // Can it begin on another of its beats? Only what goes round.
  const turnsRound = (block) => {
    const m = isTake(block) ? null : DM.Moves.get(block.moveId);
    return !!m && !m.hold && m.beats > 1;
  };
  function blockRaw(block, beat, begin = 0) {
    if (isTake(block)) return takeRaw(block, beat) || DM.Moves.raw(DM.Moves.IDLE, beat);
    const move = DM.Moves.get(block.moveId);
    if (!move) return DM.Moves.raw(DM.Moves.IDLE, beat);
    const p = DM.Moves.raw(move, beat - block.beat + begin);
    if (!block.mirror) return p;
    const m = DM.Rig.mirrorPose(p);
    m.air = p.air;
    m.absolute = p.absolute;
    return m;
  }
  const idle = (beat) => DM.Moves.raw(DM.Moves.IDLE, beat);

  // ---- Where the dancer is ----------------------------------------------------------------
  const modeOf = (routine, block) => block.travel || routine.travel || 'own';
  // [x, z] turned about the upright, as a turn of the hips is.
  const swung = ([x, z], a) => (a ? [x * Math.cos(a) + z * Math.sin(a), z * Math.cos(a) - x * Math.sin(a)] : [x, z]);
  // A block's pose from where it starts, facing as the move does.
  function local(block, beat, place) {
    const p = along(block, beat, place);
    if (!place.begin) return p;
    const e = place.entry || (place.entry = along(block, block.beat, place).root);
    return turned(p, [p.root[0] - e[0], p.root[2] - e[2]], 0);
  }
  function along(block, beat, place) {
    const p = blockRaw(block, beat, place.begin);
    let at = [p.root[0] - place.start[0], p.root[2] - place.start[1]];
    let yaw = 0;
    const move = isTake(block) ? null : DM.Moves.get(block.moveId);
    if (move && move.travel) {
      const { step, turn, blend } = move.travel;
      const b = beat - block.beat + (place.begin || 0);
      const times = Math.floor(b / move.beats + 1e-9);
      const k = DM.ClipMove.back(move.beats, b - times * move.beats, blend);
      const one = block.mirror ? [-step[0], step[1]] : step;
      const each = place.mode === 'turn' ? (block.mirror ? -turn : turn) : 0;
      const far = [0, 0];
      for (let i = 0; i < times; i++) swung(one, i * each).forEach((v, j) => (far[j] += v));
      for (let i = -1; i >= times; i--) swung(one, i * each).forEach((v, j) => (far[j] -= v)); // before its start, coming up to it
      const now = swung([at[0] + one[0] * k, at[1] + one[1] * k], times * each);
      at = [far[0] + now[0], far[1] + now[1]];
      yaw = each * (times + k);
    }
    return turned(p, at, yaw);
  }
  // A pose put somewhere else, turned.
  function turned(p, at, yaw) {
    const { q } = DM.Math;
    const rot = yaw ? { ...p.rot, hips: q.mul(q.axisAngle([0, 1, 0], yaw), p.rot.hips || q.ident()) } : p.rot;
    return { root: [at[0], p.root[1], at[1]], rot, air: p.air, absolute: p.absolute };
  }
  // A block's pose on the stage. place: { mode, from: where it starts, start: the same in the move itself, yaw, base, shaped: its
  // changed path, if it has one }
  function inPlace(block, beat, place) {
    // Before its start (a transition that begins early) what goes round comes up to it; anything else waits there.
    if (beat < block.beat && !turnsRound(block)) beat = block.beat;
    if (!place || (place.mode === 'own' && !place.begin)) return blockRaw(block, beat);
    if (place.mode === 'own') {
      // Begun on another beat: from the same spot, facing the same way.
      const p = blockRaw(block, beat, place.begin);
      const e = place.entry || (place.entry = blockRaw(block, block.beat, place.begin).root);
      const at = swung([p.root[0] - e[0], p.root[2] - e[2]], place.yaw);
      return turned(p, [place.start[0] + at[0], place.start[1] + at[1]], place.yaw);
    }
    const p = place.shaped ? place.shaped.pose(beat - block.beat) : local(block, beat, place);
    const at = swung([p.root[0], p.root[2]], place.yaw);
    return turned(p, [place.from[0] + at[0], place.from[1] + at[1]], place.yaw);
  }
  // What a changed path needs of a block's dancing: kept, as it's the same wherever the block is put.
  const bases = new Map();
  function baseOf(block, place) {
    const key = [stamp, block.moveId, block.beats, !!block.mirror, place.mode, place.begin, block.takeFrom || 0, block.bpm || 0].join('|');
    let base = bases.get(key);
    if (!base) {
      const own = { ...block, beat: 0 };
      if (bases.size > 200) bases.clear();
      bases.set(key, (base = Object.assign(DM.PathShape.base((b) => local(own, b, place), block.beats), { key })));
    }
    return base;
  }
  const bent = new WeakMap(); // block -> { key, shaped }
  function shapedOf(block, place) {
    const shape = DM.BlockPath.shape(block.path, place);
    if (!shape) return null;
    const key = place.base.key + JSON.stringify(shape);
    const had = bent.get(block);
    if (had && had.key === key) return had.shaped;
    const shaped = Object.assign(DM.PathShape.build(place.base, shape), { key });
    bent.set(block, { key, shaped });
    return shaped;
  }
  // A looped move that turns faces another way on each of its beats. Begun on one, it is turned back to face as it does at its own start:
  // or the dancer would be flung round there, and again where it ends. (Small differences are only the body swaying.)
  const SWAY = 0.45; // radians
  const facings = new Map();
  function facesBack(block, begin) {
    const key = [stamp, block.moveId, !!block.mirror, begin].join('|');
    if (facings.has(key)) return facings.get(key);
    const looks = (b) => DM.ClipMove.heading(blockRaw({ ...block, beat: 0 }, 0, b));
    const d = looks(0) - looks(begin);
    const by = Math.atan2(Math.sin(d), Math.cos(d));
    if (facings.size > 300) facings.clear();
    facings.set(key, Math.abs(by) < SWAY ? 0 : by);
    return facings.get(key);
  }
  // Where every block starts, worked out along the routine and kept until something in it changes.
  const known = new WeakMap(); // routine -> { sign, places }
  let stamp = 0;
  const stale = () => (stamp += 1); // a move or a clip changed
  function places(routine) {
    if (!routine.travel && !routine.blocks.some((b) => (b.travel && b.travel !== 'own') || b.begin || b.hold || b.match || b.blend)) return null;
    let sign = `${stamp} ${routine.travel}`;
    for (const b of routine.blocks) sign += `|${b.moveId} ${b.beat} ${b.beats} ${b.mirror ? 1 : 0} ${b.travel || ''} ${b.takeFrom || 0} ${b.bpm || 0} ${b.begin ?? ''}${b.line ? 'l' : ''}${b.hold ? 'h' : ''}${b.blend || ''}${b.match ? 'm' : ''}${b.path ? JSON.stringify(b.path) : ''}`;
    const had = known.get(routine);
    if (had && had.sign === sign) return had.places;
    let here = null; // where the last one ended, and which way it faced
    let faced = 0;
    const list = [];
    routine.blocks.forEach((block, i) => {
      const mode = modeOf(routine, block);
      const first = blockRaw(block, block.beat);
      const start = [first.root[0], first.root[2]];
      const first0 = !i && DM.BlockPath && ((block.path || {}).points || []).find((p) => p.k === 0 && p.at);
      const put = (begin) => {
        const place = { mode, from: first0 ? first0.at : here || start, start, yaw: 0, rest: null, shaped: null, begin };
        if (mode !== 'turn' && begin) place.yaw = facesBack(block, begin);
        if (mode === 'turn' && here) place.yaw = faced - DM.ClipMove.heading(begin ? along(block, block.beat, place) : first);
        return place;
      };
      const hand = turnsRound(block) && Number.isFinite(block.begin); // chosen by hand
      const own = hand ? block.begin % DM.Moves.get(block.moveId).beats : 0;
      let place = put(own);
      const last = routine.blocks[i - 1];
      const line = !!block.line && mode !== 'own' && !!here;
      const match = !!block.match && !hand && turnsRound(block);
      if (DM.Joins && last && last.beat + last.beats >= block.beat && (line || match)) {
        // How it meets the one before (game/joins.js): kept for as long as those two stay as they are.
        const was = list[i - 1];
        const [early, late] = blendOf(routine, i);
        const key = [early, late, stamp, line, mode, match, own, block.moveId, !!block.mirror, block.takeFrom || 0, block.bpm || 0, '<', last.moveId, last.beats, !!last.mirror, last.takeFrom || 0, last.bpm || 0, was.mode, was.begin, was.yaw.toFixed(3), was.shaped ? was.shaped.key : '', mode === 'own' || was.mode === 'own' ? was.from : ''].join('|');
        const ways = new Map();
        const way = (begin) => ways.get(begin) || ways.set(begin, put(begin)).get(begin);
        const best = DM.Joins.fit(key, (t) => inPlace(last, block.beat + t, was), (t, begin) => inPlace(block, block.beat + t, way(begin)), {
          line, over: [early, late], beats: match ? Array.from({ length: Math.floor(DM.Moves.get(block.moveId).beats) }, (_, k) => k) : [own],
        });
        place = put(best.begin);
        if (line) place.from = [place.from[0] + best.by[0], place.from[1] + best.by[1]];
      }
      if (mode !== 'own' && DM.BlockPath) {
        // Only when it's asked for: most blocks need neither.
        Object.defineProperty(place, 'base', { get: () => baseOf(block, place) });
        if (DM.BlockPath.bends(block.path)) place.shaped = shapedOf(block, place);
      }
      const end = inPlace(block, block.beat + block.beats, place);
      here = [end.root[0], end.root[2]];
      faced = DM.ClipMove.heading(end);
      // In a gap the dancer waits there, or, as it used to be, goes back to the middle.
      const next = routine.blocks[i + 1];
      if (routine.travel && routine.travel !== 'own') place.rest = here;
      else if (!next || next.beat > block.beat + block.beats) {
        here = [0, 0];
        faced = 0;
      }
      list.push(place);
    });
    known.set(routine, { sign, places: list });
    return list;
  }
  const placed = (routine, i, beat) => inPlace(routine.blocks[i], beat, (places(routine) || [])[i]);
  function idleAt(place, beat) {
    const p = idle(beat);
    if (place) p.root = [p.root[0] + place[0], p.root[1], p.root[2] + place[1]];
    return p;
  }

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
    const p = plain(routine, beat);
    if (!DM.Joins) return p;
    const { index, block } = at(routine, beat);
    // The join before or after this beat, if it's that near.
    for (const i of block ? [index, index + 1] : []) {
      const near = holdAt(routine, i);
      if (near && beat > near.from && beat < near.to) return near.fn(p, beat);
    }
    return p;
  }
  // The feet held round the start of block i: worked out when it's first needed.
  // How long a block takes to come out of the one before: [beats before its start, beats after]. Chosen for one join (`blend`), never more
  // than half of either block, so two of them never meet.
  function blendOf(routine, i) {
    const [last, block] = [routine.blocks[i - 1], routine.blocks[i]];
    if (!block || !Array.isArray(block.blend) || !last || last.beat + last.beats < block.beat) return [0, BLEND];
    const [early, late] = block.blend;
    return [Math.max(0, Math.min(early, LONGEST, last.beats / 2)), Math.max(0, Math.min(late, LONGEST, block.beats / 2))];
  }
  const ROOM = 2.5; // beats either side, but never more than half a block
  function holdAt(routine, i) {
    const [last, block] = [routine.blocks[i - 1], routine.blocks[i]];
    if (!last || !block || !block.hold || last.beat + last.beats < block.beat) return null;
    const place = (places(routine) || [])[i];
    if (!place) return null;
    if (!place.held) {
      const [early, late] = blendOf(routine, i);
      const from = block.beat - Math.min(ROOM + early, last.beats / 2);
      const to = block.beat + Math.min(ROOM + late, block.beats / 2);
      place.held = { from, to, fn: DM.Joins.steady((b) => plain(routine, b), from, to) };
    }
    return place.held;
  }
  // A routine whose joins were set for all of it at once (0.73.0): each block gets what it had from that, and is its own from then on.
  // The moves and clips must be there already. true: it was changed.
  function settle(routine) {
    const j = routine.joins;
    if (!j) return false;
    delete routine.joins;
    const list = routine.blocks.filter((b, i) => i && routine.blocks[i - 1].beat + routine.blocks[i - 1].beats >= b.beat);
    for (const b of list) for (const k of ['line', 'hold', 'match']) if (j[k]) b[k] = true;
    const found = places(routine) || [];
    for (const b of list) {
      if (b.match && turnsRound(b) && !Number.isFinite(b.begin)) b.begin = (found[routine.blocks.indexOf(b)] || {}).begin || 0;
      delete b.match;
    }
    return true;
  }
  // One join that isn't worked out yet, a picture at a time, so playing never waits for it. true: there may be more.
  function warm(routine) {
    if (!DM.Joins || !routine.blocks.some((b) => b.hold)) return false;
    const list = places(routine) || [];
    const i = list.findIndex((p, k) => k && routine.blocks[k].hold && !p.held && !p.none);
    if (i < 0) return false;
    if (!holdAt(routine, i)) list[i].none = true;
    return true;
  }
  function plain(routine, beat) {
    const where = at(routine, beat);
    const all = places(routine) || [];
    // Waiting before the first one: where it begins.
    const rest = (i) => (i < 0 ? all[0] && all[0].mode !== 'own' && all[0].from : all[i] && all[i].rest);
    const p = where.block ? inPlace(where.block, beat, all[where.index]) : idleAt(rest(where.index), beat);
    const since = beat - where.start;
    // The next one can begin to come in before this one has ended.
    const next = where.block && routine.blocks[where.index + 1];
    if (next && next.blend) {
      const [early, late] = blendOf(routine, where.index + 1);
      if (beat > next.beat - early) return mixed(p, inPlace(next, beat, all[where.index + 1]), (beat - next.beat + early) / (early + late), turnsAt(routine, where.index + 1, beat));
    }
    const [early, late] = where.prev && where.block ? blendOf(routine, where.index) : [0, BLEND];
    if (since < late && (where.prev || where.prevIdle)) {
      const before = where.prev ? inPlace(where.prev, beat, all[routine.blocks.indexOf(where.prev)]) : idleAt(rest(where.index - 1), beat);
      return mixed(before, p, (since + early) / (early + late), where.block && where.block.blend && where.prev ? turnsAt(routine, where.index, beat) : null);
    }
    return p.absolute ? { root: p.root, rot: p.rot } : DM.Moves.grounded(p);
  }
  // How far apart the two moves of a join face at a beat, followed all along it (game/joins.js). Only where how long it takes was chosen.
  function turnsAt(routine, i, beat) {
    const all = places(routine);
    const [last, block] = [routine.blocks[i - 1], routine.blocks[i]];
    const [early, late] = blendOf(routine, i);
    if (!DM.Joins || !all || early + late < 1e-6) return null;
    const turns = all[i].turns || (all[i].turns = DM.Joins.apart((t) => inPlace(last, block.beat + t, all[i - 1]), (t) => inPlace(block, block.beat + t, all[i]), early, late));
    return (a, b) => turns(a, b, beat - block.beat);
  }
  // Part of the way (t, 0 to 1) from one pose to the other.
  function mixed(before, p, t, turns = null) {
    const k = t * t * (3 - 2 * t);
    // A take is already on the floor: put the other pose on the floor too, then blend.
    if (before.absolute || p.absolute) {
      const a = before.absolute ? before : DM.Moves.grounded(before);
      const b = p.absolute ? p : DM.Moves.grounded(p);
      return turns ? DM.Joins.between(a, b, k, turns(a, b)) : DM.Rig.blendPoses(a, b, k);
    }
    const out = blendRaw(before, p, k);
    if (turns) out.rot.hips = DM.Joins.between(before, p, k, turns(before, p)).rot.hips;
    return DM.Moves.grounded(out);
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
        delete after.path; // where it goes is the first bit's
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
    stale();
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
    stale();
  }
  // It begins later in its song (game/timing.js): where it's danced, so much less of it has gone.
  function retimed(take, by) {
    for (const r of load().routines) for (const b of r.blocks) if (isTake(b) && takeId(b) === take.id) b.takeFrom = (b.takeFrom || 0) - by;
    save();
    redoneTake(take);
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
    blendOf,
    list: () => load().routines,
    get: (id) => load().routines.find((r) => r.id === id) || null,
    save() {
      load();
      save();
    },
    create(name, songId) {
      const r = { id: newId(), name, songId: songId || null, blocks: [], travel: 'carry', ...lit() };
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
    isDemo: (r) => !r.from && !r.travel && !r.joins && !(r.lights || []).length && !(r.cams || []).length && !r.cam && !r.dancer && !r.lighting && JSON.stringify(r.blocks) === JSON.stringify(demo('', r.songId, 200, 1).blocks),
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
    retimed,
    takeCache,
    at,
    placed, // a block's pose at a beat of the song, where it's danced, without what comes before it
    places,
    turnsRound, // can this block begin on another beat of its move?
    warm,
    settle,
    modeOf,
    stale,
    sample,
    length,
  };
})();
