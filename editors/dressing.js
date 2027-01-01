// Dressing the dancer: her colours and the pieces she wears, a part of her at a time
// (Hair, Skin, Top …), and whole outfits to keep and put on again. Used by the Avatar screen (editors/avatar-editor.js), both in the
// studio and on its own from the start screen and the dance list.
//   DM.Dressing.render(bodyEl)   DM.Dressing.reset()
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.UI || !DM.Wardrobe) return;
  const { el, button, section, slider, seg } = DM.UI;
  const W = DM.Wardrobe;

  const CLOTHES = ['#25262e', '#e5484d', '#ff7a45', '#ffc53d', '#3dbb6c', '#35b8e0', '#3b6fe0', '#8b5cf6', '#ff6fae'];
  const COLOURS = {
    hair: ['#1f1b22', '#8f3f22', '#d0662a', '#dcae5c', '#c9ccd6', '#ff6fae', '#8b5cf6', '#2f7de0', '#2fae8f'],
    ties: ['#25262e', '#ffffff', '#e5484d', '#ff7a45', '#ffc53d', '#3dbb6c', '#35b8e0', '#3b6fe0', '#ff6fae'],
    skin: ['#ffdcc4', '#f3c19c', '#dd9c6e', '#c07f55', '#9a6040', '#764630', '#573222'],
    top: CLOTHES,
    legs: CLOTHES,
  };
  const ACCENTS = [...CLOTHES.slice(0, 1), '#ffffff', ...CLOTHES.slice(1)];
  let slot = 'hair';

  // Look at the part being changed.
  const look = (keep) => App.frame(slot === 'outfits' || slot === 'extras' ? 'whole' : slot, keep === true);
  const looking = () => DM.Editors.isOpen('avatar') || DM.Deck.isOpen('dancer');
  // Other hair or shoes may not fit the view any more: closer or further, from the same side.
  let tall = 0;
  App.on((what) => {
    if (what !== 'dressed') return;
    const now = App.body().tall ? App.body().tall() : 0;
    if (Math.abs(now - tall) > 0.02 && looking() && ['outfits', 'extras', 'hair'].includes(slot) && App.state.pose !== 'dance') look(true);
    tall = now;
  });

  // A row of colours: as it came, the ready-made ones, then any colour at all.
  function swatches(label, usual, list, now, onPick, named = false) {
    const wrap = el('div', 'field');
    if (!named) wrap.append(el('div', 'field-label', label));
    const r = el('div', 'paints');
    const mark = (hex) => r.querySelectorAll('.paint').forEach((b) => b.classList.toggle('on', (b.dataset.colour || '') === (hex || '')));
    const add = (hex, show, name) => {
      const b = el('button', 'paint');
      b.type = 'button';
      b.dataset.colour = hex || '';
      b.style.setProperty('--paint', show);
      b.setAttribute('aria-label', name);
      b.addEventListener('click', () => {
        onPick(hex);
        mark(hex);
      });
      r.append(b);
    };
    add(null, usual, `${label}: as it was`);
    list.forEach((hex, i) => add(hex, hex, `${label} ${i + 1}`));
    const own = el('label', 'paint any');
    const input = el('input');
    input.type = 'color';
    input.value = now || usual;
    input.setAttribute('aria-label', `${label}: any colour`);
    const isOwn = (hex) => hex && !list.includes(hex);
    own.dataset.colour = isOwn(now) ? now : 'any';
    let due = 0;
    input.addEventListener('input', () => {
      own.dataset.colour = input.value;
      mark(input.value);
      // Repainting takes a moment: at most once a frame while a finger moves over the colours.
      if (!due) due = requestAnimationFrame(() => {
        due = 0;
        onPick(input.value);
      });
    });
    own.append(input);
    r.append(own);
    mark(now);
    wrap.append(r);
    return wrap;
  }

  const fileInput = el('input');
  fileInput.type = 'file'; // no filter: iPhone greys out .glb files if there is one
  fileInput.hidden = true;
  fileInput.id = 'piece-file';
  document.body.append(fileInput);
  let problem = '';
  let busy = false;
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file || busy) return;
    busy = true;
    problem = '';
    DM.Editors.render();
    try {
      const item = await W.importFile(file, slot);
      busy = false;
      DM.Editors.render();
      openPiece(item);
    } catch (err) {
      busy = false;
      problem = /quota/i.test(err.name + err.message) ? 'There’s no room left on this phone.' : err.message || 'This file couldn’t be opened.';
      DM.Editors.render();
    }
  });

  // What she can wear there: one at a time with arrows (or a swipe), or for Extras, which go together, buttons.
  const NONE = { hair: 'No hair', top: 'Vest', legs: 'Leggings', shoes: 'Barefoot' };
  let drawn = 0;
  async function pieces(box, more, s) {
    const mine = ++drawn;
    const list = await W.list(s.id);
    if (mine !== drawn) return;
    if (s.many) together(box, list);
    else if (list.length) oneOf(box, list, s);
    const worn = s.many ? null : list.find((i) => W.wears(i.id));
    colours(more, s, worn);
    const add = button(busy ? 'Opening it…' : 'Add a 3D piece', 'btn wide', () => fileInput.click(), 'plus');
    add.disabled = busy;
    add.id = 'piece-add';
    more.append(DM.UI.about(add, 'piece'));
    if (problem) more.append(el('p', 'hint warn', problem));
  }

  function together(box, list) {
    const grid = el('div', 'part-grid');
    for (const i of list) {
      const on = W.wears(i.id);
      const b = button('', 'part-chip piece' + (on ? ' on' : ''), () => (on ? openPiece(i) : W.wear(i.id, true)));
      b.dataset.piece = i.id;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.append(el('span', null, i.name));
      if (on) b.append(DM.Icons.el('pencil', 16));
      grid.append(b);
    }
    if (list.length) box.append(grid);
  }

  function oneOf(box, list, s) {
    const all = [null, ...list];
    carousel(box, {
      names: all.map((i) => (i ? i.name : NONE[s.id] || 'Plain')),
      at: Math.max(0, all.findIndex((i) => i && W.wears(i.id))),
      go: (at) => (all[at] ? W.wear(all[at].id, true) : W.bare(s.id)),
      open: (at) => all[at] && openPiece(all[at]),
      hint: 'Change its size and place',
    });
  }

  // One thing at a time: arrows either side, or a swipe. A tap on the name opens it. at -1: none of them.
  function carousel(box, { names, at, go, open, hint, none = '' }) {
    const name = el('strong');
    const dots = el('span', 'wear-dots');
    names.slice(0, 14).forEach(() => dots.append(el('i')));
    const middle = button('', 'wear-name', () => open(at));
    middle.append(name, dots);
    const show = () => {
      name.textContent = at < 0 ? none : names[at];
      [...dots.children].forEach((d, k) => d.classList.toggle('on', k === at));
      middle.setAttribute('aria-label', `${name.textContent}. ${hint}`);
    };
    const step = (by) => {
      at = at < 0 ? (by > 0 ? 0 : names.length - 1) : (at + by + names.length) % names.length;
      show(); // the name at once; she changes a moment later
      go(at);
    };
    const strip = el('div', 'wear');
    const arrow = (icon, label, by) => DM.UI.iconButton(icon, label, () => step(by), 'wear-arrow');
    strip.append(arrow('prev', 'The one before', -1), middle, arrow('next', 'The next one', 1));
    let x0 = null;
    let y0 = 0;
    strip.addEventListener('touchstart', (e) => {
      x0 = e.touches.length === 1 ? e.touches[0].clientX : null;
      y0 = e.touches[0].clientY;
    }, { passive: true });
    strip.addEventListener('touchend', (e) => {
      const dx = x0 === null ? 0 : e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) < 40 || Math.abs(e.changedTouches[0].clientY - y0) * 2 > Math.abs(dx)) return; // a scroll
      e.preventDefault(); // a swipe, not a tap
      step(dx < 0 ? 1 : -1);
    });
    show();
    box.append(strip);
  }

  // Undo: what the dancer wears, its colours and how the pieces sit. In a routine it goes with the routine (`fits`,
  // editors/routine-editor.js).
  const fits = () => Object.fromEntries(W.dressed().wear.map((id) => [id, W.get(id)]).filter(([, p]) => p && p.fit).map(([id, p]) => [id, { ...p.fit }]));
  function putFits(all) {
    for (const [id, was] of Object.entries(all || {})) {
      const p = W.get(id);
      if (!p || JSON.stringify(p.fit) === JSON.stringify(was)) continue;
      W.refit(id, { ...Object.fromEntries(Object.keys(p.fit).map((k) => [k, undefined])), ...was });
    }
  }
  DM.Undo.add({ order: 60, when: () => (App.state.mode === 'dancer' ? 'dancer' : null), get: () => ({ dressed: W.dressed(), fits: fits() }), async set(s) {
    const more = W.same(s.dressed, W.dressed()) ? null : W.putOn(s.dressed, true);
    if (more && W.onChange) W.onChange();
    await more;
    putFits(s.fits);
    App.emit('wardrobe');
    if (DM.Sheet.isOpen()) DM.Sheet.render();
    DM.Editors.render(true);
  } });

  // ---- Outfits ------------------------------------------------------------------------------
  // A small picture of the dancer as dressed now.
  function photo() {
    const c = el('canvas');
    c.width = 150;
    c.height = 165;
    const setup = DM.StageSetup.of({});
    const high = App.body().tall();
    App.snapshot(c, { pose: DM.TestPoses.stand(), lighting: setup.lighting, ring: setup.ring, view: { target: [0, high / 2, 0], yaw: 0.25, pitch: 0.06, dist: (high + 0.2) / (2 * Math.tan(0.375)), fov: 0.75 } });
    return c.toDataURL('image/jpeg', 0.8);
  }

  async function keep() {
    const n = W.outfits().list.length + 1;
    const name = await DM.Ask.name({ title: 'Name this look', value: `Look ${n}` });
    if (!name) return;
    problem = W.keepOutfit(name, photo()) ? '' : 'There’s no room left to keep it.';
    DM.Editors.render();
  }

  function outfitMenu(o) {
    if (o.builtIn) {
      DM.Ask.card({ title: o.name, text: 'This look is a preset. Put it on, change something, and save it as a new one.', yes: 'OK', no: 'Close' });
      return;
    }
    DM.Ask.menu({
      title: o.name,
      items: [
        ['pencil', 'Rename', async () => {
          const name = await DM.Ask.name({ title: 'Name this look', value: o.name });
          if (name) W.updateOutfit(o.id, { name });
        }],
        ['trash', 'Delete', async () => {
          if (await DM.Ask.sure(`Delete “${o.name}”?`, { text: 'The clothes stay in the wardrobe.', yes: 'Delete' })) W.removeOutfit(o.id);
        }, true],
      ],
    });
  }

  async function outfits(box, more) {
    const mine = ++drawn;
    await W.list();
    if (mine !== drawn) return;
    const { list, now, draft, from } = W.outfits();
    // One row that slides sideways, the same as under Who dances (editors/routine-editor.js).
    if (list.length) box.append(looksRow({ list, now, draft, hold: outfitMenu }));
    else more.append(el('p', 'hint', 'Choose hair, skin and clothes, then save it all here to put on again with one tap.'));
    if (now) {
      const r = el('div', 'btn-row');
      r.append(button(now.name, 'btn', () => outfitMenu(now), 'more'));
      more.append(r);
    }
    if (!now) {
      const r = el('div', 'btn-row outfit-keep');
      r.append(button(list.length ? 'Save as new' : 'Save this look', 'btn primary lg', keep, 'plus'));
      if (from) r.append(button(`Change “${from.name}”`, 'btn lg', () => W.updateOutfit(from.id, { picture: photo() }, true), 'check'));
      more.append(r);
    }
    if (problem) more.append(el('p', 'hint warn', problem));
  }

  // The saved looks as pictures in one row. What was on before, if it wasn't saved, comes first.
  // hold(o): a press and hold on a saved one; after(): one was put on.
  let slid = 0; // how far along the row was, for when it is drawn again
  function looksRow({ list, now, draft, hold, after }) {
    const strip = el('div', 'who-row');
    for (const o of [...(!now ? [null] : draft ? [draft] : []), ...list]) {
      const on = o === now;
      const c = button('', 'outfit' + (on ? ' on' : ''), () => {
        if (!o || on) return;
        const before = now ? null : photo();
        W.putOn(o);
        const kept = W.outfits().draft;
        if (before && kept) kept.picture = before; // so it can be found again
        if (after) after();
      });
      c.setAttribute('aria-pressed', on ? 'true' : 'false');
      const pic = o ? o.picture : photo();
      if (pic) {
        const im = el('img');
        im.src = pic;
        im.alt = '';
        im.draggable = false;
        c.append(im);
      } else c.append(DM.Icons.el('user', 30));
      c.append(el('span', null, (o && o.name) || 'Not saved'));
      if (hold && o && o.id) DM.UI.hold(c, () => hold(o));
      strip.append(c);
    }
    strip.addEventListener('scroll', () => strip.isConnected && (slid = strip.scrollLeft), { passive: true });
    // Where it was, with the one that is on in view.
    requestAnimationFrame(() => {
      strip.scrollLeft = slid;
      const c = strip.querySelector('.on');
      if (!c) return;
      const a = c.getBoundingClientRect();
      const b = strip.getBoundingClientRect();
      if (a.left < b.left) strip.scrollLeft += a.left - b.left - 40;
      else if (a.right > b.right) strip.scrollLeft += a.right - b.right + 40;
    });
    return strip;
  }

  // The colours of what's showing: the piece she wears there, and her own colours where they aren't covered.
  // Each has a button with its colour on it, so all of them are in view; the ready-made colours are for the one chosen.
  let part = '';
  function colours(more, s, worn) {
    const all = []; // [id, label, usual, ready-made, now, onPick]
    const paint = worn && s.id !== 'hair' ? W.paintOf(worn.id) : null;
    if (paint) {
      const names = worn.names || [];
      [['colour', 'Main', paint.main], ['trim', 'Accent', paint.trim], ['light', 'White parts', paint.light]].forEach(([key, label, usual], k) => {
        if (usual) all.push([key, names[k] || label, usual, key === 'colour' ? CLOTHES : ACCENTS, worn[key], (hex) => W.recolourPiece(worn.id, key, hex)]);
      });
    }
    const hidden = worn && (s.id === 'legs' || worn.closed);
    if (W.canPaint() && !hidden) {
      for (const [zone, label] of s.zones) {
        if (W.usual(zone)) all.push([zone, worn && zone === 'top' ? 'Vest' : label, W.usual(zone), COLOURS[zone], W.look().colours[zone], (hex) => W.setColour(zone, hex)]);
      }
    }
    if (!all.length) return;
    const row = el('div', 'seg pots');
    const box = el('div');
    const show = () => {
      const [id, label, usual, list, , pick] = all.find((c) => c[0] === part) || all[0];
      const c = all.find((x) => x[0] === id);
      row.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === id));
      box.replaceChildren(swatches(label, usual, list, c[4], (hex) => {
        c[4] = hex;
        dot(id, hex || usual);
        pick(hex);
      }, all.length > 1));
    };
    const dot = (id, colour) => {
      const d = row.querySelector(`[data-v="${id}"] i`);
      if (d) d.style.background = colour;
    };
    if (all.length > 1) {
      for (const [id, label, usual, , now] of all) {
        const b = button('', '', () => {
          part = id;
          show();
        });
        b.dataset.v = id;
        b.append(el('i'), el('span', null, label));
        row.append(b);
        dot(id, now || usual);
      }
      more.append(row);
    }
    more.append(box);
    show();
  }

  function openPiece(item) {
    const id = item.id;
    const s = W.SLOTS.find((x) => x.id === item.slot);
    const cm = (v) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)} cm`;
    DM.Sheet.open({
      id: 'piece',
      title: item.name,
      sub: `${s.name} · ${item.triangles.toLocaleString('en-GB')} triangles`,
      icon: s.icon,
      render(b) {
        const start = W.start(id);
        if (start && start.guessed) b.append(el('p', 'hint', 'It wasn’t made in the dancer’s place or size, so this is a guess. Move it until it fits.'));
        if (item.triangles > 40000) b.append(el('p', 'hint warn', 'It’s very detailed, so routines may stutter. Under 15,000 triangles is best.'));
        b.append(section('Fit'));
        const f = item.fit;
        const move = (label, key, min, max, step, show, none = 0, to = b) => to.append(slider(label, f[key] ?? none, min, max, step, show, (v) => W.refit(id, { [key]: v })));
        move('Size', 'size', 0.5, 1.6, 0.01, DM.UI.show.pc, 1);
        if (item.slot !== 'hair' && item.slot !== 'extras') move('Looser', 'loose', 0, 0.04, 0.001, cm);
        b.append(DM.UI.fold('fit', 'Position options', (box) => {
          move('Up / down', 'y', -0.25, 0.25, 0.002, cm, 0, box);
          move('Back / front', 'z', -0.2, 0.2, 0.002, cm, 0, box);
          move('Left / right', 'x', -0.2, 0.2, 0.002, cm, 0, box);
        }, { about: 'fit' }));
        const r = el('div', 'btn-row');
        r.append(
          button('Reset the fit', 'btn', async () => {
            await W.update(id, { fit: { ...item.came } });
            DM.Sheet.render();
          }, 'reset'),
          button('Take it off', 'btn', async () => {
            DM.Sheet.close();
            await W.wear(id, false);
          }, 'close')
        );
        // Built-in pieces stay as they are; your own can be renamed and deleted.
        if (!item.builtIn) r.append(
          button('Rename', 'btn', async () => {
            const name = await DM.Ask.name({ title: 'Name it', value: item.name });
            if (!name) return;
            await W.update(id, { name });
            DM.Sheet.setTitle(name, `${s.name} · ${item.triangles.toLocaleString('en-GB')} triangles`);
          }, 'pencil'),
          button('Delete', 'btn danger', async () => {
            if (!(await DM.Ask.sure(`Delete “${item.name}”?`, { text: 'This can’t be undone.', yes: 'Delete' }))) return;
            DM.Sheet.close();
            await W.remove(id);
          }, 'trash')
        );
        b.append(r);
      },
    });
  }

  function render(body) {
    const s = W.SLOTS.find((x) => x.id === slot);
    const tabs = seg([['outfits', 'Looks'], ...W.SLOTS.map((x) => [x.id, x.name])], slot, (id) => {
      slot = id;
      problem = '';
      look();
      DM.Editors.render();
    }, 'Part');
    tabs.classList.add('slots');
    body.append(tabs);
    const box = el('div', 'pieces');
    const more = el('div', 'wear-colours');
    body.append(box, more);
    if (!s) outfits(box, more);
    else if (s.pieces === false) colours(more, s, null);
    else pieces(box, more, s);
  }

  DM.Dressing = { fits, putFits, render, photo, looksRow, look, looking, open: (id) => ((slot = id), look(), DM.Editors.render()), openPiece };
})();
