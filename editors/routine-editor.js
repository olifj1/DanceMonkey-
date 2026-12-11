// Routines tab: lay moves along a song on a beat timeline.
// The timeline strip (editors/timeline.js) sits under the scene while this tab
// is open; the dock holds the routine's settings, the moves tray and the page
// of the block that's chosen.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Routines || !DM.Timeline) return;
  const { el, button, toggle, chips } = DM.UI;
  const $ = (id) => document.getElementById(id);

  let routine = null;
  let song = null;
  let selected = null; // the block chosen on the timeline
  let armed = null; // move id waiting to be put on the timeline
  let snap = 4; // 4: to bars, 1: to beats
  let active = false; // the tab is open in Make
  let playing = false;
  let preview = null; // { beat } while a move from the tray dances on its own
  let raf = 0;
  let renders = 0;
  let message = '';

  // ---- Beats and time ------------------------------------------------------------
  const bpm = () => (song ? song.bpm : App.state.bpm);
  const timeOf = (beat) => (song ? song.offset : 0) + (beat * 60) / bpm();
  const beatOf = (t) => ((t - (song ? song.offset : 0)) * bpm()) / 60;
  const minBeat = () => (song ? beatOf(0) : 0);
  function totalBeats() {
    if (song && song.duration) return Math.floor(beatOf(song.duration));
    return Math.max(64, Math.ceil((DM.Routines.length(routine) + 16) / 4) * 4);
  }
  const playBeat = () => (preview ? preview.beat : App.state.beat);

  const tl = new DM.Timeline($('tl-canvas'), {
    routine: () => routine,
    song: () => song,
    beat: playBeat,
    playing: () => playing,
    armed: () => armed,
    snap: () => snap,
    selected: () => selected,
    totalBeats,
    onSelect(block) {
      stopPreview();
      selected = block;
      armed = null;
      tl.redraw();
      DM.Editors.render();
    },
    onPlace(beat) {
      const move = DM.Moves.get(armed);
      if (!move) return;
      stopPreview();
      DM.Routines.insert(routine, { moveId: move.id, beat, beats: move.hold ? 4 : Math.max(8, move.beats), mirror: false });
      changed();
      message = `Added ${move.name}. Tap again to add another, or tap the move to stop.`;
      DM.Editors.render();
    },
    onScrub(beat) {
      stopPreview();
      seek(beat);
    },
    onChange() {
      changed();
      DM.Editors.render();
    },
  });

  function changed() {
    DM.Routines.save();
    App.emit('routines');
    tl.redraw();
  }

  // ---- Playing ------------------------------------------------------------------
  function seek(beat) {
    App.state.beat = beat;
    if (song) DM.Music.seek(Math.max(0, timeOf(beat)));
    tl.redraw();
  }

  async function play() {
    stopPreview();
    if (App.state.beat >= totalBeats() - 0.5) seek(minBeat());
    App.setPose('dance');
    if (song) {
      await DM.Music.load(song).catch(() => {});
      DM.Music.setRate(1);
      DM.Music.setLoop(false);
      try {
        await DM.Music.play(Math.max(0, timeOf(App.state.beat)));
      } catch (err) {
        message = 'The music couldn’t start. Tap ▶ again.';
        DM.Editors.render();
        return;
      }
    }
    App.state.playing = true;
    playing = true;
  }

  function pause() {
    if (DM.Music) DM.Music.pause();
    App.state.playing = false;
    playing = false;
  }

  // A move from the tray dances on its own while it's chosen (when not playing).
  function startPreview(moveId) {
    if (playing) return;
    stopPreview();
    preview = { beat: App.state.beat, routine: App.state.routine };
    App.state.routine = { id: 'preview', blocks: [{ moveId, beat: 0, beats: 1e9, mirror: false }] };
    App.state.beat = 0;
    App.state.playing = true;
  }
  function stopPreview() {
    if (!preview) return;
    App.state.routine = routine;
    App.state.beat = preview.beat;
    App.state.playing = false;
    preview = null;
  }

  // Every frame while the tab is open: the strip and the labels (written only when they change).
  const shown = { time: '', pos: '', play: '' };
  function setText(node, key, text) {
    if (shown[key] === text) return;
    shown[key] = text;
    node.textContent = text;
  }
  function tick() {
    raf = requestAnimationFrame(tick);
    if (!routine) return;
    if (playing && !song && App.state.beat > totalBeats()) pause();
    const beat = playBeat();
    const t = Math.max(0, timeOf(beat));
    setText($('tl-time'), 'time', `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`);
    setText($('tl-pos'), 'pos', beat < 0 ? 'Before the first beat' : `Bar ${Math.floor(beat / 4) + 1} · ${(Math.floor(beat) % 4) + 1}`);
    setText($('tl-play'), 'play', playing ? '❚❚' : '▶');
    tl.frame();
  }

  // ---- Opening a routine -----------------------------------------------------------
  async function openRoutine(r) {
    pause();
    stopPreview();
    routine = r;
    selected = null;
    DM.Routines.setCurrent(r.id);
    await App.chooseDance('routine:' + r.id);
    await App.chooseSong(r.songId || null);
    song = App.state.song;
    App.state.playing = false;
    App.setPose('dance');
    App.state.playing = false;
    seek(0);
    tl.setPeaks(null);
    tl.show(0);
    if (song) {
      const id = song.id;
      DM.Songs.peaks(song)
        .then((p) => song && song.id === id && tl.setPeaks(p))
        .catch((err) => console.warn('Waveform', err));
    }
    DM.Editors.render();
  }

  function ensureRoutine() {
    routine = DM.Routines.current() || DM.Routines.create('My routine', 'builtin.seize-the-day');
    return routine;
  }

  function activate() {
    if (App.state.mode !== 'make') return;
    active = true;
    document.body.classList.add('timeline-open');
    ensureRoutine();
    cancelAnimationFrame(raf);
    tick();
    openRoutine(routine);
  }
  function deactivate() {
    active = false;
    pause();
    stopPreview();
    armed = null;
    cancelAnimationFrame(raf);
    document.body.classList.remove('timeline-open');
  }

  // ---- The strip's buttons -----------------------------------------------------------
  $('tl-play').addEventListener('click', () => (playing ? pause() : play()));
  $('tl-start').addEventListener('click', () => {
    stopPreview();
    seek(routine && routine.blocks.length ? Math.min(0, routine.blocks[0].beat) : 0);
    tl.show(0);
  });
  $('tl-snap').addEventListener('click', (e) => {
    snap = snap === 4 ? 1 : 4;
    e.currentTarget.textContent = snap === 4 ? '▦ Bars' : '▦ Beats';
  });
  $('tl-in').addEventListener('click', () => tl.zoom(1.5, playBeat()));
  $('tl-out').addEventListener('click', () => tl.zoom(1 / 1.5, playBeat()));
  if (DM.Music) DM.Music.on((what) => what === 'ended' && active && pause());

  // ---- Editing a block -------------------------------------------------------------
  // Make a block longer, pushing the blocks after it along if needed.
  function setLength(block, beats) {
    const i = routine.blocks.indexOf(block);
    const next = routine.blocks[i + 1];
    const push = next ? block.beat + beats - next.beat : 0;
    if (push > 0) for (const b of routine.blocks.slice(i + 1)) b.beat += push;
    block.beats = beats;
    changed();
    DM.Editors.render();
  }
  function nudge(block, d) {
    const i = routine.blocks.indexOf(block);
    const prev = routine.blocks[i - 1];
    const next = routine.blocks[i + 1];
    const lo = prev ? prev.beat + prev.beats : 0;
    const hi = next ? next.beat - block.beats : Infinity;
    const beat = Math.max(lo, Math.min(hi, block.beat + d));
    if (beat === block.beat) return;
    block.beat = beat;
    changed();
    DM.Editors.render();
  }
  const where = (b) => `Bar ${Math.floor(b.beat / 4) + 1}${b.beat % 4 ? `, beat ${(b.beat % 4) + 1}` : ''}`;
  const len = (n) => (n % 4 === 0 ? `${n / 4} bar${n === 4 ? '' : 's'}` : `${n} beat${n === 1 ? '' : 's'}`);

  function blockPage(panel, block) {
    const move = DM.Moves.get(block.moveId);
    panel.append(el('h3', 'part-title', move ? move.name : 'Missing move'), el('p', 'hint', `${where(block)} · ${len(block.beats)}`));
    panel.append(
      chips('Length', [[2, '½ bar'], [4, '1 bar'], [8, '2 bars'], [16, '4 bars']], block.beats, (v) => setLength(block, Number(v)))
    );
    panel.append(
      toggle('Mirror (swap left and right)', !!block.mirror, (on) => {
        block.mirror = on;
        changed();
      })
    );
    const row = el('div', 'chips');
    row.append(
      button(`◀ ${snap === 4 ? 'bar' : 'beat'}`, 'chip', () => nudge(block, -snap)),
      button(`${snap === 4 ? 'bar' : 'beat'} ▶`, 'chip', () => nudge(block, snap)),
      button('Duplicate', 'chip', () => {
        selected = DM.Routines.insert(routine, { moveId: block.moveId, beat: block.beat + block.beats, beats: block.beats, mirror: block.mirror });
        changed();
        DM.Editors.render();
      }),
      button('Done', 'chip', () => {
        selected = null;
        tl.redraw();
        DM.Editors.render();
      })
    );
    panel.append(row);
    panel.append(
      button('Delete this block', 'danger wide', () => {
        routine.blocks.splice(routine.blocks.indexOf(block), 1);
        selected = null;
        changed();
        DM.Editors.render();
      })
    );
  }

  function movesTray(panel) {
    panel.append(el('h4', 'group', selected ? 'Swap in another move' : 'Moves'));
    panel.append(
      el(
        'p',
        'hint',
        message ||
          (selected
            ? 'Tap a move to put it in this block instead.'
            : armed
              ? 'Now tap the timeline where it should go. The avatar shows the move.'
              : 'Tap a move to see it, then tap the timeline to put it there. These are test moves until moves are made from takes.')
      )
    );
    message = '';
    const tray = el('div', 'chips move-tray');
    for (const m of DM.Moves.list()) {
      const c = button('', 'chip move-chip' + (armed === m.id || (selected && selected.moveId === m.id) ? ' on' : ''), () => {
        if (selected) {
          selected.moveId = m.id;
          changed();
        } else if (armed === m.id) {
          armed = null;
          stopPreview();
        } else {
          armed = m.id;
          startPreview(m.id);
        }
        tl.redraw();
        DM.Editors.render();
      });
      c.dataset.move = m.id;
      const dot = el('span', 'move-dot');
      dot.style.background = m.colour;
      c.append(dot, document.createTextNode(m.name));
      tray.append(c);
    }
    panel.append(tray);
  }

  async function routineSettings(panel, my) {
    const box = el('div', 'routine-settings');
    panel.append(box);
    const songs = await DM.Songs.list().catch(() => []);
    if (my !== renders) return;
    const pick = el('select', 'dance-pick routine-pick');
    pick.setAttribute('aria-label', 'Which routine');
    for (const r of DM.Routines.list()) {
      const o = el('option', null, r.name);
      o.value = r.id;
      pick.append(o);
    }
    pick.value = routine.id;
    pick.addEventListener('change', () => openRoutine(DM.Routines.get(pick.value)));
    const music = el('select', 'dance-pick');
    music.setAttribute('aria-label', 'Music for this routine');
    for (const [v, t] of [['', 'No music'], ...songs.map((s) => [s.id, `♪ ${s.name}`])]) {
      const o = el('option', null, t);
      o.value = v;
      music.append(o);
    }
    music.value = routine.songId || '';
    music.addEventListener('change', () => {
      routine.songId = music.value || null;
      changed();
      openRoutine(routine);
    });
    const row = el('div', 'chips');
    row.append(
      button('New', 'chip', () => {
        const name = prompt('Name the new routine', `Routine ${DM.Routines.list().length + 1}`);
        if (name && name.trim()) openRoutine(DM.Routines.create(name.trim(), routine.songId));
      }),
      button('New demo', 'chip', () => {
        const n = DM.Routines.list().filter((r) => r.name.startsWith('Demo')).length + 1;
        const r = DM.Routines.createDemo(`Demo ${n}`, routine.songId, totalBeats(), Math.floor(Math.random() * 10000));
        App.emit('routines');
        openRoutine(r);
      }),
      button('Rename', 'chip', () => {
        const name = prompt('Name this routine', routine.name);
        if (name && name.trim()) {
          routine.name = name.trim();
          changed();
          DM.Editors.render();
        }
      }),
      button('Delete', 'chip', () => {
        if (!confirm(`Delete “${routine.name}”?`)) return;
        DM.Routines.remove(routine.id);
        App.emit('routines');
        openRoutine(ensureRoutine());
      })
    );
    box.append(pick, music, row);
  }

  DM.Editors.register({
    id: 'routines',
    label: 'Routines',
    enter: activate,
    leave: deactivate,
    render(panel) {
      const my = ++renders;
      if (!routine) ensureRoutine();
      if (selected && !routine.blocks.includes(selected)) selected = null;
      routineSettings(panel, my).then(() => {
        if (my !== renders) return;
        if (selected) blockPage(panel, selected);
        movesTray(panel);
      });
    },
  });

  // For the headless test.
  DM.RoutineEditor = { timeline: tl, routine: () => routine, selected: () => selected, playing: () => playing };

  App.on((what) => {
    if (what !== 'mode') return;
    if (App.state.mode === 'make' && DM.Editors.isOpen('routines')) activate();
    else if (active) {
      // Off to Play (which dances this routine) or Games.
      stopPreview();
      playing = false;
      active = false;
      cancelAnimationFrame(raf);
    }
  });
})();
