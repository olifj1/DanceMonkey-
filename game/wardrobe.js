// How a character looks: the colours chosen for her, and the pieces she wears. The same in
// every dance. Pieces are .glb models: built in (wardrobe/library.json) or added from the phone (kept
// in IndexedDB, store 'pieces'); game/piece-fit.js makes them move with her.
//
//   piece   { id, name, slot, blob, size, created, triangles, colour, trim, light (its white parts),
//             fit: { size, x, y, z, loose } }; a built-in one has builtIn and file instead of blob,
//             and only the player's changes to it are stored
//   look    { colours: { hair, ties, skin, top, legs }, wear: [piece ids], bald?, outfits?, draft?, from?, usual? }  one per character,
//           in 'dancemonkey.look.v1' as { version, looks: { [characterId]: look } }
//   outfit  { id, name, picture, wear, bald, colours (skin too: null as she came), paints: { [pieceId]: { colour, trim, light } } }
//           called a look on screen. A whole set of clothes kept to put on again; draft is the same for what she had on before an
//           outfit, if that wasn't kept; from: the outfit put on last
// Hair is a piece too. The model has none: she wears the library's default hair unless another is
// chosen, or none on purpose (bald). Its colours are the look's hair and ties, as are her brows.
//
//   DM.Wardrobe.SLOTS                  [{ id, name, icon, zones }]
//   DM.Wardrobe.dress(character, id)   a promise: colour and dress her as saved
//   DM.Wardrobe.look()                 the chosen character's look
//   DM.Wardrobe.setColour(zone, hex)   null: as she came
//   DM.Wardrobe.list(slot?), get(id), importFile(file, slot), update(id, patch), remove(id)
//   DM.Wardrobe.wear(id, on), wears(id)   one piece per slot (any number of extras)
//   DM.Wardrobe.refit(id, fit)         move or size a worn piece; shows at once, saved a moment later
//   DM.Wardrobe.outfits()              { list, now (the outfit she has on exactly, or null), draft, from }
//   DM.Wardrobe.putOn(outfit), keepOutfit(name, picture), updateOutfit(id, patch), removeOutfit(id)
//                                      updateOutfit(id, { name }) or (id, { picture }, true): what she wears now
// Events on DM.App: 'wardrobe' (a piece was added, changed, put on or taken off), 'dressed' (what's worn is now showing).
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
  const save = () => {
    const ok = DM.Storage.write(KEY, store);
    if (W.onChange) W.onChange();
    return ok;
  };

  function load() {
    if (!loading) {
      const stored = tx(['pieces'], 'readonly', (t) => req(t.objectStore('pieces').getAll())).catch((err) => (warn(err), []));
      const library = fetch('wardrobe/library.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error('wardrobe/library.json is missing'))));
      loading = Promise.all([library.catch((err) => (warn(err), { pieces: [] })), stored])
        .then(([lib, rows]) => {
          for (const p of lib.pieces) items.set(p.id, { created: '', colour: null, trim: null, ...p, fit: { ...p.fit }, came: p.fit || {}, builtIn: true });
          for (const r of rows) {
            if (!r.builtIn) items.set(r.id, r);
            else if (items.has(r.id)) Object.assign(items.get(r.id), { colour: r.colour, trim: r.trim, light: r.light, ...(Object.keys(r.fit || {}).length ? { fit: r.fit } : {}) });
          }
        })
        .catch((err) => {
          loading = null;
          warn(err);
        });
    }
    return loading;
  }
  // A fit only while it's another than the one it came with, so a better one published later isn't hidden.
  const sameFit = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => (a[k] ?? (k === 'size' ? 1 : 0)) === (b[k] ?? (k === 'size' ? 1 : 0)));
  const changes = ({ id, colour, trim, light, fit, came }) => ({ id, builtIn: true, colour, trim, light, fit: sameFit(fit, came) ? {} : { size: 1, ...fit } });
  const put = (item) => tx(['pieces'], 'readwrite', (t) => void t.objectStore('pieces').put(item.builtIn ? changes(item) : item));
  async function bytes(item) {
    if (!item.builtIn) return item.blob.arrayBuffer();
    const res = await fetch(item.file);
    if (!res.ok) throw new Error(`${item.name} couldn’t be loaded (${res.status}).`);
    return res.arrayBuffer();
  }

  // What she has on: the pieces chosen, and hair if none was.
  const hairOf = (l) => l.wear.find((id) => items.get(id) && items.get(id).slot === 'hair');
  function wearing() {
    const l = look();
    if (l.bald || hairOf(l)) return l.wear;
    const usual = [...items.values()].find((i) => i.slot === 'hair' && i.usual);
    return usual ? [...l.wear, usual.id] : l.wear;
  }
  const coloursOf = (item) => (item.slot === 'hair' ? { colour: look().colours.hair, trim: look().colours.ties } : item);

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
    const { model, mesh } = readModel(await bytes(item));
    const pictures = await Promise.all(model.images.map(async (im) => smaller(await DM.GLB.picture(im))));
    const paints = pictures.map((p, i) => {
      const used = mesh.groups.filter((g) => g.image === i).flatMap((g) => Array.from(mesh.indices.subarray(g.from, g.to)));
      return used.length ? DM.Paint.piece(p, mesh.uvs, used, item.paint) : null;
    });
    const b = { mesh, paints, textures: pictures.map((p) => who.renderer.texture(p)), painted: '', parts: null, start: null };
    built.set(item.id, b);
    return b;
  }

  // A colour in a file is light energy; ours are screen colours.
  const screen = (c) => c.map((v) => Math.max(0, Math.min(1, v)) ** (1 / 2.2));
  function tint(item, b) {
    const room = who.meshes[0].colour; // she is drawn a little darker, to leave room for stage light
    // With a picture, its cloth and trim are repainted; without, the chosen colour is the colour.
    const { colour, trim, light } = coloursOf(item);
    const plain = colour ? DM.Renderer.hex(colour) : null;
    b.parts.forEach((p) => (p.colour = (p.texture || !plain ? screen(p.own) : plain).map((v, k) => v * room[k])));
    // Scalp between braids is her own skin colour.
    const skin = item.paint && item.paint.skin ? look().colours.skin || W.usual('skin') : '';
    const key = `${colour || ''}|${trim || ''}|${skin}|${light || ''}`;
    if (key === (b.painted || '|||')) return;
    b.painted = key;
    b.paints.forEach((p, i) => p && who.renderer.texture(p.colours(colour, trim, skin || null, light), b.textures[i]));
  }

  // Work out where the piece sits and which bones it follows; quick: only where it sits.
  function fit(item, b, quick) {
    const F = DM.PieceFit;
    const r = who.renderer;
    if (!b.start) b.start = F.place(who.shape, b.mesh, item.slot, item.placed);
    let s = F.shape(b.mesh, b.start, item.fit);
    if (item.slot === 'hair') s = F.lay(who.shape, b.mesh, s);
    b.rim = s.rim;
    b.positions = s.positions;
    b.normals = s.normals;
    if (!quick || !b.parts) {
      if (item.swing && !b.tail) b.tail = DM.Swing.tail(b.mesh, item.swing);
      const w = b.tail || F.weights(who.shape, b.mesh, s.positions, item.slot);
      // The bone each point follows most.
      if (!b.tail) b.main = Array.from({ length: s.positions.length / 3 }, (_, i) => {
        let k = i * 4;
        for (let n = 1; n < 4; n++) if (w.weights[i * 4 + n] > w.weights[k]) k = i * 4 + n;
        return who.shape.names[w.joints[k]];
      });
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
    if (b.tail) b.swing = new DM.Swing(who, b.tail, s.positions);
    tint(item, b);
    b.slot = item.slot;
    b.close = item.slot !== 'extras';
    b.drop = item.slot === 'shoes' ? Math.max(0, -F.boxOf(s.positions).lo[1]) * who.scale : 0;
  }

  // Her own colours. Under long trousers her leggings take the trousers' colour, so nothing
  // light shows where two folds part.
  function paintHer() {
    const l = look();
    const long = wearing().map((id) => [items.get(id), built.get(id)]).find(([i, b]) => i && i.slot === 'legs' && b && b.parts && DM.PieceFit.boxOf(b.positions).lo[1] < 0.25);
    // Under a closed top her vest takes its colour, for the same reason.
    const top = wearing().map((id) => [items.get(id), built.get(id)]).find(([i, b]) => i && i.closed && b && b.parts);
    const own = top ? { ...l.colours, top: top[0].colour || W.paintOf(top[0].id).main } : l.colours;
    who.colours(long ? { ...own, legs: long[0].colour || W.paintOf(long[0].id).main } : own);
  }

  // ---- Dressing her -----------------------------------------------------------------------
  let turn = 0;
  async function apply() {
    if (!who) return;
    const mine = ++turn;
    const her = who;
    await load();
    if (mine !== turn || her !== who) return;
    const worn = [];
    const ids = [];
    for (const id of wearing()) {
      const item = items.get(id);
      if (!item) continue;
      try {
        const b = await build(item);
        if (mine !== turn || her !== who) return;
        if (!b.parts) fit(item, b);
        worn.push(b);
        ids.push(id);
      } catch (err) {
        warn(err);
      }
    }
    if (mine !== turn || her !== who) return;
    // Trouser cuffs go inside high shoes, and the waistband under a top.
    const legs = worn.find((b) => b.slot === 'legs');
    const over = worn.filter((b) => b.slot === 'shoes' || b.slot === 'top');
    if (legs && (over.length || legs.tucked)) {
      const s = over.length ? DM.PieceFit.under({ positions: legs.positions, normals: legs.normals, indices: legs.mesh.indices, main: [], under: true }, over) : legs;
      legs.tucked = over.length > 0;
      // Her skin goes inside them where they are now.
      if (over.length) worn[worn.indexOf(legs)] = { ...legs, positions: s.positions, normals: s.normals };
      legs.parts.forEach((p) => her.renderer.reshape(p.gpu, DM.PieceFit.pick(s.positions, p.points, 3), DM.PieceFit.pick(s.normals, p.points, 3)));
    }
    ids.forEach((id) => tint(items.get(id), built.get(id))); // an outfit brings its colours
    paintHer();
    her.wear(worn);
    if (DM.App) DM.App.emit('dressed');
  }

  // ---- Outfits ------------------------------------------------------------------------------
  // What she has on now, colours and all.
  const DRESS = ['hair', 'ties', 'top', 'legs'];
  function dressed() {
    const l = look();
    const wear = wearing().filter((id) => items.has(id));
    const colours = {};
    for (const z of DRESS) if (l.colours[z]) colours[z] = l.colours[z];
    colours.skin = l.colours.skin || null;
    const paints = {};
    for (const id of wear) {
      const { slot, colour, trim, light } = items.get(id);
      if (slot !== 'hair') paints[id] = { colour: colour || null, trim: trim || null, light: light || null };
    }
    return { wear, bald: !!l.bald, colours, paints };
  }
  // The same clothes in the same colours? Pieces deleted since don't count, nor skin in outfits from before 0.37.3, which have none.
  const hasSkin = (o) => 'skin' in o.colours;
  const sign = (o, skin = hasSkin(o)) => {
    const wear = o.wear.filter((id) => items.has(id)).sort();
    const paint = (p = {}) => [p.colour || 0, p.trim || 0, p.light || 0];
    return JSON.stringify([wear, !!o.bald, DRESS.map((z) => o.colours[z] || 0), skin ? o.colours.skin || 0 : 0, wear.map((id) => paint(o.paints[id]))]);
  };
  const copy = (o) => JSON.parse(JSON.stringify(o));

  const setBald = (l, on) => (on ? (l.bald = true) : delete l.bald);

  const W = {
    SLOTS,
    look,
    onChange: null, // called after every change to what is worn or its colours (game/dance-dancer.js)
    save: () => DM.Storage.write(KEY, store),
    dressed,
    sign: (o) => sign(o, true),
    same: (a, b) => sign(a, true) === sign(b, true),
    dress(character, id) {
      if (character !== who) {
        for (const b of built.values()) (b.parts || []).forEach((p) => who.renderer.release(p.gpu));
        built.clear();
      }
      who = character;
      whoId = id;
      return apply();
    },
    // A zone's own colour, before any was chosen; null if she has none of it (no hair ties).
    usual(zone) {
      if (zone === 'hair' || zone === 'ties') {
        const id = hairOf({ wear: wearing() });
        const paint = id && W.paintOf(id);
        if (zone === 'ties') return paint ? paint.trim : null;
        if (paint) return paint.main;
      }
      return who && who.paint ? who.paint.usual(zone) : '#ffffff';
    },
    outfits() {
      const l = look();
      // Published looks (content/shared.js) come first; the player's own with the same id stands in for one.
      const own = l.outfits || [];
      const shared = ((DM.Shared && DM.Shared.looks) || []).filter((o) => o.who === (whoId || 'native'));
      const list = [...shared.filter((s) => !own.some((o) => o.id === s.id)).map((o) => ({ ...o, builtIn: true })), ...own];
      const is = dressed();
      return { list, now: list.find((o) => sign(o) === sign(is, hasSkin(o))) || null, draft: l.draft || null, from: own.find((o) => o.id === l.from) || null };
    },
    // quiet: for another dance, not a choice of the player's.
    async putOn(outfit, quiet = false) {
      if (!quiet) await load();
      const l = look();
      // What she has on isn't kept anywhere: it stays one step away.
      if (!quiet && !W.outfits().now) l.draft = dressed();
      const o = copy(outfit);
      l.wear = o.wear.filter((id) => items.has(id));
      setBald(l, !!o.bald);
      for (const z of hasSkin(o) ? [...DRESS, 'skin'] : DRESS) {
        if (o.colours[z]) l.colours[z] = o.colours[z];
        else delete l.colours[z];
      }
      if (o.id && !quiet) l.from = o.id;
      for (const id of l.wear) {
        const item = items.get(id);
        const p = o.paints[id];
        if (!p || ['colour', 'trim', 'light'].every((k) => (item[k] || null) === (p[k] || null))) continue;
        Object.assign(item, p);
        put(item).catch(warn);
      }
      if (quiet) W.save();
      else {
        save();
        emit();
      }
      await apply();
    },
    // null if there's no room to keep it.
    who: () => whoId || 'native',
    refitted: () => [...items.values()].filter((i) => i.builtIn && !sameFit(i.fit, i.came)), // built-in pieces with another fit than they came with
    keepOutfit(name, picture) {
      const l = look();
      const o = { id: `outfit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, name, picture, ...copy(dressed()) };
      const before = l.outfits || [];
      l.outfits = [...before, o];
      if (!save()) {
        l.outfits = before;
        save();
        return null;
      }
      l.from = o.id;
      delete l.draft;
      save();
      emit();
      return o;
    },
    updateOutfit(id, patch, redress = false) {
      const l = look();
      const o = (l.outfits || []).find((x) => x.id === id);
      if (!o) return;
      Object.assign(o, redress ? copy(dressed()) : {}, patch);
      if (redress) delete l.draft;
      save();
      emit();
    },
    removeOutfit(id) {
      const l = look();
      l.outfits = (l.outfits || []).filter((o) => o.id !== id);
      if (l.from === id) delete l.from;
      save();
      emit();
    },
    canPaint: () => !!(who && who.paint),
    setColour(zone, hex) {
      const l = look();
      const old = zone === 'skin' && W.outfits().now;
      if (hex) l.colours[zone] = hex;
      else delete l.colours[zone];
      if (old && !hasSkin(old)) old.colours.skin = hex || null; // an outfit without a skin takes the one it's given
      save();
      if (!who) return;
      paintHer();
      if (zone === 'hair' || zone === 'ties' || zone === 'skin') for (const [id, b] of built) if (b.parts && items.get(id).slot === 'hair') tint(items.get(id), b);
    },
    async list(slot) {
      await load();
      return [...items.values()].filter((i) => !slot || i.slot === slot).sort((a, b) => (a.created < b.created ? -1 : 1));
    },
    get: (id) => items.get(id) || null,
    start: (id) => (built.get(id) ? built.get(id).start : null),
    wears: (id) => wearing().includes(id),
    async wear(id, on) {
      const l = look();
      const item = items.get(id);
      if (!item) return;
      const many = SLOTS.find((s) => s.id === item.slot).many;
      l.wear = l.wear.filter((x) => x !== id && (!on || many || !items.get(x) || items.get(x).slot !== item.slot));
      if (on) l.wear.push(id);
      if (item.slot === 'hair') setBald(l, !on);
      save();
      await apply();
      emit();
    },
    // Take everything in a slot off.
    async bare(slot) {
      const l = look();
      l.wear = l.wear.filter((x) => items.get(x) && items.get(x).slot !== slot);
      if (slot === 'hair') setBald(l, true);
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
      if (W.onChange) W.onChange();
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
    // A worn piece's own colours: { main, trim, light } (null if it has none of it).
    paintOf(id) {
      const b = built.get(id);
      const p = b && b.paints.find(Boolean);
      if (p) return p;
      const own = b ? screen(b.mesh.groups[0].colour) : [1, 1, 1];
      return { main: `#${own.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`, trim: null, light: null };
    },
    // part: 'colour' (the cloth), 'trim' or 'light' (its white parts)
    recolourPiece(id, part, colour) {
      const item = items.get(id);
      const b = built.get(id);
      if (!item) return;
      item[part] = colour;
      if (b && b.parts) {
        tint(item, b);
        if (W.wears(id)) paintHer();
      }
      put(item).catch(warn);
      if (W.onChange) W.onChange();
    },
    async remove(id) {
      if (!items.has(id) || items.get(id).builtIn) return;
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
      setBald(l, false);
      save();
      await apply();
      emit();
    },
  };
  const settle = new Map();
  DM.Wardrobe = W;
})();
