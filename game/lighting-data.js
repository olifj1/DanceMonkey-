// Stage lighting: the spotlights, the soft fill light and the backdrop colour.
//
// Kept with each dance (game/stage-setup.js). Before 0.25.0 there was one lighting for
// every dance, in localStorage 'dancemonkey.lighting.v1'; it's only read now, and
// offered as a look. A lighting is:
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

  // Fill in anything missing (saved by an older version) from the neon look.
  function complete(saved) {
    const base = DM.Looks.lighting('neon');
    const out = Object.assign({}, base, saved);
    const byId = new Map((saved.lights || []).filter((l) => l && l.id).map((l) => [l.id, l]));
    out.lights = base.lights.map((d) => (byId.has(d.id) ? Object.assign({}, d, byId.get(d.id)) : d));
    for (const l of saved.lights || []) if (l && l.id && !base.lights.some((d) => d.id === l.id)) out.lights.push(l);
    return out;
  }

  // The old lighting for every dance, or null.
  function saved() {
    const had = DM.Storage.read(KEY);
    return had ? complete(had) : null;
  }

  DM.LightingData = { KEY, complete, saved };
})();
