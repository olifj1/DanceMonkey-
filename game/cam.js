// Which camera is looking: Dance cam (faces her and keeps with her) or Free cam (wherever the player has moved
// it). Moving the view switches to Free; the button goes back to Dance cam. Dance cam plays the cameras on the
// dance's timeline (game/shots.js), if it has any.
//   DM.Cam.isFree()      DM.Cam.dance()   back to Dance cam
//   DM.Cam.drive(hips, dt)   every frame (game/main.js): true if a saved camera has the view
//   DM.Cam.preview(id | null)   try a saved camera by itself (the Library)
//   DM.Cam.views()       the view now: { dancer, stage }, measured from the dancer and from the middle of the stage
//   DM.Cam.button(cls)   a button named after the camera in use, kept up to date
(function () {
  const DM = window.DM;
  const App = DM && DM.App;
  if (!App || !DM.UI) return;
  const { el, setText } = DM.UI;
  let free = false;
  const buttons = [];

  function show() {
    for (const b of buttons) {
      setText(b.querySelector('span'), free ? 'Free cam' : 'Dance cam');
      b.classList.toggle('free', free);
      b.setAttribute('aria-label', free ? 'Free cam. Go back to Dance cam' : 'Dance cam. Move the view for Free cam');
    }
  }
  function set(on) {
    if (free === on) return;
    free = on;
    show();
  }
  function dance() {
    set(false);
    App.frame(App.state.mode === 'dance' ? 'show' : 'dancer');
  }

  // ---- Saved cameras ------------------------------------------------------------------
  let at = null; // where the dancer is on the floor, smoothly
  let trying = null; // { id, beats }
  let room = [0, 1]; // the part of the picture that nothing covers
  let measured = 0;
  function measure() {
    const panel = App.state.mode === 'dance' && document.querySelector('.player-panel');
    room = panel && panel.isConnected ? [0.05, Math.max(0.5, panel.getBoundingClientRect().top / innerHeight)] : [0, 1];
  }
  const fit = (view) => DM.Shots.into(view, room[0], room[1]);
  function drive(hips, dt) {
    const k = at ? 1 - Math.exp(-dt * 3) : 1;
    at = at || [0, 0];
    at = [at[0] + (hips[0] - at[0]) * k, at[1] + (hips[1] - at[1]) * k];
    if (free) return false;
    let view = null;
    if (trying) {
      trying.beats = (trying.beats + dt * 2) % 32;
      const shot = DM.Shots.get(trying.id);
      if (shot) view = DM.Shots.look(shot, { at, beats: trying.beats, part: (trying.beats % 16) / 12 });
    } else if (App.state.pose === 'dance' && App.state.routine && (App.state.routine.cams || []).length) {
      if (--measured < 0) {
        measure();
        measured = 30;
      }
      const front = App.frontView();
      front.target = [at[0], front.target[1], at[1]];
      view = DM.Shots.viewAt(App.state.routine, App.state.beat, at, front, fit);
    }
    if (!view) return false;
    const c = App.camera;
    c.goal = null;
    Object.assign(c, view);
    // If it's moved by hand from here, it goes on from this view and still keeps with the dancer.
    c.pan = [view.target[0] - at[0], 0, view.target[2] - at[1]];
    return true;
  }
  function views() {
    const c = App.camera;
    const { yaw, pitch, dist, fov } = c;
    const from = at || [0, 0];
    return {
      dancer: { yaw, pitch, dist, fov, target: [c.target[0] - from[0], c.target[1], c.target[2] - from[1]] },
      stage: { yaw, pitch, dist, fov, target: c.target.slice() },
    };
  }

  App.camera.onMove = () => set(true);
  // Any framing of the whole dancer is Dance cam again.
  App.on((what) => {
    if (what === 'frame') set(false);
    if (what === 'frame' || what === 'view') measured = 0;
  });

  DM.Cam = {
    isFree: () => free,
    dance,
    drive,
    views,
    preview(id) {
      if (!id === !trying && (!id || trying.id === id) && !free) return;
      trying = id ? { id, beats: 0 } : null;
      if (id) set(false);
    },
    button(cls = '') {
      const b = el('button', `cam-btn ${cls}`);
      b.type = 'button';
      b.append(DM.Icons.el('camera', 18), el('span'));
      b.addEventListener('click', dance);
      buttons.push(b);
      show();
      return b;
    },
  };
  const right = document.querySelector('.scene-right');
  if (right) right.prepend(DM.Cam.button('scene-cam'));
})();
