// Lighting editor: the spotlights (tap a lamp in the scene, or pick it from
// the list), the soft fill light and the backdrop colour.
// The left and right spotlights change together, mirrored, unless
// "Both sides" is off.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App) return; // the scene failed to start
  const { el, button, slider, toggle, colourField } = DM.UI;
  const { m, pc, deg2 } = DM.UI.show;

  function listPage(panel) {
    const L = App.lighting;
    panel.append(el('p', 'hint', 'Tap a lamp in the scene, or choose one here.'));
    panel.append(el('h4', 'group', 'Spotlights'));
    for (const light of L.lights) {
      const row = el('div', 'part-row' + (light.on ? '' : ' hidden-part'));
      const pick = button('', 'part-pick', () => App.selectLight(light.id));
      const sw = el('span', 'swatch');
      sw.style.background = light.colour;
      pick.append(sw, el('span', 'part-name', light.name));
      const onOff = button(light.on ? 'Turn off' : 'Turn on', 'eye', () => {
        light.on = !light.on;
        App.lightingChanged();
        DM.Editors.render();
      });
      row.append(pick, onOff);
      panel.append(row);
    }

    panel.append(el('h4', 'group', 'Fill light'));
    panel.append(
      slider('Brightness', L.ambient, 0, 1, 0.01, pc, (v) => {
        L.ambient = v;
        App.lightingChanged();
      }),
      colourField('Colour', L.ambientColour, (v) => {
        L.ambientColour = v;
        App.lightingChanged();
      })
    );
    panel.append(el('h4', 'group', 'Backdrop'));
    panel.append(
      colourField('Colour', L.backdrop, (v) => {
        L.backdrop = v;
        App.lightingChanged();
      })
    );
    panel.append(
      button('Reset all lighting', 'danger wide', () => {
        if (confirm('Put all the lighting back to how it started?')) App.resetLighting();
      })
    );
  }

  function lightPage(panel, light) {
    panel.append(
      button('‹ All lights', 'back', () => App.selectLight(null)),
      el('h3', 'part-title', light.name)
    );
    const targets = () => App.lightTargets(light);
    // Change a field on this light (and its pair), mirroring left / right values.
    const change = (apply) => {
      for (const t of targets()) apply(t, t === light ? 1 : -1);
      App.lightingChanged();
    };

    const flags = el('div', 'toggles');
    flags.append(
      toggle('On', light.on, (on) => change((t) => (t.on = on))),
      toggle('Shadows', light.shadows, (on) => change((t) => (t.shadows = on)))
    );
    if (light.pair) flags.append(toggle('Both sides', App.state.bothLights, (on) => (App.state.bothLights = on)));
    panel.append(flags);

    panel.append(
      colourField('Colour', light.colour, (v) => change((t) => (t.colour = v))),
      slider('Brightness', light.brightness, 0, 2, 0.01, pc, (v) => change((t) => (t.brightness = v))),
      slider('Beam width', light.beam, 4, 60, 0.5, deg2, (v) => change((t) => (t.beam = v))),
      slider('Soft edge', light.softness, 0, 1, 0.01, pc, (v) => change((t) => (t.softness = v)))
    );

    panel.append(el('h4', 'group', 'Where the lamp hangs'));
    panel.append(
      slider('Left / right', light.pos[0], -4, 4, 0.05, m, (v) => change((t, side) => (t.pos[0] = v * side))),
      slider('Height', light.pos[1], 0.5, 6, 0.05, m, (v) => change((t) => (t.pos[1] = v))),
      slider('Back / front', light.pos[2], -4, 4, 0.05, m, (v) => change((t) => (t.pos[2] = v)))
    );
    panel.append(el('h4', 'group', 'Where it points'));
    panel.append(
      slider('Left / right', light.aim[0], -2, 2, 0.02, m, (v) => change((t, side) => (t.aim[0] = v * side))),
      slider('Height', light.aim[1], 0, 2, 0.02, m, (v) => change((t) => (t.aim[1] = v)))
    );
  }

  DM.Editors.register({
    id: 'lighting',
    label: 'Lighting',
    // Pull the camera back so the lamps are in view (they hang above and in front).
    enter: () => App.state.mode === 'make' && App.frame('rig'),
    leave: () => App.frame('dancer'),
    render(panel) {
      const light = App.state.selectedLight && App.lightById(App.state.selectedLight);
      if (light) lightPage(panel, light);
      else listPage(panel);
      panel.scrollTop = 0;
    },
  });

  App.on((what) => {
    if (what === 'light-select' && DM.Editors.isOpen('lighting')) DM.Editors.render();
    if (what === 'mode' && DM.Editors.isOpen('lighting')) App.frame(App.state.mode === 'make' ? 'rig' : 'dancer');
  });
})();
