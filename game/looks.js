// Looks: ready-made lighting for the stage. A dance names one (`look`); the
// player lights the stage with it while it plays, without touching the
// lighting saved in the Lighting screen.
//
//   DM.Looks.get(id)     { id, name, ring (the floor ring's colour), left, right, backdrop, fill }
//   DM.Looks.lighting(id)  a full lighting object (see game/lighting-data.js), or null
//   DM.Looks.plain()       soft white light, for choosing colours by
// 'neon' is also the lighting a new device starts with (game/lighting-data.js).
(function () {
  const DM = (window.DM = window.DM || {});

  const LOOKS = [
    { id: 'neon', name: 'Neon', left: '#ff3fd0', right: '#27d9ff', backdrop: '#33205c', fill: '#8f86d8', ring: '#27d9ff' },
    { id: 'sunset', name: 'Sunset', left: '#ff8a3d', right: '#ffd34d', backdrop: '#8a3350', fill: '#c08aa0', ring: '#ffd34d' },
    { id: 'ocean', name: 'Ocean', left: '#39e6b8', right: '#5b8cff', backdrop: '#1d5a7a', fill: '#86a8d0', ring: '#5b8cff' },
    { id: 'violet', name: 'Violet', left: '#a06bff', right: '#ff5fa8', backdrop: '#54309a', fill: '#9a86d8', ring: '#ff5fa8' },
  ];
  const get = (id) => LOOKS.find((l) => l.id === id) || null;

  function build(look) {
    const spot = (side, name, pair, colour) => ({
      id: 'spot.' + (side < 0 ? 'L' : 'R'), name, pair, on: true, colour, brightness: 1.5,
      pos: [2.6 * side, 2.7, 1.2], aim: [0, 0.75, 0], beam: 27, softness: 0.45, shadows: true,
    });
    return {
      version: 1,
      ambient: 0.42,
      ambientColour: look.fill,
      backdrop: look.backdrop,
      lights: [spot(-1, 'Spotlight (left)', 'spot.R', look.left), spot(1, 'Spotlight (right)', 'spot.L', look.right)],
    };
  }

  function plain() {
    const L = build({ left: '#fff0dc', right: '#dfe8ff', backdrop: '#3a3e4c', fill: '#a9b0cc' });
    L.ambient = 0.5;
    L.lights.forEach((l) => Object.assign(l, { brightness: 0.8, pos: [Math.sign(l.pos[0]) * 1.5, 3.2, 2], beam: 24 }));
    return L;
  }

  DM.Looks = { list: () => LOOKS.slice(), get, lighting: (id) => (get(id) ? build(get(id)) : null), plain };
})();
