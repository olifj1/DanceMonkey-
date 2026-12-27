// Which camera is looking: Dance cam (faces her and keeps with her) or Free cam (wherever the player has moved
// it). Moving the view switches to Free; the button goes back to Dance cam. Later, Dance cam will play the
// dance's own camera blocks (docs/PLAN.md, step U).
//   DM.Cam.isFree()      DM.Cam.dance()   back to Dance cam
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

  App.camera.onMove = () => set(true);
  // Any framing of the whole dancer is Dance cam again.
  App.on((what) => what === 'frame' && set(false));

  DM.Cam = {
    isFree: () => free,
    dance,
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
