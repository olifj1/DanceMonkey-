// Changing a path on the dance floor: points on a line that are dragged about, the handles of the chosen one, and a tap on
// the line for another. For a move being made (editors/move-maker.js) and a routine (editors/routine-editor.js).
//   DM.PathTool.edit(source)   (null: put away) source:
//      shape()              its points may be free or loose (an end nobody moved): both go when it's moved
//                           the shape (game/path-shape.js) with its points, or null; changed in place
//      beats, colour        how long it is, and the line's colour
//      filmed(b), line(b)   where the path was, and is, at beat b (standard metres on the stage)
//      holds                a new dot is held where it is at once (else it goes along until it's moved)
//      fixed(i)             a point that stays where it is (it can still be chosen, for its handle)
//      change(done)         something was changed; done: the finger is off
//      chose(i, b)          a point was chosen (-1: none)
//      spots()              other things to drag: [{ id, at: [x, z], colour }];  move(id, [x, z]), pick(id)
//      facing(b)            which way the dancer faces at a point's beat (none or null: no arrow);  turn(b, by, done): turned by the arrow
//   DM.PathTool.chosen()    the point chosen, or -1;  choose(i);  remove() it;  busy(): something is being dragged
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.PathShape) return;
  const S = DM.PathShape;
  const canvas = App.renderer.canvas;
  const FINGER = 26; // pixels
  const ARROW = 0.46; // metres from the point to the arrow's head
  const AMBER = '#fbbf24';
  const STUB = 0.16; // metres: a handle is at least this far from its point, or it couldn't be taken hold of

  let src = null;
  let chosen = -1;
  let held = null; // { id, from: [x, z] of the finger, at: [x, z] of the thing }
  let still = false; // the view keeps still from the first dot touched until the dancer plays
  let press = null; // a finger down on nothing: a tap on the line, or turning the view

  const points = () => (src && src.shape() && src.shape().points) || [];
  const plus = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
  const placeOf = (p) => plus(src.filmed(p.b), p.d);
  // A handle shows which way the path goes through its point and how fast: so much a beat.
  const reach = (i) => {
    const l = points();
    const [a, z] = [l[i - 1], l[i + 1]];
    return Math.min(a ? l[i].b - a.b : Infinity, z ? z.b - l[i].b : Infinity) / 3;
  };
  const wayThere = (b) => {
    const [a, z] = [Math.max(0, b - 0.25), Math.min(src.beats, b + 0.25)];
    return plus(src.filmed(z), src.filmed(a), -1).map((v) => v / (z - a));
  };
  function handles() {
    const l = points();
    const p = l[chosen];
    if (!p || l.length < 2) return [];
    const v = plus(wayThere(p.b), S.lean(l, chosen)).map((x) => x * reach(chosen));
    const long = Math.hypot(v[0], v[1]);
    const way = long > 1e-4 ? [v[0] / long, v[1] / long] : [1, 0];
    const at = placeOf(p);
    const out = [];
    if (chosen < l.length - 1) out.push({ id: 'out', at: plus(at, way, STUB + long), root: at });
    if (chosen > 0) out.push({ id: 'in', at: plus(at, way, -(STUB + long)), root: at });
    return out;
  }
  function arrow() {
    const p = points()[chosen];
    const a = p && src.facing ? src.facing(p.b) : null;
    if (a === null) return [];
    const at = placeOf(p);
    return [{ id: 'arrow', kind: 'arrow', root: at, angle: a, at: plus(at, [Math.sin(a), Math.cos(a)], ARROW), r: 0.05, colour: AMBER }];
  }
  function things() {
    if (!src) return [];
    return [
      ...arrow(),
      ...handles().map((h) => ({ ...h, r: 0.028, kind: 'handle' })),
      ...points().map((p, i) => ({ id: i, at: placeOf(p), r: i === chosen ? 0.058 : 0.042, kind: 'point', on: i === chosen, fixed: src.fixed && src.fixed(i) })),
      ...((src.spots && src.spots()) || []).map((s) => ({ r: 0.055, kind: 'spot', ...s })),
    ];
  }

  // ---- The floor and the screen --------------------------------------------------------
  const sides = () => {
    const k = App.body().stride || 1;
    return [App.state.mirror ? -k : k, k];
  };
  function floorAt(e) {
    const r = canvas.getBoundingClientRect();
    const { origin: o, dir } = App.camera.ray(e.clientX - r.left, e.clientY - r.top, r.width, r.height);
    if (dir[1] > -0.02) return null; // above where the floor ends
    const t = -o[1] / dir[1];
    const [sx, sz] = sides();
    return [(o[0] + dir[0] * t) / sx, (o[2] + dir[2] * t) / sz];
  }
  function onScreen([x, z]) {
    const r = canvas.getBoundingClientRect();
    const m = App.camera.matrices(r.width / r.height).viewProj;
    const [sx, sz] = sides();
    const p = [x * sx, 0, z * sz, 1];
    const c = [0, 1, 3].map((i) => p.reduce((s, v, j) => s + m[j * 4 + i] * v, 0));
    return c[2] <= 0.05 ? null : [r.left + ((c[0] / c[2] + 1) / 2) * r.width, r.top + ((1 - c[1] / c[2]) / 2) * r.height];
  }
  function under(e) {
    let best = null;
    for (const t of things()) {
      const p = onScreen(t.at);
      if (!p) continue;
      // The chosen point's handles before other points, if both are near.
      // Dots in a pile (danced on the spot): the end comes off first.
      const last = t.kind === 'point' && t.id === points().length - 1;
      const d = Math.hypot(p[0] - e.clientX, p[1] - e.clientY) - (t.on ? 6 : t.kind === 'handle' ? 4 : last ? 3 : 0) + (t.fixed ? 5 : 0);
      if (d < FINGER && (!best || d < best.d)) best = { ...t, d };
    }
    return best;
  }

  // ---- Fingers ---------------------------------------------------------------------------
  document.addEventListener('pointerdown', (e) => {
    if (!src || e.target !== canvas) return;
    if (held) {
      e.stopImmediatePropagation();
      return;
    }
    const t = under(e);
    // Only what belongs to the dot that was chosen can be dragged: turning the view never moves one by accident.
    if (!t || (t.kind === 'point' && !t.on)) {
      press = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, dot: t ? t.id : -1 };
      return;
    }
    e.stopImmediatePropagation(); // not the camera's
    e.preventDefault();
    held = { ...t, pointer: e.pointerId, finger: floorAt(e), moved: false };
    App.camera.goal = null;
    if (t.kind === 'spot' && src.pick) src.pick(t.id);
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) press = null;
    if (!held || e.pointerId !== held.pointer) return;
    e.stopImmediatePropagation();
    const now = floorAt(e);
    if (!now || !held.finger) return;
    const to = plus(held.at, plus(now, held.finger, -1));
    if (!held.moved && Math.hypot(...plus(to, held.at, -1)) < 0.012) return;
    held.moved = true;
    if (held.kind === 'arrow') {
      const angle = Math.atan2(now[0] - held.root[0], now[1] - held.root[1]);
      if (held.last === undefined) held.last = Math.atan2(held.finger[0] - held.root[0], held.finger[1] - held.root[1]);
      let by = angle - held.last;
      by -= Math.round(by / (2 * Math.PI)) * 2 * Math.PI;
      held.last = angle;
      src.turn(points()[chosen].b, by, false);
      return;
    }
    if (Math.hypot(to[0], to[1]) > 4) return; // the wall
    if (held.kind === 'spot') src.move(held.id, to);
    else if (held.kind === 'point') {
      const p = points()[held.id];
      if (held.fixed) return;
      p.d = plus(to, src.filmed(p.b), -1);
      delete p.free;
      delete p.loose;
      S.follow(points());
      src.change(false);
    } else {
      const p = points()[chosen];
      const v = plus(to, held.root, -1).map((x) => (held.id === 'in' ? -x : x));
      const long = Math.hypot(v[0], v[1]);
      if (long < 1e-3) return;
      const pull = Math.max(0, long - STUB) / long / reach(chosen);
      p.s = plus(v.map((x) => x * pull), wayThere(p.b), -1);
      delete p.free;
      delete p.loose;
      S.follow(points());
      src.change(false);
    }
  }, true);
  const end = (e) => {
    if (held && e.pointerId === held.pointer) {
      e.stopImmediatePropagation();
      const { moved, kind } = held;
      held = null;
      if (kind === 'arrow') {
        if (moved && src) src.turn(points()[chosen].b, 0, true);
        return;
      }
      if (moved && src) src.change(true);
      else if (kind === 'handle' && e.type === 'pointerup') tapped(e); // it lies along the line: a tap there is for the line
      return;
    }
    if (press && e.pointerId === press.id) {
      if (e.type === 'pointerup' && performance.now() - press.t < 350) press.dot >= 0 ? choose(press.dot) : tapped(e);
      press = null;
    }
  };
  document.addEventListener('pointerup', end, true);
  document.addEventListener('pointercancel', end, true);

  // On the line: another point there, or the nearest one chosen if none was. Beside everything: none chosen.
  function tapped(e) {
    let best = [18, 0];
    const n = Math.round(src.beats * 8);
    if (src.shape()) for (let i = 1; i < n; i++) {
      const b = (i / n) * src.beats;
      const p = onScreen(src.path ? src.path(b) : src.line(b));
      const d = p ? Math.hypot(p[0] - e.clientX, p[1] - e.clientY) : Infinity;
      if (d < best[0]) best = [d, b];
    }
    const l = points();
    const b = Math.round(best[1] * 8) / 8;
    if (best[1] && chosen < 0) {
      choose(l.reduce((a, p, i) => (Math.abs(p.b - b) < Math.abs(l[a].b - b) ? i : a), 0));
      return;
    }
    if (!best[1] || l.some((p) => Math.abs(p.b - b) < 0.2)) {
      if (chosen >= 0) choose(-1);
      return;
    }
    const i = l.findIndex((p) => p.b > b);
    l.splice(i, 0, { b, d: S.curve(S.held(l), b), ...(src.holds ? {} : { free: true }) });
    choose(i);
    src.change(true);
  }
  function choose(i) {
    chosen = i;
    if (i >= 0) still = true;
    if (src && src.chose) src.chose(i, i >= 0 ? points()[i].b : null);
  }

  // ---- On the floor ----------------------------------------------------------------------
  let discs = null; // one of each, scaled where they're wanted
  function draw(renderer) {
    if (!src) return;
    if (App.state.playing) still = false;
    App.state.holdView = !!held || still;
    if (!discs) {
      const round = { positions: [0, 0, 0], normals: [0, 1, 0], indices: [] };
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        round.positions.push(Math.cos(a), 0, Math.sin(a));
        round.normals.push(0, 1, 0);
        round.indices.push(0, 1 + i, 1 + ((i + 1) % 28));
      }
      const bar = { positions: [0, 0, -0.5, 0, 0, 0.5, 1, 0, 0.5, 1, 0, -0.5], normals: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], indices: [0, 1, 2, 0, 2, 3] };
      const head = { positions: [1.2, 0, 0, -0.6, 0, 1, -0.6, 0, -1], normals: [0, 1, 0, 0, 1, 0, 0, 1, 0], indices: [0, 1, 2] };
      discs = { head: renderer.upload(head), round: renderer.upload(round), bar: renderer.upload(bar) };
    }
    const [sx, sz] = sides();
    const flat = { unlit: true, receive: false, doubleSided: true };
    const disc = ([x, z], r, y, colour, alpha = 1) => renderer.draw(discs.round, new Float32Array([r, 0, 0, 0, 0, 1, 0, 0, 0, 0, r, 0, x * sx, y, z * sz, 1]), DM.Renderer.hex(colour), { ...flat, alpha });
    for (const t of things()) {
      const colour = t.colour || src.colour;
      if (t.kind === 'arrow' || t.kind === 'handle') {
        const [a, b] = [[t.root[0] * sx, t.root[1] * sz], [t.at[0] * sx, t.at[1] * sz]];
        const d = plus(b, a, -1);
        const w = (t.kind === 'arrow' ? 0.022 : 0.009) / (Math.hypot(d[0], d[1]) || 1);
        renderer.draw(discs.bar, new Float32Array([d[0], 0, d[1], 0, 0, 1, 0, 0, -d[1] * w, 0, d[0] * w, 0, a[0], 0.0115, a[1], 1]), t.kind === 'arrow' ? DM.Renderer.hex(AMBER) : [1, 1, 1], { ...flat, alpha: 0.8 });
        if (t.kind === 'arrow') {
          // Its head: a triangle with its point past where it's held.
          const u = plus(b, a, -1).map((v) => (v / (Math.hypot(d[0], d[1]) || 1)) * 0.075);
          renderer.draw(discs.head, new Float32Array([u[0], 0, u[1], 0, 0, 1, 0, 0, -u[1], 0, u[0], 0, b[0], 0.0125, b[1], 1]), DM.Renderer.hex(AMBER), flat);
        } else disc(t.at, t.r, 0.0125, '#ffffff');
      } else {
        disc(t.at, t.r, 0.0125, '#ffffff');
        disc(t.at, t.r * (t.on ? 0.62 : 0.7), 0.0135, t.on ? '#111827' : colour);
      }
    }
  }
  App.addLayer({ draw });

  DM.PathTool = {
    edit(source) {
      if (source !== src) {
        chosen = -1;
        held = null;
        still = false;
        App.state.holdView = false;
      }
      src = source;
    },
    chosen: () => chosen,
    choose,
    busy: () => !!held,
    remove() {
      const l = points();
      if (chosen <= 0 || chosen >= l.length - 1) return;
      l.splice(chosen, 1);
      S.follow(l);
      choose(-1);
      src.change(true);
    },
    onScreen, // for the smoke test
    things,
  };
})();
