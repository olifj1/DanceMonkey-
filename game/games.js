// Games: each game is a screen of the deck in game mode. A game registers with
//   DM.Games.register({ id, label, icon, accent, title, about, section, activate(), deactivate() })
// section: the id of its part of the page (start / end cards …), shown in the
// deck's body with the shared camera view under it. activate() runs when its
// tab becomes the open one in game mode (set the camera framing, lighting,
// mirroring, show its start card); deactivate() when another tab opens or game
// mode ends (stop the camera, put things back).
// DM.Games.setBusy(true) locks the tabs while a round is running.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Deck) return;

  const games = new Map();
  let current = null;
  const round = document.getElementById('game-round'); // the camera view, shared

  function sync() {
    if (App.state.mode === 'game' && !games.has(App.state.game) && games.size) App.state.game = games.keys().next().value;
    const want = App.state.mode === 'game' && games.has(App.state.game) ? App.state.game : null;
    if (want === current) return;
    if (current) games.get(current).deactivate();
    current = want;
    setBusy(false);
    if (current) games.get(current).activate();
  }

  function setBusy(on) {
    document.body.classList.toggle('game-busy', !!on);
  }

  // Game mode opens on the game in the address (?game=…).
  DM.Deck.pick('game', () => 'game.' + App.state.game);

  App.on((what) => {
    if (what === 'mode' || what === 'game') sync();
    if (what === 'game' && App.state.mode === 'game' && !DM.Deck.isOpen('game.' + App.state.game)) DM.Deck.open('game.' + App.state.game);
  });

  DM.Games = {
    register(game) {
      games.set(game.id, game);
      const section = document.getElementById(game.section);
      game.sectionEl = section;
      DM.Deck.register({
        id: 'game.' + game.id,
        mode: 'game',
        label: game.label,
        icon: game.icon,
        accent: game.accent,
        bar: (barEl) => barEl.append(DM.Deck.titleBlock(game.title || game.label, game.about || '')),
        render(body) {
          // The other games' parts wait in the page, hidden.
          const park = document.getElementById('game-ui');
          for (const g of games.values()) {
            const sec = g.sectionEl;
            if (sec && sec !== section) {
              sec.hidden = true;
              park.append(sec);
            }
          }
          section.hidden = false;
          body.append(section, round);
        },
        enter: () => App.setGame(game.id),
      });
    },
    setBusy,
    current: () => current,
  };
})();
