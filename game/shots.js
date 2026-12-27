// Saved cameras ("shots"): ways to look at the dancer, under a name. The ready-made ones come first; the
// player's own are framed by hand and kept here. A dance has them on its timeline (`cams`; game/cues.js),
// and Dance cam plays them (game/cam.js); in the gaps it looks from the front.
//   shot: { id, name, builtIn, how, view }
//     view  { yaw, pitch, dist, fov, target [x, y, z] }: target is measured from the dancer's place on the floor
//     how   'follow' keeps with the dancer; 'still' stays on one place on the stage; 'in' moves in slowly over its
//           block; 'circle' goes round the dancer, once in 8 bars
//
//   DM.Shots.list(), get(id), add(name, how, view), rename(id, name), change(id, { how, view }), remove(id), uses(id)
//   DM.Shots.look(shot, { at: [x, z], beats, part })   the view now: at: where the dancer is; beats: since it began; part: 0 to 1 of its block
//   DM.Shots.viewAt(routine, beat, at, front)          what Dance cam sees (front: the view for the gaps), or null with no cameras
//   DM.Shots.into(view, top, bottom)                   the same picture inside a part of the screen (0 to 1 from the top)
// Event on DM.App: 'shots'. Saved in localStorage (dancemonkey.cameras.v1): { version: 1, shots: [{ id, name, how, view }] }
(function () {
  const DM = (window.DM = window.DM || {});
  const KEY = 'dancemonkey.cameras.v1';
  const MOST = 4; // metres: further back, a low camera would be under the curve of the wall
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const v = (y, yaw, pitch, dist, fov = 0.6) => ({ yaw, pitch, dist, fov, target: [0, y, 0] });
  const READY = [
    { id: 'front', name: 'Front', how: 'follow', view: v(0.74, 0, 0.1, 3.1, 0.75) },
    { id: 'close', name: 'Close up', how: 'follow', view: v(1.2, 0.15, 0.03, 1.75) },
    { id: 'feet', name: 'Feet', how: 'follow', view: v(0.32, 0.35, 0.12, 2) },
    { id: 'side', name: 'Side', how: 'follow', view: v(0.78, 1.3, 0.06, 3, 0.7) },
    { id: 'low', name: 'From below', how: 'follow', view: v(0.88, -0.4, -0.16, 2.5, 0.8) },
    { id: 'high', name: 'From above', how: 'follow', view: v(0.6, 0.3, 0.7, 3.3, 0.7) },
    { id: 'in', name: 'Slowly in', how: 'in', view: v(0.95, 0, 0.08, 3.2, 0.7) },
    { id: 'round', name: 'All round', how: 'circle', view: v(0.76, 0, 0.12, 3.1, 0.7) },
  ].map((s) => Object.assign(s, { builtIn: true }));

  let data = null;
  function load() {
    if (!data) data = DM.Storage.read(KEY) || { version: 1, shots: [] };
    if (!Array.isArray(data.shots)) data.shots = [];
    return data;
  }
  function save() {
    DM.Storage.write(KEY, data);
    if (DM.App) DM.App.emit('shots');
  }
  const own = (id) => load().shots.find((s) => s.id === id) || null;

  function look(shot, { at = [0, 0], beats = 0, part = 0 } = {}) {
    const w = shot.view;
    const from = shot.how === 'still' ? [0, 0] : at;
    const out = { yaw: w.yaw, pitch: w.pitch, dist: w.dist, fov: w.fov, target: [w.target[0] + from[0], w.target[1], w.target[2] + from[1]] };
    if (shot.how === 'in') out.dist *= 1 - 0.45 * Math.max(0, Math.min(1, part));
    if (shot.how === 'circle') out.yaw += (beats * Math.PI * 2) / 32;
    return out;
  }
  const lerp = (a, b, t) => a + (b - a) * t;
  function mix(a, b, t) {
    if (t >= 1) return b;
    const turn = b.yaw - a.yaw; // the short way round
    return {
      yaw: a.yaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * t,
      pitch: lerp(a.pitch, b.pitch, t), dist: lerp(a.dist, b.dist, t), fov: lerp(a.fov, b.fov, t),
      target: a.target.map((x, i) => lerp(x, b.target[i], t)),
    };
  }

  function into(view, top, bottom) {
    const size = bottom - top;
    if (size > 0.99) return view;
    // As far back as there is room, then a wider view.
    const dist = Math.min(Math.max(MOST, view.dist), view.dist / size);
    const half = (Math.tan(view.fov / 2) * view.dist) / size / dist;
    const down = (1 - (top + bottom)) * dist * half;
    const s = Math.sin(view.pitch);
    const up = [-s * Math.sin(view.yaw), Math.cos(view.pitch), -s * Math.cos(view.yaw)];
    return Object.assign({}, view, { dist, fov: 2 * Math.atan(half), target: view.target.map((x, i) => x - up[i] * down) });
  }

  function viewAt(routine, beat, at, front, fit = (x) => x) {
    const list = routine.cams;
    if (!list || !list.length) return null;
    const c = DM.Cues.at(list, beat);
    const see = (block) => {
      const shot = block && (block.shot || Shots.get(block.id));
      if (!shot) return front;
      const beats = beat - block.beat;
      return fit(look(shot, { at, beats, part: beats / block.beats }));
    };
    return c.t >= 1 ? see(c.block) : mix(see(c.prev), see(c.block), c.t);
  }

  const Shots = {
    KEY, HOW: [['follow', 'Follows'], ['still', 'Stays put'], ['in', 'Moves in'], ['circle', 'Circles']],
    list: () => [...READY, ...load().shots.map((s) => Object.assign({ builtIn: false }, s))],
    get: (id) => READY.find((s) => s.id === id) || own(id),
    add(name, how, view) {
      const s = { id: `shot-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, name, how, view: copy(view) };
      load().shots.push(s);
      save();
      return s;
    },
    rename(id, name) {
      const s = own(id);
      if (s) s.name = name;
      save();
    },
    change(id, patch) {
      const s = own(id);
      if (s) Object.assign(s, copy(patch));
      save();
    },
    // Dances that have it keep it.
    remove(id) {
      const s = own(id);
      if (!s) return;
      for (const r of DM.Routines.list()) for (const b of r.cams || []) if (b.id === id) Object.assign(b, { id: null, name: s.name, shot: copy({ how: s.how, view: s.view }) });
      DM.Routines.save();
      data.shots = data.shots.filter((x) => x !== s);
      save();
    },
    uses: (id) => DM.Routines.list().filter((r) => (r.cams || []).some((b) => b.id === id)),
    look, mix, into, viewAt,
  };
  DM.Shots = Shots;
})();
