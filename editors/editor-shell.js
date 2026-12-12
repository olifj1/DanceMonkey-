// Make mode's editors are screens of the deck (editors/deck.js) in mode 'make'.
// Each editor registers with
//   DM.Editors.register({ id, label, icon, accent, bar?(barEl), render(bodyEl), flush?, enter?(), leave?() })
// and shows details in DM.Sheet.
(function () {
  const DM = window.DM;
  if (!DM.Deck) return;
  DM.Editors = {
    register: (ed) => DM.Deck.register(Object.assign({ mode: 'make' }, ed)),
    open: (id) => DM.Deck.open(id),
    render: () => DM.Deck.render(),
    renderBar: () => DM.Deck.renderBar(),
    isOpen: (id) => DM.App.state.mode === 'make' && DM.Deck.isOpen(id),
  };

  // The studio opens on the Routine when started from ?mode=play (and the first time).
  DM.Deck.pick('make', () => {
    if (DM.App.startedAs === 'play') {
      DM.App.startedAs = null;
      return 'routines';
    }
    return null;
  });

  // Screens still to be built: in the carousel, marked "Soon", so the plan is visible in the app.
  const soon = (id, label, icon, accent, order, about, items) =>
    DM.Deck.register({ id, mode: 'make', label, icon, accent, order, soon: { about, items }, render() {} });
  soon('moves', 'Moves', 'scissors', '#f472b6', 35, 'Cut dance moves out of your takes, on the beat, to use in routines.', [
    'Choose a take; its music and beat grid show under it',
    'Drag the start and end: they snap to the beat',
    'Loop it, mirror it, slow it down; the join is smoothed so it repeats cleanly',
    'Name it: it appears in Add move, next to the test moves',
  ]);
  soon('staging', 'Staging', 'theatre', '#c084fc', 60, 'Lights and cameras that change with the music, as extra tracks under the routine.', [
    'Lighting looks: colour washes, chases, strobes, pulses on the beat',
    'Camera shots: wide, close-up, orbit, low angle, from behind, cuts on the beat',
    'A library of looks and shots to drop onto the timeline',
  ]);
  soon('scenery', 'Scenery', 'mountain', '#4ade80', 70, 'Stages and backgrounds to dance in.', [
    'Themed stages: disco, beach, space, forest',
    'Props, confetti, smoke, a floor that lights up on the beat',
  ]);
  soon('dancers', 'Dancers', 'users', '#fb923c', 80, 'Backing dancers who dance the routine with your avatar.', [
    'Each with their own look',
    'Formations: a line, a V, a circle',
    'In time, mirrored, or one after another like a ripple',
  ]);
})();
