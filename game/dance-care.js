// Looking after the player's own dances, the same wherever a dance is named: new, rename, copy, delete.
//   DM.DanceCare.start(list)     what the Routine button asks: a new one, or a copy of one from a list; the routine, or null
//                                list: [{ dance, meta, picture? }], picture: a canvas
//   DM.DanceCare.make()          asks for a name and music; the new dance, or null
//   DM.DanceCare.rename(dance)   true if it was renamed
//   DM.DanceCare.copy(dance), DM.DanceCare.remove(dance)   remove: true if it was deleted
//   DM.DanceCare.original(dance)   the player's version of a built-in dance goes: true if it did
//   DM.DanceCare.toChange(dance)   which dance to change: itself, or for one that came with the app, asked first,
//                                  a new one made from it; null if neither
//   DM.DanceCare.menu(dance, { edit, changed })   all of it, from the dance list
(function () {
  const DM = (window.DM = window.DM || {});
  const { el, chips, toggle } = DM.UI;
  const saved = () => {
    DM.Routines.save();
    DM.App.emit('routines');
  };
  const free = (base) => {
    const names = new Set(DM.Routines.list().map((r) => r.name));
    if (!names.has(base)) return base;
    let n = 2;
    while (names.has(`${base} ${n}`)) n++;
    return `${base} ${n}`;
  };

  async function make() {
    // The field first, inside the tap, so the keyboard comes up; the songs join it a moment later.
    const input = DM.Ask.nameField(free('My routine'));
    const music = el('div');
    let songId = 'builtin.seize-the-day';
    let start = true;
    const body = el('div', 'ask-fields');
    body.append(input, music, toggle('Start with some moves', true, (on) => (start = on)));
    const answer = DM.Ask.card({ title: 'New routine', body, yes: 'Make it', top: true });
    input.focus();
    input.select();
    const loading = DM.Songs.list().catch(() => []);
    loading.then((songs) => {
      if (songs.length > 1) music.append(chips('Music', songs.map((s) => [s.id, s.name]), songId, (v) => (songId = v)));
    });
    if (!(await answer)) return null;
    const name = input.value.trim() || free('My routine');
    const song = (await loading).find((s) => s.id === songId);
    if (!start) return DM.Project.create(name, songId);
    const beats = song ? ((song.duration - song.offset) * song.bpm) / 60 : 64;
    const r = DM.Routines.createDemo(name, songId, Math.floor(beats), Math.floor(Math.random() * 10000));
    DM.Routines.setCurrent(r.id);
    DM.Project.cursor = { beat: 0, loop: null };
    DM.App.emit('routines');
    DM.App.emit('project');
    return r;
  }

  async function start(list) {
    let answer = null;
    await DM.Ask.menu({
      title: 'Make a routine',
      items: [
        ['plus', 'New', () => (answer = make())],
        ['copy', 'Copy of…', () => (answer = copyOne(list))],
      ],
    });
    return answer;
  }
  // Every routine as a row with its picture; the one tapped is copied, under a name of its own.
  async function copyOne(list) {
    const rows = el('div', 'ask-list');
    let answer = null;
    for (const { dance, meta, picture } of list) {
      const b = el('button', 'ask-row');
      b.type = 'button';
      const words = el('span');
      words.append(el('strong', null, dance.name), el('span', null, meta));
      const pic = el('canvas');
      if (picture) {
        // The dancer is on the right of the card's picture.
        const side = Math.min(picture.height, picture.width / 2);
        pic.width = pic.height = 112;
        pic.getContext('2d').drawImage(picture, picture.width * 0.74 - side / 2, (picture.height - side) / 2, side, side, 0, 0, 112, 112);
      }
      b.append(pic, words);
      b.addEventListener('click', () => {
        answer = DM.Ask.name({ title: 'Name your copy', value: free(dance.name), yes: 'Make it' }).then((name) => name && copy(dance, name));
      });
      rows.append(b);
    }
    await DM.Ask.card({ title: 'Copy of…', body: rows, yes: null });
    return answer;
  }

  async function rename(dance) {
    const name = await DM.Ask.name({ title: 'Name your routine', value: dance.name });
    if (!name || name === dance.name) return false;
    (dance.builtIn ? DM.Dances.mine(dance) : dance).name = name;
    saved();
    return true;
  }

  function copy(dance, name = free(dance.name)) {
    // (Of a built-in one, its version is copied: the same thing.)
    const c = DM.Routines.duplicate(dance.builtIn ? DM.Dances.mine(dance).id : dance.id);
    if (!c) return null;
    c.name = name;
    saved();
    return c;
  }

  async function toChange(dance) {
    if (!(await DM.Dances.untouched(dance))) return dance;
    let answer = null;
    await DM.Ask.menu({
      title: `Edit “${dance.name}”?`,
      sub: 'It’s a preset. You can always go back to the original.',
      items: [
        ['pencil', 'Edit this routine', () => (answer = dance)],
        ['copy', 'Make a new routine from it', () => (answer = copy(dance))],
      ],
    });
    return answer;
  }

  async function remove(dance) {
    if (!(await DM.Ask.sure(`Delete “${dance.name}”?`, { text: 'This can’t be undone. Clips you filmed for it are kept.', yes: 'Delete' }))) return false;
    DM.Project.remove(dance.id);
    return true;
  }

  // Back to a built-in dance as it came: the player's version goes.
  async function original(dance) {
    if (!(await DM.Ask.sure('Go back to the original?', { text: 'Your changes to this routine will go.', yes: 'Go back', danger: true }))) return false;
    DM.Project.remove(dance.id);
    return true;
  }

  function menu(dance, { edit, changed }) {
    const then = (p) => Promise.resolve(p).then((did) => did && changed());
    return DM.Ask.menu({
      title: dance.name,
      items: [
        ['pencil', 'Rename', () => then(rename(dance))],
        ['sliders', 'Edit this routine', () => edit(dance)],
        ['copy', 'Copy this routine', () => then(copy(dance))],
        ...(dance.builtIn ? [] : [dance.from ? ['reset', 'Back to the original', () => then(original(dance)), true] : ['trash', 'Delete', () => then(remove(dance)), true]]),
      ],
    });
  }

  DM.DanceCare = { start, make, rename, copy, toChange, remove, original, menu };
})();
