// Stage lighting: the spotlights, the soft fill light and the backdrop colour.
//
// Saved in localStorage 'dancemonkey.lighting.v1':
//   { version, ambient (0..1), ambientColour, backdrop, lights: [light] }
// light: { id, name, pair?, on, colour, brightness (0..2), pos [x,y,z] metres,
//          aim [x,y,z] the point it shines at, beam (degrees from the centre to
//          the edge of the beam), softness (0 hard edge .. 1 very soft),
//          shadows (true / false) }
// Left and right are as the audience sees the stage (the dancer's right is
// the audience's left). The renderer draws up to two lights (Renderer.MAX_LIGHTS).
// A new device starts with the 'neon' look (game/looks.js); saved lighting is kept.
(function () {
  const DM = (window.DM = window.DM || {});
  const KEY = 'dancemonkey.lighting.v1';

  function defaults() {
    return DM.Looks.lighting('neon');
  }

  function load() {
    const base = defaults();
    const saved = DM.Storage.read(KEY);
    if (!saved) return base;
    const out = Object.assign({}, base, saved);
    const byId = new Map((saved.lights || []).filter((l) => l && l.id).map((l) => [l.id, l]));
    out.lights = base.lights.map((d) => (byId.has(d.id) ? Object.assign({}, d, byId.get(d.id)) : d));
    for (const l of saved.lights || []) if (l && l.id && !base.lights.some((d) => d.id === l.id)) out.lights.push(l);
    return out;
  }

  const saver = DM.Storage.debounced(KEY);
  function save(lighting) {
    saver.save(() => lighting);
  }
  function reset() {
    saver.flush();
    DM.Storage.remove(KEY);
    return defaults();
  }

  DM.LightingData = { KEY, defaults, load, save, reset };
})();
