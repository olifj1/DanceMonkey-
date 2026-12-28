// Avatar editor, in the studio and as a place of its own (mode 'dancer', from the start screen
// and the dance list). With a character: her colours and clothes (editors/dressing.js). With the
// shape avatar (chosen under the … button): tap a part (on the avatar or in the list) and its sheet opens
// with its colour, size and position. Left and right parts change together
// unless "Both sides" is off.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Editors) return; // the scene failed to start

  const { el, button, iconButton, section, slider, toggle, colourField, seg } = DM.UI;
  const GROUPS = ['Body', 'Face', 'Hair', 'Clothes'];

  // Slider settings per shape kind. show: how the value is written for people.
  const { cm, cm2, pc } = DM.UI.show;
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

  const isOpen = () => DM.Editors.isOpen('avatar') || (App.state.mode === 'dancer' && DM.Deck.isOpen('dancer'));

  function bar(barEl) {
    const shapes = DM.Dancers.isShapes();
    barEl.append(
      DM.Deck.titleBlock('Dancer', shapes ? 'Tap a part to change it' : DM.DanceDancer.own() ? 'Just this dance' : 'Your usual one'),
      seg([['stand', 'Stand'], ['tpose', 'T-pose'], ['dance', 'Moves']], App.state.pose, (v) => {
        if (v !== 'dance') {
          DM.MovePicker.stop();
          App.setPose(v);
          return;
        }
        if (!DM.MovePicker.playing()) DM.MovePicker.play(DM.Moves.list()[0].id);
        DM.MovePicker.open();
        App.frame('dancer'); // all of her, to see her dance; choosing a part looks at it again
      }, 'What the dancer does'),
      iconButton('more', 'More', openOptions)
    );
  }

  // Who dances: every built-in character, then the shape avatar.
  const choices = el('div', 'dancer-choices');
  async function showChoices() {
    const all = [...(await DM.Dancers.list()), { id: DM.Dancers.SHAPES, name: 'Shapes' }];
    choices.replaceChildren(seg(all.map((c) => [c.id, c.name]), DM.Dancers.id(), (id) => {
      DM.Sheet.close();
      DM.Dancers.choose(id);
    }, 'Who dances'));
  }

  function render(body) {
    document.body.classList.toggle('shapes', DM.Dancers.isShapes());
    if (!DM.Dancers.isShapes()) {
      DM.Dressing.render(body);
      return;
    }
    for (const g of GROUPS) {
      const parts = App.parts.filter((p) => p.group === g);
      if (!parts.length) continue;
      body.append(section(g));
      const grid = el('div', 'part-grid');
      for (const p of parts) {
        const chip = button('', 'part-chip' + (p.show === false ? ' dim' : '') + (App.state.selected === p.id ? ' on' : ''), () => App.select(p.id));
        chip.dataset.part = p.id;
        const sw = el('span', 'swatch');
        sw.style.background = p.colour;
        chip.append(sw, el('span', null, p.name));
        grid.append(chip);
      }
      body.append(grid);
    }
  }

  function openOptions() {
    DM.Sheet.open({
      id: 'avatar-options',
      title: 'More',
      sub: 'The whole dancer',
      icon: 'user',
      render(b) {
        b.append(section('Who dances'), choices);
        showChoices();
        // On its own there is no dance to take the lights from.
        if (App.state.mode === 'dancer') {
          b.append(section('Lights here'), DM.LightCards.grid({
            on: DM.StageSetup.of(null).look,
            pick(id) {
              DM.Lights.setDressing(id);
              DM.Sheet.render();
            },
          }));
        }
        const dance = DM.DanceDancer.open();
        if (dance && !DM.Dancers.isShapes()) {
          const own = DM.DanceDancer.own();
          b.append(section('In this dance'), el('p', 'hint', own
            ? 'This dance has its own dancer. Changes here don’t touch your other dances.'
            : 'This dance has your usual dancer. Change something and it gets its own.'));
          if (own) {
            const done = (what) => async () => {
              await what();
              DM.Sheet.close();
            };
            b.append(
              button('Make this my usual dancer', 'btn wide', done(DM.DanceDancer.makeUsual), 'check'),
              button('Back to my usual dancer', 'btn wide', done(DM.DanceDancer.asUsual), 'reset')
            );
          }
        }
        if (!DM.Dancers.isShapes()) {
          b.append(
            el('p', 'hint', 'Shapes is a dancer you build yourself from simple parts.'),
            button('Back to the first look', 'btn wide', async () => {
              if (!(await DM.Ask.sure('Go back to the first look?', { text: 'Your clothes and saved looks stay in the lists.', yes: 'Go back' }))) return;
              await DM.Wardrobe.reset();
              DM.Sheet.close();
            }, 'reset')
          );
          return;
        }
        if (App.hasPreviousAvatar()) {
          b.append(
            button('Swap with the previous avatar', 'btn wide', async () => {
              if (await DM.Ask.sure('Swap to your old dancer?', { text: 'You can swap back the same way.', yes: 'Swap' })) App.swapPreviousAvatar();
            }, 'refresh')
          );
        }
        b.append(
          el('p', 'hint', 'Every part can be changed: tap it on the avatar or in the list.'),
          button('Reset the whole avatar', 'btn danger wide', async () => {
            if (await DM.Ask.sure('Put every part back to how it started?', { text: 'This can’t be undone.', yes: 'Put it back', danger: true })) App.resetAvatar();
          }, 'reset')
        );
      },
    });
  }

  function partSheet(part) {
    DM.Sheet.open({
      id: 'part',
      title: part.name,
      sub: `${part.group}${part.pair ? ' · left and right' : ''}`,
      swatch: part.colour,
      onClose: () => App.select(null),
      render(b) {
        const targets = () => App.editTargets(part);
        const flags = el('div', 'switches');
        flags.append(
          toggle('Show', part.show !== false, (on) => {
            targets().forEach((t) => {
              t.show = on;
              App.partChanged(t, { shape: false });
            });
            DM.Editors.render();
          })
        );
        if (part.pair) flags.append(toggle('Both sides', App.state.bothSides, (on) => (App.state.bothSides = on)));
        b.append(flags);
        b.append(
          colourField('Colour', part.colour, (value) => {
            targets().forEach((t) => {
              t.colour = value;
              App.partChanged(t, { shape: false });
            });
            const sw = document.querySelector('#sheet-icon .swatch');
            if (sw) sw.style.background = value;
          })
        );
        b.append(section('Size'));
        for (const s of SIZE[part.kind] || []) {
          b.append(
            slider(s.label, part[s.f], s.min, s.max, s.step, s.show, (v) => {
              targets().forEach((t) => {
                t[s.f] = v;
                App.partChanged(t);
              });
            })
          );
        }
        if (part.at) {
          b.append(section('Position'));
          for (const p of POSITION) {
            b.append(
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
        b.append(button('Reset this part', 'btn wide', () => App.resetPart(part), 'reset'));
      },
    });
  }

  // Choosing colours for the shape avatar needs plain white light; otherwise the dance's stage stays.
  const light = () => App.useLighting(DM.Dancers.isShapes() ? () => DM.Looks.plain() : null);

  const look = () => (DM.Dancers.isShapes() ? App.frame('dancer') : DM.Dressing.look());
  const screen = {
    label: 'Dancer',
    icon: 'user',
    accent: '#a78bfa',
    bar,
    render,
    enter() {
      light();
      look();
    },
    again: look,
    leave() {
      DM.MovePicker.stop();
      App.useLighting(null);
      App.select(null);
      if (App.state.mode === 'make') App.frame('dancer');
    },
  };
  DM.Editors.register({ ...screen, id: 'avatar', order: 20 });
  DM.Editors.register({ ...screen, id: 'dancer', mode: 'dancer' });

  App.on((what) => {
    if (!isOpen()) return;
    if (what === 'dancer') {
      light();
      look();
      App.select(null);
      DM.Editors.render();
    }
    if (what === 'wardrobe' || what === 'dance-dancer') DM.Editors.render();
    if (what === 'select') {
      const part = App.state.selected && App.partById(App.state.selected);
      if (part) partSheet(part);
      else if (DM.Sheet.isOpen('part')) DM.Sheet.close();
      DM.Deck.render();
    }
    if (what === 'pose') DM.Deck.renderBar();
  });
})();
