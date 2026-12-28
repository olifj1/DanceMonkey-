// Who dances in a dance. A dance has the player's usual dancer until the dancer is changed inside it; from then on
// it has its own, kept with the dance:
//   dance.dancer   { id?, wear, bald, colours, paints }: a set of clothes like a saved look (game/wardrobe.js).
//                  id: the saved look it follows, while it is worn as it was saved: changing that look changes the
//                  dance too. Missing: the usual dancer.
// The wardrobe holds what is worn now. While a dance with its own dancer is open, the usual one waits in the
// character's look (`usual`), so it's there again even if the app is closed in the middle.
//
//   DM.DanceDancer.show(dance | null)   dress for a dance, or as usual; a promise
//   DM.DanceDancer.of(dance)            the clothes and colours it is danced in
//   DM.DanceDancer.sign(dance)          a string that changes when its dancer would look different
//   DM.DanceDancer.own()                the open dance has its own dancer
//   DM.DanceDancer.asUsual()            the open dance goes back to the usual dancer
//   DM.DanceDancer.makeUsual()          this one is the usual dancer from now on (dances with their own keep theirs)
// Event on DM.App: 'dance-dancer' (another dancer, or own / usual changed).
(function () {
  const DM = window.DM;
  const App = DM && DM.App;
  if (!App || !DM.Wardrobe) return;
  const W = DM.Wardrobe;
  const copy = (x) => JSON.parse(JSON.stringify(x));
  let open = null; // the dance dressed for
  let before = null; // the usual dancer, as it was when this dance opened
  let turn = 0;
  let busy = false; // changing clothes here, not by the player

  const usual = () => W.look().usual || W.dressed();
  function of(dance) {
    const own = dance && dance.dancer;
    if (!own) return usual();
    const saved = own.id && W.outfits().list.find((o) => o.id === own.id);
    return saved ? { ...saved, colours: { skin: own.colours.skin || null, ...saved.colours } } : own;
  }

  async function show(dance) {
    const mine = ++turn;
    await DM.Dancers.ready();
    if (mine !== turn) return;
    open = dance || null;
    if (DM.Dancers.isShapes()) return;
    const l = W.look();
    const next = copy(of(open));
    const own = !!(open && open.dancer);
    before = copy(usual());
    const same = W.same(next, W.dressed());
    // Written down only if there is something to: a phone nobody has dressed anyone on stays without a look.
    const write = !same || own !== !!l.usual;
    if (own) l.usual = before;
    else delete l.usual;
    busy = true;
    const done = same ? null : W.putOn(next, true);
    if (write) W.save();
    busy = false;
    App.emit('dance-dancer');
    await done;
  }

  // The player changed something while a dance is open: it's this dance's own from now on.
  let timer = 0;
  function flush() {
    if (!timer) return;
    clearTimeout(timer);
    timer = 0;
    DM.Routines.save();
  }
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => document.hidden && flush());
  function keepSoon() {
    clearTimeout(timer);
    timer = setTimeout(flush, 300);
  }
  W.onChange = () => {
    if (busy || !open || DM.Dancers.isShapes()) return;
    const now = W.dressed();
    const saved = W.outfits().now;
    const had = !!open.dancer;
    if (!saved && W.same(now, before)) delete open.dancer; // the usual one again
    else if (had || !W.same(now, before)) open.dancer = { ...(saved ? { id: saved.id } : {}), ...copy(now) };
    if (had !== !!open.dancer) {
      busy = true;
      if (open.dancer) W.look().usual = copy(before);
      else delete W.look().usual;
      W.save();
      busy = false;
      App.emit('dance-dancer');
    }
    keepSoon();
  };

  App.on((what) => {
    if (what !== 'mode' && what !== 'project' && what !== 'dancer') return;
    const dance = App.state.mode === 'make' ? DM.Project.active() : null;
    if (App.state.mode !== 'dance' && (dance !== open || what !== 'project')) show(dance);
  });

  DM.DanceDancer = {
    show,
    of,
    sign: (dance) => W.sign(of(dance)),
    own: () => !!(open && open.dancer),
    open: () => open,
    async asUsual() {
      if (!open) return;
      delete open.dancer;
      keepSoon();
      await show(open);
    },
    async makeUsual() {
      if (!open || !open.dancer) return;
      W.look().usual = copy(W.dressed());
      delete open.dancer;
      keepSoon();
      await show(open);
    },
  };
})();
