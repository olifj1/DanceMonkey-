// Moves to watch the dancer do: tiles of the player's own moves (game/my-moves.js) and the presets, and clips under them. Used by the
// Library (Moves), by the Avatar screen (try moves while dressing her) and by the Routine's Add a move.
//   DM.MovePicker.tiles(onId, pick)     the moves as tiles; pick(move). A press and hold on one of the player's own: menu(id)
//   DM.MovePicker.menu(id)              edit (if its clip is still here), rename or delete it
//   DM.MovePicker.play(id)              she does it over and over: a move's id, or 'take:<clip id>'
//   DM.MovePicker.stop()                back to standing
//   DM.MovePicker.playing()             what she's doing, or null
//   DM.MovePicker.open()                a sheet with the moves and clips
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.UI) return;
  const { el, button, section } = DM.UI;
  const FOREVER = 1e9;
  let now = null;
  let turn = 0;

  function tile(id, name, meta, colour, on, pick) {
    const t = button('', 'tile' + (on ? ' on' : ''), pick);
    t.dataset.move = id;
    t.setAttribute('aria-pressed', on ? 'true' : 'false');
    t.style.setProperty('--c', colour);
    t.append(el('span', 'tile-name', name), el('span', 'tile-meta', meta));
    return t;
  }
  function tiles(onId, pick) {
    const grid = (moves) => {
      const g = el('div', 'tile-grid');
      for (const m of moves) {
        const t = tile(m.id, m.name, m.hold ? 'An ending' : `${m.beats} beats`, m.colour, m.id === onId, () => pick(m));
        if (m.mine) DM.UI.hold(t, () => menu(m.id));
        g.append(t);
      }
      return g;
    };
    const all = DM.MyMoves.list();
    const mine = all.filter((m) => m.mine);
    const came = [...all.filter((m) => !m.mine), ...DM.Moves.list()];
    if (!mine.length) return grid(came);
    const box = el('div');
    box.append(section('My moves'), grid(mine), section('Presets'), grid(came));
    return box;
  }
  async function menu(id) {
    const m = DM.MyMoves.list().find((x) => x.id === id);
    if (!m || !m.mine) return;
    const from = DM.MyMoves.from(id);
    const clip = from && (await DM.Takes.list().catch(() => [])).find((t) => t.id === from.clip);
    DM.Ask.menu({
      title: m.name,
      sub: clip ? `Made from the clip “${clip.name}”` : from ? 'The clip it was made from is gone, so it can’t be edited.' : '',
      items: [
        ...(clip ? [['scissors', 'Edit', () => {
          // From its place in the Library, wherever its tile was held.
          if (!DM.Library.isOpen('moves')) {
            DM.Sheet.close();
            if (App.alone() && App.state.mode !== 'library') App.setMode('library');
            DM.Library.open('moves');
          }
          DM.MoveMaker.open(clip, id);
        }]] : []),
        ['pencil', 'Rename', async () => {
          const name = await DM.Ask.name({ title: 'Name your move', value: m.name });
          if (name) await DM.MyMoves.rename(id, name);
        }],
        [m.app ? 'reset' : 'trash', m.app ? 'Back to the original' : 'Delete', async () => {
          const used = DM.MyMoves.uses(id);
          const ok = m.app
            ? await DM.Ask.sure('Go back to the original?', { text: 'Your changes to it will go.', yes: 'Go back' })
            : await DM.Ask.sure(`Delete “${m.name}”?`, { text: `${used ? `It’s in ${used}, and will be taken out. ` : ''}This can’t be undone.`, yes: 'Delete' });
          if (!ok) return;
          if (now === id) stop();
          await DM.MyMoves.remove(id);
        }, !m.app],
      ],
    });
  }

  async function play(id) {
    const mine = ++turn;
    now = id;
    if (DM.Music) DM.Music.pause();
    if (id.startsWith('take:')) {
      await App.chooseDance(id.slice(5));
      if (mine !== turn) return;
    } else {
      App.state.clip = null;
      App.state.dance = 'test';
      App.state.routine = { id: 'preview', blocks: [{ moveId: id, beat: 0, beats: FOREVER, mirror: false }] };
      App.state.beat = 0;
    }
    App.setPose('dance');
  }
  function stop() {
    turn += 1;
    if (!now) return;
    now = null;
    App.state.routine = null;
    App.state.clip = null;
    App.state.dance = 'test';
    App.setPose('stand');
  }

  function open() {
    const box = el('div');
    const mark = () => box.querySelectorAll('.tile').forEach((t) => {
      const on = t.dataset.move === now;
      t.classList.toggle('on', on);
      t.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const pick = (id) => {
      play(id);
      mark();
    };
    box.append(tiles(now, (m) => pick(m.id)));
    DM.Sheet.open({
      id: 'try-moves',
      title: 'Try some moves',
      sub: 'Tap one, then go back to the clothes',
      icon: 'person',
      render: (b) => b.append(box),
    });
    DM.Takes.list().then((rows) => {
      if (!rows.length) return;
      const grid = el('div', 'tile-grid');
      for (const t of rows.slice().reverse()) grid.append(tile(`take:${t.id}`, t.name, DM.UI.time(t.duration), '#34d399', now === `take:${t.id}`, () => pick(`take:${t.id}`)));
      box.append(section('My clips'), grid);
    }).catch(() => {});
  }

  DM.MovePicker = { tiles, menu, play, stop, open, playing: () => now };
  // Another place: whatever was being tried is over (the place itself sets what she does).
  App.on((what) => {
    if (what !== 'mode') return;
    turn += 1;
    now = null;
  });
})();
