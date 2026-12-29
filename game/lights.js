// Saved lights: ways to light the stage, under a name. The ready-made ones (game/looks.js) come first; the
// player's own are kept here. A dance names one (`look`) and follows it: change a saved light and every dance
// using it changes, except those with changes of their own (`dance.lighting`; game/stage-setup.js).
//
// Presets are the ready-made ones and the published ones (DM.Shared, content/shared.js). Changing one keeps the player's
// own version under the same id, which stands in for it, in its place in the list (`app`: there is one to go back to).
//
//   DM.Lights.list()             [{ id, name, builtIn, app? }], the ready-made ones first
//   DM.Lights.get(id)            one of them, or null
//   DM.Lights.lighting(id)       a copy of its lighting (game/lighting-data.js, plus `ring`: the floor ring's colour)
//   DM.Lights.add(name, lighting), rename(id, name), remove(id)
//   DM.Lights.change(id, lighting)   its new lighting (saved a moment later: a slider changes fast)
//   DM.Lights.edit(id)          about to be changed: a preset gets the player's own version now
//   DM.Lights.settle(id)        done: that version goes again if nothing was changed
//   DM.Lights.uses(id)           the player's dances that follow it or have it on their timeline
//   DM.Lights.base(), setBase(id)          what a new dance starts with
//   DM.Lights.dressing(), setDressing(id)  what the dancer stands in while being customised (null: the base)
// Event on DM.App: 'lights' (one was added, renamed or deleted, or its place changed).
//
// Saved in localStorage (dancemonkey.lights.v1): { version: 1, lights: [{ id, name, lighting }], base?, dressing?, old? }
// old: the one lighting from before 0.25.0 has been taken in (as 'saved').
(function () {
  const DM = (window.DM = window.DM || {});
  const KEY = 'dancemonkey.lights.v1';
  const FIRST = 'neon';
  const copy = (x) => JSON.parse(JSON.stringify(x));
  let data = null;
  const fresh = new Set(); // versions of presets just made by edit()
  const later = DM.Storage.debounced(KEY, 300);

  function load() {
    if (!data) {
      data = DM.Storage.read(KEY) || { version: 1, lights: [] };
      if (!Array.isArray(data.lights)) data.lights = [];
    }
    if (!data.old) {
      const old = DM.LightingData.saved();
      if (old) {
        data.lights.push({ id: 'saved', name: 'My old lighting', lighting: old });
        data.old = true;
      }
    }
    return data;
  }
  const save = () => {
    later.save(() => data);
    later.flush();
  };
  const emit = () => DM.App && DM.App.emit('lights');
  const own = (id) => load().lights.find((l) => l.id === id) || null;
  const shared = (id) => ((DM.Shared && DM.Shared.lights) || []).find((l) => l.id === id) || null;

  // As it comes: published (which may be a newer version of a ready-made one), or ready-made.
  const preset = (id) => shared(id) || DM.Looks.get(id);
  const asItComes = (id) => {
    const l = shared(id);
    const look = DM.Looks.get(id) || DM.Looks.get(FIRST);
    if (!l) return Object.assign(DM.Looks.lighting(look.id), { ring: look.ring });
    return Object.assign(DM.LightingData.complete(copy(l.lighting)), { ring: l.lighting.ring || look.ring });
  };

  const Lights = {
    KEY,
    FIRST,
    list() {
      const all = [...DM.Looks.list(), ...((DM.Shared && DM.Shared.lights) || []).filter((l) => !DM.Looks.get(l.id))];
      const mine = load().lights;
      return [
        ...all.map(({ id }) => ({ id, name: (own(id) || preset(id)).name, builtIn: !own(id), app: !!own(id) })),
        ...mine.filter((l) => !preset(l.id)).map((l) => ({ id: l.id, name: l.name, builtIn: false, app: false })),
      ];
    },
    get(id) {
      return Lights.list().find((l) => l.id === id) || null;
    },
    lighting(id) {
      const mine = own(id);
      if (!mine) return asItComes(id);
      return Object.assign(DM.LightingData.complete(copy(mine.lighting)), { ring: mine.lighting.ring || DM.Looks.get(FIRST).ring });
    },
    add(name, lighting) {
      const l = { id: `light-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, name, lighting: copy(lighting) };
      load().lights.push(l);
      save();
      emit();
      return Lights.get(l.id);
    },
    rename(id, name) {
      const l = own(id);
      if (!l) return;
      l.name = name;
      save();
      emit();
    },
    edit(id) {
      if (own(id) || !preset(id)) return;
      load().lights.push({ id, name: preset(id).name, lighting: asItComes(id) });
      fresh.add(id);
      save();
      emit();
    },
    settle(id) {
      const l = own(id);
      if (!fresh.delete(id) || !l || l.name !== preset(id).name || JSON.stringify(l.lighting) !== JSON.stringify(asItComes(id))) return;
      Lights.remove(id);
    },
    change(id, lighting) {
      Lights.edit(id);
      const l = own(id);
      if (!l) return;
      l.lighting = copy(lighting);
      later.save(() => data);
    },
    // Dances that follow it keep how they look now.
    remove(id) {
      if (!own(id)) return;
      if (preset(id)) { // as it comes again
        data.lights = data.lights.filter((l) => l.id !== id);
        save();
        emit();
        return;
      }
      const lighting = Lights.lighting(id);
      const { name } = Lights.get(id);
      for (const r of DM.Routines.list()) {
        for (const b of r.lights || []) if (b.id === id) Object.assign(b, { id: null, name, lighting: copy(lighting) });
        if (r.look !== id) continue;
        r.look = FIRST;
        if (!r.lighting) r.lighting = copy(lighting);
      }
      DM.Routines.save();
      const d = load();
      d.lights = d.lights.filter((l) => l.id !== id);
      if (d.base === id) delete d.base;
      if (d.dressing === id) delete d.dressing;
      save();
      emit();
    },
    uses: (id) => DM.Routines.list().filter((r) => ((r.look || FIRST) === id && !r.lighting) || (r.lights || []).some((b) => b.id === id)),
    base: () => (Lights.get(load().base) ? data.base : FIRST),
    setBase(id) {
      load().base = id;
      save();
      emit();
    },
    dressing: () => (Lights.get(load().dressing) ? data.dressing : null),
    setDressing(id) {
      load().dressing = id;
      save();
      emit();
    },
  };
  DM.Lights = Lights;
})();
