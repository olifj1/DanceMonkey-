// Dances built into the app (content/dances.json): routines anyone can learn
// from the song list. They are read-only; editing one gives the player their
// own copy, kept with their routines (`from` says which dance it came from).
//
//   DM.Dances.list()       a promise of the built-in dances
//   DM.Dances.mine(dance)  the player's copy of it, made the first time
//   DM.Dances.prune(list)  forget copies that are still the same as the original (one is made on opening a dance)
//   DM.Dances.untouched(dance)  a built-in dance, or a version whose moves, music, lights and cameras are still the original's
//   DM.Dances.version(dance)  that copy if there is one, or null: it takes the original's place in the list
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
          // Before 0.38.0 a changed one was listed beside the original, so it needed a name of its own.
          const old = DM.Routines.list().filter((r) => r.from && all.some((d) => d.id === r.from && r.name === `${d.name} (mine)`));
          for (const r of old) r.name = r.name.slice(0, -7);
          // A dance published from this phone (game/publish.js) is the player's version of the one in the app now.
          const out = DM.Routines.list().filter((r) => !r.from && all.some((d) => d.id === `dance.${r.id}`));
          for (const r of out) r.from = `dance.${r.id}`;
          if (bare.length || old.length || out.length) DM.Routines.save();
          return all;
        })
        .catch(() => {
          library = null; // offline the very first time: try again next time
          return [];
        });
    }
    return library;
  }

  const version = (dance) => DM.Routines.list().find((r) => r.from === dance.id) || null;
  function mine(dance) {
    const had = version(dance);
    if (had) return had;
    const r = DM.Routines.create(dance.name, dance.songId);
    r.from = dance.id;
    r.look = dance.look; // the same stage
    delete r.travel; // as the dance has it
    for (const k of ['blocks', ...DM.Cues.TRACKS, 'lighting', 'dancer', 'travel', 'joins', 'cam']) if (dance[k]) r[k] = JSON.parse(JSON.stringify(dance[k]));
    DM.Routines.save();
    return r;
  }

  const KEEP = ['blocks', ...DM.Cues.TRACKS, 'look', 'lighting', 'songId', 'name', 'dancer', 'travel', 'joins', 'cam'];
  const sign = (r, keep = KEEP) => JSON.stringify(keep.map((k) => (Array.isArray(r[k]) && !r[k].length ? null : r[k] || null)));
  async function untouched(dance) {
    if (dance.builtIn) return true;
    const from = dance.from && (await list()).find((d) => d.id === dance.from);
    const show = KEEP.filter((k) => k !== 'dancer');
    return !!from && sign(dance, show) === sign(from, show);
  }
  function prune(all) {
    for (const d of all) {
      const v = version(d);
      if (v && sign(v) === sign(d)) DM.Routines.remove(v.id);
    }
  }

  DM.Dances = { list, mine, version, prune, untouched };
})();
