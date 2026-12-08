// Avatar editor: pick a part (tap it on the avatar or in the list), then
// change its colour, size and position. Left and right parts change together
// unless "Both sides" is off.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App) return; // the scene failed to start

  const GROUPS = ['Body', 'Face', 'Hair', 'Clothes'];

  // Slider settings per shape kind. show: how the value is written for people.
  const cm2 = (v) => `${Math.round(v * 200)} cm`; // radius or half size, shown as full width
  const cm = (v) => `${Math.round(v * 100)} cm`;
  const pc = (v) => `${Math.round(v * 100)}%`;
  const SIZE = {
    limb: [
      { f: 'r1', label: 'Thickness at the joint', min: 0.01, max: 0.15, step: 0.002, show: cm2 },
      { f: 'r2', label: 'Thickness at the end', min: 0.01, max: 0.15, step: 0.002, show: cm2 },
      { f: 'start', label: 'Starts', min: -0.3, max: 1, step: 0.01, show: pc },
      { f: 'end', label: 'Ends', min: 0, max: 1.3, step: 0.01, show: pc },
    ],
    blob: [
      { f: 'rx', label: 'Width', min: 0.005, max: 0.3, step: 0.002, show: cm2 },
      { f: 'ry', label: 'Height', min: 0.005, max: 0.3, step: 0.002, show: cm2 },
      { f: 'rz', label: 'Depth', min: 0.005, max: 0.3, step: 0.002, show: cm2 },
    ],
    box: [
      { f: 'hx', label: 'Width', min: 0.01, max: 0.3, step: 0.002, show: cm2 },
      { f: 'hy', label: 'Height', min: 0.01, max: 0.3, step: 0.002, show: cm2 },
      { f: 'hz', label: 'Depth', min: 0.01, max: 0.3, step: 0.002, show: cm2 },
      { f: 'round', label: 'Roundness', min: 0.002, max: 0.15, step: 0.002, show: cm },
    ],
    flare: [
      { f: 'rTop', label: 'Width at the top', min: 0.01, max: 0.4, step: 0.002, show: cm2 },
      { f: 'rBottom', label: 'Width at the bottom', min: 0.01, max: 0.5, step: 0.002, show: cm2 },
      { f: 'length', label: 'Length', min: 0.02, max: 0.6, step: 0.005, show: cm },
    ],
  };
  const POSITION = [
    { i: 0, label: 'Left / right', min: -0.3, max: 0.3 },
    { i: 1, label: 'Up / down', min: -0.3, max: 0.4 },
    { i: 2, label: 'Back / front', min: -0.3, max: 0.3 },
  ];

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function poseRow() {
    const row = el('div', 'chips');
    for (const [id, label] of [['stand', 'Stand'], ['tpose', 'T-pose'], ['dance', 'Dance']]) {
      const b = el('button', 'chip' + (App.state.pose === id ? ' on' : ''), label);
      b.type = 'button';
      b.addEventListener('click', () => App.setPose(id));
      row.append(b);
    }
    const wrap = el('div', 'field');
    wrap.append(el('div', 'field-label', 'Pose'), row);
    return wrap;
  }

  function listPage(panel) {
    panel.append(poseRow());
    panel.append(el('p', 'hint', 'Tap a part on the avatar, or choose one here.'));
    for (const g of GROUPS) {
      const parts = App.parts.filter((p) => p.group === g);
      if (!parts.length) continue;
      panel.append(el('h4', 'group', g));
      for (const p of parts) {
        const row = el('div', 'part-row' + (p.show === false ? ' hidden-part' : ''));
        const pick = el('button', 'part-pick');
        pick.type = 'button';
        const sw = el('span', 'swatch');
        sw.style.background = p.colour;
        pick.append(sw, el('span', 'part-name', p.name));
        pick.addEventListener('click', () => App.select(p.id));
        const eye = el('button', 'eye', p.show === false ? 'Show' : 'Hide');
        eye.type = 'button';
        eye.addEventListener('click', () => {
          p.show = p.show === false;
          App.partChanged(p, { shape: false });
          DM.Editors.render();
        });
        row.append(pick, eye);
        panel.append(row);
      }
    }
    const reset = el('button', 'danger wide', 'Reset the whole avatar');
    reset.type = 'button';
    reset.addEventListener('click', () => {
      if (confirm('Put every part back to how it started? This can’t be undone.')) App.resetAvatar();
    });
    panel.append(reset);
  }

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

  function partPage(panel, part) {
    const back = el('button', 'back', '‹ All parts');
    back.type = 'button';
    back.addEventListener('click', () => App.select(null));
    panel.append(back, el('h3', 'part-title', part.name));

    const targets = () => App.editTargets(part);
    const flags = el('div', 'toggles');
    flags.append(
      toggle('Show', part.show !== false, (on) => {
        targets().forEach((t) => {
          t.show = on;
          App.partChanged(t, { shape: false });
        });
      })
    );
    if (part.pair) {
      flags.append(
        toggle('Both sides', App.state.bothSides, (on) => {
          App.state.bothSides = on;
        })
      );
    }
    panel.append(flags);

    const colour = el('label', 'field');
    colour.append(el('div', 'field-label', 'Colour'));
    const input = el('input');
    input.type = 'color';
    input.value = part.colour;
    input.addEventListener('input', () => {
      targets().forEach((t) => {
        t.colour = input.value;
        App.partChanged(t, { shape: false });
      });
    });
    colour.append(input);
    panel.append(colour);

    panel.append(el('h4', 'group', 'Size'));
    for (const s of SIZE[part.kind] || []) {
      panel.append(
        slider(s.label, part[s.f], s.min, s.max, s.step, s.show, (v) => {
          targets().forEach((t) => {
            t[s.f] = v;
            App.partChanged(t);
          });
        })
      );
    }

    if (part.at) {
      panel.append(el('h4', 'group', 'Position'));
      for (const p of POSITION) {
        panel.append(
          slider(p.label, part.at[p.i], p.min, p.max, 0.002, cm, (v) => {
            targets().forEach((t) => {
              if (!t.at) return;
              // The other side's copy mirrors left / right.
              t.at[p.i] = t === part || p.i !== 0 ? v : -v;
              App.partChanged(t);
            });
          })
        );
      }
    }

    const reset = el('button', 'wide', 'Reset this part');
    reset.type = 'button';
    reset.addEventListener('click', () => App.resetPart(part));
    panel.append(reset);
  }

  DM.Editors.register({
    id: 'avatar',
    label: 'Avatar',
    render(panel) {
      const part = App.state.selected && App.partById(App.state.selected);
      if (part) partPage(panel, part);
      else listPage(panel);
      panel.scrollTop = 0;
    },
  });

  App.on((what) => {
    if (!DM.Editors.isOpen('avatar')) return;
    if (what === 'select' || what === 'pose') DM.Editors.render();
  });
})();
