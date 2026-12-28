// Backup, from the end of the dance list: make one (then the phone's own "Save to Files"), or put one back.
//   DM.BackupUI.row()   the line to show in the list
(function () {
  const DM = window.DM;
  if (!DM || !DM.Backup || !DM.Ask) return;
  const { el, button, toggle } = DM.UI;
  const B = DM.Backup;
  const day = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  const size = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`);
  const NAMES = { dances: ['dance', 'dances'], looks: ['look', 'looks'], lights: ['saved light', 'saved lights'], cameras: ['camera', 'cameras'], clips: ['clip', 'clips'], songs: ['song', 'songs'], clothes: ['3D piece', '3D pieces'], videos: ['video', 'videos'] };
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
    const file = new File([made.blob], made.name, { type: 'application/zip' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch (err) {
        if (err.name === 'AbortError') return null; // closed without saving
        download(file);
      }
    } else download(file);
    B.saved();
    refresh();
    return null;
  }
  function download(file) {
    const a = el('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  const input = el('input', 'backup-input');
  input.type = 'file';
  input.hidden = true;
  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    input.value = '';
    if (file) putBack(file);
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
    if (how === 'replace' && !(await DM.Ask.sure('Replace everything?', { text: 'Dances, looks, lights and clips on this phone now will go. This can’t be undone.', yes: 'Replace it all', danger: true }))) return null;
    const w = working('Putting it back…');
    let done;
    try {
      done = await B.restore(b, how, w.at);
    } catch (err) {
      w.done();
      return sorry(/quota/i.test(err.name + err.message) ? new Error('There isn’t enough room on this phone.') : err);
    }
    w.done();
    await DM.Ask.card({ title: 'All back', text: how === 'replace' ? 'This phone now has what was in the backup.' : `Added: ${words(done.added)}.`, yes: 'Show my dances', no: 'Close' });
    location.href = 'play.html?mode=dance'; // everything is read afresh
    return null;
  }

  let sub = null;
  function refresh() {
    const at = B.last();
    if (sub) sub.textContent = at ? `Last one: ${day(at)}` : 'Keep your dances and looks safe in a file';
  }
  function row() {
    const b = button('', 'dance-backup', () => DM.Ask.menu({
      title: 'Backup',
      sub: 'Everything you’ve made, in one file. Deleting the app deletes it all, so make one first.',
      items: [['upload', 'Make a backup', make], ['reset', 'Put a backup back', () => input.click()]],
    }));
    const text = el('span', 'dance-own-words');
    sub = el('span');
    text.append(el('strong', null, 'Backup'), sub);
    b.append(DM.Icons.el('folder', 22), text, DM.Icons.el('next', 18));
    refresh();
    return b;
  }

  DM.BackupUI = { row, putBack };
})();
