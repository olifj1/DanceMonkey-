// Lights as pictures: a card for each saved light, with the dancer standing in it.
//   DM.LightCards.grid({ on, pick(id), hold?(id) })   a grid; on: the id chosen
//   DM.LightCards.tiles(items, { on, pick, hold })    the same cards for other things (editors/shot-cards.js)
//   DM.LightCards.menu(id, { done(id | null), edit?() })   edit, rename, copy or delete one (done: what to show next)
//   DM.LightCards.save(lighting, name?)               asks for a name and keeps it: a promise of the light, or null
// The pictures are drawn one at a time once the card is showing, and kept until the dancer or the light changes.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Lights) return;
  const { el, button } = DM.UI;
  const drawn = new Map(); // light (as text) -> picture
  App.on((what) => ['dressed', 'dancer', 'wardrobe'].includes(what) && drawn.clear());

  // The dancer standing in this light, seen from the front (or from `view`).
  function picture(lighting, view) {
    const key = JSON.stringify([lighting, view]);
    if (!drawn.has(key)) {
      const c = el('canvas');
      c.width = 150;
      c.height = 165;
      const high = App.body().tall ? App.body().tall() : 1.5;
      App.snapshot(c, {
        pose: DM.TestPoses.stand(), lighting, ring: lighting.ring,
        view: view || { target: [0, high / 2, 0], yaw: 0, pitch: 0.06, dist: (high + 0.2) / (2 * Math.tan(0.375)), fov: 0.75 },
      });
      drawn.set(key, c.toDataURL('image/jpeg', 0.8));
    }
    return drawn.get(key);
  }

  let queue = [];
  let busy = false;
  async function draw() {
    if (busy) return;
    busy = true;
    await DM.Dancers.ready();
    while (queue.length) {
      const [im, item] = queue.shift();
      await new Promise((r) => setTimeout(r, 0));
      if (im.isConnected) im.src = picture(item.lighting(), item.view);
    }
    busy = false;
  }

  // items: [{ id, name, lighting(), view? }]
  function tiles(items, { on, pick, hold }) {
    const cards = el('div', 'outfits lights');
    for (const l of items) {
      const c = button('', 'outfit' + (l.id === on ? ' on' : ''), () => pick(l.id));
      c.dataset.card = l.id;
      c.setAttribute('aria-pressed', l.id === on ? 'true' : 'false');
      const im = el('img');
      im.alt = '';
      im.draggable = false;
      const now = drawn.get(JSON.stringify([l.lighting(), l.view]));
      if (now) im.src = now;
      else queue.push([im, l]);
      c.append(im, el('span', null, l.name));
      if (hold) DM.UI.hold(c, () => hold(l.id));
      cards.append(c);
    }
    draw();
    return cards;
  }
  const grid = (o) => tiles(DM.Lights.list().map((l) => ({ id: l.id, name: l.name, lighting: () => DM.Lights.lighting(l.id) })), o);

  async function save(lighting, name = '') {
    const names = new Set(DM.Lights.list().map((l) => l.name));
    let n = 1;
    while (names.has(`My lights ${n}`)) n++;
    const given = await DM.Ask.name({ title: 'Name these lights', value: name || `My lights ${n}` });
    return given ? DM.Lights.add(given, lighting) : null;
  }

  const many = (n) => (n === 1 ? 'one routine' : `${n} routines`);
  function menu(id, { done, edit }) {
    const l = DM.Lights.get(id);
    if (!l) return;
    const copy = ['copy', 'Make a copy', async () => {
      const made = await save(DM.Lights.lighting(id), `${l.name} 2`);
      if (made) done(made.id);
    }];
    const change = edit ? [['sliders', 'Edit', edit]] : [];
    const items = l.builtIn ? [...change, copy] : [
      ...change,
      ['pencil', 'Rename', async () => {
        const name = await DM.Ask.name({ title: 'Name these lights', value: l.name });
        if (name) DM.Lights.rename(id, name);
        done(id);
      }],
      copy,
      l.app ? ['reset', 'Back to the original', async () => {
        if (!(await DM.Ask.sure('Go back to the original?', { text: 'Your changes to these lights will go, in every routine that uses them.', yes: 'Go back', danger: true }))) return;
        DM.Lights.remove(id);
        done(id);
      }, true] : ['trash', 'Delete', async () => {
        const used = DM.Lights.uses(id).length;
        const text = used ? `Used in ${many(used)}, which will keep looking the same.` : 'No routine uses it.';
        if (!(await DM.Ask.sure(`Delete “${l.name}”?`, { text, yes: 'Delete' }))) return;
        DM.Lights.remove(id);
        done(null);
      }, true],
    ];
    DM.Ask.menu({ title: l.name, sub: l.builtIn ? 'Preset' : l.app ? 'Preset, changed by you' : '', items });
  }

  DM.LightCards = { grid, tiles, menu, save, many };
})();
