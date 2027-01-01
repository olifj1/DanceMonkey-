// *Feet*, the line that folds on a clip's page and in *Make a move*: one switch that sets them well, and each part of it
// behind the arrow (game/feet.js). The same as *Hands* (editors/hands-line.js).
//   DM.FeetLine.make(get, set)    get(): the `feet` now, or null; set(feet or null): change them
(function () {
  const DM = (window.DM = window.DM || {});
  const { el, chips, slider, about, fold, flip } = DM.UI;
  const held = (v) => (v < 0.3 ? 'Only clear steps' : v < 0.7 ? 'Most steps' : 'Slow slides too');

  function make(get, set) {
    const wrap = el('div');
    function show() {
      const on = flip('Feet', !!get(), (yes) => {
        set(yes ? { ...DM.Feet.USUAL } : null);
        show();
      });
      on.id = 'feet-on';
      const change = (key) => (v) => set({ ...get(), [key]: Number(v) });
      const part = (key, node, help) => {
        node.id = `feet-${key}`;
        return about(node, help);
      };
      wrap.replaceChildren(fold('feet', 'Feet', (box) => {
        if (!get()) {
          box.append(el('p', 'hint', 'Turn Feet on to choose how they’re held.'));
          return;
        }
        box.append(
          part('still', slider('What’s held', get().still, 0, 1, 0.05, held, change('still')), 'feet-still'),
          part('hold', chips('How firmly', [[0.5, 'Halfway'], [1, 'Quite still']], get().hold, change('hold')), 'feet-hold'),
          part('flat', chips('Flat on the floor', [[0, 'As filmed'], [0.5, 'Halfway'], [1, 'Flat']], get().flat, change('flat')), 'feet-flat')
        );
      }, { control: on, about: 'feet' }));
    }
    show();
    return wrap;
  }

  DM.FeetLine = { make };
})();
