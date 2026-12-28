// How the stage is set for a dance: its lighting and the colour of the floor ring.
// It belongs to the dance, so the player and the studio always show the same thing.
//
//   dance.look       the saved light it follows (game/lights.js). Missing: neon
//   dance.lighting   this dance's own changes to it: a full lighting object. Missing: the light as it is
//
//   DM.StageSetup.of(dance)          { look, lighting, ring, changed } (lighting is a copy)
//                                    of(null): no dance open (the dancer's own place, the Library)
//   DM.StageSetup.choose(dance, id)  follow a light (drops the dance's own changes)
//   DM.StageSetup.keep(dance, lighting)  remember changed lighting (saved a moment later)
(function () {
  const DM = (window.DM = window.DM || {});
  const copy = (x) => JSON.parse(JSON.stringify(x));

  function of(dance) {
    const L = DM.Lights;
    let look = dance ? dance.look : L.dressing() || L.base();
    if (!look || !L.get(look)) look = L.FIRST;
    const changed = !!(dance && dance.lighting);
    const lighting = L.lighting(look);
    if (changed) {
      const ring = dance.lighting.ring || lighting.ring;
      Object.assign(lighting, DM.LightingData.complete(copy(dance.lighting)), { ring });
    }
    return { look, changed, lighting, ring: lighting.ring };
  }

  let timer = 0;
  function flush() {
    if (!timer) return;
    clearTimeout(timer);
    timer = 0;
    DM.Routines.save();
  }
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => document.hidden && flush());

  DM.StageSetup = {
    of,
    choose(dance, id) {
      dance.look = id;
      delete dance.lighting;
      DM.Routines.save();
    },
    keep(dance, lighting) {
      dance.lighting = copy(lighting);
      clearTimeout(timer);
      timer = setTimeout(flush, 300);
    },
  };
})();
