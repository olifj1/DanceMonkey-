// Lighting editor: the spotlights (tap a lamp in the scene, or in the list),
// the soft fill light and the backdrop colour, each in its own sheet.
// The left and right spotlights change together, mirrored, unless
// "Both sides" is off.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Editors) return; // the scene failed to start
  const { el, button, iconButton, row, section, slider, toggle, colourField, chips } = DM.UI;
  const { m, pc, deg2 } = DM.UI.show;

  function bar(barEl) {
    barEl.append(
      DM.Deck.titleBlock('Lights', 'For this dance'),
      iconButton('reset', 'Undo my light changes', async () => {
        if (!setup().changed || !(await DM.Ask.sure('Undo your light changes?', { yes: 'Undo them' }))) return;
        App.resetLighting();
        DM.Editors.render();
      })
    );
  }

  const setup = () => DM.StageSetup.of(DM.Project.active());

  function render(body) {
    const L = App.lighting;
    // A look to start from; the lamps below change it for this dance.
    const now = setup();
    body.append(
      section('Ready-made lights'),
      chips(null, DM.StageSetup.choices(), now.look, async (id) => {
        if (setup().changed && !(await DM.Ask.sure('Change the lights?', { text: 'Your own light changes to this dance will go.', yes: 'Change it' }))) {
          DM.Editors.render();
          return;
        }
        App.chooseLook(id);
        DM.Editors.render();
      })
    );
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
        DM.Editors.render();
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
      row({ icon: 'sun', title: 'Fill light', meta: `${Math.round(L.ambient * 100)}% · lights everything softly`, onClick: fillSheet, chevron: true }),
      row({ swatch: L.backdrop, title: 'Backdrop', meta: 'The colour of the stage', onClick: backdropSheet, chevron: true })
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
      onClose: () => DM.Editors.render(),
    });
  }
  function backdropSheet() {
    const L = App.lighting;
    DM.Sheet.open({
      id: 'backdrop',
      title: 'Backdrop',
      sub: 'The curved wall and floor',
      swatch: L.backdrop,
      render(b) {
        b.append(
          colourField('Colour', L.backdrop, (v) => {
            L.backdrop = v;
            App.lightingChanged();
          })
        );
      },
      onClose: () => DM.Editors.render(),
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
        if (light.pair) flags.append(toggle('Both sides', App.state.bothLights, (on) => (App.state.bothLights = on)));
        b.append(flags);
        b.append(
          colourField('Colour', light.colour, (v) => change((t) => (t.colour = v))),
          slider('Brightness', light.brightness, 0, 2, 0.01, pc, (v) => change((t) => (t.brightness = v))),
          slider('Beam width', light.beam, 4, 60, 0.5, deg2, (v) => change((t) => (t.beam = v))),
          slider('Soft edge', light.softness, 0, 1, 0.01, pc, (v) => change((t) => (t.softness = v)))
        );
        b.append(section('Where the lamp hangs'));
        b.append(
          slider('Left / right', light.pos[0], -4, 4, 0.05, m, (v) => change((t, side) => (t.pos[0] = v * side))),
          slider('Height', light.pos[1], 0.5, 6, 0.05, m, (v) => change((t) => (t.pos[1] = v))),
          slider('Back / front', light.pos[2], -4, 4, 0.05, m, (v) => change((t) => (t.pos[2] = v)))
        );
        b.append(section('Where it points'));
        b.append(
          slider('Left / right', light.aim[0], -2, 2, 0.02, m, (v) => change((t, side) => (t.aim[0] = v * side))),
          slider('Height', light.aim[1], 0, 2, 0.02, m, (v) => change((t) => (t.aim[1] = v)))
        );
      },
    });
  }

  DM.Editors.register({
    id: 'lighting',
    order: 50,
    label: 'Lights',
    icon: 'spotlight',
    accent: '#fbbf24',
    bar,
    render,
    // Pull the camera back so the lamps are in view (they hang above and in front).
    enter: () => App.frame('rig'),
    leave: () => {
      App.selectLight(null);
      App.frame('dancer');
    },
  });

  App.on((what) => {
    if (what !== 'light-select' || !DM.Editors.isOpen('lighting')) return;
    const light = App.state.selectedLight && App.lightById(App.state.selectedLight);
    if (light) lightSheet(light);
    else if (DM.Sheet.isOpen('light')) DM.Sheet.close();
    DM.Editors.render();
  });
})();
