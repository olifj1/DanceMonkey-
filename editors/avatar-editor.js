// The Dancer screen, in the studio and as a place of its own (mode 'dancer', from the Routines page):
// the dancer's colours and clothes (editors/dressing.js), what the dancer does meanwhile, and more under ⋯.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Editors) return; // the scene failed to start

  const { el, button, iconButton, section, seg } = DM.UI;

  const isOpen = () => DM.Editors.isOpen('avatar') || (App.state.mode === 'dancer' && DM.Deck.isOpen('dancer'));

  function bar(barEl) {
    barEl.append(
      DM.Deck.titleBlock('Dancer', DM.DanceDancer.own() ? 'Just this routine' : 'Your usual one'),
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

  // Who dances: shown once there is more than one character.
  const choices = el('div', 'dancer-choices');
  async function showChoices() {
    const all = await DM.Dancers.list();
    if (all.length < 2) return;
    choices.replaceChildren(section('Who dances'), seg(all.map((c) => [c.id, c.name]), DM.Dancers.id(), (id) => {
      DM.Sheet.close();
      DM.Dancers.choose(id);
    }, 'Who dances'));
  }

  function openOptions() {
    DM.Sheet.open({
      id: 'avatar-options',
      title: 'More',
      sub: 'The whole dancer',
      icon: 'user',
      render(b) {
        b.append(choices);
        showChoices();
        // On its own there is no routine to take the lights from.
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
        if (dance) {
          const own = DM.DanceDancer.own();
          b.append(section('In this routine'), el('p', 'hint', own
            ? 'This routine has its own dancer. Changes here don’t touch your other routines.'
            : 'This routine has your usual dancer. Change something and it gets its own.'));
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
        b.append(
          button('Back to the first look', 'btn wide', async () => {
            if (!(await DM.Ask.sure('Go back to the first look?', { text: 'Your clothes and saved looks stay in the lists.', yes: 'Go back' }))) return;
            await DM.Wardrobe.reset();
            DM.Sheet.close();
          }, 'reset')
        );
      },
    });
  }

  const look = () => DM.Dressing.look();
  const screen = {
    label: 'Dancer',
    icon: 'user',
    accent: '#a78bfa',
    bar,
    render: (body) => DM.Dressing.render(body),
    enter: () => look(),
    again: look,
    leave() {
      DM.MovePicker.stop();
      if (App.state.mode === 'make') App.frame('dancer');
    },
  };
  DM.Editors.register({ ...screen, id: 'avatar', order: 20 });
  DM.Editors.register({ ...screen, id: 'dancer', mode: 'dancer' });

  App.on((what) => {
    if (!isOpen()) return;
    if (what === 'dancer') {
      look();
      DM.Editors.render();
    }
    if (what === 'wardrobe' || what === 'dance-dancer') DM.Editors.render();
    if (what === 'pose') DM.Deck.renderBar();
  });
})();
