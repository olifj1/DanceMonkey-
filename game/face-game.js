// Copy the face: the avatar faces you like a mirror and copies your face.
// A face to pull is shown (Big smile, Wink, Roar like a lion …); hold it until
// the bar fills to score, then the next one comes. Bars show how close each
// part of your face is. Rounds last 60 seconds; a face not managed in 10
// seconds is skipped. "Easier" lowers how far each part has to go.
//
// Targets are data in game/face.js (DM.Face.TARGETS). The camera only runs
// during a round.
//
// NOT IN THE APP since 0.46.0: it waits for dancers with faces that move. It isn't loaded by play.html; to bring
// it back, add its script tag after game/games.js and its line in sw.js. The smoke test still plays it.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Games) return;
  const F = DM.Face;

  const ROUND = 60;
  const HOLD = 0.7; // seconds a face must be held
  const GIVE_UP = 10; // seconds before a face is skipped
  const BEST_KEY = 'dancemonkey.games.best.v1';
  const SETTINGS_KEY = 'dancemonkey.games.settings.v1';

  // Its part of the page.
  document.getElementById('game-status').insertAdjacentHTML('beforebegin', `
    <div id="face-hud" class="game-hud" hidden>
      <div class="hud-box"><span class="hud-label">Score</span><span id="face-score" class="hud-value">0</span></div>
      <div class="hud-box"><span class="hud-label">Time</span><span id="face-time" class="hud-value">60</span></div>
      <button type="button" id="face-skip" class="btn">Skip</button>
      <button type="button" id="face-stop" class="btn">Stop</button>
    </div>`);
  document.getElementById('game-round').insertAdjacentHTML('beforebegin', `
    <div id="face-ui" class="game-section" data-game="face">
      <div id="face-start" class="game-card">
        <h2>Copy the face</h2>
        <p>Hold the phone or prop it up close, so your face fills the camera. Pull the face you’re shown and hold it until the bar fills!</p>
        <div class="chips face-ease" role="group" aria-label="How hard">
          <button type="button" class="chip" data-ease="0.75">Easier</button>
          <button type="button" class="chip" data-ease="1">Normal</button>
        </div>
        <p id="face-best-start" class="hint"></p>
        <button type="button" id="face-go" class="btn primary lg wide"><i data-icon="play" data-size="18"></i>Start</button>
      </div>
      <div id="face-target" class="face-target" hidden>
        <div class="face-target-top">
          <span id="face-emoji" class="face-emoji">😁</span>
          <span id="face-name" class="face-name">Big smile</span>
        </div>
        <div class="face-hold"><div id="face-hold-fill" class="face-hold-fill"></div></div>
        <div id="face-parts" class="face-parts"></div>
      </div>
      <div id="face-end" class="game-card" hidden>
        <h2>Time’s up!</h2>
        <p id="face-final" class="big-score">0</p>
        <p id="face-best" class="hint"></p>
        <button type="button" id="face-again" class="btn primary lg wide"><i data-icon="repeat" data-size="18"></i>Play again</button>
      </div>
    </div>`);
  if (DM.Icons.fill) DM.Icons.fill(document.getElementById('game-ui'));

  const $ = (id) => document.getElementById(id);
  const ui = {
    start: $('face-start'),
    hud: $('face-hud'),
    end: $('face-end'),
    target: $('face-target'),
    score: $('face-score'),
    time: $('face-time'),
    emoji: $('face-emoji'),
    name: $('face-name'),
    holdFill: $('face-hold-fill'),
    parts: $('face-parts'),
    final: $('face-final'),
    best: $('face-best'),
    bestStart: $('face-best-start'),
    status: $('game-status'),
    video: $('game-video'),
    pip: $('game-pip'),
  };
  if (!ui.start) return;

  const settings = Object.assign({ faceEase: 1 }, DM.Storage.read(SETTINGS_KEY) || {});
  const easeChips = [...document.querySelectorAll('.face-ease .chip')];
  const syncEase = () => easeChips.forEach((c) => c.classList.toggle('on', Number(c.dataset.ease) === settings.faceEase));
  easeChips.forEach((c) =>
    c.addEventListener('click', () => {
      settings.faceEase = Number(c.dataset.ease);
      DM.Storage.write(SETTINGS_KEY, Object.assign({}, DM.Storage.read(SETTINGS_KEY) || {}, { faceEase: settings.faceEase }));
      syncEase();
    })
  );
  syncEase();

  // ---- State ---------------------------------------------------------------
  let active = false;
  let running = false;
  let tracking = false;
  let mirrorBefore = null;
  let timeLeft = ROUND;
  let score = 0;
  let target = null;
  let targetTime = 0;
  let hold = 0;
  let bag = [];
  let latest = {}; // the face's latest readings
  let smoother = new F.Smoother();
  const shown = {};
  let partBars = [];

  const setText = (key, el, text) => {
    if (shown[key] === text) return;
    shown[key] = text;
    el.textContent = text;
  };
  const setWidth = (key, el, frac) => {
    const pc = Math.round(Math.max(0, Math.min(1, frac)) * 50) * 2; // 2% steps
    if (shown[key] === pc) return;
    shown[key] = pc;
    el.style.width = `${pc}%`;
  };
  function show(which) {
    ui.start.hidden = which !== 'start';
    ui.hud.hidden = which !== 'hud';
    ui.target.hidden = which !== 'hud';
    ui.end.hidden = which !== 'end';
  }
  const readBest = () => ((DM.Storage.read(BEST_KEY) || {}).face || 0);

  // ---- Sounds ----------------------------------------------------------------
  let audio = null;
  function chime(good) {
    if (!audio) return;
    const t = audio.currentTime;
    (good ? [523, 659, 784] : [220]).forEach((f, i) => {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = good ? 'sine' : 'triangle';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.07);
      g.gain.exponentialRampToValueAtTime(0.2, t + i * 0.07 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.07 + 0.25);
      o.connect(g).connect(audio.destination);
      o.start(t + i * 0.07);
      o.stop(t + i * 0.07 + 0.3);
    });
  }

  // ---- Targets -----------------------------------------------------------------
  function nextTarget() {
    if (!bag.length) {
      bag = F.TARGETS.slice();
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      if (target && bag[bag.length - 1] === target) bag.unshift(bag.pop());
    }
    target = bag.pop();
    targetTime = 0;
    hold = 0;
    setText('emoji', ui.emoji, target.emoji);
    setText('name', ui.name, target.name);
    buildParts();
  }

  // A bar for each part of the face the target needs, with a mark where it counts.
  function buildParts() {
    const m = F.match(target, latest, settings.faceEase);
    partBars = m.parts.map((p, i) => {
      const row = document.createElement('div');
      row.className = 'face-part';
      const label = document.createElement('span');
      label.className = 'face-part-label';
      label.textContent = p.max !== undefined && p.min === 0 ? `${p.label}: keep low` : p.label;
      const bar = document.createElement('div');
      bar.className = 'face-part-bar';
      const fill = document.createElement('div');
      fill.className = 'face-part-fill';
      const mark = document.createElement('div');
      mark.className = 'face-part-mark';
      const at = p.max !== undefined && p.min === 0 ? p.max : p.min;
      mark.style.left = `${Math.round(at * 100)}%`;
      bar.append(fill, mark);
      row.append(label, bar);
      return { row, fill, key: `part${i}:${target.id}` };
    });
    ui.parts.replaceChildren(...partBars.map((b) => b.row));
    ui.parts.dataset.sig = m.parts.map((p) => p.name).join();
  }

  function updateParts(m) {
    // The best alternative can change (a wink with the other eye): rebuild if the labels change.
    const sig = m.parts.map((p) => p.name).join();
    if (ui.parts.dataset.sig !== sig) {
      ui.parts.dataset.sig = sig;
      buildParts();
    }
    m.parts.forEach((p, i) => {
      const b = partBars[i];
      if (!b) return;
      setWidth(b.key, b.fill, p.value);
      const ok = p.ok ? 'ok' : '';
      if (shown[b.key + 'ok'] !== ok) {
        shown[b.key + 'ok'] = ok;
        b.row.classList.toggle('ok', p.ok);
      }
    });
  }

  // ---- Each frame ------------------------------------------------------------------
  App.addLayer({
    update(dt) {
      if (!running) return;
      timeLeft -= dt;
      targetTime += dt;
      const m = F.match(target, latest, settings.faceEase);
      hold = m.met ? hold + dt : Math.max(0, hold - dt * 1.5);
      setWidth('hold', ui.holdFill, hold / HOLD);
      updateParts(m);
      if (hold >= HOLD) {
        score += 10 + (targetTime < 3 ? 5 : 0);
        chime(true);
        flash('Great!');
        nextTarget();
      } else if (targetTime > GIVE_UP) {
        chime(false);
        nextTarget();
      }
      setText('score', ui.score, String(score));
      setText('time', ui.time, String(Math.max(0, Math.ceil(timeLeft))));
      if (timeLeft <= 0) finish();
    },
  });

  let flashTimer = 0;
  function flash(text) {
    const c = $('countdown');
    c.textContent = text;
    c.hidden = false;
    c.classList.add('small');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      c.hidden = true;
      c.classList.remove('small');
    }, 600);
  }

  // ---- Camera --------------------------------------------------------------------
  function onResult(r) {
    if (!tracking) return;
    if (!r || !r.face) {
      setText('status', ui.status, 'Bring your face into the camera');
      return;
    }
    setText('status', ui.status, '');
    const head = F.headTurn(r.face.matrix);
    const s = smoother.apply(F.values(r.face.blend, head), head);
    latest = s.values;
    App.setFace({ expression: F.expression(s.values), head: s.head });
  }

  async function startTracking() {
    const cam = DM.Storage.read('dancemonkey.capture.settings.v1') || {};
    const facing = cam.facing || 'user';
    ui.pip.classList.toggle('mirrored', facing === 'user');
    ui.pip.hidden = false;
    smoother = new F.Smoother();
    tracking = true;
    try {
      await DM.Tracker.start({ video: ui.video, facing, task: 'face', onResult, onStatus: (t) => setText('status', ui.status, t) });
    } catch (err) {
      tracking = false;
      throw err;
    }
    setText('status', ui.status, '');
  }

  function stopTracking() {
    tracking = false;
    DM.Tracker.stop();
    ui.pip.hidden = true;
    App.setFace(null);
    latest = {};
  }

  // ---- Rounds ----------------------------------------------------------------------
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
    score = 0;
    timeLeft = ROUND;
    bag = [];
    target = null;
    nextTarget();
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
    const count = $('countdown');
    for (const n of ['3', '2', '1', 'Go!']) {
      count.textContent = n;
      count.hidden = false;
      await new Promise((r) => setTimeout(r, n === 'Go!' ? 500 : 800));
      if (!active || !tracking) {
        count.hidden = true;
        return;
      }
    }
    count.hidden = true;
    targetTime = 0;
    running = true;
  }

  function finish() {
    running = false;
    DM.Games.setBusy(false);
    const best = Math.max(readBest(), score);
    DM.Storage.write(BEST_KEY, Object.assign({}, DM.Storage.read(BEST_KEY) || {}, { face: best }));
    ui.final.textContent = String(score);
    ui.best.textContent = score >= best && score > 0 ? 'A new best!' : `Best: ${best}`;
    show('end');
  }

  $('face-go').addEventListener('click', begin);
  $('face-again').addEventListener('click', begin);
  $('face-skip').addEventListener('click', () => running && nextTarget());
  $('face-stop').addEventListener('click', () => {
    if (running) finish();
    else {
      show('start');
      DM.Games.setBusy(false);
    }
    stopTracking();
  });

  DM.Games.register({
    id: 'face',
    label: 'Copy the face',
    icon: 'smile',
    accent: '#22d3ee',
    about: 'Pull the face you’re shown',
    section: 'face-ui',
    activate() {
      active = true;
      if (mirrorBefore === null) mirrorBefore = App.state.liveMirror;
      App.state.liveMirror = true; // face to face, like a mirror
      App.setPose('face');
      App.frame('face');
      ui.status.textContent = '';
      Object.keys(shown).forEach((k) => delete shown[k]);
      ui.bestStart.textContent = readBest() ? `Best: ${readBest()}` : '';
      show('start');
    },
    deactivate() {
      active = false;
      running = false;
      stopTracking();
      if (mirrorBefore !== null) App.state.liveMirror = mirrorBefore;
      mirrorBefore = null;
      if (App.state.pose === 'face') App.setPose('stand');
      show('start');
    },
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (running || tracking)) {
      if (running) finish();
      stopTracking();
    }
  });

  // For the headless test: a round fed with made-up readings instead of the camera.
  DM.FaceGame = {
    state: () => ({ running, score, target: target && target.id, hold, timeLeft }),
    startWithoutCamera() {
      show('hud');
      DM.Games.setBusy(true);
      score = 0;
      timeLeft = ROUND;
      bag = [];
      target = null;
      nextTarget();
      running = true;
    },
    feed(blend, matrix = null) {
      tracking = true;
      onResult({ face: { blend, matrix, points: [] } });
    },
    targetId: () => target && target.id,
  };
})();
