// Travel lines: where each move of a routine takes the dancer, drawn on the floor while a routine is changed. A line in
// the block's own colour, a dot where the move starts, and dashes where the dancer is pulled from the end of one move to
// the start of the next. Past the ring a line is red. The move being looked at is bright, the others faint (all, or only those either side of it).
//   DM.TravelLines.show(routine, block, part)   every frame while they're wanted (null: none); block: the bright one;
//        part: [first, last] of its blocks to draw (null: all of them)
//   DM.TravelLines.paths(routine, limit)  the sums: [{ block, colour, line: [{ at: [x, z], out }], start, from }]
//        in the standard dancer's metres; from: where the dancer is pulled from (null: already there)
//   DM.TravelLines.move(move)             one move on its own instead, while it's being made (null: none): { at: (b) => [x, z], beats, colour, even?, was? }.
//        even: already without the sway; was: where it went before it was changed, as `at` (faint).
//        Along it are dots, one each half beat (bigger on the beat): further apart is faster
//   DM.TravelLines.line(move, limit)      its sums: { colour, line, start, dots: [{ at, beat }] }
//   DM.TravelLines.furthest(routine)      how far from the middle it goes, in metres
(function () {
  const DM = (window.DM = window.DM || {});
  const STEP = 8; // points a beat
  const EVEN = 0.5; // beats each side: evens out the sway of the hips, so the line is where the dancer goes
  const NEAR = 0.05; // metres: closer than this is no pull at all

  // ---- The sums ----------------------------------------------------------------------
  const kept = new Map(); // a block's own path, by what makes it (dragging it along the song doesn't change it)
  const forget = () => kept.clear();
  function calm(raw) {
    const most = Math.round(EVEN * STEP);
    return raw.map((_, i) => {
      const w = Math.min(most, i, raw.length - 1 - i);
      const at = [0, 0];
      for (let k = i - w; k <= i + w; k++) {
        at[0] += raw[k][0] / (2 * w + 1);
        at[1] += raw[k][1] / (2 * w + 1);
      }
      return at;
    });
  }
  const beyond = (path, limit) => path.map((at) => ({ at, out: Math.hypot(at[0], at[1]) > limit }));
  function line(move, limit = Infinity) {
    const n = Math.max(1, Math.round(move.beats * STEP));
    const raw = Array.from({ length: n + 1 }, (_, k) => move.at((k / n) * move.beats));
    const path = move.even ? raw : calm(raw);
    const dots = [];
    for (let k = STEP / 2; k <= n; k += STEP / 2) dots.push({ at: path[k], beat: k % STEP === 0 });
    return { colour: move.colour, start: path[0], from: null, back: null, line: beyond(path, limit), dots };
  }
  function own(routine, i) {
    const block = routine.blocks[i];
    const { mode, from, yaw } = (DM.Routines.places(routine) || [])[i] || {};
    // Kept as it is from its own start, so moving what comes before it is no work.
    const { shaped } = (DM.Routines.places(routine) || [])[i] || {};
    const key = shaped ? shaped.key : [block.moveId, block.beats, !!block.mirror, block.takeFrom || 0, block.bpm || 0, mode].join('|');
    const free = mode && mode !== 'own';
    const { swung } = DM.PathShape;
    const there = (p) => (free ? p.map((at) => ((v) => [from[0] + v[0], from[1] + v[1]])(swung(at, yaw))) : p);
    let path = kept.get(key);
    if (path) return there(path);
    const n = Math.max(1, Math.round(block.beats * STEP));
    const raw = [];
    for (let k = 0; k <= n; k++) {
      // Just short of the end, where a repeating move would be back at its start.
      const b = (k / n) * block.beats;
      if (shaped) {
        raw.push(shaped.line(b));
        continue;
      }
      const { root } = DM.Routines.placed(routine, i, block.beat + Math.min(b, block.beats - 1e-3));
      raw.push(free ? swung([root[0] - from[0], root[2] - from[1]], -yaw) : [root[0], root[2]]);
    }
    path = shaped ? raw : calm(raw);
    if (kept.size > 400) forget();
    kept.set(key, path);
    return there(path);
  }
  function paths(routine, limit = Infinity) {
    const out = [];
    let end = [0, 0]; // where the dancer is: the middle, to begin with and in gaps
    let beat = 0;
    const pull = (to) => (Math.hypot(to[0] - end[0], to[1] - end[1]) > NEAR ? end : null);
    const waits = routine.travel && routine.travel !== 'own'; // in gaps: where the last one ended, not the middle
    routine.blocks.forEach((block, i) => {
      const info = DM.Routines.info(block);
      const line = own(routine, i);
      const gap = !waits && block.beat > beat + 1e-6;
      if (gap && out.length) out[out.length - 1].back = pull([0, 0]) && end;
      if (gap) end = [0, 0];
      if (waits && !out.length) end = line[0];
      // Every half beat along it: further apart is faster.
      const dots = [];
      for (let k = STEP / 2; k < line.length - 1; k += STEP / 2) dots.push({ at: line[k], beat: k % STEP === 0 });
      out.push({ block, colour: info ? info.colour : '#6b7280', start: line[0], from: pull(line[0]), back: null, line: beyond(line, limit), dots });
      end = line[line.length - 1];
      beat = block.beat + block.beats;
    });
    if (out.length && !waits) out[out.length - 1].back = pull([0, 0]) && end; // after the last one, back to the middle
    return out;
  }
  const furthest = (routine) => paths(routine).reduce((m, p) => Math.max(m, ...p.line.map(({ at }) => Math.hypot(at[0], at[1]))), 0);

  // ---- On the floor --------------------------------------------------------------------
  const LINE = 0.011; // half its width
  const DOT = 0.045;
  const RED = '#ff3b4e';
  const PULL = '#ffffff';
  const blank = () => ({ positions: [], normals: [], indices: [] });
  function quad(mesh, a, b, c, d, y) {
    const n = mesh.positions.length / 3;
    for (const [x, z] of [a, b, c, d]) mesh.positions.push(x, y, z), mesh.normals.push(0, 1, 0);
    mesh.indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  // A strip along points, each corner shared by the pieces either side of it.
  function strip(mesh, points, half, y) {
    const p = points.filter((a, i) => !i || Math.hypot(a[0] - points[i - 1][0], a[1] - points[i - 1][1]) > 0.002);
    if (p.length < 2) return;
    const sides = p.map((a, i) => {
      const b = p[Math.max(0, i - 1)];
      const c = p[Math.min(p.length - 1, i + 1)];
      const long = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
      const s = [(-(c[1] - b[1]) / long) * half, ((c[0] - b[0]) / long) * half];
      return [[a[0] + s[0], a[1] + s[1]], [a[0] - s[0], a[1] - s[1]]];
    });
    for (let i = 1; i < sides.length; i++) quad(mesh, sides[i - 1][0], sides[i][0], sides[i][1], sides[i - 1][1], y);
  }
  function dashes(mesh, a, b, y) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(long / 0.09));
    const on = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let i = 0; i < n; i++) strip(mesh, [on((i + 0.2) / n), on((i + 0.8) / n)], LINE * 0.7, y);
  }
  function dot(mesh, [x, z], r, y) {
    const c = mesh.positions.length / 3;
    const N = 24;
    mesh.positions.push(x, y, z);
    mesh.normals.push(0, 1, 0);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      mesh.positions.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
      mesh.normals.push(0, 1, 0);
      mesh.indices.push(c, c + 1 + i, c + 1 + ((i + 1) % N));
    }
  }
  function meshes(p, y) {
    const inside = blank();
    const outside = blank();
    const pulls = blank();
    const beats = blank();
    dot(inside, p.start, DOT, y + 0.0015);
    for (let i = 1, from = 0; i <= p.line.length; i++) {
      // A run on one side of the ring, up to the first point of the next.
      if (i < p.line.length && p.line[i].out === p.line[from].out) continue;
      strip(p.line[from].out ? outside : inside, p.line.slice(from, i + 1).map((v) => v.at), LINE, y);
      from = i;
    }
    for (const d of p.dots || []) dot(beats, d.at, d.beat ? 0.021 : 0.013, y + 0.001);
    if (p.from) dashes(pulls, p.from, p.start, y + 0.0005);
    if (p.back) dashes(pulls, p.back, [0, 0], y + 0.0005);
    return [[inside, p.colour], [outside, RED], [pulls, PULL], [beats, PULL, true]].filter(([m]) => m.indices.length);
  }

  let routine = null;
  let single = null; // one move, being made
  let bright = null;
  let part = null;
  let made = null; // { stride, list: [{ block, parts: [{ gpu, colour, pull }] }] }
  let stale = true;
  function clear(renderer) {
    if (made) for (const it of made.list) for (const part of it.parts) renderer.release(part.gpu);
    made = null;
  }
  function draw(renderer) {
    if (!routine && !single) {
      if (made) clear(renderer);
      return;
    }
    const App = DM.App;
    const stride = App.body().stride || 1; // another dancer's steps are longer or shorter
    if (stale || !made || made.stride !== stride) {
      clear(renderer);
      stale = false;
      const limit = DM.Stage.RING.r / stride;
      made = {
        stride,
        list: (single ? [line(single, limit), ...(single.was ? [{ ...line({ ...single, at: single.was }), dots: null, faint: true }] : [])] : paths(routine, limit)).map((p) => ({
          block: p.block,
          faint: p.faint,
          parts: meshes(p, 0.006).map(([mesh, colour, beats]) => ({ beats, gpu: renderer.upload(mesh), colour: DM.Renderer.hex(colour), pull: colour === PULL })),
        })),
      };
    }
    // Side to side the other way when all of it is mirrored.
    const side = App.state.mirror ? -stride : stride;
    const model = new Float32Array([side, 0, 0, 0, 0, 1, 0, 0, 0, 0, stride, 0, 0, 0, 0, 1]);
    // They all lie in one plane: the bright one first, then the nearest to it, each only where nothing is yet.
    const is = (it) => (single ? !it.faint : it.block === bright);
    const middle = Math.max(0, made.list.findIndex(is), part && !bright ? part[0] : 0);
    const order = made.list.map((it, i) => ({ it, i, far: Math.abs(i - middle) })).filter(({ i }) => single || !part || (i >= part[0] && i <= part[1])).sort((a, b) => a.far - b.far);
    for (const { it } of order) {
      const on = is(it);
      for (const p of on ? it.parts : it.parts.filter((v) => !v.beats).reverse()) renderer.draw(p.gpu, model, p.colour, { unlit: true, receive: false, doubleSided: true, flat: on ? 'over' : 'under', alpha: (on ? 1 : 0.35) * (p.pull && !p.beats ? 0.75 : 1) });
    }
  }

  DM.TravelLines = {
    paths,
    line,
    furthest,
    forget,
    show(r, block = null, some = null) {
      if (r !== routine) stale = true;
      routine = r;
      bright = block;
      part = some;
    },
    move(m) {
      single = m;
      stale = true;
    },
    refresh: () => (stale = true), // a path was changed
    shown: () => (!(routine || single) || !made ? 0 : single || !part ? made.list.length : made.list.filter((_, i) => i >= part[0] && i <= part[1]).length),
  };
  if (!DM.App) return;
  DM.App.addLayer({ draw });
  DM.App.on((what) => {
    if (what === 'moves' || what === 'takes') forget();
    if (['routines', 'moves', 'takes', 'project'].includes(what)) stale = true;
  });
})();
