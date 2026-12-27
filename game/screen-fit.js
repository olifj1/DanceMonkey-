// On some iPhones an app on the Home Screen is told its page is shorter than the screen by the height of the
// status bar, which leaves an empty strip along the bottom. --short is that height (0 everywhere else);
// style.css lets the dance list and the player reach down over it.
(function () {
  function fit() {
    let short = 0;
    if (window.navigator.standalone === true) {
      const wide = innerWidth > innerHeight;
      const tall = wide ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
      const gap = tall - innerHeight;
      if (gap > 0 && gap <= 80) short = gap;
    }
    document.documentElement.style.setProperty('--short', `${short}px`);
  }
  fit();
  window.addEventListener('resize', fit);
})();
