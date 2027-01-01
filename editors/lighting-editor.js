// Lighting editor: the spotlights (tap a lamp in the scene, or in the list),
// the soft fill light and the backdrop colour, each in its own sheet.
// The left and right spotlights change together, mirrored, unless
// "Both sides" is off. Above them, the saved lights (game/lights.js) as pictures: the dance follows the
// one chosen; its own changes can be saved under a name, or into the light they started from.
//   DM.LightingEditor.forDance(bodyEl)   the open dance's lights: the Library's Lights inside a dance
//   DM.LightingEditor.lamps(bodyEl)      only the lamps and colours, for a saved light (the Library outside one)
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Editors) return; // the scene failed to start
  const { el, button, row, section, slider, toggle, colourField } = DM.UI;
  const { m, pc, deg2 } = DM.UI.show;

  const setup = () => DM.StageSetup.of(DM.Project.active());

  // Follow another light: asks first if this dance's own changes would go.
  async function follow(id) {
    if (setup().changed && !(await DM.Ask.sure('Change the lights?', { text: 'Your light changes to this routine will go, unless you save them first.', yes: 'Change them' }))) return;
    App.chooseLook(id);
    DM.Editors.render();
  }

  // This dance's lights: follow a saved one, or change them here.
  function forDance(body) {
    const now = setup();
    const light = DM.Lights.get(now.look);
    body.append(DM.UI.about(section('Lights'), 'my-lights'), DM.LightCards.grid({
      on: now.look,
      pick: (id) => (id !== now.look || now.changed) && follow(id),
      hold: (id) => DM.LightCards.menu(id, { done: () => DM.Editors.render() }),
    }));
    const keep = el('div', 'btn-row lights-keep');
    keep.hidden = !now.changed;
    // Kept under a name, the dance follows it from now on.
    keep.append(button('Save as new', 'btn primary', async () => {
      const made = await DM.LightCards.save(App.lighting);
      if (made) App.chooseLook(made.id);
      DM.Editors.render();
    }, 'plus'));
    // Or into the light it follows, a preset too (game/lights.js keeps the original).
    const others = DM.Lights.uses(light.id).length;
    keep.append(button(`Change “${light.name}”`, 'btn', async () => {
      if ((others || light.builtIn || light.app) && !(await DM.Ask.sure(`Change “${light.name}”?`, { text: `It changes in every routine that uses it.${light.builtIn || light.app ? ' You can go back to the original: hold its picture.' : ''}`, yes: 'Change it' }))) return;
      DM.Lights.change(light.id, App.lighting);
      App.chooseLook(light.id);
      DM.Editors.render();
    }, 'check'));
    keep.append(button('Undo', 'btn', async () => {
      if (!(await DM.Ask.sure('Undo your light changes?', { yes: 'Undo them' }))) return;
      App.resetLighting();
      DM.Editors.render();
    }, 'reset'));
    body.append(keep, DM.UI.fold('lamps', 'Light options', lamps));
  }
  App.on((what) => {
    if (what !== 'lighting' || !DM.Library.isOpen('lights')) return;
    const keep = document.querySelector('.lights-keep');
    if (keep && setup().changed) keep.hidden = false;
  });

  // The lamps, the soft light, the backdrop and the ring: changes whatever lighting is on the stage.
  function lamps(body) {
    const L = App.lighting;
    body.append(section('Spotlights'));
    const list = el('div', 'list');
    for (const light of L.lights) {
      const sw = el('label', 'switch-mini');
      const onOff = el('input');
      onOff.type = 'checkbox';
      onOff.checked = light.on;
      onOff.setAttribute('aria-label', `${light.name} on`);
      onOff.addEventListener('click', (e) => e.stopPropagation());
      onOff.addEventListener('change', () => {
        light.on = onOff.checked;
        App.lightingChanged();
        DM.Editors.render(true);
      });
      sw.append(onOff);
      sw.addEventListener('click', (e) => e.stopPropagation());
      const r = row({
        swatch: light.colour,
        title: light.name,
        meta: light.on ? `${Math.round(light.brightness * 100)}% · beam ${Math.round(light.beam * 2)}°` : 'Off',
        on: App.state.selectedLight === light.id,
        dim: !light.on,
        onClick: () => App.selectLight(light.id),
        trail: [sw],
      });
      r.dataset.light = light.id;
      list.append(r);
    }
    body.append(list, section('Scene'));
    const scene = el('div', 'list');
    scene.append(
      row({ icon: 'sun', title: 'Fill light', meta: `${Math.round(L.ambient * 100)}% `, onClick: fillSheet, chevron: true }),
      row({ swatch: L.backdrop, title: 'Backdrop', meta: 'The colour of the stage', onClick: () => colourSheet('backdrop', 'Backdrop', 'The curved wall and floor'), chevron: true }),
      row({ swatch: L.ring, title: 'Floor ring', meta: 'The bright line on the floor', onClick: () => colourSheet('ring', 'Floor ring', 'The bright line on the floor'), chevron: true })
    );
    body.append(scene);
  }

  function fillSheet() {
    const L = App.lighting;
    DM.Sheet.open({
      id: 'fill',
      title: 'Fill light',
      sub: 'Soft light from everywhere',
      icon: 'sun',
      about: 'fill',
      render(b) {
        b.append(
          slider('Brightness', L.ambient, 0, 1, 0.01, pc, (v) => {
            L.ambient = v;
            App.lightingChanged();
          }),
          colourField('Colour', L.ambientColour, (v) => {
            L.ambientColour = v;
            App.lightingChanged();
          })
        );
      },
      onClose: () => DM.Editors.render(true),
    });
  }
  function colourSheet(what, title, sub) {
    const L = App.lighting;
    DM.Sheet.open({
      id: what,
      title,
      sub,
      swatch: L[what],
      render(b) {
        b.append(
          colourField('Colour', L[what], (v) => {
            L[what] = v;
            App.lightingChanged();
          })
        );
      },
      onClose: () => DM.Editors.render(true),
    });
  }

  function lightSheet(light) {
    DM.Sheet.open({
      id: 'light',
      title: light.name,
      sub: light.pair && App.state.bothLights ? 'Both sides change together' : 'This lamp',
      swatch: light.colour,
      onClose: () => App.selectLight(null),
      render(b) {
        const targets = () => App.lightTargets(light);
        // Change a field on this light (and its pair), mirroring left / right values.
        const change = (apply) => {
          for (const t of targets()) apply(t, t === light ? 1 : -1);
          App.lightingChanged();
        };
        const flags = el('div', 'switches');
        flags.append(
          toggle('On', light.on, (on) => change((t) => (t.on = on))),
          toggle('Shadows', light.shadows, (on) => change((t) => (t.shadows = on)))
        );
        if (light.pair) flags.append(DM.UI.about(toggle('Both sides', App.state.bothLights, (on) => (App.state.bothLights = on)), 'both-sides'));
        b.append(flags);
        b.append(
          colourField('Colour', light.colour, (v) => change((t) => (t.colour = v))),
          slider('Brightness', light.brightness, 0, 2, 0.01, pc, (v) => change((t) => (t.brightness = v))),
          slider('Beam width', light.beam, 4, 60, 0.5, deg2, (v) => change((t) => (t.beam = v))),
          slider('Soft edge', light.softness, 0, 1, 0.01, pc, (v) => change((t) => (t.softness = v)))
        );
        b.append(DM.UI.fold('lamp-place', 'Position options', (box) => {
          box.append(section('Where the lamp hangs'));
          box.append(
            slider('Left / right', light.pos[0], -4, 4, 0.05, m, (v) => change((t, side) => (t.pos[0] = v * side))),
            slider('Height', light.pos[1], 0.5, 6, 0.05, m, (v) => change((t) => (t.pos[1] = v))),
            slider('Back / front', light.pos[2], -4, 4, 0.05, m, (v) => change((t) => (t.pos[2] = v)))
          );
          box.append(section('Where it points'));
          box.append(
            slider('Left / right', light.aim[0], -2, 2, 0.02, m, (v) => change((t, side) => (t.aim[0] = v * side))),
            slider('Height', light.aim[1], 0, 2, 0.02, m, (v) => change((t) => (t.aim[1] = v)))
          );
        }));
      },
    });
  }

  App.on((what) => {
    if (what !== 'light-select' || !App.lampsOpen()) return;
    const light = App.state.selectedLight && App.lightById(App.state.selectedLight);
    if (light) lightSheet(light);
    else if (DM.Sheet.isOpen('light')) DM.Sheet.close();
    DM.Editors.render(true);
  });
  // The lighting is another one now (undone): the page of a lamp shows that one's.
  function again() {
    const id = App.state.selectedLight;
    if (DM.Sheet.isOpen('light')) {
      App.selectLight(null);
      App.selectLight(id);
      return;
    }
    if (DM.Sheet.isOpen()) DM.Sheet.render();
    DM.Editors.render(true);
  }
  DM.LightingEditor = { lamps, forDance, follow, again };
})();
