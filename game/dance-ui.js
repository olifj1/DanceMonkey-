// The dance list (mode 'dance'): what START opens. Every dance is the same kind of card: the ones built in
// (or the player's version, in the same place), then the player's own. Tapping one opens it on the Dance screen
// (editors/routine-editor.js) and plays it; ⋯ or press and hold looks after it (game/dance-care.js).
//   DM.DanceUI.showList()
//   DM.DanceUI.openDance(dance, { edit })   watch it (it starts), or change it
//   DM.DanceUI.newDance()
(function () {
  const DM = window.DM;
  const App = DM && DM.App;
  if (!App || !DM.Dances || !DM.Deck) return;
  const { el, iconButton } = DM.UI;
  const root = document.getElementById('dance-ui');
  const ACCENT = '#60a5fa'; // the Dance screen's
  const LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

  let open = false; // the list is showing
  const drawn = new Map(); // the cards' pictures, by dance
  App.on((what) => ['wardrobe', 'dancer', 'takes'].includes(what) && drawn.clear());
  let ticket = 0; // the latest list, so slow loading can't land on another screen
  const minutes = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  const head = el('header', 'dance-head');
  const homeLink = el('a', 'glass-btn');
  homeLink.href = 'index.html';
  homeLink.setAttribute('aria-label', 'Home');
  homeLink.append(DM.Icons.el('home', 20));
  head.append(homeLink, el('h1', null, 'Pick a dance'));
  const cards = el('div', 'dance-cards');
  const scroller = el('div', 'dance-scroll');
  scroller.append(cards);
  let scrolled = 0; // where the list was, for coming back to it
  scroller.addEventListener('scroll', () => (scrolled = scroller.scrollTop), { passive: true });
  const nav = el('nav', 'deck-nav');
  nav.setAttribute('aria-label', 'Screens');
  const tabs = el('div', 'deck-tabs');
  nav.append(tabs);
  root.append(head, scroller, nav);

  async function showList() {
    const mine = ++ticket;
    if (DM.Music) DM.Music.pause();
    App.useLighting(null);
    App.setSpeed(1);
    App.setMirror(false);
    App.state.covered = true;
    DM.Deck.fillTabs(tabs);
    const back = scrolled;
    const [built, songs] = await Promise.all([DM.Dances.list(), DM.Songs.list().catch(() => [])]);
    if (mine !== ticket) return;
    DM.Dances.prune(built);
    // The player's version of a built-in dance takes its place.
    const shown = built.map((d) => ({ dance: DM.Dances.version(d) || d, from: d }));
    for (const r of DM.Routines.list()) if (!shown.some((s) => s.dance === r)) shown.push({ dance: r, from: r });
    cards.replaceChildren(...shown.map((s) => card(s, songs.find((x) => x.id === s.dance.songId))));
    if (!built.length) cards.prepend(el('p', 'dance-none', 'The dances couldn’t be loaded. Check the internet and come back.'));
    scroller.scrollTop = back;
    // Pictures last, one at a time, so the list shows at once.
    await DM.Dancers.ready();
    if (mine !== ticket) return;
    for (const s of shown) {
      await DM.Routines.loadTakes(s.dance);
      await new Promise((r) => setTimeout(r, 0));
      if (mine !== ticket) return;
      const out = cards.querySelector(`[data-dance="${s.dance.id}"] canvas`);
      if (!out) continue;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      out.width = Math.max(2, Math.round(out.clientWidth * ratio));
      out.height = Math.max(2, Math.round(out.clientHeight * ratio));
      // Each in its own dancer's clothes. One that would look the same as last time isn't drawn again.
      const shapes = DM.Dancers.isShapes();
      const key = JSON.stringify([out.width, out.height, s.from.picture || s.dance.blocks, DM.StageSetup.of(s.dance), shapes || DM.DanceDancer.sign(s.dance)]);
      let kept = !shapes && drawn.get(s.dance.id);
      if (!kept || kept.key !== key) {
        await DM.DanceDancer.show(s.dance);
        if (mine !== ticket) return;
        picture(s, out);
        kept = { key, canvas: el('canvas') };
        kept.canvas.width = out.width;
        kept.canvas.height = out.height;
        kept.canvas.getContext('2d').drawImage(out, 0, 0);
        drawn.set(s.dance.id, kept);
      } else out.getContext('2d').drawImage(kept.canvas, 0, 0);
    }
    DM.DanceDancer.show(null);
  }

  // from: the built-in dance it is a version of (or itself): its level and picture.
  function card({ dance, from }, song) {
    const box = el('div', 'dance-card-box');
    box.dataset.dance = dance.id;
    const b = el('button', 'dance-card');
    b.type = 'button';
    const words = el('span', 'dance-card-words');
    words.append(el('strong', null, dance.name), el('span', null, song ? song.artist || song.name : 'No music'));
    words.append(el('b', null, [LEVELS[from.difficulty], song && minutes(song.duration)].filter(Boolean).join(', ')));
    b.append(el('canvas'), words);
    b.addEventListener('click', () => openDance(dance));
    const menu = () => DM.DanceCare.menu(dance, { edit: (d) => openDance(d, { edit: true }), changed: showList });
    DM.UI.hold(b, menu);
    box.append(b, iconButton('more', `More for ${dance.name}`, menu, 'glass-btn dance-card-more'));
    return box;
  }

  // The dancer doing a move from the dance, on the dance's own stage, beside the words.
  function picture({ dance, from }, out) {
    let pose;
    if (from.picture) pose = DM.Moves.pose(DM.Moves.get(from.picture.moveId) || DM.Moves.IDLE, from.picture.beat);
    else {
      const b = dance.blocks[Math.floor(dance.blocks.length / 2)];
      pose = b ? DM.Routines.sample(dance, b.beat + Math.min(0.95, b.beats / 2)) : DM.TestPoses.stand();
    }
    const setup = DM.StageSetup.of(dance);
    const yaw = 0.3;
    const aside = -0.24 * (out.width / out.height);
    App.snapshot(out, {
      pose,
      lighting: setup.lighting,
      ring: setup.ring,
      view: { target: [pose.root[0] + aside * Math.cos(yaw), 0.98, pose.root[2] - aside * Math.sin(yaw)], yaw, pitch: 0.06, dist: 1.8, fov: 0.75 },
    });
  }

  function openDance(dance, { edit = false } = {}) {
    if (DM.Music) DM.Music.prime(); // inside the tap, so the music may start after the count-in
    // A built-in dance is opened as the player's version; if nothing is changed it goes again (DM.Dances.prune).
    const r = dance.builtIn ? DM.Dances.mine(dance) : dance;
    DM.Project.open(r.id);
    DM.RoutineEditor.begin({ edit });
    App.startedAs = 'play'; // the studio opens on the Dance screen
    App.setMode('make');
  }

  async function newDance() {
    const r = await DM.DanceCare.make();
    if (r) openDance(r, { edit: true });
  }

  App.on((what) => {
    if (what !== 'mode') return;
    open = App.state.mode === 'dance';
    root.hidden = !open;
    if (!open) {
      tabs.replaceChildren();
      ticket += 1;
      return;
    }
    document.documentElement.style.setProperty('--accent', ACCENT);
    showList();
  });

  // The button at the top left of the scene: back to the dances; the games go home.
  const sceneBack = document.getElementById('scene-back');
  const toDances = () => App.state.mode !== 'game';
  sceneBack.addEventListener('click', (e) => {
    if (!toDances()) return;
    e.preventDefault();
    App.setMode('dance');
  });
  App.on((what) => {
    if (what !== 'mode') return;
    sceneBack.replaceChildren(DM.Icons.el(toDances() ? 'prev' : 'home', 20));
    sceneBack.setAttribute('aria-label', toDances() ? 'Back to the dances' : 'Home');
  });

  DM.DanceUI = { openDance, showList, newDance };
})();
