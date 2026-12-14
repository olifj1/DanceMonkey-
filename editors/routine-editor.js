// The Routine: the show. Moves laid along a song on a beat timeline.
// It's the studio's main screen (the long button under the tabs). The deck's
// bar holds play / pause, previous / next move, the time and the bar, loop and snapping; its body is
// the timeline (editors/timeline.js) with, under it, the routine's name and
// "Add move" — or, when a block is chosen, "Edit" and "Done".
// Tap a block to choose it (then drag it or its handle), tap it again to open
// its sheet. "Add move" opens the moves sheet (tap a move to see it danced,
// then add it at the playhead); the routine's name opens the routine sheet
// (choose, new, music, practice speed and mirror, rename…).
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Routines || !DM.Timeline || !DM.Editors) return;
  const { el, button, iconButton, row, section, toggle, chips, setText } = DM.UI;
  const $ = (id) => document.getElementById(id);

  let routine = null;
  let song = null;
  let selected = null; // the block chosen on the timeline (its sheet is open)
  let snap = 4; // 4: to bars, 1: to beats
  let active = false; // the screen is open in Make
  let playing = false;
  let preview = null; // { beat, moveId } while a move from the sheet dances on its own
  let raf = 0;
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
  const barOf = (beat) => Math.floor(Math.max(0, beat) / 4) + 1;

  // The timeline's canvas, made once and moved into the deck when shown.
  const canvas = el('canvas', 'tl-canvas');
  canvas.id = 'tl-canvas';
  canvas.setAttribute('aria-label', 'Timeline: bars, the music and the moves');

  const tl = new DM.Timeline(canvas, {
    routine: () => routine,
    song: () => song,
    beat: playBeat,
    playing: () => playing,
    snap: () => snap,
    selected: () => selected,
    loop: () => loop,
    onLoop(range) {
      loop.from = range.from;
      loop.to = range.to;
      DM.Project.cursor.loop = loop.on ? { on: true, from: loop.from, to: loop.to } : null;
    },
    totalBeats,
    onSelect(block) {
      stopPreview();
      selected = block;
      renderFoot();
      tl.redraw();
    },
    onOpen(block) {
      stopPreview();
      openBlock(block);
    },
    onScrub(beat) {
      stopPreview();
      seek(beat);
    },
    onChange(block) {
      changed();
      if (selected === block && DM.Sheet.isOpen('block')) openBlock(block);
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
    DM.Project.cursor.beat = beat;
    if (song) DM.Music.seek(Math.max(0, timeOf(beat)));
    tl.redraw();
  }

  async function play() {
    stopPreview();
    if (App.state.beat >= totalBeats() - 0.5) seek(minBeat());
    if (loop.on && (App.state.beat < loop.from || App.state.beat >= loop.to)) seek(loop.from);
    App.setPose('dance');
    if (song) {
      await DM.Music.load(song).catch(() => {});
      DM.Music.setRate(App.state.speed);
      DM.Music.setLoop(false);
      try {
        await DM.Music.play(Math.max(0, timeOf(App.state.beat)));
      } catch (err) {
        App.state.playing = false;
        App.setHint('Tap ▶ again to start the music');
        return;
      }
    }
    App.setHint('');
    App.state.playing = true;
    playing = true;
  }

  function pause() {
    if (DM.Music) DM.Music.pause();
    App.state.playing = false;
    playing = false;
  }

  // A move from the moves sheet dances on its own (when not playing).
  function startPreview(moveId) {
    if (playing) pause();
    const beat = preview ? preview.beat : App.state.beat;
    preview = { beat, moveId };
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

  // ---- The bar -----------------------------------------------------------------------
  let playBtn = null;
  let timeEl = null;
  let posEl = null;
  const shown = { time: '', pos: '', play: '' };
  function bar(barEl) {
    playBtn = iconButton(playing ? 'pause' : 'play', playing ? 'Pause' : 'Play', () => (playing ? pause() : play()), 'btn round primary');
    playBtn.id = 'tl-play';
    const prev = iconButton('back', 'Previous move', () => jump(-1));
    prev.id = 'tl-prev';
    const next = iconButton('forward', 'Next move', () => jump(1));
    next.id = 'tl-next';
    const clock = el('div', 'tl-clock');
    timeEl = el('span', 'tl-time', '0:00.0');
    timeEl.id = 'tl-time';
    posEl = el('span', 'tl-pos', 'Bar 1 · 1');
    posEl.id = 'tl-pos';
    clock.append(timeEl, posEl);
    shown.time = shown.pos = shown.play = '';
    const snapBtn = button(snap === 4 ? 'Bars' : 'Beats', 'btn snap-btn' + (snap === 4 ? ' on' : ''), () => {
      snap = snap === 4 ? 1 : 4;
      DM.Editors.renderBar();
    }, 'magnet');
    snapBtn.id = 'tl-snap';
    snapBtn.setAttribute('aria-label', snap === 4 ? 'Snapping to bars' : 'Snapping to beats');
    const loopBtn = iconButton('loop', loop.on ? 'Looping: tap to stop' : 'Loop a part', toggleLoop, 'btn icon-only loop-btn' + (loop.on ? ' on' : ''));
    loopBtn.id = 'tl-loop';
    barEl.append(playBtn, prev, next, clock, el('span', 'bar-spacer'), loopBtn, snapBtn);
  }

  // ---- Jumping from move to move ------------------------------------------------------
  // Back: to the start of the move playing (or the one before, if just past its start).
  // Forward: to the start of the next move.
  function jump(dir) {
    stopPreview();
    const beat = App.state.beat;
    const starts = routine.blocks.map((b) => b.beat);
    let target;
    if (dir < 0) {
      const before = starts.filter((b) => b < beat - 0.25);
      target = before.length ? before[before.length - 1] : 0;
    } else {
      target = starts.find((b) => b > beat + 0.01);
      if (target === undefined) return;
    }
    seek(target);
    tl.reveal(target);
  }

  // ---- Looping a part ----------------------------------------------------------------
  // The range shows over the bar numbers and waveform; drag its ends to change it.
  const loop = { on: false, from: 0, to: 8 };
  function toggleLoop() {
    loop.on = !loop.on;
    if (loop.on) {
      // Start with the move under the playhead, or the two bars from here.
      const beat = Math.max(0, App.state.beat);
      const b = routine.blocks.find((x) => beat >= x.beat && beat < x.beat + x.beats);
      if (b) {
        loop.from = b.beat;
        loop.to = b.beat + b.beats;
      } else {
        loop.from = Math.floor(beat / 4) * 4;
        loop.to = loop.from + 8;
      }
      if (beat < loop.from || beat >= loop.to) seek(loop.from);
      tl.reveal(loop.from);
    }
    DM.Project.cursor.loop = loop.on ? { on: true, from: loop.from, to: loop.to } : null;
    DM.Editors.renderBar();
    tl.redraw();
  }

  // Every frame while open: labels written only when they change; the strip
  // redraws itself only when something changed.
  function tick() {
    raf = requestAnimationFrame(tick);
    if (!routine || !timeEl) return;
    // Looping: back to the start of the range at its end.
    if (loop.on && playing && App.state.beat >= loop.to) seek(loop.from);
    if (playing && !song && App.state.beat > totalBeats()) pause();
    const beat = playBeat();
    const t = Math.max(0, timeOf(beat));
    const time = `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
    if (shown.time !== time) setText(timeEl, (shown.time = time));
    const pos = preview ? 'Showing a move' : beat < 0 ? 'Before the first beat' : `Bar ${Math.floor(beat / 4) + 1} · ${(Math.floor(beat) % 4) + 1}`;
    if (shown.pos !== pos) setText(posEl, (shown.pos = pos));
    const icon = playing ? 'pause' : 'play';
    if (playBtn && shown.play !== icon) {
      shown.play = icon;
      playBtn.replaceChildren(DM.Icons.el(icon, 20));
      playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    }
    tl.frame();
  }

  // ---- The body: the timeline, and under it the routine's name and Add move ------
  const foot = el('div', 'tl-foot');
  function renderFoot() {
    foot.replaceChildren();
    if (!routine) return;
    if (selected && routine.blocks.includes(selected)) {
      const move = DM.Routines.info(selected);
      const edit = button(`Edit ${move ? move.name : 'block'}`, 'btn routine-name', () => openBlock(selected), 'more');
      edit.id = 'edit-block';
      const done = button('Done', 'btn primary', () => {
        selected = null;
        renderFoot();
        tl.redraw();
      }, 'check');
      done.id = 'block-done';
      foot.append(edit, done);
      return;
    }
    selected = null;
    const name = button(routine.name, 'btn routine-name', openRoutineSheet, 'blocks');
    name.id = 'routine-name';
    name.append(DM.Icons.el('down', 16));
    const add = button('Add move', 'btn primary', openMoves, 'plus');
    add.id = 'add-move';
    foot.append(name, add);
  }
  function render(body) {
    if (!routine) ensureRoutine();
    renderFoot();
    body.append(canvas, foot);
    tl.redraw();
  }

  // ---- Opening a routine -----------------------------------------------------------
  async function openRoutine(r) {
    pause();
    stopPreview();
    routine = r;
    selected = null;
    // Opening a routine makes it the active project (every screen follows).
    if (DM.Project.id() !== r.id) {
      DM.Routines.setCurrent(r.id);
      App.emit('project');
    }
    await DM.Routines.loadTakes(r);
    await App.chooseDance('routine:' + r.id);
    await App.chooseSong(r.songId || null);
    song = App.state.song;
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
    if (active) DM.Editors.render();
    DM.Deck.renderMain();
  }

  function ensureRoutine() {
    routine = DM.Routines.current() || DM.Routines.create('My routine', 'builtin.seize-the-day');
    return routine;
  }

  function enter() {
    active = true;
    ensureRoutine();
    cancelAnimationFrame(raf);
    tick();
    openRoutine(routine);
  }
  function leave() {
    active = false;
    pause();
    stopPreview();
    selected = null;
    cancelAnimationFrame(raf);
    App.setPose('stand');
  }

  // ---- A block's sheet ------------------------------------------------------------
  // Make a block longer, pushing the blocks after it along if needed.
  function setLength(block, beats) {
    const i = routine.blocks.indexOf(block);
    const next = routine.blocks[i + 1];
    const push = next ? block.beat + beats - next.beat : 0;
    if (push > 0) for (const b of routine.blocks.slice(i + 1)) b.beat += push;
    block.beats = beats;
    changed();
    openBlock(block);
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
    openBlock(block);
  }
  const where = (b) => `Bar ${Math.floor(b.beat / 4) + 1}${b.beat % 4 ? `, beat ${(b.beat % 4) + 1}` : ''}`;
  const len = (n) => (n % 4 === 0 ? `${n / 4} bar${n === 4 ? '' : 's'}` : `${n} beat${n === 1 ? '' : 's'}`);
  const blockSub = (b) => `${where(b)} · ${len(b.beats)}${b.mirror ? ' · mirrored' : ''}`;

  function openBlock(block) {
    selected = block;
    const move = DM.Routines.info(block);
    DM.Sheet.open({
      id: 'block',
      title: move ? move.name : 'Missing move',
      sub: blockSub(block),
      swatch: move ? move.colour : '#888',
      onClose: () => {
        // Still chosen, so it can be dragged or stretched straight away.
        renderFoot();
        tl.redraw();
      },
      render(b) {
        b.append(chips('Length', [[2, '½ bar'], [4, '1 bar'], [8, '2 bars'], [16, '4 bars']], block.beats, (v) => setLength(block, Number(v))));
        b.append(
          toggle('Mirror (swap left and right)', !!block.mirror, (on) => {
            block.mirror = on;
            changed();
            DM.Sheet.setTitle(move ? move.name : 'Missing move', blockSub(block));
          })
        );
        const unit = snap === 4 ? 'bar' : 'beat';
        const r = el('div', 'btn-row');
        r.append(
          button(`Earlier ${unit}`, 'btn', () => nudge(block, -snap), 'prev'),
          button(`Later ${unit}`, 'btn', () => nudge(block, snap), 'next')
        );
        b.append(r);
        const r2 = el('div', 'btn-row');
        r2.append(
          button('Duplicate', 'btn', () => {
            const copy = DM.Routines.insert(routine, { moveId: block.moveId, beat: block.beat + block.beats, beats: block.beats, mirror: block.mirror });
            changed();
            openBlock(copy);
          }, 'copy'),
          button('Delete', 'btn danger', () => {
            routine.blocks.splice(routine.blocks.indexOf(block), 1);
            selected = null;
            changed();
            DM.Sheet.close();
          }, 'trash')
        );
        b.append(r2);
        b.append(el('p', 'hint', 'Close this, then drag the block to move it, or drag its white handle to make it longer.'));
        if (DM.Routines.isTake(block)) {
          b.append(section('Its takes'));
          b.append(takeList(block));
        }
        b.append(section('Swap in another move'));
        b.append(
          moveTiles(block.moveId, (m) => {
            block.moveId = m.id;
            delete block.takeFrom;
            delete block.bpm;
            delete block.alts;
            changed();
            openBlock(block);
          })
        );
      },
    });
    tl.redraw();
  }

  // A clip's takes (this one and the earlier ones of the same bit): tap one to use it.
  function takeList(block) {
    const list = el('div', 'list take-alts');
    const ids = [DM.Routines.takeId(block), ...(block.alts || [])];
    ids.forEach((id, i) => {
      const r = row({
        icon: 'camera',
        title: i === 0 ? 'This take (in use)' : `Earlier take ${i}`,
        meta: id,
        on: i === 0,
        onClick: async () => {
          if (i === 0) return;
          const take = await DM.Takes.get(id);
          if (!take) return;
          DM.Routines.swapTake(block, take);
          changed();
          openBlock(block);
        },
      });
      DM.Takes.get(id).then((t) => t && (r.querySelector('.row-meta').textContent = `${t.name} · ${DM.UI.time(t.duration)}`)).catch(() => {});
      list.append(r);
    });
    return list;
  }

  function moveTiles(onId, pick) {
    const grid = el('div', 'tile-grid');
    for (const m of DM.Moves.list()) {
      const t = button('', 'tile' + (m.id === onId ? ' on' : ''), () => pick(m));
      t.dataset.move = m.id;
      t.style.setProperty('--c', m.colour);
      t.append(el('span', 'tile-name', m.name), el('span', 'tile-meta', m.hold ? 'An ending' : `${m.beats} beats`));
      grid.append(t);
    }
    return grid;
  }

  // ---- The moves sheet: see a move, then add it at the playhead -------------------
  function openMoves() {
    let chosen = null;
    const at = () => Math.max(0, Math.floor(playBeat() / snap) * snap);
    DM.Sheet.open({
      id: 'moves',
      title: 'Add a move',
      sub: 'Tap one to see it danced',
      icon: 'plus',
      onClose: () => {
        stopPreview();
        tl.redraw();
      },
      render(b) {
        const addBtn = button(chosen ? `Add ${chosen.name} at bar ${barOf(at())}` : 'Choose a move first', 'btn primary wide', () => {
          if (!chosen) return;
          const beat = at();
          stopPreview();
          const block = DM.Routines.insert(routine, { moveId: chosen.id, beat, beats: chosen.hold ? 4 : Math.max(8, chosen.beats), mirror: false });
          changed();
          message = `Added ${chosen.name}.`;
          DM.Sheet.close();
          // Ready for the next one, straight after it.
          seek(block.beat + block.beats);
          tl.show(block.beat);
        }, 'plus');
        addBtn.id = 'add-at-playhead';
        addBtn.disabled = !chosen;
        addBtn.style.marginTop = '0';
        b.append(addBtn);
        b.append(el('p', 'hint', 'These are test moves, until moves are cut from your takes.'));
        b.append(
          moveTiles(chosen && chosen.id, (m) => {
            chosen = m;
            startPreview(m.id);
            DM.Sheet.render();
          })
        );
      },
    });
  }

  // ---- The routine sheet -------------------------------------------------------------
  // ---- The projects sheet: this project's options, and the library of projects ----
  async function openRoutineSheet() {
    const songs = await DM.Songs.list().catch(() => []);
    DM.Sheet.open({
      id: 'routine',
      title: routine.name,
      sub: `The project you're working on · ${routine.blocks.length} moves · ${Math.ceil(DM.Routines.length(routine) / 4)} bars`,
      icon: 'blocks',
      render(b) {
        b.append(
          chips('Song', [['', 'No music'], ...songs.map((s) => [s.id, s.name])], routine.songId || '', (v) => {
            DM.Project.setSong(v || null);
            DM.Sheet.close();
            openRoutine(routine);
          })
        );
        b.append(section('Practice'));
        b.append(
          DM.UI.seg([[0.5, '½ speed'], [0.75, '¾ speed'], [1, 'Full speed']], App.state.speed, (v) => {
            App.setSpeed(Number(v));
            if (DM.Music) DM.Music.setRate(App.state.speed);
          }, 'Speed'),
          toggle('Mirror (swap left and right)', App.state.mirror, (on) => App.setMirror(on))
        );
        const r2 = el('div', 'btn-row');
        r2.append(
          button('Rename', 'btn', () => {
            const name = prompt('Name this project', routine.name);
            if (name && name.trim()) {
              routine.name = name.trim();
              changed();
              DM.Sheet.setTitle(routine.name, '');
              DM.Editors.render();
              DM.Deck.renderMain();
            }
          }, 'pencil'),
          button('Duplicate', 'btn', () => {
            const copy = DM.Project.duplicate(routine.id);
            DM.Sheet.close();
            if (copy) openRoutine(copy);
          }, 'copy'),
          button('Delete', 'btn danger', () => {
            if (!confirm(`Delete the project “${routine.name}”? Its takes are kept.`)) return;
            DM.Project.remove(routine.id);
            DM.Sheet.close();
            openRoutine(ensureRoutine());
          }, 'trash')
        );
        b.append(r2);

        b.append(section('Your projects'));
        const r = el('div', 'btn-row');
        r.style.marginTop = '0';
        r.append(
          button('New project', 'btn', () => {
            const name = prompt('Name the new project', `Project ${DM.Routines.list().length + 1}`);
            if (name && name.trim()) {
              DM.Sheet.close();
              openRoutine(DM.Project.create(name.trim(), routine.songId));
            }
          }, 'plus'),
          button('New demo', 'btn', () => {
            const n = DM.Routines.list().filter((x) => x.name.startsWith('Demo')).length + 1;
            const made = DM.Routines.createDemo(`Demo ${n}`, routine.songId, totalBeats(), Math.floor(Math.random() * 10000));
            DM.Sheet.close();
            App.emit('routines');
            openRoutine(made);
          }, 'shuffle')
        );
        b.append(r);
        const list = el('div', 'list');
        list.style.marginTop = '10px';
        for (const x of DM.Routines.list()) {
          const item = row({
            icon: 'blocks',
            title: x.name,
            meta: `${x.blocks.length} moves${x === routine ? ' · open now' : ''}`,
            on: x === routine,
            onClick: () => {
              DM.Sheet.close();
              openRoutine(x);
            },
          });
          item.dataset.routine = x.id;
          list.append(item);
        }
        b.append(list);
      },
    });
  }

  // New takes (clips put in by Capture): load them so their blocks dance.
  App.on((what) => {
    if (what === 'takes' && routine) DM.Routines.loadTakes(routine).then(() => tl.redraw());
  });

  // Another screen changed the project (or its song): show it.
  App.on((what) => {
    if (what !== 'project' || !active) return;
    const p = DM.Project.active();
    if (p && (p !== routine || (song ? song.id : null) !== (p.songId || null))) openRoutine(p);
  });

  DM.Editors.register({
    id: 'routines',
    label: 'Routine',
    order: 10,
    main: true,
    mainSub: () => ((routine || DM.Routines.current() || {}).name || ''),
    icon: 'play',
    accent: '#60a5fa',
    flush: true,
    bar,
    render,
    enter,
    leave,
  });
  if (DM.Music) DM.Music.on((what) => what === 'ended' && active && pause());

  // For the headless test.
  // Loop a range (beats) — used by Capture to move a clip's range and to watch a clip just recorded.
  function setLoop(from, to) {
    loop.on = true;
    loop.from = from;
    loop.to = to;
    DM.Project.cursor.loop = { on: true, from, to };
    DM.Project.cursor.beat = from;
    if (tl) tl.redraw();
  }
  async function showRange(from, to) {
    setLoop(from, to);
    if (routine) await DM.Routines.loadTakes(routine);
    seek(from);
    tl.reveal(from);
    DM.Editors.renderBar();
    if (!playing) play();
  }
  DM.RoutineEditor = { setLoop, showRange, openBlock, timeline: tl, routine: () => routine, selected: () => selected, playing: () => playing, message: () => message, loop: () => loop };
})();
