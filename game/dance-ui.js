// The dance list (mode 'dance'): what START opens, in lists (LISTS): the presets (or the
// player's version, in the same place), then the player's own. Every dance is the same kind of card. Tapping one opens it on the Dance screen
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
  head.append(homeLink, el('h1', null, 'Routines'));
  const cards = el('div', 'dance-cards');
  const scroller = el('div', 'dance-scroll');
  scroller.append(cards);
  let scrolled = 0; // where the list was, for coming back to it
  scroller.addEventListener('scroll', () => (scrolled = scroller.scrollTop), { passive: true });
  const foot = el('nav', 'dance-foot');
  foot.setAttribute('aria-label', 'Make and change');
  const footBtn = (icon, text, fn, cls = '') => {
    const b = el('button', 'dance-foot-btn' + cls);
    b.type = 'button';
    b.append(DM.Icons.el(icon, 22), el('span', null, text));
    b.addEventListener('click', fn);
    return b;
  };
  foot.append(
    footBtn('user', 'Dancer', () => App.setMode('dancer')),
    footBtn('camera', 'Capture', () => App.setMode('capture')),
    footBtn('plus', 'Routine', newDance, ' main'),
    footBtn('folder', 'Library', () => App.setMode('library'))
  );
  root.append(head, scroller, foot);

  // The lists, in order. A dance goes in the first that takes it. (Downloaded ones will be another.)
  const LISTS = [
    { title: 'Presets', takes: (s) => s.from.builtIn },
    { title: 'My routines', takes: () => true, none: 'Routines you make are kept here.' },
  ];

  let listed = []; // what the list shows, in order: { dance, meta }
  async function showList() {
    const mine = ++ticket;
    if (DM.Music) DM.Music.pause();
    App.useLighting(null);
    App.setSpeed(1);
    App.setMirror(false);
    App.state.covered = true;
    const back = scrolled;
    const [built, songs] = await Promise.all([DM.Dances.list(), DM.Songs.list().catch(() => [])]);
    if (mine !== ticket) return;
    DM.Dances.prune(built);
    // The player's version of a built-in dance takes its place.
    const shown = built.map((d) => ({ dance: DM.Dances.version(d) || d, from: d }));
    for (const r of DM.Routines.list()) if (!shown.some((s) => s.dance === r)) shown.push({ dance: r, from: r });
    let left = shown;
    listed = [];
    cards.replaceChildren();
    for (const { title, takes, none } of LISTS) {
      const here = left.filter(takes);
      left = left.filter((s) => !here.includes(s));
      if (!here.length && !none) continue;
      cards.append(el('h2', null, title), ...here.map((s) => card(s, songs.find((x) => x.id === s.dance.songId))));
      listed.push(...here.map((s) => ({ dance: s.dance, meta: about(s, songs.find((x) => x.id === s.dance.songId)) })));
      if (!here.length) cards.append(el('p', 'dance-none', none));
    }
    if (!built.length) cards.prepend(el('p', 'dance-none', 'The routines couldn’t be loaded. Check the internet and come back.'));
    scroller.scrollTop = back;
    // Pictures last, one at a time, so the list shows at once.
    await Promise.all([DM.Dancers.ready(), DM.MyMoves.ready]);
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
      const key = JSON.stringify([out.width, out.height, s.from.picture || s.dance.blocks, DM.StageSetup.of(s.dance), DM.DanceDancer.sign(s.dance)]);
      let kept = drawn.get(s.dance.id);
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

  const about = ({ from }, song) => [LEVELS[from.difficulty], song && minutes(song.duration)].filter(Boolean).join(', ') || 'No music';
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
    const menu = () => DM.DanceCare.menu(dance, { edit: changeDance, changed: showList });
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

  // To change it: one that came with the app may be changed itself, or be the start of a new one.
  async function changeDance(dance) {
    const d = await DM.DanceCare.toChange(dance);
    if (d) openDance(d, { edit: true });
  }

  async function newDance() {
    const r = await DM.DanceCare.start(listed.map(({ dance, meta }) => ({ dance, meta, picture: (drawn.get(dance.id) || {}).canvas })));
    if (r) openDance(r, { edit: true });
  }

  App.on((what) => {
    if (what !== 'mode') return;
    open = App.state.mode === 'dance';
    root.hidden = !open;
    if (!open) {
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
    DM.Sheet.leave(() => App.setMode('dance'));
  });
  App.on((what) => {
    if (what !== 'mode') return;
    sceneBack.replaceChildren(DM.Icons.el(toDances() ? 'prev' : 'home', 20));
    sceneBack.setAttribute('aria-label', toDances() ? 'Back to the routines' : 'Home');
  });

  DM.DanceUI = { openDance, showList, newDance };
})();
