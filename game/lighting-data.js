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
(function () {
  const DM = (window.DM = window.DM || {});
  const KEY = 'dancemonkey.lighting.v1';

  function defaults() {
    return {
      version: 1,
      ambient: 0.55,
      ambientColour: '#b4add6',
      backdrop: '#d6cfe6',
      lights: [
        { id: 'spot.L', name: 'Spotlight (left)', pair: 'spot.R', on: true, colour: '#fff0dc', brightness: 0.8, pos: [-1.5, 3.2, 2.0], aim: [0, 0.75, 0], beam: 24, softness: 0.45, shadows: true },
        { id: 'spot.R', name: 'Spotlight (right)', pair: 'spot.L', on: true, colour: '#dfe8ff', brightness: 0.8, pos: [1.5, 3.2, 2.0], aim: [0, 0.75, 0], beam: 24, softness: 0.45, shadows: true },
      ],
    };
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
