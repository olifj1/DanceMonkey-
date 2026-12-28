// The Dance layer (mode 'dance'): what START opens. Two screens over the scene:
//   the list    a card for every dance built in, then "My dances"; along the bottom, always
//               there: Customise dancer, New dance, Library
//   the player  the dancer fills the screen; under her the name of the move she's
//               doing, the song's waveform and the dance's named blocks flowing past a
//               playhead (drag to move, tap a block to go to it), and slower / play / repeat /
//               mirror. Dance cam / Free cam (game/cam.js) and who dances (the saved looks) at the top
// Edit opens the dance in the studio (a built-in one as the player's own copy).
// The music is the clock (game/main.js); this file only starts, stops and seeks it.
(function () {
  const DM = window.DM;
  const App = DM && DM.App;
  if (!App || !DM.Dances) return;
  const { el, button, iconButton, setText } = DM.UI;
  const root = document.getElementById('dance-ui');
  const countEl = document.getElementById('countdown');
  const ACCENT = '#35dcff';
  const SPEEDS = [[1, 'Normal'], [0.75, 'Slower'], [0.5, 'Slowest']];
  const LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
  const COUNT_IN = 4; // beats

  let open = false; // the Dance layer is showing
  let dance = null; // the dance in the player (null: the list)
  let song = null;
  let playState = 'stopped'; // 'stopped' | 'counting' | 'playing'
  let speed = 0;
  let repeat = null; // the item being repeated
  let items = []; // the dance's moves in order: { name, beat, beats }
  let shown = {};
  let raf = 0;
  let countTimer = 0;
  let wake = null;
  let ticket = 0; // the latest thing opened, so slow loading can't land on another screen

  const bpm = () => (song ? song.bpm : App.state.bpm);
  const timeOf = (beat) => (song ? song.offset : 0) + (beat * 60) / bpm();
  const endBeat = () => {
    const last = DM.Routines.length(dance);
    if (last) return last + 2;
    return song ? ((song.duration - song.offset) * bpm()) / 60 : 64;
  };
  const minutes = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;


  // ---- The list --------------------------------------------------------------------
  const list = el('div', 'dance-list');
  const head = el('div', 'dance-head');
  const homeLink = el('a', 'dance-round');
  homeLink.href = 'index.html';
  homeLink.setAttribute('aria-label', 'Home');
  homeLink.append(DM.Icons.el('home', 20));
  head.append(el('h1', null, 'Pick a dance'), homeLink);
  const cards = el('div', 'dance-cards');
  const mineTitle = el('h2', null, 'My dances');
  const mineEl = el('div', 'dance-mine');
  list.append(head, cards, mineTitle, mineEl);
  if (DM.BackupUI) list.append(DM.BackupUI.row());
  const scroller = el('div', 'dance-scroll');
  scroller.append(list);
  let scrolled = 0; // where the list was, for coming back to it
  scroller.addEventListener('scroll', () => (scrolled = scroller.scrollTop), { passive: true });
  // Always in reach along the bottom. Her look is the same in every dance, so it is changed from here, not inside one.
  const foot = el('nav', 'dance-foot');
  foot.setAttribute('aria-label', 'Make and change');
  const footBtn = (icon, text, fn, cls = '') => {
    const b = el('button', 'dance-foot-btn' + cls);
    b.type = 'button';
    b.append(DM.Icons.el(icon, 24), el('span', null, text));
    b.addEventListener('click', fn);
    return b;
  };
  foot.append(
    footBtn('user', 'Customise dancer', () => App.setMode('dancer')),
    footBtn('plus', 'New dance', newDance, ' main'),
    footBtn('folder', 'Library', () => App.setMode('library'))
  );

  async function showList() {
    const mine = ++ticket;
    stop();
    dance = null;
    App.useLighting(null);
    App.setSpeed(1);
    App.setMirror(false);
    App.state.covered = true;
    root.className = 'dance-ui listing';
    const back = scrolled;
    root.replaceChildren(scroller, foot);
    const [built, songs] = await Promise.all([DM.Dances.list(), DM.Songs.list().catch(() => [])]);
    if (mine !== ticket) return;
    const songOf = (d) => songs.find((s) => s.id === d.songId) || null;
    // The player's version of a built-in dance takes its place.
    const shownAs = built.map((d) => DM.Dances.version(d) || d);
    cards.replaceChildren(...built.map((d, i) => card(d, shownAs[i], songOf(shownAs[i]))));
    if (!built.length) cards.append(el('p', 'dance-none', 'The dances couldn’t be loaded. Check the internet and come back.'));
    const own = DM.Routines.list().filter((r) => !shownAs.includes(r));
    mineTitle.hidden = !own.length;
    mineEl.replaceChildren(...own.map((d) => ownRow(d, songOf(d))));
    scroller.scrollTop = back;
    // Pictures last, one at a time, so the list shows at once.
    await DM.Dancers.ready();
    if (mine !== ticket) return;
    for (const [d, node] of [...shownAs.map((d, i) => [d, cards.children[i]]), ...own.map((d, i) => [d, mineEl.children[i]])]) {
      await DM.Routines.loadTakes(d);
      await new Promise((r) => setTimeout(r, 0));
      if (mine !== ticket) return;
      picture(d, node.querySelector('canvas'), node.classList.contains('dance-card-box'));
    }
  }

  // A built-in dance (d), or the player's version of it (own).
  function card(d, own, s) {
    const box = el('div', 'dance-card-box');
    const b = el('button', 'dance-card');
    b.type = 'button';
    b.dataset.dance = d.id;
    const words = el('span', 'dance-card-words');
    words.append(el('strong', null, own.name), el('span', null, s ? s.artist || s.name : ''));
    words.append(el('b', null, [LEVELS[d.difficulty], own === d ? s && minutes(s.duration) : 'my version'].filter(Boolean).join(', ')));
    b.append(el('canvas'), words);
    b.addEventListener('click', () => openDance(own));
    box.append(b);
    if (own !== d) {
      const menu = () => DM.DanceCare.menu(own, { edit: toStudio, changed: showList });
      DM.UI.hold(b, menu);
      box.append(iconButton('more', `More for ${own.name}`, menu, 'dance-card-more'));
    }
    return box;
  }

  // One of the player's own: tap to dance it, ⋯ (or press and hold) to rename, change, copy or delete it.
  function ownRow(d, s) {
    const r = el('div', 'dance-own');
    r.dataset.dance = d.id;
    const b = el('button', 'dance-own-main');
    b.type = 'button';
    const words = el('span', 'dance-own-words');
    words.append(el('strong', null, d.name), el('span', null, s ? s.name : 'No music'));
    b.append(el('canvas'), words, DM.Icons.el('play', 20));
    b.addEventListener('click', () => openDance(d));
    const menu = () => DM.DanceCare.menu(d, { edit: toStudio, changed: showList });
    DM.UI.hold(b, menu);
    r.append(b, iconButton('more', `More for ${d.name}`, menu, 'dance-own-more'));
    return r;
  }

  // The dancer, as she is dressed now, doing a move from the dance.
  function picture(d, out, wide) {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    out.width = Math.max(2, Math.round(out.clientWidth * ratio));
    out.height = Math.max(2, Math.round(out.clientHeight * ratio));
    let pose;
    if (d.picture) pose = DM.Moves.pose(DM.Moves.get(d.picture.moveId) || DM.Moves.IDLE, d.picture.beat);
    else {
      const b = d.blocks[Math.floor(d.blocks.length / 2)];
      pose = b ? DM.Routines.sample(d, b.beat + Math.min(0.95, b.beats / 2)) : DM.TestPoses.stand();
    }
    const setup = DM.StageSetup.of(d);
    const yaw = 0.3;
    // Beside the words: she stands to the right of the middle of a wide card.
    const aside = wide ? -0.29 * (out.width / out.height) : 0;
    App.snapshot(out, {
      pose,
      lighting: setup.lighting,
      ring: setup.ring,
      view: {
        target: [pose.root[0] + aside * Math.cos(yaw), wide ? 0.98 : 1.02, pose.root[2] - aside * Math.sin(yaw)],
        yaw, pitch: 0.06, dist: wide ? 1.8 : 1.5, fov: 0.75,
      },
    });
  }

  async function newDance() {
    const r = await DM.DanceCare.make();
    if (r) toStudio(r);
  }

  function toStudio(r) {
    DM.Project.open(r.id);
    App.startedAs = 'play'; // the studio opens on the Routine
    App.setMode('make');
  }

  // ---- The player --------------------------------------------------------------------
  const player = el('div', 'dance-player');
  const top = el('div', 'player-top');
  const backBtn = iconButton('prev', 'Back to the dances', () => showList(), 'dance-round');
  // The player's own dance: its name is a button that renames it.
  const titleText = el('h1');
  const titleEl = el('button', 'player-title');
  titleEl.type = 'button';
  titleEl.append(titleText, DM.Icons.el('pencil', 15));
  titleEl.addEventListener('click', async () => {
    const d = dance;
    if (!d || d.builtIn) return;
    if (playState !== 'stopped') stop();
    if (await DM.DanceCare.rename(d)) setText(titleText, d.name);
  });
  const editBtn = button('Edit', 'player-edit', edit, 'pencil');
  top.append(backBtn, titleEl, editBtn);

  const panel = el('div', 'player-panel');
  const names = el('div', 'player-names');
  const nowEl = el('strong');
  nowEl.id = 'player-now';
  const nextEl = el('span');
  nextEl.id = 'player-next';
  names.append(nowEl, nextEl);
  const strip = el('canvas', 'player-strip');
  strip.id = 'player-strip';
  strip.setAttribute('aria-label', 'The song and the dance: drag to move through it');
  const controls = el('div', 'player-controls');
  const control = (icon, text, fn, id) => {
    const b = el('button', 'player-btn');
    b.type = 'button';
    b.id = id;
    b.append(DM.Icons.el(icon, 26), el('span', null, text));
    b.addEventListener('click', fn);
    return b;
  };
  const slowBtn = control('gauge', 'Normal', () => {
    speed = (speed + 1) % SPEEDS.length;
    App.setSpeed(SPEEDS[speed][0]);
    renderControls();
  }, 'player-slow');
  const playBtn = iconButton('play', 'Play', () => (playState === 'stopped' ? start() : stop()), 'player-btn player-play');
  playBtn.id = 'player-play';
  const repeatBtn = control('loop', 'Repeat', () => {
    repeat = repeat ? null : itemAt(App.state.beat) || nextItem(App.state.beat);
    renderControls();
  }, 'player-repeat');
  const mirrorBtn = control('mirror', 'Mirror', () => {
    App.setMirror(!App.state.mirror);
    renderControls();
  }, 'player-mirror');
  controls.append(slowBtn, playBtn, repeatBtn, mirrorBtn);
  panel.append(names, strip, controls);
  // ---- Who dances: the player's saved looks as pictures, tapped without stopping the dance.
  const lookBtn = el('button', 'cam-btn player-look');
  lookBtn.type = 'button';
  lookBtn.append(DM.Icons.el('user', 18), el('span'));
  const lookRow = el('div', 'player-looks');
  lookRow.setAttribute('role', 'group');
  lookRow.setAttribute('aria-label', 'Who dances');
  let choosing = false;
  lookBtn.addEventListener('click', () => {
    choosing = !choosing;
    renderLooks();
  });
  function renderLooks() {
    // The shape dancer has no looks; and with none saved there is nothing to choose.
    const { list, now, draft } = DM.Dancers.isShapes() ? { list: [] } : DM.Wardrobe.outfits();
    lookBtn.hidden = !list.length;
    if (!list.length) choosing = false;
    setText(lookBtn.querySelector('span'), now ? now.name : 'Dancer');
    lookBtn.setAttribute('aria-label', `Who dances: ${now ? now.name : 'not saved yet'}`);
    lookBtn.setAttribute('aria-expanded', choosing ? 'true' : 'false');
    lookRow.hidden = !choosing;
    if (!choosing) return;
    const at = [lookRow.scrollLeft, lookRow.scrollTop];
    // What was on before, if it wasn't saved, comes first.
    const first = !now ? [null] : draft ? [draft] : [];
    lookRow.replaceChildren(...[...first, ...list].map((o) => {
      const on = o === now;
      const c = button('', 'outfit' + (on ? ' on' : ''), () => o && !on && wear(o));
      c.setAttribute('aria-pressed', on ? 'true' : 'false');
      const pic = o ? o.picture : DM.Dressing.photo();
      if (pic) {
        const im = el('img');
        im.src = pic;
        im.alt = '';
        im.draggable = false;
        c.append(im);
      } else c.append(DM.Icons.el('user', 30));
      c.append(el('span', null, (o && o.name) || 'Not saved'));
      return c;
    }));
    [lookRow.scrollLeft, lookRow.scrollTop] = at;
  }
  function wear(o) {
    const before = DM.Wardrobe.outfits().now ? null : DM.Dressing.photo();
    DM.Wardrobe.putOn(o);
    const { draft } = DM.Wardrobe.outfits();
    if (before && draft) draft.picture = before; // so it can be found again
    renderLooks();
  }
  App.on((what) => open && dance && (what === 'wardrobe' || what === 'dancer') && renderLooks());

  player.append(top, lookBtn, lookRow, DM.Cam.button('player-cam'), panel);

  function renderControls() {
    const state = (b, on) => {
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    };
    setText(slowBtn.querySelector('span'), SPEEDS[speed][1]);
    state(slowBtn, speed > 0);
    state(repeatBtn, !!repeat);
    state(mirrorBtn, App.state.mirror);
    const going = playState !== 'stopped';
    playBtn.replaceChildren(DM.Icons.el(going ? 'pause' : 'play', 34));
    playBtn.setAttribute('aria-label', going ? 'Pause' : 'Play');
    shown = {};
  }

  const itemAt = (beat) => items.find((i) => beat >= i.beat && beat < i.beat + i.beats) || null;
  const nextItem = (beat) => items.find((i) => i.beat > beat) || null;

  let held = false; // it was playing when a finger took hold of the strip
  const line = new DM.Timeline(strip, {
    follow: true,
    routine: () => dance || { blocks: [] },
    song: () => song,
    beat: () => App.state.beat,
    playing: () => playState === 'playing',
    snap: () => 1,
    selected: () => null,
    totalBeats: () => (dance ? endBeat() : 0),
    loop: () => (repeat ? { on: true, from: repeat.beat, to: repeat.beat + repeat.beats } : null),
    onScrub(beat, done) {
      if (playState !== 'stopped') {
        held = playState === 'playing';
        stop();
      }
      App.setHint('');
      goTo(beat);
      if (repeat && done) repeat = itemAt(beat) || nextItem(beat);
      renderControls();
      if (done && held) {
        held = false;
        run();
      }
    },
    onSelect(block) {
      if (repeat) repeat = items.find((i) => i.beat === block.beat) || repeat;
      goTo(block.beat);
      renderControls();
    },
  });

  function readItems() {
    items = dance.blocks.map((b) => [b, DM.Routines.info(b)]).filter(([, info]) => info).map(([b, info]) => ({ name: info.name, beat: b.beat, beats: b.beats }));
    line.redraw();
  }

  async function openDance(d) {
    const mine = ++ticket;
    DM.Music.prime(); // inside the tap, so the music may start after the count-in
    dance = d;
    repeat = null;
    speed = 0;
    song = null;
    setText(titleText, d.name);
    titleEl.disabled = !!d.builtIn;
    titleEl.setAttribute('aria-label', d.builtIn ? d.name : `${d.name}. Rename`);
    // The dance's own stage, the same as the studio shows it.
    const setup = DM.StageSetup.of(d);
    App.useLighting(() => setup.lighting);
    App.setAccent(setup.ring);
    App.setSpeed(1);
    App.setMirror(false);
    App.state.routine = d;
    App.state.dance = 'routine:' + d.id;
    App.state.clip = null;
    App.setPose('dance');
    App.state.playing = false;
    App.state.beat = 0;
    App.state.covered = false;
    App.frame('show');
    root.className = 'dance-ui playing';
    root.replaceChildren(player);
    readItems();
    line.setPeaks(null);
    held = false;
    renderControls();
    choosing = false;
    renderLooks();
    cancelAnimationFrame(raf);
    tick();
    await Promise.all([DM.Routines.loadTakes(d), App.chooseSong(d.songId || null)]);
    if (mine !== ticket) return;
    song = App.state.song;
    readItems(); // takes now have their names
    if (song) DM.Songs.peaks(song).then((p) => mine === ticket && line.setPeaks(p)).catch(() => {});
    renderControls();
    start();
  }

  function goTo(beat) {
    App.state.beat = beat;
    if (playState === 'counting') {
      stop();
      return;
    }
    if (song) DM.Music.seek(Math.max(0, timeOf(beat)));
  }

  // From the top: a count of 4 first. From anywhere else: straight away.
  function start() {
    if (App.state.beat >= endBeat() - 0.5) App.state.beat = 0;
    if (repeat && (App.state.beat < repeat.beat || App.state.beat >= repeat.beat + repeat.beats)) App.state.beat = repeat.beat;
    App.setHint('');
    if (App.state.beat > 0.01) {
      run();
      return;
    }
    DM.Music.prime();
    playState = 'counting';
    renderControls();
    let n = COUNT_IN;
    const count = () => {
      if (n === 0) {
        hideCount();
        run();
        return;
      }
      setText(countEl, String(n));
      countEl.hidden = false;
      n -= 1;
      countTimer = setTimeout(count, 60000 / bpm() / SPEEDS[speed][0]);
    };
    count();
  }
  function hideCount() {
    clearTimeout(countTimer);
    countEl.hidden = true;
  }

  async function run() {
    const mine = ticket;
    playState = 'playing';
    renderControls();
    if (song) {
      DM.Music.setRate(SPEEDS[speed][0]);
      DM.Music.setLoop(false);
      try {
        await DM.Music.play(Math.max(0, timeOf(App.state.beat)));
      } catch (err) {
        if (mine !== ticket || playState !== 'playing') return;
        stop();
        App.setHint('Tap ▶ to start the music');
        return;
      }
      if (mine !== ticket || playState !== 'playing') {
        // Stopped, or another dance opened, while the music was starting.
        if (playState !== 'playing') DM.Music.pause();
        return;
      }
    }
    App.state.playing = true;
    keepAwake(true);
  }

  function stop() {
    hideCount();
    playState = 'stopped';
    App.state.playing = false;
    if (DM.Music) DM.Music.pause();
    keepAwake(false);
    renderControls();
  }

  function finish() {
    stop();
    App.state.beat = 0;
    if (song) DM.Music.seek(0);
    App.setHint('Well done! Tap ▶ to dance it again');
  }

  // A phone propped up to dance to shouldn't go to sleep.
  async function keepAwake(on) {
    try {
      if (on && !wake && navigator.wakeLock) {
        wake = await navigator.wakeLock.request('screen');
        if (playState !== 'playing') keepAwake(false);
      } else if (!on && wake) {
        const w = wake;
        wake = null;
        await w.release();
      }
    } catch (err) {
      wake = null;
    }
  }

  // Every frame: repeat, the end, and the names. Writes only what changed.
  function tick() {
    raf = requestAnimationFrame(tick);
    if (!dance) return;
    let beat = App.state.beat;
    if (playState === 'playing' && App.state.playing) {
      if (repeat && beat >= repeat.beat + repeat.beats) {
        goTo(repeat.beat);
        beat = repeat.beat;
      } else if (beat >= endBeat()) {
        finish();
        return;
      }
    }
    const cur = itemAt(beat);
    const next = nextItem(beat);
    const now = cur ? cur.name : items.length ? 'Get ready' : 'No moves yet';
    if (shown.now !== now) setText(nowEl, (shown.now = now));
    const after = repeat ? 'Repeating' : next ? `Next: ${next.name}` : '';
    if (shown.after !== after) setText(nextEl, (shown.after = after));
    line.frame();
  }

  function edit() {
    const d = dance;
    toStudio(d.builtIn ? DM.Dances.mine(d) : d);
    if (d.builtIn) App.setHint('This is your own copy: change anything');
    setTimeout(() => App.state.mode === 'make' && App.setHint(''), 4000);
  }

  // ---- Coming and going ----------------------------------------------------------------
  function enter() {
    open = true;
    root.hidden = false;
    document.documentElement.style.setProperty('--accent', ACCENT);
    showList();
  }
  function leave() {
    open = false;
    ticket += 1;
    stop();
    cancelAnimationFrame(raf);
    dance = null;
    root.hidden = true;
    App.setHint('');
    App.setSpeed(1);
    App.setMirror(false);
    App.useLighting(null);
  }
  App.on((what) => {
    if (what !== 'mode') return;
    if (App.state.mode === 'dance') enter();
    else if (open) leave();
  });
  DM.Music.on((what) => {
    if (!open || playState !== 'playing' || !song) return;
    if (what === 'ended') finish();
    // Something else paused it (a phone call, the headphones pulled out).
    else if (what === 'pause' && App.state.playing && DM.Music.time() < DM.Music.duration() - 0.2) stop();
  });
  document.addEventListener('visibilitychange', () => document.hidden && open && dance && playState !== 'stopped' && stop());
  window.addEventListener('resize', () => open && dance && !DM.Cam.isFree() && App.frame('show'));

  // The button at the top left of the scene: the studio goes back to the dances, the games go home.
  const sceneBack = document.getElementById('scene-back');
  // The studio, and her dressing room or the Library when opened from the list, go back to the dances.
  const toDances = () => App.state.mode === 'make' || (App.alone() && App.state.from === 'dance');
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

  // For the headless test.
  DM.DanceUI = { timeline: line, openDance, showList, dance: () => dance, playState: () => playState, items: () => items, repeat: () => repeat };
})();
