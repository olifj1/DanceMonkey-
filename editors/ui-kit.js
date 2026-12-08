// Small building blocks shared by the editors, so every panel looks and
// behaves the same: labelled sliders, toggles, chips, colour fields.
(function () {
  const DM = (window.DM = window.DM || {});

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function button(text, cls, onClick) {
    const b = el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  // show(value) -> the text people see (e.g. "24 cm").
  function slider(label, value, min, max, step, show, onInput) {
    const wrap = el('label', 'field');
    const top = el('div', 'field-label');
    const val = el('span', 'field-value', show(value));
    top.append(document.createTextNode(label), val);
    const input = el('input');
    input.type = 'range';
    input.min = min;
    input.max = max;
    input.step = step;
    input.value = value;
    input.addEventListener('input', () => {
      const v = Number(input.value);
      val.textContent = show(v);
      onInput(v);
    });
    wrap.append(top, input);
    return wrap;
  }

  function toggle(label, on, onChange) {
    const wrap = el('label', 'toggle');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = on;
    box.addEventListener('change', () => onChange(box.checked));
    wrap.append(box, el('span', null, label));
    return wrap;
  }

  function colourField(label, value, onInput) {
    const wrap = el('label', 'field');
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
    const row = el('div', 'chips');
    const set = (v) => row.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c.dataset.v === String(v)));
    for (const [v, text] of options) {
      const c = button(text, 'chip', () => {
        set(v);
        onPick(v);
      });
      c.dataset.v = String(v);
      row.append(c);
    }
    set(value);
    wrap.append(row);
    return wrap;
  }

  const show = {
    cm: (v) => `${Math.round(v * 100)} cm`,
    cm2: (v) => `${Math.round(v * 200)} cm`, // a radius or half size, shown as the full width
    m: (v) => `${v.toFixed(1)} m`,
    pc: (v) => `${Math.round(v * 100)}%`,
    deg2: (v) => `${Math.round(v * 2)}°`, // a half angle, shown as the full beam
  };

  DM.UI = { el, button, slider, toggle, colourField, chips, show };
})();
