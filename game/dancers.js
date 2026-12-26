// Who dances: a character built into the app (characters/library.json) or the
// player's own shape avatar. Kept in 'dancemonkey.dancer.v1' as { id }.
//
//   DM.Dancers.start(renderer, shapes)  begin loading the chosen dancer
//   DM.Dancers.body(needsFace?)   what to draw now: { skel, fit, draw, casters, pick }. The shape
//                                 avatar stands in where a face has to move (needsFace), and if
//                                 a character can't be loaded; nothing shows while it loads
//   DM.Dancers.ready()            a promise: the chosen dancer is there (or has failed)
//   DM.Dancers.id(), choose(id), list()   'shapes' or a character's id; event 'dancer'
(function () {
  const DM = (window.DM = window.DM || {});
  const KEY = 'dancemonkey.dancer.v1';
  const SHAPES = 'shapes';
  let renderer = null;
  let shapes = null;
  let hidden = null; // stands in while a character loads: same skeleton, nothing drawn
  let library = null;
  let chosen = null;
  let current = null; // the loaded character
  let wait = Promise.resolve();
  const loaded = new Map();

  const list = async () => {
    if (!library) {
      library = fetch('characters/library.json')
        .then((r) => (r.ok ? r.json() : { characters: [] }))
        .then((j) => j.characters || [])
        .catch(() => {
          library = null;
          return [];
        });
    }
    return library;
  };

  async function load() {
    const want = chosen;
    if (want === SHAPES) {
      current = null;
      return;
    }
    try {
      const all = await list();
      const entry = all.find((c) => c.id === want) || all[0];
      if (!entry) throw new Error('No dancers found.');
      if (!loaded.has(entry.id)) loaded.set(entry.id, await DM.Character.load(renderer, entry.file, entry.zones));
      if (chosen === want) {
        // In her own colours and clothes (game/wardrobe.js) before she is seen.
        await DM.Wardrobe.dress(loaded.get(entry.id), entry.id);
        if (chosen === want) current = loaded.get(entry.id);
      }
    } catch (err) {
      console.warn('Dancer', err);
      if (chosen === want) current = shapes;
    }
    if (DM.App) DM.App.emit('dancer');
  }

  DM.Dancers = {
    SHAPES,
    list,
    start(r, avatar) {
      renderer = r;
      shapes = avatar;
      hidden = { skel: avatar.skel, fit: (p) => p, draw() {}, casters: () => [], pick: () => null };
      const saved = DM.Storage.read(KEY);
      chosen = (saved && saved.id) || 'native';
      wait = load();
    },
    id: () => chosen,
    isShapes: () => chosen === SHAPES,
    ready: () => wait,
    body: (needsFace) => (needsFace || chosen === SHAPES ? shapes : current || hidden),
    choose(id) {
      if (id === chosen) return wait;
      chosen = id;
      current = null;
      DM.Storage.write(KEY, { id });
      wait = load();
      if (id === SHAPES && DM.App) DM.App.emit('dancer');
      return wait;
    },
  };
})();
