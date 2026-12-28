// Publishing a dance, in the dev menu: choose it, save its file, put the file on GitHub. There it is built into the
// app by a workflow, as a pull request to merge (publish/README.md). The app itself has no way into GitHub.
//   DM.PublishUI.choose()
(function () {
  const DM = window.DM;
  if (!DM || !DM.Publish || !DM.Dev) return;
  const { el, chips, seg } = DM.UI;
  const UPLOAD = 'https://github.com/olifj1/DanceMonkey-/upload/main/publish';
  const sorry = (err) => DM.Ask.card({ title: 'It can’t be published yet', text: err.message, yes: 'OK', no: 'Close' });

  async function choose() {
    const built = await DM.Dances.list();
    const mine = [];
    for (const r of DM.Routines.list()) if (!(await DM.Dances.untouched(r))) mine.push(r);
    if (!mine.length) return DM.Ask.card({ title: 'Nothing to publish', text: 'Make a dance, or change one, and it will be here.', yes: 'OK', no: 'Close' });
    return DM.Ask.menu({
      title: 'Publish a dance',
      sub: 'It becomes part of the app, for everyone.',
      items: mine.map((r) => ['party', r.name, () => details(r, built.find((d) => d.id === r.from))]),
    });
  }

  async function details(dance, from) {
    let level = (from && from.difficulty) || 'easy';
    let instead = !!from;
    const body = el('div', 'ask-fields');
    if (from) body.append(seg([[true, 'Change the one in the app'], [false, 'Add as a new one']], instead, (v) => (instead = v), 'How'));
    body.append(chips('Level', [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']], level, (v) => (level = v)));
    body.append(el('p', 'hint', 'Moves, music, lights, cameras and dancer go with it. From clips you filmed, only the movement goes, never the video.'));
    if (!(await DM.Ask.card({ title: `Publish “${dance.name}”`, body, yes: 'Make the file' }))) return;
    let made;
    try {
      made = await DM.Publish.pack(dance, { difficulty: level, ...(instead ? { id: from.id } : {}) });
    } catch (err) {
      await sorry(err);
      return;
    }
    const text = JSON.stringify(made.file);
    const name = `publish-${dance.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'dance'}.json`;
    const notes = made.notes.length ? ` ${made.notes.join('. ')}.` : '';
    // iPhone only opens its share sheet straight from a tap: this one.
    if (!(await DM.Ask.card({ title: '1. Save the file', text: `Choose “Save to Files”.${notes}`, yes: 'Save it' }))) return;
    if (!(await DM.BackupUI.save(new File([text], name, { type: 'application/json' })))) return;
    const link = el('a', 'btn lg wide', 'Open GitHub');
    Object.assign(link, { href: UPLOAD, target: '_blank', rel: 'noopener' });
    const steps = el('div', 'ask-fields');
    steps.append(
      el('p', null, `Choose ${name} there, then “Commit changes”. About a minute later there’s a pull request. Merge it, and the dance is in the app.`),
      link
    );
    await DM.Ask.card({ title: '2. Put it on GitHub', body: steps, yes: 'Done', no: 'Close' });
  }

  DM.Dev.add('upload', 'Publish a dance', choose, true);
  DM.PublishUI = { choose };
})();
