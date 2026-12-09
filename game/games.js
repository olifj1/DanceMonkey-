// The Games screen: a tab per game. Each game registers itself:
//   DM.Games.register({ id, activate(), deactivate() })
// activate() runs when its tab becomes the open one in game mode (set the
// camera framing, lighting, mirroring, show its start card); deactivate() when
// another tab opens or game mode ends (stop the camera, put things back).
// DM.Games.setBusy(true) hides the tabs while a round is running.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App) return;

  const games = new Map();
  let current = null;
  const tabs = [...document.querySelectorAll('.game-tab')];
  const sections = [...document.querySelectorAll('.game-section')];

  tabs.forEach((t) => t.addEventListener('click', () => App.setGame(t.dataset.game)));

  function sync() {
    if (App.state.mode === 'game' && !games.has(App.state.game) && games.size) App.state.game = games.keys().next().value;
    const want = App.state.mode === 'game' && games.has(App.state.game) ? App.state.game : null;
    if (want === current) return;
    if (current) games.get(current).deactivate();
    current = want;
    setBusy(false);
    tabs.forEach((t) => t.classList.toggle('on', t.dataset.game === current));
    sections.forEach((s) => (s.hidden = s.dataset.game !== current));
    if (current) games.get(current).activate();
  }

  function setBusy(on) {
    document.body.classList.toggle('game-busy', !!on);
  }

  App.on((what) => {
    if (what === 'mode' || what === 'game') sync();
  });

  DM.Games = {
    register(game) {
      // The page picks its mode once every script has loaded, so registering
      // needs nothing more; a game added later still gets a chance to open.
      games.set(game.id, game);
      if (document.readyState !== 'loading') sync();
    },
    setBusy,
    current: () => current,
  };
})();
