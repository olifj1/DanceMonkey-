// Backup, in the dev menu (editors/dev-menu.js): make one (then the phone's own "Save to Files"), or put one back.
//   DM.BackupUI.make(), choose() (a file to put back), last() (when, in words), save(file),
//   busy() (a promise while one is put back, or null), working(title) (a card with a bar: { at(0 to 1), done() })
(function () {
  const DM = window.DM;
  if (!DM || !DM.Backup || !DM.Ask) return;
  const { el, button, toggle } = DM.UI;
  const B = DM.Backup;
  const day = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  const size = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`);
  const NAMES = { dances: ['routine', 'routines'], looks: ['look', 'looks'], lights: ['saved light', 'saved lights'], cameras: ['camera', 'cameras'], moves: ['move', 'moves'], clips: ['clip', 'clips'], songs: ['song', 'songs'], clothes: ['3D piece', '3D pieces'], videos: ['video', 'videos'] };
  const words = (c) => {
    const w = Object.keys(NAMES).filter((k) => c[k]).map((k) => `${c[k]} ${NAMES[k][c[k] === 1 ? 0 : 1]}`);
    return w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}` : w[0] || 'nothing';
  };

  // A card with a bar while something is being done; it can't be tapped away.
  function working(title) {
    const back = el('div', 'ask');
    const card = el('div', 'ask-card');
    const bar = el('div', 'ask-progress');
    const fill = el('i');
    bar.append(fill);
    card.append(el('h2', null, title), bar);
    back.append(card);
    document.body.append(back);
    return { at: (p) => (fill.style.width = `${Math.round(p * 100)}%`), done: () => back.remove() };
  }
  const sorry = (err) => DM.Ask.card({ title: 'That didn’t work', text: err.message, yes: 'OK', no: 'Close' });

  async function make() {
    const c = await B.now().catch(() => null);
    if (!c) return sorry(new Error('The saved data couldn’t be read. Close the app, open it and try again.'));
    let videos = false;
    const body = el('div', 'ask-fields');
    if (c.videos) body.append(toggle(`Filmed videos too (${size(c.videoBytes)})`, false, (on) => (videos = on)));
    if (!(await DM.Ask.card({ title: 'Make a backup', text: `One file with ${words({ ...c, videos: 0 })}.`, body, yes: 'Make it' }))) return null;
    const w = working('Making the backup…');
    let made;
    try {
      made = await B.make({ videos }, w.at);
    } catch (err) {
      w.done();
      return sorry(err);
    }
    w.done();
    // iPhone only opens its share sheet straight from a tap: this one.
    if (!(await DM.Ask.card({ title: 'Your backup is ready', text: `${size(made.blob.size)}. Choose “Save to Files”, or send it to yourself.`, yes: 'Save it' }))) return null;
    if (await save(new File([made.blob], made.name, { type: 'application/zip' }))) B.saved();
    return null;
  }

  // Straight from a tap: the phone's own share sheet ("Save to Files"). False if it was closed.
  async function save(file) {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch (err) {
        if (err.name === 'AbortError') return false;
        download(file);
      }
    } else download(file);
    return true;
  }

  function download(file) {
    const a = el('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  let busy = null; // putting one back
  const input = el('input', 'backup-input');
  input.type = 'file';
  input.hidden = true;
  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    input.value = '';
    if (file) busy = putBack(file).finally(() => (busy = null));
  });
  document.body.append(input);

  async function putBack(file) {
    let b;
    try {
      b = await B.read(file);
    } catch (err) {
      return sorry(err);
    }
    let how = 'add';
    const body = el('div', 'ask-fields');
    const say = el('p', 'hint');
    const explain = () => (say.textContent = how === 'add' ? 'What’s missing comes back. Nothing here is changed or lost.' : 'Everything here now goes, and the backup takes its place.');
    body.append(DM.UI.seg([['add', 'Add to what’s here'], ['replace', 'Replace it all']], how, (v) => ((how = v), explain()), 'How'), say);
    explain();
    if (!(await DM.Ask.card({ title: `Backup from ${day(b.made)}`, text: `${words(b.counts)}.`.replace(/^./, (x) => x.toUpperCase()), body, yes: 'Put it back' }))) return null;
    if (how === 'replace' && !(await DM.Ask.sure('Replace everything?', { text: 'Routines, looks, lights and clips on this phone now will go. This can’t be undone.', yes: 'Replace it all', danger: true }))) return null;
    const w = working('Putting it back…');
    let done;
    try {
      done = await B.restore(b, how, w.at);
    } catch (err) {
      w.done();
      return sorry(/quota/i.test(err.name + err.message) ? new Error('There isn’t enough room on this phone.') : err);
    }
    w.done();
    await DM.Ask.card({ title: 'All back', text: how === 'replace' ? 'This phone now has what was in the backup.' : `Added: ${words(done.added)}.`, yes: 'Show my routines', no: 'Close' });
    location.href = 'play.html?mode=dance'; // everything is read afresh
    return null;
  }

  const last = () => (B.last() ? `Last backup: ${day(B.last())}` : 'No backup yet. Deleting the app deletes everything in it.');

  DM.BackupUI = { busy: () => busy, working, make, save, choose: () => input.click(), last, putBack };
})();
