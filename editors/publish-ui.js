// Publishing, in the dev menu: tick what is new or changed, save it as one file, put the file on GitHub. There it is
// built into the app by a workflow, as a pull request to merge (publish/README.md). The app itself has no way into GitHub.
//   DM.PublishUI.choose()
(function () {
  const DM = window.DM;
  if (!DM || !DM.Publish || !DM.Dev) return;
  const { el, chips, toggle, button } = DM.UI;
  const UPLOAD = 'https://github.com/olifj1/DanceMonkey-/upload/main/publish';
  const KINDS = [['dance', 'Routines'], ['move', 'Moves'], ['light', 'Lights'], ['camera', 'Cameras'], ['look', 'Looks'], ['fit', 'How clothes fit'], ['beat', 'Songs’ beats']];
  const LEVELS = [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']];
  const sorry = (err) => DM.Ask.card({ title: 'That didn’t work', text: err.message, yes: 'OK', no: 'Close' });

  async function choose() {
    let items;
    const w = DM.BackupUI.working('Looking for changes…');
    try {
      items = await DM.Publish.changes();
    } catch (err) {
      w.done();
      await sorry(err);
      return;
    }
    w.done();
    if (!items.length) {
      await DM.Ask.card({ title: 'Nothing to publish', text: 'Everything here is in the app already.', yes: 'OK', no: 'Close' });
      return;
    }
    const on = new Set(items.filter((i) => !i.why));
    const body = el('div', 'publish-list');
    const all = button('', 'btn publish-all', () => {
      const can = items.filter((i) => !i.why);
      const every = can.every((i) => on.has(i));
      can.forEach((i) => (every ? on.delete(i) : on.add(i)));
      draw();
    });
    function draw() {
      const top = body.scrollTop;
      const can = items.filter((i) => !i.why);
      all.textContent = can.every((i) => on.has(i)) ? 'Untick all' : 'Tick all';
      body.replaceChildren(...(can.length > 1 ? [all] : []));
      for (const [kind, title] of KINDS) {
        const here = items.filter((i) => i.kind === kind);
        if (here.length) body.append(el('h3', null, title), ...here.map(line));
      }
      body.scrollTop = top;
      const go = body.closest('form') && body.closest('form').querySelector('[type=submit]');
      if (go) go.disabled = !on.size;
    }
    function line(i) {
      const t = toggle(i.name, on.has(i), (v) => {
        v ? on.add(i) : on.delete(i);
        draw();
      });
      t.querySelector('span').append(el('small', null, i.why || (i.isNew ? 'New' : 'Changed')));
      if (i.why) {
        t.classList.add('dim');
        t.querySelector('input').disabled = true;
      }
      if (i.kind !== 'dance' || !on.has(i)) return t;
      const box = el('div', 'publish-dance');
      box.append(t);
      if (i.from) box.append(chips('', [[true, 'Change the one in the app'], [false, 'Add as a new one']], i.instead, (v) => (i.instead = v)));
      box.append(chips('', LEVELS, i.level, (v) => (i.level = v)));
      return box;
    }
    draw();
    if (!(await DM.Ask.card({ title: 'Publish changes', text: 'What you tick becomes part of the app, for everyone.', body, yes: 'Make the file' })) || !on.size) return;

    let made;
    try {
      made = await DM.Publish.make(items.filter((i) => on.has(i)));
    } catch (err) {
      await sorry(err);
      return;
    }
    const d = new Date();
    const two = (n) => String(n).padStart(2, '0');
    const name = `publish-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.json`;
    const notes = made.notes.length ? ` ${made.notes.join('. ')}.` : '';
    // iPhone only opens its share sheet straight from a tap: this one.
    if (!(await DM.Ask.card({ title: '1. Save the file', text: `Choose “Save to Files”.${notes}`, yes: 'Save it' }))) return;
    if (!(await DM.BackupUI.save(new File([JSON.stringify(made.file)], name, { type: 'application/json' })))) return;
    const link = el('a', 'btn lg wide', 'Open GitHub');
    Object.assign(link, { href: UPLOAD, target: '_blank', rel: 'noopener' });
    const steps = el('div', 'ask-fields');
    steps.append(
      el('p', null, `Choose ${name} there, then “Commit changes”. About a minute later there’s a pull request. Merge it, and it’s all in the app.`),
      link
    );
    await DM.Ask.card({ title: '2. Put it on GitHub', body: steps, yes: 'Done', no: 'Close' });
  }

  DM.Dev.add('upload', 'Publish changes', choose, true);
  DM.PublishUI = { choose };
})();
