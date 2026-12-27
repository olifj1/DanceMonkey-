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
    render: (keep) => DM.Deck.render(keep),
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
})();
