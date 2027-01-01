// *Hands*, the line that folds on a clip's page and in *Make a move*: one switch that sets them well, and each part of it
// behind the arrow (game/hands.js).
//   DM.HandsLine.make(get, set)    get(): the `hands` now, or null; set(hands or null): change them
(function () {
  const DM = (window.DM = window.DM || {});
  const { el, chips, about, fold, flip } = DM.UI;

  function make(get, set) {
    const wrap = el('div');
    function show() {
      const on = flip('Hands', !!get(), (yes) => {
        set(yes ? { ...DM.Hands.USUAL } : null);
        show();
      });
      on.id = 'hands-on';
      const part = (key, name, choices, help) => {
        const c = about(chips(name, choices, get()[key], (v) => set({ ...get(), [key]: Number(v) })), help);
        c.id = `hands-${key}`;
        return c;
      };
      wrap.replaceChildren(fold('hands', 'Hands', (box) => {
        if (!get()) {
          box.append(el('p', 'hint', 'Turn Hands on to choose how they’re held.'));
          return;
        }
        box.append(
          part('wrist', 'Wrists', [[0, 'As filmed'], [0.5, 'Halfway'], [1, 'Straight']], 'hands-wrist'),
          part('curl', 'Fingers', [[0.5, 'Soft'], [1, 'Natural'], [1.8, 'Curled']], 'hands-curl'),
          part('point', 'Point when the arm stretches', [[0, 'Off'], [0.5, 'A little'], [1, 'Fully']], 'hands-point')
        );
      }, { control: on, about: 'hands' }));
    }
    show();
    return wrap;
  }

  DM.HandsLine = { make };
})();
