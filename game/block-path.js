// The path of a block in a routine, changed on the dance floor for that routine only: the move itself stays as it is.
// A dot that was placed stays where it was put on the stage, whatever comes before it; everything else goes along.
//
// block.path: { points: [{ k, at: [x, z], s? }], along, feet, turns: [{ k, v, s? }], speeds: [{ k, v, s? }] }
//      k: how far through the block (0 to 1), so it still fits when the block is made longer; at: metres on the stage
//      (at 0 only for the first move: the others start where the one before ended); s: its handle, how much the change
//      from the filmed path grows there, over the whole block. The rest is as in game/path-shape.js.
//
//   DM.BlockPath.shape(path, { from, yaw, base }) → the shape for game/path-shape.js, in the move's own place (null: as it is)
//   DM.BlockPath.model(routine, i)   what the dots on the floor work with (editors/path-tool.js): { points, filmed(b), line(b), … }
//   DM.BlockPath.keep(routine, i, model)   the dots that were placed, kept in the block (and the start in the one before)
//   DM.BlockPath.can(routine, i)     a block with its own place has no path to change
//   DM.BlockPath.changed(block), clear(routine, i)
(function () {
  const DM = (window.DM = window.DM || {});
  const S = DM.PathShape;
  const plus = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
  const NEAR = 0.1; // of the block: a dot placed this close stands in for one of the usual ones
  const places = (routine) => DM.Routines.places(routine) || [];
  const bends = (path) => !!path && ['points', 'turns', 'speeds'].some((x) => path[x] && path[x].length);

  function shape(path, { from, yaw, base }) {
    if (!bends(path)) return null;
    const { beats } = base;
    const out = { along: !!path.along, feet: path.feet };
    const list = (path.points || []).slice().sort((a, b) => a.k - b.k);
    out.points = list.map((p) => ({
      b: p.k * beats,
      d: p.k > 0 ? plus(S.swung(plus(p.at, from, -1), -yaw), base.path(p.k * beats), -1) : [0, 0],
      ...(p.s ? { s: S.swung(p.s, -yaw).map((v) => v / beats) } : {}),
    }));
    if (!list.length || list[0].k > 0) out.points.unshift({ b: 0, d: [0, 0] });
    if (!list.length || list[list.length - 1].k < 1) out.points.push({ b: beats, d: [0, 0] }); // it still ends where it would
    for (const x of ['turns', 'speeds']) if (path[x] && path[x].length) out[x] = path[x].map((p) => ({ b: p.k * beats, v: p.v, ...(p.s ? { s: p.s / beats } : {}) }));
    return out;
  }

  const before = (routine, i) => routine.blocks[i - 1];
  const can = (routine, i) => !!places(routine)[i] && places(routine)[i].mode !== 'own';
  // The start can be moved if it's the first, or by moving where the one before ends.
  function startMoves(routine, i) {
    if (!i) return true;
    const b = before(routine, i);
    const waits = routine.travel && routine.travel !== 'own';
    return can(routine, i - 1) && (waits || b.beat + b.beats >= routine.blocks[i].beat - 1e-6);
  }

  function model(routine, i) {
    if (!can(routine, i)) return null;
    const block = routine.blocks[i];
    const place = places(routine)[i];
    const { from, yaw, base } = place;
    const beats = block.beats;
    const put = (at) => plus(from, S.swung(at, yaw));
    const filmed = (b) => put(base.path(b));
    const path = block.path || {};
    const points = (path.points || []).map((p) => ({ b: p.k * beats, d: p.k > 0 ? plus(p.at, filmed(p.k * beats), -1) : [0, 0], ...(p.s ? { s: p.s.map((v) => v / beats) } : {}) }));
    // Dots nobody placed: the ends stay, the ones between go along.
    if (!points.some((p) => p.b < 1e-6)) points.push({ b: 0, d: [0, 0], loose: true });
    if (!points.some((p) => p.b > beats - 1e-6)) points.push({ b: beats, d: [0, 0], loose: true });
    for (const k of [0.25, 0.5, 0.75]) if (!points.some((p) => p.b > 1e-6 && p.b < beats - 1e-6 && Math.abs(p.b / beats - k) < NEAR)) points.push({ b: k * beats, d: [0, 0], free: true });
    points.sort((a, b) => a.b - b.b);
    S.follow(points);
    const made = place.shaped;
    const line = (b) => (made ? put(made.line(b)) : filmed(b));
    return {
      block,
      beats,
      points,
      filmed,
      line,
      path: (b) => (made ? put(made.path(b)) : filmed(b)),
      beatAt: (b) => (made ? made.beatAt(b) : b),
      facing: (b) => (made ? made.facing(b) : DM.ClipMove.heading(base.pose(Math.min(beats - 1e-3, b)))) + yaw,
      startMoves: startMoves(routine, i),
      along: !!path.along,
    };
  }

  function tidy(block) {
    const p = block.path;
    if (!p) return;
    for (const x of ['points', 'turns', 'speeds']) if (p[x] && !p[x].length) delete p[x];
    if (p.along === false) delete p.along;
    if (p.feet !== false) delete p.feet;
    if (!Object.keys(p).length) delete block.path;
  }
  // Something put on a block's path, with nothing left behind when there's nothing in it.
  function set(block, more) {
    block.path = { ...block.path, ...more };
    tidy(block);
  }
  // A rotation or speed track: in beats here, as parts of the block when kept.
  const track = (block, kind) => ((l) => (l ? l.map((p) => ({ b: p.k * block.beats, v: p.v, ...(p.s ? { s: p.s / block.beats } : {}) })) : null))(block.path && block.path[kind]);
  function setTrack(block, kind, list) {
    const n = (v) => Math.round(v * 1e5) / 1e5;
    set(block, { [kind]: (list || []).map((p) => ({ k: n(p.b / block.beats), v: n(p.v), ...(p.s ? { s: n(p.s * block.beats) } : {}) })) });
  }
  function mark(block, point) {
    const list = ((block.path && block.path.points) || []).filter((p) => Math.abs(p.k - point.k) > 1e-6);
    set(block, { points: [...list, point].sort((a, b) => a.k - b.k) });
  }
  const round = (v) => v.map((x) => Math.round(x * 1e4) / 1e4);
  function keep(routine, i, m) {
    const { block, beats } = m;
    const points = m.points
      .filter((p) => !p.free && !p.loose)
      .map((p) => ({ k: Math.round((p.b / beats) * 1e4) / 1e4, at: round(plus(m.filmed(p.b), p.d)), ...(p.s ? { s: round(p.s.map((v) => v * beats)) } : {}) }));
    // Where it starts is where the one before ends.
    if (i && points.length && points[0].k === 0) {
      const { at, s } = points[0];
      if (m.startMoves && Math.hypot(...m.points[0].d) > 1e-6) {
        const old = ((before(routine, i).path || {}).points || []).find((p) => p.k === 1);
        mark(before(routine, i), { ...old, k: 1, at });
      }
      if (!s) points.shift();
    }
    set(block, { points });
  }
  // A dot let go: it goes along with the others again.
  function letGo(routine, i, m, n) {
    const p = m.points[n];
    m.points.splice(n, 1);
    keep(routine, i, m);
    if (p.b < 1e-6 && i) {
      const b = before(routine, i);
      if (b.path) set(b, { points: (b.path.points || []).filter((x) => x.k !== 1) });
    }
  }

  DM.BlockPath = { shape, model, keep, letGo, track, setTrack, can, set, bends, changed: (block) => bends(block.path), clear: (block) => delete block.path };
})();
