// Catch the stars: the first body-as-controller game.
//
// The camera sits behind the avatar, so your left is on the left of the
// screen and the avatar moves exactly as you do (no mirroring). Stars fly in
// from the far side of the stage; touch them with either hand before they
// pass you. Catches in a row build a combo. Rounds last 60 seconds.
//
// Opened with play.html?mode=game. The camera only runs during a round.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App) return;
  const { v3, m4 } = DM.Math;

  const ROUND = 60; // seconds
  const START_Z = 5; // where stars appear, in front of the dancer
  const MISS_BEHIND = 0.5; // a star more than this far past the dancer is missed
  const STAR_R = 0.09;
  const REACH = 0.17; // how close a hand must come to the star's centre
  const BEST_KEY = 'dancemonkey.games.best.v1';

  const $ = (id) => document.getElementById(id);
  const ui = {
    root: $('game-ui'),
    start: $('game-start'),
    hud: $('game-hud'),
    end: $('game-end'),
    score: $('game-score'),
    combo: $('game-combo'),
    time: $('game-time'),
    status: $('game-status'),
    final: $('game-final'),
    best: $('game-best'),
    video: $('game-video'),
    pip: $('game-pip'),
  };
  if (!ui.root) return;

  // ---- Meshes ------------------------------------------------------------
  const R = App.renderer;
  const starMesh = R.upload(DM.Shapes.ellipsoid(STAR_R, STAR_R, STAR_R, 18, 10));
  const haloMesh = R.upload(DM.Shapes.ellipsoid(STAR_R * 1.9, STAR_R * 1.9, STAR_R * 1.9, 18, 10));
  const dotMesh = R.upload(DM.Shapes.disc(0.11, 24));
  const STAR_COLOURS = ['#ffd84a', '#ff7ac6', '#6fe3ff', '#9dff7a'].map(DM.Renderer.hex);

  // ---- Round state -----------------------------------------------------------
  let stars = []; // { pos, speed, colour, caught: 0 or seconds since caught }
  let running = false;
  let timeLeft = ROUND;
  let spawnIn = 0;
  let score = 0;
  let combo = 0;
  let lastShown = {};
  let mats = null;
  let tracking = false;
  let mirrorBefore = null;

  // ---- Sound (made on the fly, no files) --------------------------------------
  let audio = null;
  function ping(step) {
    if (!audio) return;
    const t = audio.currentTime;
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(660 * Math.pow(2, Math.min(step, 12) / 12), t);
    o.frequency.exponentialRampToValueAtTime(1320 * Math.pow(2, Math.min(step, 12) / 12), t + 0.08);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + 0.3);
  }
  function thud() {
    if (!audio) return;
    const t = audio.currentTime;
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(90, t + 0.15);
    g.gain.setValueAtTime(0.15, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + 0.25);
  }

  // ---- Helpers --------------------------------------------------------------
  function setText(key, el, text) {
    if (lastShown[key] === text) return;
    lastShown[key] = text;
    el.textContent = text;
  }
  function show(which) {
    ui.start.hidden = which !== 'start';
    ui.hud.hidden = which !== 'hud';
    ui.end.hidden = which !== 'end';
  }
  function bodyPoint(bone, along = 1) {
    const { skel } = App.body();
    const i = skel.index[bone];
    const b = skel.bones[i];
    return m4.point(mats[i], v3.scale(v3.sub(b.tail, b.head), along));
  }
  function readBest() {
    const v = DM.Storage.read(BEST_KEY);
    return (v && v.catch) || 0;
  }

  // ---- Spawning ------------------------------------------------------------
  function spawn() {
    const hips = mats[App.skel.index.hips];
    const cx = hips[12];
    const cz = hips[14];
    const elapsed = ROUND - timeLeft;
    // Within arm's reach of where the dancer is now; sometimes high (reach or jump), sometimes low.
    const side = (Math.random() * 2 - 1) * 0.6;
    const high = Math.random() < 0.18;
    const y = high ? 1.65 + Math.random() * 0.2 : 0.55 + Math.random() * 1.0;
    stars.push({
      pos: [cx + side, y, cz + START_Z],
      speed: 2.0 + Math.min(1.6, elapsed * 0.03) + Math.random() * 0.3,
      colour: STAR_COLOURS[Math.floor(Math.random() * STAR_COLOURS.length)],
      caught: 0,
      spin: Math.random() * 6,
    });
  }

  // ---- The scene layer ---------------------------------------------------------
  const layer = {
    update(dt, m) {
      mats = m;
      if (!running) return;
      timeLeft -= dt;
      spawnIn -= dt;
      const elapsed = ROUND - timeLeft;
      if (spawnIn <= 0 && timeLeft > 1.5) {
        spawn();
        spawnIn = Math.max(0.55, 1.25 - elapsed * 0.012);
      }
      const hands = [bodyPoint('hand.L', 0.6), bodyPoint('hand.R', 0.6)];
      const hipsZ = mats[App.skel.index.hips][14];
      for (const s of stars) {
        if (s.caught) {
          s.caught += dt;
          continue;
        }
        s.pos[2] -= s.speed * dt;
        s.spin += dt * 4;
        if (hands.some((h) => v3.len(v3.sub(h, s.pos)) < REACH)) {
          s.caught = 1e-6;
          combo += 1;
          score += 10 * Math.min(4, 1 + Math.floor(combo / 5));
          ping(combo);
        } else if (s.pos[2] < hipsZ - MISS_BEHIND) {
          s.missed = true;
          if (combo > 0) thud();
          combo = 0;
        }
      }
      stars = stars.filter((s) => !s.missed && !(s.caught && s.caught > 0.3));
      updateHud();
      if (timeLeft <= 0) finish();
    },
    casters() {
      return stars.filter((s) => !s.caught).map((s) => ({ gpu: starMesh, model: m4.fromRT([0, 0, 0, 1], s.pos) }));
    },
    draw(renderer, pulse) {
      for (const s of stars) {
        const grow = s.caught ? 1 + s.caught * 6 : 1;
        const fade = s.caught ? Math.max(0, 1 - s.caught / 0.3) : 1;
        const model = m4.fromRT(DM.Math.q.axisAngle([0, 1, 0], s.spin), s.pos);
        if (grow !== 1) for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) model[k] *= grow;
        // A dot on the floor under each star shows how far away it is.
        if (!s.caught) {
          renderer.draw(dotMesh, m4.fromRT([0, 0, 0, 1], [s.pos[0], 0.004, s.pos[2]]), [0.1, 0.06, 0.2], {
            alpha: 0.28,
            unlit: true,
            noDepthWrite: true,
            receive: false,
          });
          renderer.draw(starMesh, model, s.colour, { unlit: true, highlight: 0.1 * pulse, receive: false });
        }
        renderer.draw(haloMesh, model, s.colour, { alpha: 0.28 * fade, unlit: true, noDepthWrite: true, receive: false });
      }
    },
  };
  App.addLayer(layer);

  function updateHud() {
    setText('score', ui.score, String(score));
    setText('combo', ui.combo, combo >= 5 ? `Combo ×${Math.min(4, 1 + Math.floor(combo / 5))}` : combo > 1 ? `${combo} in a row` : '');
    setText('time', ui.time, String(Math.max(0, Math.ceil(timeLeft))));
  }

  // ---- Camera and rounds -------------------------------------------------------
  async function startTracking() {
    const settings = Object.assign({ facing: 'user', model: 'lite', smoothing: 'medium', travel: 1 }, DM.Storage.read('dancemonkey.capture.settings.v1') || {});
    ui.pip.classList.toggle('mirrored', settings.facing === 'user');
    ui.pip.hidden = false;
    setText('status', ui.status, 'Starting the camera…');
    await DM.Live.start({
      skel: App.skel,
      video: ui.video,
      facing: settings.facing,
      model: settings.model,
      smoothing: settings.smoothing,
      travel: settings.travel || 1,
      onStatus: (t) => setText('status', ui.status, t),
      onFrame: (f) => {
        if (f && f.pose) {
          App.setLivePose(f.pose);
          setText('status', ui.status, '');
        } else {
          setText('status', ui.status, 'Step back so your whole body is in view');
        }
      },
    });
    tracking = true;
    App.setPose('live');
  }

  function stopTracking() {
    tracking = false;
    DM.Live.stop();
    ui.pip.hidden = true;
    if (App.state.mode === 'game') App.setPose('stand');
  }

  async function begin() {
    if (!audio) {
      try {
        audio = new (window.AudioContext || window.webkitAudioContext)();
      } catch (err) {
        audio = null;
      }
    }
    if (audio && audio.state === 'suspended') audio.resume();
    show('hud');
    DM.Games.setBusy(true);
    stars = [];
    score = 0;
    combo = 0;
    timeLeft = ROUND;
    lastShown = {};
    updateHud();
    try {
      if (!tracking) await startTracking();
    } catch (err) {
      console.warn(err);
      stopTracking();
      show('start');
      DM.Games.setBusy(false);
      setText('status', ui.status, DM.Tracker.explain(err));
      return;
    }
    // Count in, then go.
    const count = $('countdown');
    for (const n of ['3', '2', '1', 'Go!']) {
      count.textContent = n;
      count.hidden = false;
      await new Promise((r) => setTimeout(r, n === 'Go!' ? 500 : 800));
      if (App.state.mode !== 'game' || !tracking) {
        count.hidden = true;
        return;
      }
    }
    count.hidden = true;
    DM.Live.recentre();
    spawnIn = 0.4;
    running = true;
  }

  function finish() {
    running = false;
    DM.Games.setBusy(false);
    const best = Math.max(readBest(), score);
    DM.Storage.write(BEST_KEY, Object.assign({}, DM.Storage.read(BEST_KEY) || {}, { catch: best }));
    ui.final.textContent = String(score);
    ui.best.textContent = score >= best && score > 0 ? 'A new best!' : `Best: ${best}`;
    show('end');
  }

  function quit() {
    running = false;
    DM.Games.setBusy(false);
    stars = [];
    stopTracking();
    show('start');
  }

  $('game-go').addEventListener('click', begin);
  $('game-again').addEventListener('click', begin);
  $('game-stop').addEventListener('click', () => {
    if (running) finish();
    stopTracking();
  });

  DM.Games.register({
    id: 'catch',
    label: 'Catch the stars',
    icon: 'star',
    accent: '#facc15',
    about: 'Reach out and touch the stars',
    section: 'catch-ui',
    activate() {
      if (mirrorBefore === null) mirrorBefore = App.state.liveMirror;
      App.state.liveMirror = false; // seen from behind: your left is the screen's left
      App.frame('behind');
      // Seen from behind, the front spotlights would leave the dancer dark: move them round behind.
      App.useLighting((L) => Object.assign({}, L, {
        lights: L.lights.map((l) => Object.assign({}, l, {
          pos: [l.pos[0], l.pos[1], -Math.abs(l.pos[2])],
          aim: [l.aim[0], l.aim[1], 0.6],
        })),
      }));
      ui.best.textContent = '';
      lastShown = {};
      ui.status.textContent = '';
      $('game-best-start').textContent = readBest() ? `Best: ${readBest()}` : '';
      show('start');
    },
    deactivate() {
      if (mirrorBefore !== null) {
        App.state.liveMirror = mirrorBefore;
        App.useLighting(null);
      }
      mirrorBefore = null;
      if (running || tracking) quit();
      show('start');
    },
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (running || tracking)) {
      if (running) finish();
      stopTracking();
    }
  });

  // For the headless test: run a round with poses pushed by hand.
  DM.CatchGame = {
    state: () => ({ running, score, combo, timeLeft, stars: stars.length }),
    startWithoutCamera() {
      show('hud');
      stars = [];
      score = 0;
      combo = 0;
      timeLeft = ROUND;
      spawnIn = 0;
      running = true;
    },
    placeStar(pos) {
      stars.push({ pos: pos.slice(), speed: 0, colour: STAR_COLOURS[0], caught: 0, spin: 0 });
    },
    finish,
  };
})();
