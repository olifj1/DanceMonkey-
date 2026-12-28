// Saved cameras as pictures: what each one sees.
//   DM.ShotCards.grid({ on, pick(id), hold?(id) })
//   DM.ShotCards.menu(id, { done(id | null) })   rename, copy or delete one
//   DM.ShotCards.save()                          the view on the screen now, under a name: a promise of the shot, or null
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Shots || !DM.LightCards) return;
  const { el, seg } = DM.UI;
  const S = DM.Shots;

  const grid = (o) => DM.LightCards.tiles(S.list().map((s) => ({
    id: s.id,
    name: s.name,
    lighting: () => DM.Lights.lighting(DM.Lights.base()),
    // Moving in is shown near its end, going round part of the way.
    view: S.look(s, { beats: 3, part: 0.7 }),
  })), o);

  const free = () => {
    const names = new Set(S.list().map((s) => s.name));
    let n = 1;
    while (names.has(`My camera ${n}`)) n++;
    return `My camera ${n}`;
  };
  async function save() {
    const views = DM.Cam.views(); // before the card opens, so it's what was seen
    let how = 'follow';
    const input = DM.Ask.nameField(free());
    const body = el('div', 'ask-fields');
    body.append(input, seg(S.HOW, how, (v) => (how = v), 'How it moves'));
    const answer = DM.Ask.card({ title: 'Save this view', body, yes: 'Save', top: true });
    input.focus();
    input.select();
    if (!(await answer)) return null;
    return S.add(input.value.trim() || free(), how, how === 'still' ? views.stage : views.dancer);
  }

  function menu(id, { done }) {
    const s = S.list().find((x) => x.id === id);
    if (!s) return;
    const copy = ['copy', 'Make a copy', async () => {
      const name = await DM.Ask.name({ title: 'Name this camera', value: `${s.name} 2` });
      if (name) done(S.add(name, s.how, s.view).id);
    }];
    DM.Ask.menu({ title: s.name, sub: s.builtIn ? 'Comes with the app' : '', items: s.builtIn ? [copy] : [
      ['pencil', 'Rename', async () => {
        const name = await DM.Ask.name({ title: 'Name this camera', value: s.name });
        if (name) S.rename(id, name);
        done(id);
      }],
      copy,
      s.app ? ['reset', 'Back to the one in the app', async () => {
        if (!(await DM.Ask.sure('Go back to the one in the app?', { text: 'Your changes since you published it will go.', yes: 'Go back', danger: true }))) return;
        S.remove(id);
        done(id);
      }, true] : ['trash', 'Delete', async () => {
        const used = S.uses(id).length;
        const text = used ? `Used in ${DM.LightCards.many(used)}, which will keep it.` : 'No dance uses it.';
        if (!(await DM.Ask.sure(`Delete “${s.name}”?`, { text, yes: 'Delete' }))) return;
        S.remove(id);
        done(null);
      }, true],
    ] });
  }

  DM.ShotCards = { grid, menu, save };
})();
