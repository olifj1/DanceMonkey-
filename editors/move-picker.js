// Moves to watch her do: tiles of every move, and the player's own clips under them. Used by the
// Library (Moves), by the Avatar screen (try moves while dressing her) and by the Routine's Add a move.
//   DM.MovePicker.tiles(onId, pick)     the moves as tiles; pick(move)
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
    const grid = el('div', 'tile-grid');
    for (const m of DM.Moves.list()) grid.append(tile(m.id, m.name, m.hold ? 'An ending' : `${m.beats} beats`, m.colour, m.id === onId, () => pick(m)));
    return grid;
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

  DM.MovePicker = { tiles, play, stop, open, playing: () => now };
  // Another place: whatever was being tried is over (the place itself sets what she does).
  App.on((what) => {
    if (what !== 'mode') return;
    turn += 1;
    now = null;
  });
})();
