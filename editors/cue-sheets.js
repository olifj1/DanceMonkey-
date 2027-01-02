// The tracks beside the moves on the timeline (game/cues.js): what each is called, how its blocks look, and the
// sheets that add and change them. The Dance screen (editors/routine-editor.js) owns the timeline and passes `on`:
//   { routine(), at() (the beat to add at), snap(), changed(), select(block), close() }
//   DM.CueSheets.tracks()              [{ id, name, empty, add }] for the timeline, the moves first
//   DM.CueSheets.info(track, block)    { name, colours, colour }
//   DM.CueSheets.add(track, on), edit(track, block, on)
//   DM.CueSheets.usual(track, on)      a line that says what is used where there is no block, and opens a page to choose it
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Cues || !DM.LightCards) return;
  const { el, button, chips } = DM.UI;
  if (!DM.ShotCards) return;

  const KINDS = {
    lights: {
      name: 'Lights',
      add: 'Add lights',
      empty: 'Lights: tap to change them along the song',
      emptyNow: 'Press “Add lights” to change them from the playhead on.',
      info(b) {
        const L = b.lighting || (DM.Lights.get(b.id) ? DM.Lights.lighting(b.id) : null);
        if (!L) return { name: 'Missing lights', colour: '#888' };
        return { name: b.lighting ? b.name : DM.Lights.get(b.id).name, colour: L.lights[0].colour, colours: L.lights.filter((l) => l.on).map((l) => l.colour).slice(0, 2) };
      },
      cards: (on, pick) => DM.LightCards.grid({ on, pick }),
      fade: DM.Cues.FADE,
      more: () => button('Make new lights', 'btn wide', () => DM.Library.open('lights'), 'plus'),
      set(b, id) {
        delete b.name;
        delete b.lighting;
        b.id = id;
      },
      usual: {
        title: 'Usual lights',
        icon: 'bulb',
        now: (r) => {
          const s = DM.StageSetup.of(r);
          return { id: s.look, name: DM.Lights.get(s.look).name + (s.changed ? ', changed here' : '') };
        },
        pick: (r, id) => DM.LightingEditor.follow(id),
      },
    },
    cams: {
      name: 'Cameras',
      add: 'Add camera',
      empty: 'Cameras: tap to change the view along the song',
      emptyNow: 'Press “Add camera” to change the view from the playhead on.',
      fade: 0,
      info(b) {
        const s = b.shot ? b : DM.Shots.get(b.id);
        return s ? { name: s.name, colour: '#f0abfc' } : { name: 'Missing camera', colour: '#888' };
      },
      cards: (on, pick) => DM.ShotCards.grid({ on, pick }),
      // Framed by hand: the scene above can be moved while the sheet is open.
      first(pick) {
        const box = el('div', 'cam-save');
        box.append(button('Use the view I see now', 'btn primary wide', async () => {
          const s = await DM.ShotCards.save();
          if (s) pick(s.id);
        }, 'camera'));
        return box;
      },
      set(b, id) {
        delete b.name;
        delete b.shot;
        b.id = id;
        DM.Cam.dance(); // back from the free view, to see it
      },
      usual: {
        title: 'Usual camera',
        icon: 'camera',
        now: (r) => (r.cam ? { id: r.cam.id, name: (r.cam.shot ? r.cam : DM.Shots.get(r.cam.id) || { name: 'Missing camera' }).name } : { id: 'front', name: DM.Shots.get('front').name }),
        pick(r, id) {
          if (id === 'front') delete r.cam;
          else r.cam = { id };
          DM.Cam.dance();
        },
      },
    },
  };
  const tracks = (now) => [
    { id: 'moves', name: 'Moves', add: 'Add move', empty: now === 'moves' ? 'Empty: press “Add move” to put a move here.' : 'Moves: tap to add some' },
    ...DM.Cues.TRACKS.map((id) => ({ id, name: KINDS[id].name, add: KINDS[id].add, empty: now === id ? KINDS[id].emptyNow : KINDS[id].empty })),
  ];

  const len = (n) => (n % 4 === 0 ? `${n / 4} bar${n === 4 ? '' : 's'}` : `${n} beat${n === 1 ? '' : 's'}`);
  const sub = (b) => `Bar ${Math.floor(b.beat / 4) + 1}${b.beat % 4 ? `, beat ${(b.beat % 4) + 1}` : ''} · ${len(b.beats)}`;
  // Put a block in and keep it chosen.
  function put(track, block, on) {
    const r = on.routine();
    r[track] = DM.Cues.place(r[track] || [], block);
    on.changed();
    on.select(block);
  }

  function usual(track, on) {
    const kind = KINDS[track];
    const u = kind.usual;
    const show = () => DM.Sheet.open({
      id: `usual-${track}`,
      title: u.title,
      sub: on.routine().name,
      icon: u.icon,
      about: `usual-${track}`,
      onClose() {
        App.state.usual = null;
        on.close();
      },
      render(b) {
        const pick = async (id) => {
          await u.pick(on.routine(), id);
          on.changed();
          DM.Sheet.render();
        };
        if (kind.first) b.append(kind.first(pick));
        b.append(kind.cards(u.now(on.routine()).id, pick));
      },
    });
    const open = () => {
      show();
      App.state.usual = track; // seen on the stage while choosing, also where there is a block
    };
    const r = DM.UI.row({ icon: u.icon, title: u.title, meta: u.now(on.routine()).name, chevron: true, onClick: open });
    r.id = `usual-${track}`;
    return r;
  }

  // A block with this in it: in the empty space that was chosen, or from the playhead up to the next one, two bars at most.
  function made(track, id, on) {
    const room = on.room();
    const beat = room ? room.beat : on.at();
    const next = (on.routine()[track] || []).find((x) => x.beat > beat);
    const block = { beat, beats: room ? room.beats : next ? Math.min(8, next.beat - beat) : 8, fade: KINDS[track].fade };
    KINDS[track].set(block, id);
    return block;
  }

  function add(track, on) {
    const kind = KINDS[track];
    const room = on.room();
    DM.Sheet.open({
      id: 'cue-add',
      title: kind.add,
      sub: room ? sub(room) : `From bar ${Math.floor(on.at() / 4) + 1}`,
      icon: 'plus',
      about: `add-${track}`,
      onClose: on.close,
      render(b) {
        const pick = (id) => {
          const block = made(track, id, on);
          DM.Sheet.close();
          put(track, block, on);
        };
        if (kind.first) b.append(kind.first(pick));
        b.append(kind.cards(null, pick));
        if (kind.more) b.append(kind.more());
        b.append(usual(track, on));
      },
    });
  }

  // Its page: the same lines as a move's (editors/routine-editor.js).
  const FADES = [[0, 'Cut'], [1, 'Quick blend'], [4, 'Slow blend']];
  function edit(track, block, on) {
    const kind = KINDS[track];
    const redo = () => edit(track, block, on);
    const move = (way) => {
      const list = on.routine()[track];
      const beat = DM.Cues.spot(list, block, block.beat + way * on.snap(), on.total(), way);
      if (beat === null) return;
      block.beat = beat;
      list.sort((x, y) => x.beat - y.beat);
      on.changed();
      redo();
    };
    const info = kind.info(block);
    const { fold } = DM.UI;
    const says = (text) => el('span', 'fold-says', text);
    const again = () => {
      DM.Sheet.setTitle(kind.info(block).name, sub(block));
      DM.Sheet.render();
    };
    DM.Sheet.open({
      id: 'cue',
      title: info.name,
      sub: sub(block),
      swatch: info.colour,
      onClose: on.close,
      render(b) {
        b.append(fold('block-settings', 'Settings', (box) => {
          box.append(chips('Length', [[2, '½ bar'], [4, '1 bar'], [8, '2 bars'], [16, '4 bars'], [32, '8 bars']], block.beats, (v) => {
            block.beats = Number(v);
            put(track, block, on);
            again();
          }));
          const unit = on.snap() === 4 ? 'bar' : 'beat';
          const r = el('div', 'btn-row');
          r.append(button(`Earlier ${unit}`, 'btn', () => move(-1), 'prev'), button(`Later ${unit}`, 'btn', () => move(1), 'next'));
          const r2 = el('div', 'btn-row');
          r2.append(
            button('Duplicate', 'btn', () => {
              const copy = Object.assign({}, block, { beat: block.beat + block.beats });
              put(track, copy, on);
              edit(track, copy, on);
            }, 'copy'),
            button('Delete', 'btn danger', () => {
              const cue = on.routine();
              cue[track] = cue[track].filter((x) => x !== block);
              on.select(null);
              on.changed();
              DM.Sheet.close();
            }, 'trash')
          );
          box.append(r, r2);
        }, { control: says(len(block.beats)) }));
        const first = block.beat <= 0;
        b.append(fold('cue-blend', 'Blend', (box) => {
          if (first) box.append(el('p', 'hint', 'It’s on from the very start of the song.'));
          else box.append(chips('From what was there before', FADES, block.fade, (v) => {
            block.fade = Number(v);
            on.changed();
            again();
          }));
        }, { control: says(first ? 'On from the start' : (FADES.find(([v]) => v === block.fade) || [0, 'Blend'])[1]), about: 'fade' }));
        b.append(DM.UI.addSwap((how) => kind.cards(how === 'swap' ? block.id : null, (id) => {
          if (how === 'swap') {
            kind.set(block, id);
            on.changed();
            again();
            return;
          }
          const more = { beat: block.beat + block.beats, beats: block.beats, fade: kind.fade };
          kind.set(more, id);
          put(track, more, on);
          edit(track, more, on);
        })));
      },
    });
  }

  DM.CueSheets = { tracks, info: (track, block) => KINDS[track].info(block), add, edit, usual, KINDS };
})();
