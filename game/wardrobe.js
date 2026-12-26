// How a character looks: the colours chosen for her, and the pieces she wears. The same in
// every dance. Pieces are .glb models added from the phone (kept in IndexedDB, store 'pieces');
// game/piece-fit.js makes them move with her.
//
//   piece   { id, name, slot, blob, size, created, triangles, colour, tuck, fit: { size, x, y, z, loose } }
//   look    { colours: { hair, ties, skin, top, legs }, wear: [piece ids] }  one per character,
//           in 'dancemonkey.look.v1' as { version, looks: { [characterId]: look } }
//
//   DM.Wardrobe.SLOTS                  [{ id, name, icon, zones }]
//   DM.Wardrobe.dress(character, id)   a promise: colour and dress her as saved
//   DM.Wardrobe.look()                 the chosen character's look
//   DM.Wardrobe.setColour(zone, hex)   null: as she came
//   DM.Wardrobe.list(slot?), get(id), importFile(file, slot), update(id, patch), remove(id)
//   DM.Wardrobe.wear(id, on), wears(id)   one piece per slot (any number of extras)
//   DM.Wardrobe.refit(id, fit)         move or size a worn piece; shows at once, saved a moment later
// Event on DM.App: 'wardrobe' (a piece was added, changed, put on or taken off).
(function () {
  const DM = (window.DM = window.DM || {});
  const { tx, req } = DM.DB;
  const KEY = 'dancemonkey.look.v1';
  const MAX_TRIANGLES = 200000;
  const PICTURE = 1024; // a piece's picture is shrunk to this
  const SLOTS = [
    { id: 'hair', name: 'Hair', icon: 'sparkles', zones: [['hair', 'Hair colour'], ['ties', 'Hair ties']] },
    { id: 'skin', name: 'Skin', icon: 'smile', zones: [['skin', 'Skin']], pieces: false },
    { id: 'top', name: 'Top', icon: 'shirt', zones: [['top', 'Top']] },
    { id: 'legs', name: 'Legs', icon: 'person', zones: [['legs', 'Leggings']] },
    { id: 'shoes', name: 'Shoes', icon: 'footprints', zones: [] },
    { id: 'extras', name: 'Extras', icon: 'star', zones: [], many: true },
  ];

  let who = null; // the character being dressed
  let whoId = null;
  const items = new Map(); // id → piece (loaded once)
  const built = new Map(); // id → its mesh and pictures, ready to fit
  let loading = null;

  const emit = () => DM.App && DM.App.emit('wardrobe');
  const warn = (err) => console.warn('Wardrobe', err);

  function saved() {
    const s = DM.Storage.read(KEY);
    return s && s.looks ? s : { version: 1, looks: {} };
  }
  let store = null;
  function look() {
    if (!store) store = saved();
    const id = whoId || 'native';
    if (!store.looks[id]) store.looks[id] = { colours: {}, wear: [] };
    return store.looks[id];
  }
  const save = () => DM.Storage.write(KEY, store);

  function load() {
    if (!loading) {
      loading = tx(['pieces'], 'readonly', (t) => req(t.objectStore('pieces').getAll()))
        .then((rows) => rows.forEach((r) => items.set(r.id, r)))
        .catch((err) => {
          loading = null;
          warn(err);
        });
    }
    return loading;
  }
  const put = (item) => tx(['pieces'], 'readwrite', (t) => void t.objectStore('pieces').put(item));

  // ---- From a file to something that can be worn -----------------------------------------
  function readModel(buffer) {
    const model = DM.GLB.parse(buffer);
    if (!model.meshes.length) throw new Error('There’s no shape in this file.');
    const mesh = DM.PieceFit.join(model.meshes);
    const triangles = mesh.indices.length / 3;
    if (triangles > MAX_TRIANGLES) throw new Error(`This model is too detailed for a phone (${Math.round(triangles / 1000)}k triangles). Aim for under 15k.`);
    return { model, mesh, triangles };
  }

  async function smaller(image) {
    const w = image.naturalWidth || image.width;
    const h = image.naturalHeight || image.height;
    const k = Math.min(1, PICTURE / Math.max(w, h));
    const pow2 = (n) => 2 ** Math.round(Math.log2(Math.max(1, n * k)));
    const c = document.createElement('canvas');
    c.width = pow2(w);
    c.height = pow2(h);
    c.getContext('2d').drawImage(image, 0, 0, c.width, c.height);
    return c;
  }

  async function build(item) {
    if (built.has(item.id)) return built.get(item.id);
    const { model, mesh } = readModel(await item.blob.arrayBuffer());
    const textures = await Promise.all(model.images.map(async (im) => who.renderer.texture(await smaller(await DM.GLB.picture(im)))));
    const b = { mesh, textures, parts: null, start: null };
    built.set(item.id, b);
    return b;
  }

  // A colour in a file is light energy; ours are screen colours.
  const screen = (c) => c.map((v) => Math.max(0, Math.min(1, v)) ** (1 / 2.2));
  function tint(item, b) {
    const by = item.colour ? DM.Renderer.hex(item.colour) : [1, 1, 1];
    const room = who.meshes[0].colour; // she is drawn a little darker, to leave room for stage light
    b.parts.forEach((p) => (p.colour = screen(p.own).map((v, k) => v * by[k] * room[k])));
  }

  // Work out where the piece sits and which bones it follows; quick: only where it sits.
  function fit(item, b, quick) {
    const F = DM.PieceFit;
    const r = who.renderer;
    if (!b.start) b.start = F.place(who.shape, b.mesh, item.slot);
    const s = F.shape(b.mesh, b.start, item.fit);
    b.positions = s.positions;
    if (!quick || !b.parts) {
      const w = F.weights(who.shape, b.mesh, s.positions, item.slot);
      if (b.parts) b.parts.forEach((p) => r.release(p.gpu));
      b.parts = [];
      for (const g of b.mesh.groups) {
        for (const part of F.split(g.from, g.to, b.mesh.indices)) {
          const of = (data, k) => F.pick(data, part.points, k);
          b.parts.push({
            points: part.points,
            own: g.colour,
            texture: g.image === null ? null : b.textures[g.image],
            gpu: r.upload({ positions: of(s.positions, 3), normals: of(s.normals, 3), uvs: of(b.mesh.uvs, 2), joints: of(w.joints, 4), weights: of(w.weights, 4), indices: part.indices }),
          });
        }
      }
    } else b.parts.forEach((p) => r.reshape(p.gpu, F.pick(s.positions, p.points, 3), F.pick(s.normals, p.points, 3)));
    tint(item, b);
    b.close = item.slot === 'top' || item.slot === 'legs' || item.slot === 'shoes';
    b.drop = item.slot === 'shoes' ? Math.max(0, -F.boxOf(s.positions).lo[1]) * who.scale : 0;
  }

  // ---- Dressing her -----------------------------------------------------------------------
  let turn = 0;
  async function apply() {
    if (!who) return;
    const mine = ++turn;
    const her = who;
    const l = look();
    her.colours(l.colours);
    if (l.wear.length) await load();
    const worn = [];
    let tuck = false;
    for (const id of l.wear) {
      const item = items.get(id);
      if (!item) continue;
      try {
        const b = await build(item);
        if (mine !== turn || her !== who) return;
        if (!b.parts) fit(item, b);
        worn.push(b);
        if (item.slot === 'hair' && item.tuck !== false) tuck = true;
      } catch (err) {
        warn(err);
      }
    }
    if (mine === turn && her === who) her.wear(worn, tuck);
  }

  const W = {
    SLOTS,
    look,
    dress(character, id) {
      if (character !== who) {
        for (const b of built.values()) (b.parts || []).forEach((p) => who.renderer.release(p.gpu));
        built.clear();
      }
      who = character;
      whoId = id;
      return apply();
    },
    usual: (zone) => (who && who.paint ? who.paint.usual(zone) : '#ffffff'),
    canPaint: () => !!(who && who.paint),
    setColour(zone, hex) {
      const l = look();
      if (hex) l.colours[zone] = hex;
      else delete l.colours[zone];
      save();
      if (who) who.colours(l.colours);
    },
    async list(slot) {
      await load();
      return [...items.values()].filter((i) => !slot || i.slot === slot).sort((a, b) => (a.created < b.created ? -1 : 1));
    },
    get: (id) => items.get(id) || null,
    start: (id) => (built.get(id) ? built.get(id).start : null),
    wears: (id) => look().wear.includes(id),
    async wear(id, on) {
      const l = look();
      const item = items.get(id);
      if (!item) return;
      const many = SLOTS.find((s) => s.id === item.slot).many;
      l.wear = l.wear.filter((x) => x !== id && (!on || many || !items.get(x) || items.get(x).slot !== item.slot));
      if (on) l.wear.push(id);
      save();
      await apply();
      emit();
    },
    // Take everything in a slot off.
    async bare(slot) {
      const l = look();
      l.wear = l.wear.filter((x) => items.get(x) && items.get(x).slot !== slot);
      save();
      await apply();
      emit();
    },
    async importFile(file, slot) {
      await load();
      const { triangles } = readModel(await file.arrayBuffer());
      const item = {
        id: `piece-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        name: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 40) || 'New piece',
        slot,
        blob: file,
        size: file.size,
        triangles,
        created: new Date().toISOString(),
        colour: null,
        tuck: true,
        fit: {},
      };
      await put(item);
      items.set(item.id, item);
      await W.wear(item.id, true);
      return item;
    },
    async update(id, patch) {
      const item = items.get(id);
      if (!item) return;
      Object.assign(item, patch);
      const b = built.get(id);
      if (b && b.parts) {
        if ('fit' in patch) fit(item, b);
        else tint(item, b);
      }
      await put(item);
      await apply();
      emit();
    },
    refit(id, change) {
      const item = items.get(id);
      const b = built.get(id);
      if (!item || !b || !b.parts) return;
      Object.assign(item.fit, change);
      fit(item, b, true);
      clearTimeout(settle.get(id));
      settle.set(id, setTimeout(() => {
        settle.delete(id);
        if (!items.has(id)) return;
        fit(item, b);
        put(item).catch(warn);
        apply();
      }, 250));
    },
    recolourPiece(id, colour) {
      const item = items.get(id);
      const b = built.get(id);
      if (!item) return;
      item.colour = colour;
      if (b && b.parts) tint(item, b);
      put(item).catch(warn);
    },
    async remove(id) {
      await tx(['pieces'], 'readwrite', (t) => void t.objectStore('pieces').delete(id));
      const b = built.get(id);
      const l = look();
      l.wear = l.wear.filter((x) => x !== id);
      save();
      items.delete(id);
      built.delete(id);
      await apply();
      if (b && b.parts && who) b.parts.forEach((p) => who.renderer.release(p.gpu));
      emit();
    },
    // Back to how she came. Pieces stay in the wardrobe.
    async reset() {
      const l = look();
      l.colours = {};
      l.wear = [];
      save();
      await apply();
      emit();
    },
  };
  const settle = new Map();
  DM.Wardrobe = W;
})();
