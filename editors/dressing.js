// Dressing the dancer: her colours and the pieces she wears, a part of her at a time
// (Hair, Skin, Top …). Used by the Avatar screen (editors/avatar-editor.js), both in the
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
  let slot = 'hair';

  // Look at the part being changed.
  let whole = false; // all of her, whichever part is being changed
  const look = () => App.frame(whole || slot === 'extras' ? 'whole' : slot);
  const looking = () => !DM.Dancers.isShapes() && (DM.Editors.isOpen('avatar') || DM.Deck.isOpen('dancer'));

  // A row of colours: as it came, the ready-made ones, then any colour at all.
  function swatches(label, usual, list, now, onPick) {
    const wrap = el('div', 'field');
    wrap.append(el('div', 'field-label', label));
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
  const NONE = { hair: 'No hair', shoes: 'Barefoot' };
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
    more.append(add);
    if (problem) more.append(el('p', 'hint warn', problem));
    else if (!list.length) more.append(el('p', 'hint', 'A .glb file from Files, made over her model.'));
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
    let at = Math.max(0, all.findIndex((i) => i && W.wears(i.id)));
    const name = el('strong');
    const dots = el('span', 'wear-dots');
    all.forEach(() => dots.append(el('i')));
    const middle = button('', 'wear-name', () => all[at] && openPiece(all[at]));
    middle.append(name, dots);
    const show = () => {
      const i = all[at];
      name.textContent = i ? i.name : NONE[s.id] || 'Her own';
      [...dots.children].forEach((d, k) => d.classList.toggle('on', k === at));
      middle.dataset.piece = i ? i.id : '';
      middle.setAttribute('aria-label', i ? `${i.name}. Change its size and place` : name.textContent);
    };
    const go = (by) => {
      at = (at + by + all.length) % all.length;
      show(); // the name at once; she changes a moment later
      if (all[at]) W.wear(all[at].id, true);
      else W.bare(s.id);
    };
    const strip = el('div', 'wear');
    const arrow = (icon, label, by) => {
      const b = DM.UI.iconButton(icon, label, () => go(by), 'wear-arrow');
      return b;
    };
    strip.append(arrow('prev', 'The one before', -1), middle, arrow('next', 'The next one', 1));
    let x0 = null;
    strip.addEventListener('touchstart', (e) => (x0 = e.touches.length === 1 ? e.touches[0].clientX : null), { passive: true });
    strip.addEventListener('touchend', (e) => {
      const dx = x0 === null ? 0 : e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) < 40) return;
      e.preventDefault(); // a swipe, not a tap
      go(dx < 0 ? 1 : -1);
    });
    show();
    box.append(strip);
  }

  // The colours of what's showing: the piece she wears there, and her own colours where they aren't covered.
  function colours(more, s, worn) {
    const paint = worn && s.id !== 'hair' ? W.paintOf(worn.id) : null;
    if (paint) {
      more.append(swatches('Colour', paint.main, CLOTHES, worn.colour, (hex) => W.recolourPiece(worn.id, 'colour', hex)));
      if (paint.trim) more.append(swatches('Trim', paint.trim, CLOTHES, worn.trim, (hex) => W.recolourPiece(worn.id, 'trim', hex)));
    }
    const hidden = worn && (s.id === 'legs' || worn.closed);
    if (!W.canPaint() || hidden) return;
    for (const [zone, label] of s.zones) {
      if (!W.usual(zone)) continue;
      more.append(swatches(worn && zone === 'top' ? 'Vest underneath' : label, W.usual(zone), COLOURS[zone], W.look().colours[zone], (hex) => W.setColour(zone, hex)));
    }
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
        if (start && start.guessed) b.append(el('p', 'hint', 'It wasn’t made in her place or size, so this is a guess. Move it until it fits.'));
        if (item.triangles > 40000) b.append(el('p', 'hint warn', 'It’s very detailed, so dances may stutter. Under 15,000 triangles is best.'));
        b.append(section('Fit'));
        const f = item.fit;
        const move = (label, key, min, max, step, show, none = 0) => b.append(slider(label, f[key] ?? none, min, max, step, show, (v) => W.refit(id, { [key]: v })));
        move('Size', 'size', 0.5, 1.6, 0.01, DM.UI.show.pc, 1);
        if (item.slot !== 'hair' && item.slot !== 'extras') move('Looser', 'loose', 0, 0.04, 0.001, cm);
        move('Up / down', 'y', -0.25, 0.25, 0.002, cm);
        move('Back / front', 'z', -0.2, 0.2, 0.002, cm);
        move('Left / right', 'x', -0.2, 0.2, 0.002, cm);
        const r = el('div', 'btn-row');
        r.append(
          button('Reset the fit', 'btn', async () => {
            await W.update(id, { fit: {} });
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
    const tabs = seg(W.SLOTS.map((x) => [x.id, x.name]), slot, (id) => {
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
    if (s.pieces === false) colours(more, s, null);
    else pieces(box, more, s);
  }

  // Over the scene: all of her, or close up on the part being changed.
  const wholeBtn = el('button', 'cam-btn whole-btn');
  wholeBtn.type = 'button';
  wholeBtn.append(DM.Icons.el('person', 18), el('span'));
  const label = () => DM.UI.setText(wholeBtn.querySelector('span'), whole ? 'Close up' : 'All of her');
  wholeBtn.addEventListener('click', () => {
    whole = !whole;
    label();
    look();
  });
  label();
  document.querySelector('.scene-right').prepend(wholeBtn);

  DM.Dressing = { render, look, looking, open: (id) => ((slot = id), look(), DM.Editors.render()), openPiece };
})();
