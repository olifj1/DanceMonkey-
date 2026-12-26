// How the stage is set for a dance: its lighting and the colour of the floor ring.
// It belongs to the dance, so the player and the studio always show the same thing.
//
//   dance.look       a ready-made look (game/looks.js), or 'saved': the one lighting this device
//                    had for every dance before 0.25.0. Missing: neon
//   dance.lighting   the player's own changes to it: a full lighting object. Missing: the look as it is
//
//   DM.StageSetup.of(dance)          { look, lighting, ring, changed } (lighting is a copy)
//   DM.StageSetup.choose(dance, id)  use a look (drops the player's own changes)
//   DM.StageSetup.keep(dance, lighting)  remember changed lighting (saved a moment later)
//   DM.StageSetup.choices()          [[id, name]] looks to offer
(function () {
  const DM = (window.DM = window.DM || {});
  const FIRST = 'neon';
  const copy = (x) => JSON.parse(JSON.stringify(x));

  function of(dance) {
    let look = (dance && dance.look) || FIRST;
    const saved = look === 'saved' ? DM.LightingData.saved() : null;
    if (!saved && !DM.Looks.get(look)) look = FIRST;
    const changed = !!(dance && dance.lighting);
    return {
      look,
      changed,
      lighting: changed ? DM.LightingData.complete(copy(dance.lighting)) : saved || DM.Looks.lighting(look),
      ring: (DM.Looks.get(look) || DM.Looks.get(FIRST)).ring,
    };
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
    choices: () => [...DM.Looks.list().map((l) => [l.id, l.name]), ...(DM.LightingData.saved() ? [['saved', 'My old lighting']] : [])],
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
