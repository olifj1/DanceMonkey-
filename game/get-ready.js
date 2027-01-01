// Getting ready in front of the camera: the phone is propped up, and whoever dances walks back to their place. Until they
// are there, all of them in view and standing still, nothing starts, and the dancer waits in the middle of the stage.
//   const g = new DM.GetReady();  g.look(image, t) → { ready, say }     image: the tracker's points on the picture, or null
(function () {
  const DM = (window.DM = window.DM || {});
  const STILL = 1.2; // seconds of standing still
  const SWAY = 0.035; // of the picture: as much as someone standing still moves
  const ENOUGH = 10; // seconds: with no room for the feet, hips and shoulders will do
  const FEET = [27, 28];
  const BODY = [11, 12, 23, 24];

  function GetReady() {
    this.past = [];
    this.since = null;
  }
  GetReady.prototype.look = function (image, t) {
    const inside = (i) => image[i] && (image[i].visibility ?? 1) >= 0.5 && image[i].x > 0.02 && image[i].x < 0.98 && image[i].y > 0 && image[i].y < 0.99;
    if (!image || !image.length || !BODY.every(inside)) {
      this.past = [];
      return { ready: false, say: image && image.length ? 'Step back' : 'Step into view' };
    }
    if (this.since === null) this.since = t;
    const mid = (a, b, k) => (image[a][k] + image[b][k]) / 2;
    this.past.push({ t, at: [mid(23, 24, 'x'), mid(23, 24, 'y'), mid(11, 12, 'y')] });
    while (this.past.length > 1 && this.past[1].t <= t - STILL) this.past.shift();
    if (!FEET.every(inside) && t - this.since < ENOUGH) return { ready: false, say: 'Step back' };
    const long = t - this.past[0].t >= STILL * 0.95;
    const moved = Math.max(...[0, 1, 2].map((k) => Math.max(...this.past.map((p) => p.at[k])) - Math.min(...this.past.map((p) => p.at[k]))));
    return { ready: long && moved < SWAY, say: 'Stand still' };
  };
  DM.GetReady = GetReady;
})();
