// Dances built into the app (content/dances.json): routines anyone can learn
// from the song list. They are read-only; editing one gives the player their
// own copy, kept with their routines (`from` says which dance it came from).
//
//   DM.Dances.list()       a promise of the built-in dances
//   DM.Dances.mine(dance)  the player's copy of it, made the first time
(function () {
  const DM = (window.DM = window.DM || {});
  let library = null;

  async function list() {
    if (!library) {
      library = fetch('content/dances.json')
        .then((r) => (r.ok ? r.json() : { dances: [] }))
        .then((j) => (j.dances || []).filter((d) => d && d.id && Array.isArray(d.blocks)).map((d) => DM.Routines.tidy(Object.assign({ builtIn: true }, d))))
        .then((all) => {
          // Copies made before 0.25.0 didn't take the dance's look with them.
          const bare = DM.Routines.list().filter((r) => r.from && !r.look && !r.lighting);
          for (const r of bare) r.look = (all.find((d) => d.id === r.from) || {}).look;
          if (bare.length) DM.Routines.save();
          return all;
        })
        .catch(() => {
          library = null; // offline the very first time: try again next time
          return [];
        });
    }
    return library;
  }

  function mine(dance) {
    const had = DM.Routines.list().find((r) => r.from === dance.id);
    if (had) return had;
    const r = DM.Routines.create(`${dance.name} (mine)`, dance.songId);
    r.from = dance.id;
    r.look = dance.look; // the same stage
    r.blocks = JSON.parse(JSON.stringify(dance.blocks));
    DM.Routines.save();
    return r;
  }

  DM.Dances = { list, mine };
})();
