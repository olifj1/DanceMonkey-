// Small building blocks shared by every screen, so they all look and behave
// the same: buttons, rows, sliders, switches, chips, segmented controls.
(function () {
  const DM = (window.DM = window.DM || {});

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  const icon = (name, size) => DM.Icons.el(name, size);

  // button('Save', 'btn primary', fn, 'check'): text may be '' for an icon button.
  function button(text, cls, onClick, iconName) {
    const b = el('button', cls);
    b.type = 'button';
    if (iconName) b.append(icon(iconName, 18));
    if (text) {
      if (iconName) b.append(el('span', null, text));
      else b.append(document.createTextNode(text));
    }
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }

  // A round or square button with only an icon (label read aloud).
  function iconButton(iconName, label, onClick, cls = 'btn icon-only') {
    const b = button('', cls, onClick, iconName);
    b.setAttribute('aria-label', label);
    b.title = label;
    return b;
  }

  // A list row: { icon | swatch, title, meta, on, dim, onClick, trail: [nodes] }.
  function row(o) {
    const r = el(o.onClick ? 'button' : 'div', 'row' + (o.on ? ' on' : '') + (o.dim ? ' dim' : ''));
    if (o.onClick) {
      r.type = 'button';
      r.addEventListener('click', o.onClick);
    }
    if (o.swatch || o.icon) {
      const lead = el('span', 'row-lead');
      if (o.swatch) {
        const sw = el('span', 'swatch');
        sw.style.background = o.swatch;
        lead.append(sw);
      } else lead.append(icon(o.icon, 18));
      if (o.leadColour) {
        lead.style.background = `color-mix(in srgb, ${o.leadColour} 22%, transparent)`;
        lead.style.color = o.leadColour;
      }
      r.append(lead);
    }
    const main = el('span', 'row-main');
    main.append(el('span', 'row-title', o.title));
    if (o.meta) main.append(el('span', 'row-meta', o.meta));
    main.querySelectorAll('span').forEach((s) => (s.style.display = 'block'));
    r.append(main);
    const trail = el('span', 'row-trail');
    for (const t of o.trail || []) trail.append(t);
    if (o.chevron) trail.append(icon('next', 18));
    if (trail.childNodes.length) r.append(trail);
    return r;
  }

  const section = (title) => el('h4', 'section-title', title);

  // show(value) -> the text people see (e.g. "24 cm").
  function slider(label, value, min, max, step, show, onInput) {
    const wrap = el('label', 'field');
    const top = el('div', 'field-label');
    const val = el('span', 'field-value', show(value));
    top.append(el('span', null, label), val);
    const input = el('input');
    input.type = 'range';
    input.min = min;
    input.max = max;
    input.step = step;
    input.value = value;
    const fill = () => input.style.setProperty('--p', `${((Number(input.value) - min) / (max - min)) * 100}%`);
    fill();
    input.addEventListener('input', () => {
      const v = Number(input.value);
      val.textContent = show(v);
      fill();
      onInput(v);
    });
    wrap.append(top, slide(input));
    return wrap;
  }
  // A slider moves only when a finger goes sideways on it, from where it was: not when it is touched, nor when the page is
  // scrolled over it. (The phone's own would jump to the finger.)
  function slide(input) {
    const box = el('span', 'slide');
    let d = null;
    box.addEventListener('pointerdown', (e) => {
      if (!d) d = { id: e.pointerId, x: e.clientX, y: e.clientY, was: Number(input.value), on: false };
    });
    box.addEventListener('pointermove', (e) => {
      if (!d || d.id !== e.pointerId) return;
      if (!d.on) {
        const [x, y] = [Math.abs(e.clientX - d.x), Math.abs(e.clientY - d.y)];
        if (y > 8 && y >= x) d = null;
        if (!d || x < 8) return;
        d.on = true;
        d.x = e.clientX;
        box.setPointerCapture(e.pointerId);
      }
      const { min, max } = input;
      input.value = d.was + ((e.clientX - d.x) / (box.clientWidth - 24)) * (max - min); // it rounds to its own steps
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    for (const end of ['pointerup', 'pointercancel']) box.addEventListener(end, (e) => d && d.id === e.pointerId && (d = null));
    box.append(input);
    return box;
  }

  // Something that slides, asleep until it's tapped, so a finger scrolling over it changes nothing. It sleeps again when
  // something else is touched (not the scene, Play or Undo).
  //   arm(node, box, from = 0) → on(): is it awake? box: gets the look (.asleep / .awake); from: taps above this height don't count
  let awake = null;
  document.addEventListener('pointerdown', (e) => {
    if (awake && !awake.contains(e.target) && !e.target.closest('#stage, .maker-transport, .undo, .curve-track')) sleep();
  }, true);
  function sleep() {
    if (awake) awake.classList.replace('awake', 'asleep');
    awake = null;
  }
  function arm(node, box, from = 0) {
    box.classList.add('tap-first', 'asleep');
    let down = null;
    node.addEventListener('pointerdown', (e) => (down = awake !== box && e.clientY - node.getBoundingClientRect().top >= from ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null));
    node.addEventListener('pointercancel', () => (down = null));
    node.addEventListener('pointerup', (e) => {
      if (!down || down.id !== e.pointerId || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return;
      down = null;
      sleep();
      awake = box;
      box.classList.replace('asleep', 'awake');
    });
    return () => awake === box;
  }

  // An on / off switch with its label.
  function toggle(label, on, onChange) {
    const wrap = el('label', 'switch');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = on;
    box.addEventListener('change', () => onChange(box.checked));
    wrap.append(box, el('span', null, label));
    return wrap;
  }

  function colourField(label, value, onInput) {
    const wrap = el('label', 'field colour-field');
    wrap.append(el('div', 'field-label', label));
    const input = el('input');
    input.type = 'color';
    input.value = value;
    input.addEventListener('input', () => onInput(input.value));
    wrap.append(input);
    return wrap;
  }

  // options: [[value, text], …]
  function chips(label, options, value, onPick) {
    const wrap = el('div', 'field');
    if (label) wrap.append(el('div', 'field-label', label));
    const r = el('div', 'chips');
    const set = (v) => r.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c.dataset.v === String(v)));
    for (const [v, text] of options) {
      const c = button(text, 'chip', () => {
        set(v);
        onPick(v);
      });
      c.dataset.v = String(v);
      r.append(c);
    }
    set(value);
    wrap.append(r);
    return wrap;
  }

  // A segmented control: [[value, text], …].
  function seg(options, value, onPick, label) {
    const r = el('div', 'seg');
    r.setAttribute('role', 'group');
    if (label) r.setAttribute('aria-label', label);
    const set = (v) => r.querySelectorAll('button').forEach((c) => c.classList.toggle('on', c.dataset.v === String(v)));
    for (const [v, text] of options) {
      const c = button(text, '', () => {
        set(v);
        onPick(v);
      });
      c.dataset.v = String(v);
      r.append(c);
    }
    set(value);
    r.set = set;
    return r;
  }

  // Press and hold: fn runs while the finger is still down, and the tap at the end of it doesn't count.
  function hold(node, fn) {
    let timer = 0;
    let at = null;
    let held = false;
    const stop = () => clearTimeout(timer);
    node.style.webkitTouchCallout = 'none';
    node.addEventListener('pointerdown', (e) => {
      held = false;
      at = [e.clientX, e.clientY];
      stop();
      timer = setTimeout(() => {
        held = true;
        fn();
      }, 480);
    });
    node.addEventListener('pointermove', (e) => at && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 10 && stop());
    for (const end of ['pointerup', 'pointercancel', 'pointerleave']) node.addEventListener(end, stop);
    node.addEventListener('contextmenu', (e) => e.preventDefault());
    node.addEventListener('click', (e) => {
      if (!held) return;
      held = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
  }

  function empty(iconName, text) {
    const e = el('div', 'empty');
    e.append(icon(iconName, 30), el('div', null, text));
    return e;
  }

  // Set a node's text only when it changes (for things updated every frame).
  function setText(node, text) {
    if (node && node.textContent !== text) node.textContent = text;
  }

  // ---- Explanations (editors/help.js), shown only when asked for. more(): what is so just now, added under it.
  function info(id, more) {
    const b = iconButton('info', `About: ${DM.Help[id].title}`, (e) => {
      e.preventDefault(); // it may be inside a switch's label
      e.stopPropagation();
      const h = DM.Help[id];
      const body = el('div', 'about');
      body.append(el('p', null, h.text));
      if (h.list) {
        const list = el('dl');
        for (const [what, does] of h.list) list.append(el('dt', null, what), el('dd', null, does));
        body.append(list);
      }
      for (const t of [h.tip, more && more()]) if (t) body.append(el('p', null, t));
      DM.Ask.card({ title: h.title, body, yes: null, no: 'OK' });
    }, 'info');
    b.dataset.about = id;
    return b;
  }
  // The same, put where it belongs on a switch, a choice, a slider or a heading; beside anything else. Gives what to show.
  function about(node, id, more) {
    const i = info(id, more);
    const label = node.matches('.field') && node.querySelector('.field-label');
    if (label) label.append(i);
    else if (node.matches('.switch, .section-title, .btn-row')) node.append(i);
    else {
      const r = el('div', 'with-info');
      r.append(node, i);
      return r;
    }
    return node;
  }

  // ---- More to choose, folded away under its name until it's wanted. Open ones stay open while the app does.
  //   fold('loop', 'Loop', (body) => …, { about, control })     filled when it's opened; about: an explanation;
  //   control: what goes with it on the same line (a `flip`, or a few words). Every one of these lines is laid out the
  // same: its name, the control, the “i”, the arrow, each in its own place whether the others are there or not.
  const opened = new Set();
  function fold(id, label, fill, o = {}) {
    const wrap = el('div', 'fold');
    wrap.dataset.fold = id;
    const body = el('div', 'fold-body');
    const head = el('div', 'fold-head');
    const press = () => {
      if (!fill) return;
      if (opened.has(id)) opened.delete(id);
      else opened.add(id);
      show();
      if (opened.has(id)) (body.offsetHeight > 260 ? head : wrap).scrollIntoView({ block: body.offsetHeight > 260 ? 'start' : 'nearest', behavior: 'smooth' });
    };
    const b = button(label, 'fold-btn', press);
    const arrow = iconButton('next', label, press, 'fold-arrow'); // the same thing, where the eye looks for it
    arrow.disabled = b.disabled = !fill; // nothing more to it: the line alone
    arrow.tabIndex = -1;
    arrow.setAttribute('aria-hidden', 'true');
    const show = () => {
      const on = !!fill && opened.has(id);
      wrap.classList.toggle('open', on);
      b.setAttribute('aria-expanded', on);
      body.hidden = !on;
      body.replaceChildren();
      if (on) fill(body);
    };
    const tell = el('span', 'fold-info');
    if (o.about) tell.append(info(o.about, o.more));
    head.append(b, ...(o.control ? [o.control] : []), tell, arrow);
    wrap.append(head, body);
    show();
    return wrap;
  }
  // A switch by itself, for such a line (its name is there already).
  function flip(label, on, onChange) {
    const wrap = toggle(label, on, onChange);
    wrap.classList.add('bare');
    wrap.querySelector('span').remove();
    wrap.querySelector('input').setAttribute('aria-label', label);
    return wrap;
  }
  // *Add/Swap*, the same on every block of a routine: pictures or tiles to choose from, put in its place or straight after it.
  //   addSwap((how) => the things to choose, how: 'swap' | 'add')
  let swapping = 'swap';
  const addSwap = (things) => fold('block-swap', 'Add/Swap', (box) => {
    const list = el('div', 'add-swap');
    const fill = () => list.replaceChildren(things(swapping));
    const how = seg([['swap', 'Swap this one'], ['add', 'Add after it']], swapping, (v) => {
      swapping = v;
      fill();
    }, 'Swap or add');
    how.id = 'add-swap';
    box.append(how, list);
    fill();
  });
  // Opened from elsewhere (and by the smoke test).
  fold.open = (...ids) => ids.forEach((id) => opened.add(id));
  fold.close = () => opened.clear();

  const show = {
    cm: (v) => `${Math.round(v * 100)} cm`,
    cm2: (v) => `${Math.round(v * 200)} cm`, // a radius or half size, shown as the full width
    m: (v) => `${v.toFixed(1)} m`,
    pc: (v) => `${Math.round(v * 100)}%`,
    deg2: (v) => `${Math.round(v * 2)}°`, // a half angle, shown as the full beam
  };
  const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  // A pad to tap in time. `read()` is taken as the finger comes down, and used once it's sure it was a tap: a finger that goes
  // on to scroll the page isn't one.
  function tapPad(pad, read, tapped) {
    let down = null;
    pad.addEventListener('pointerdown', (e) => (down = { id: e.pointerId, x: e.clientX, y: e.clientY, value: read() }));
    pad.addEventListener('pointercancel', () => (down = null));
    pad.addEventListener('pointerup', (e) => {
      const d = down;
      down = null;
      if (d && d.id === e.pointerId && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 10) tapped(d.value);
    });
    pad.addEventListener('click', (e) => e.detail === 0 && tapped(read())); // from a keyboard
    return pad;
  }

  DM.UI = {
    info, about, fold, addSwap, flip, tapPad, slide, arm, hold, el, icon, button, iconButton, row, section, slider, toggle, colourField, chips, seg, empty, setText, show, time };
})();
