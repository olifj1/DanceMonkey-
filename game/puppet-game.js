// Puppet: the dancer copies you. Nothing to win: stand the phone up, step back and move.
//
// The dancer faces you like a mirror (App.state.liveMirror). The camera only runs between Start and Stop, and stops
// when the game is left or the app is hidden. The middle of the stage is where you stand once the camera has seen
// all of you for a moment (SETTLE), not where you pressed Start; the same if you go away and come back.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Games) return;

  const SETTLE = 1; // seconds
  const GONE = 2;
  const FEET = [27, 28]; // the ankles in the tracker's points: seen, so the whole body is

  const $ = (id) => document.getElementById(id);
  const ui = { about: $('puppet-about'), go: $('puppet-go'), stop: $('puppet-stop'), status: $('game-status'), video: $('game-video'), pip: $('game-pip') };
  if (!ui.go) return;

  let on = false;
  let turn = 0; // Stop, or leaving, while the camera is still starting
  let mirrorBefore = null;
  let wake = null;
  let since = null; // when all of you came into view
  let seen = 0; // when you were last seen
  let centred = false;

  const say = (text) => DM.UI.setText(ui.status, text);

  function onFrame(f) {
    const now = f ? f.t : performance.now() / 1000;
    if (!f || !f.pose) {
      since = null;
      if (now - seen > GONE) centred = false;
      say('Step back so I can see all of you');
      return;
    }
    if (now - seen > GONE) centred = false;
    seen = now;
    const all = !f.image || FEET.every((i) => (f.image[i].visibility ?? 1) > 0.5 && f.image[i].y < 1);
    if (!all) since = null;
    else if (since === null) since = now;
    if (all && !centred && now - since >= SETTLE) {
      centred = true;
      DM.Live.recentre();
    }
    say(all || centred ? '' : 'Step back so I can see your feet');
    App.setLivePose(f.pose);
    if (App.state.pose !== 'live') App.setPose('live');
  }

  function show() {
    document.body.classList.toggle('game-busy', on);
    ui.about.hidden = on;
    ui.go.hidden = on;
    ui.stop.hidden = !on;
    ui.pip.hidden = !on;
  }

  async function start() {
    const mine = ++turn;
    on = true;
    since = null;
    seen = 0;
    centred = false;
    show();
    say('Starting the camera…');
    keepAwake();
    // The phone stands with its screen towards you: always the front camera.
    const s = Object.assign({ model: 'lite', smoothing: 'medium', travel: 1 }, DM.Storage.read('dancemonkey.capture.settings.v1') || {});
    ui.pip.classList.add('mirrored');
    try {
      await DM.Live.start({
        skel: App.skel, video: ui.video, facing: 'user', model: s.model, smoothing: s.smoothing, travel: s.travel || 1,
        onStatus: (t) => mine === turn && say(t),
        onFrame: (f) => mine === turn && onFrame(f),
      });
    } catch (err) {
      if (mine !== turn) return;
      console.warn(err);
      stop();
      say(DM.Tracker.explain(err));
    }
  }

  function stop() {
    if (!on) return;
    turn += 1;
    on = false;
    DM.Live.stop();
    if (wake) wake.release().catch(() => {});
    wake = null;
    say('');
    show();
    if (App.state.mode === 'game') App.setPose('stand');
  }

  async function keepAwake() {
    try {
      if (!navigator.wakeLock) return;
      const w = await navigator.wakeLock.request('screen');
      if (on && !wake) wake = w;
      else w.release();
    } catch (err) {
      /* not allowed just now */
    }
  }

  ui.go.addEventListener('click', start);
  ui.stop.addEventListener('click', stop);
  document.addEventListener('visibilitychange', () => document.hidden && stop());

  DM.Games.register({
    id: 'puppet',
    label: 'Puppet',
    icon: 'user',
    accent: '#a78bfa',
    about: 'The dancer copies you',
    section: 'puppet-ui',
    activate() {
      if (mirrorBefore === null) mirrorBefore = App.state.liveMirror;
      App.state.liveMirror = true;
      App.setPose('stand');
      App.frame('dancer');
      say('');
      show();
    },
    deactivate() {
      stop();
      say('');
      if (mirrorBefore !== null) App.state.liveMirror = mirrorBefore;
      mirrorBefore = null;
    },
  });

  DM.PuppetGame = { onFrame, state: () => ({ on, centred }) }; // for the smoke test
})();
