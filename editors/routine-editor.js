// The Dance screen: one dance (a routine: moves laid along a song on a beat timeline), to watch and to change.
// Both have the same deck: the bar holds play / pause, previous / next move, the clock, loop, camera and the
// pencil, always in the same places. The pencil switches between
//   watching   the name of the move, the song and the dance flowing past a playhead (drag to move through it,
//              tap a block to go to it), and under it speed and mirror. From the top it counts in.
//   changing   the timeline (editors/timeline.js) and under it the dance's name, snapping and "Add move" — or,
//              when a block is chosen, "Edit" and "Done".
//   DM.RoutineEditor.begin({ edit })   what the next opening of the screen is for: changing it, or watching it (it starts)
// Under the moves are thinner tracks for what else changes along the song (lights): tap one to change it.
// Tap a block to choose it (then drag it or its handle), tap it again to open
// its sheet. "Add move" opens the moves sheet (tap a move to see it danced,
// then add it at the playhead); the dance's name opens its sheet (music, rename, copy …).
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
  let track = 'moves'; // the track being changed: the moves, or one beside them (game/cues.js)
  let raf = 0;
  let message = '';
  let editing = true;
  let starting = false; // play as soon as it has loaded
  let last = null; // the dance shown last: coming back to it keeps the place
  let counting = 0; // the count-in's timer
  let wake = null;

  // ---- Beats and time ------------------------------------------------------------
  const bpm = () => (song ? song.bpm : App.state.bpm);
  const timeOf = (beat) => (song ? song.offset : 0) + (beat * 60) / bpm();
  const beatOf = (t) => ((t - (song ? song.offset : 0)) * bpm()) / 60;
  const minBeat = () => (song ? beatOf(0) : 0);
  function totalBeats() {
    if (song && song.duration) return Math.floor(beatOf(song.duration));
    return Math.max(64, Math.ceil((DM.Routines.length(routine) + 16) / 4) * 4);
  }
  const endBeat = () => (DM.Routines.length(routine) ? DM.Routines.length(routine) + 2 : totalBeats());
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
    tracks: () => DM.CueSheets.tracks(track),
    track: () => track,
    info: DM.CueSheets.info,
    onTrack(id, block) {
      stopPreview();
      DM.Sheet.close();
      track = id;
      selected = block;
      renderFoot();
      tl.redraw();
    },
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
      open(block);
    },
    onScrub(beat) {
      stopPreview();
      seek(beat);
    },
    onChange(block) {
      changed();
      if (selected === block && (DM.Sheet.isOpen('block') || DM.Sheet.isOpen('cue'))) open(block);
    },
  });

  // ---- Watching: the dance flows past a playhead in the middle -------------------------
  const strip = el('canvas', 'tl-canvas');
  strip.id = 'watch-strip';
  strip.setAttribute('aria-label', 'The song and the dance: drag to move through it');
  let held = false; // it was playing when a finger took hold of the strip
  const flow = new DM.Timeline(strip, {
    follow: true,
    routine: () => routine || { blocks: [] },
    song: () => song,
    beat: () => App.state.beat,
    playing: () => playing,
    snap: () => 1,
    selected: () => null,
    totalBeats: () => (routine ? endBeat() : 0),
    loop: () => loop,
    onScrub(beat, done) {
      if (going()) {
        held = playing;
        pause();
      }
      App.setHint('');
      if (done) loopHere(beat);
      seek(beat);
      if (done && held) {
        held = false;
        play(true);
      }
    },
    onSelect(block) {
      loopHere(block.beat);
      if (counting) pause();
      seek(block.beat);
    },
  });
  const moveAt = (beat) => routine.blocks.find((b) => beat >= b.beat && beat < b.beat + b.beats) || null;
  const nextMove = (beat) => routine.blocks.find((b) => b.beat > beat) || null;
  const named = (b) => (DM.Routines.info(b) || { name: 'Missing move' }).name;
  // While looping, the loop goes along to the move that was chosen.
  function loopHere(beat) {
    const b = loop.on && (moveAt(beat) || nextMove(beat));
    if (b) setLoopTo(b.beat, b.beat + b.beats);
  }

  const words = el('div', 'watch-names');
  const nowEl = el('strong');
  nowEl.id = 'watch-now';
  const nextEl = el('span');
  nextEl.id = 'watch-next';
  words.append(nowEl, nextEl);
  const SPEEDS = [[1, 'Full speed'], [0.75, '¾ speed'], [0.5, '½ speed']];
  function watchFoot() {
    const at = Math.max(0, SPEEDS.findIndex(([v]) => v === App.state.speed));
    const slow = button(SPEEDS[at][1], 'btn' + (at ? ' on' : ''), () => {
      App.setSpeed(SPEEDS[(at + 1) % SPEEDS.length][0]);
      renderFoot();
    }, 'gauge');
    slow.id = 'watch-speed';
    const mirror = button('Mirror', 'btn' + (App.state.mirror ? ' on' : ''), () => {
      App.setMirror(!App.state.mirror);
      renderFoot();
    }, 'mirror');
    mirror.id = 'watch-mirror';
    mirror.setAttribute('aria-pressed', App.state.mirror ? 'true' : 'false');
    foot.append(slow, mirror);
  }

  // The sheets of the other tracks (editors/cue-sheets.js) work through this.
  const cueOn = {
    routine: () => routine,
    at: () => Math.max(0, Math.floor(playBeat() / snap) * snap),
    snap: () => snap,
    changed: () => changed(),
    select(block) {
      selected = block;
      renderFoot();
      tl.redraw();
    },
    close() {
      renderFoot();
      tl.redraw();
    },
  };
  const blocks = () => (track === 'moves' ? routine.blocks : routine[track] || []);
  const infoOf = (block) => (track === 'moves' ? DM.Routines.info(block) : DM.CueSheets.info(track, block));
  function open(block) {
    if (track === 'moves') openBlock(block);
    else {
      selected = block;
      DM.CueSheets.edit(track, block, cueOn);
      tl.redraw();
    }
  }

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

  const going = () => playing || !!counting;
  // Watching, from the top: a count of 4 first, to get into place.
  const countEl = $('countdown');
  function countIn() {
    if (DM.Music) DM.Music.prime();
    App.setPose('dance');
    App.state.playing = false;
    let n = 4;
    const count = () => {
      if (n === 0) {
        stopCount();
        play(true);
        return;
      }
      setText(countEl, String(n));
      countEl.hidden = false;
      n -= 1;
      counting = setTimeout(count, 60000 / bpm() / App.state.speed);
    };
    count();
  }
  function stopCount() {
    if (!counting) return;
    clearTimeout(counting);
    counting = 0;
    countEl.hidden = true;
  }

  // counted: no count-in, just go on.
  async function play(counted = false) {
    stopPreview();
    App.setHint('');
    if (editing) {
      if (App.state.beat >= totalBeats() - 0.5) seek(minBeat());
    } else if (App.state.beat >= endBeat() - 0.5) seek(0);
    if (loop.on && (App.state.beat < loop.from || App.state.beat >= loop.to)) seek(loop.from);
    if (!editing && !counted && App.state.beat <= 0.01) {
      seek(0);
      countIn();
      return;
    }
    const mine = routine;
    App.setPose('dance');
    App.state.playing = false;
    playing = true; // the button shows it at once
    if (song) {
      await DM.Music.load(song).catch(() => {});
      DM.Music.setRate(App.state.speed);
      DM.Music.setLoop(false);
      try {
        await DM.Music.play(Math.max(0, timeOf(App.state.beat)));
      } catch (err) {
        if (!playing || routine !== mine) return;
        pause();
        App.setHint('Tap ▶ to start the music');
        return;
      }
      if (!playing || !active || routine !== mine) {
        // Stopped, or somewhere else, while the music was starting.
        if (!playing || !active) DM.Music.pause();
        return;
      }
    }
    App.state.playing = true;
    keepAwake(true);
  }

  // A phone propped up to dance to shouldn't go to sleep.
  async function keepAwake(on) {
    try {
      if (on && !wake && navigator.wakeLock) {
        wake = await navigator.wakeLock.request('screen');
        if (!playing) keepAwake(false);
      } else if (!on && wake) {
        const w = wake;
        wake = null;
        await w.release();
      }
    } catch (err) {
      wake = null;
    }
  }
  function finish() {
    pause();
    seek(0);
    App.setHint('Well done! Tap ▶ to dance it again');
  }

  function pause() {
    stopCount();
    playing = false;
    keepAwake(false);
    if (DM.Music) DM.Music.pause();
    App.state.playing = false;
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
  const camBtn = DM.Cam.button('btn icon-only cam-btn'); // made once: it keeps itself up to date
  function setEditing(on) {
    if (editing === on) return;
    if (counting) pause();
    stopPreview();
    editing = on;
    selected = null;
    App.setHint('');
    DM.Sheet.close();
    DM.Editors.render();
    tl.show(App.state.beat);
  }
  function bar(barEl) {
    playBtn = iconButton(going() ? 'pause' : 'play', going() ? 'Pause' : 'Play', () => (going() ? pause() : play()), 'btn round primary');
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
    const loopBtn = iconButton('loop', loop.on ? 'Looping: tap to stop' : 'Loop a part', toggleLoop, 'btn icon-only loop-btn' + (loop.on ? ' on' : ''));
    loopBtn.id = 'tl-loop';
    const pencil = iconButton('pencil', editing ? 'Changing the dance. Go back to watching' : 'Change the dance', () => setEditing(!editing), 'btn icon-only edit-btn' + (editing ? ' on' : ''));
    pencil.id = 'tl-edit';
    pencil.setAttribute('aria-pressed', editing ? 'true' : 'false');
    barEl.append(playBtn, prev, next, clock, el('span', 'bar-spacer'), loopBtn, camBtn, pencil);
  }

  // ---- Jumping from move to move ------------------------------------------------------
  // Back: to the start of the move playing (or the one before, if just past its start).
  // Forward: to the start of the next move.
  function jump(dir) {
    stopPreview();
    const beat = App.state.beat;
    const starts = blocks().map((b) => b.beat);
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
    const icon = going() ? 'pause' : 'play';
    if (playBtn && shown.play !== icon) {
      shown.play = icon;
      playBtn.replaceChildren(DM.Icons.el(icon, 20));
      playBtn.setAttribute('aria-label', going() ? 'Pause' : 'Play');
    }
    if (editing) {
      tl.frame();
      return;
    }
    if (App.state.playing && playing && !loop.on && beat >= endBeat()) {
      finish();
      return;
    }
    const cur = moveAt(beat);
    const next = nextMove(beat);
    const now = cur ? named(cur) : routine.blocks.length ? 'Get ready' : 'No moves yet';
    if (shown.now !== now) setText(nowEl, (shown.now = now));
    const after = loop.on ? 'Repeating' : next ? `Next: ${named(next)}` : '';
    if (shown.after !== after) setText(nextEl, (shown.after = after));
    flow.frame();
  }

  // ---- The body: the timeline, and under it the routine's name and Add move ------
  const foot = el('div', 'tl-foot');
  function renderFoot() {
    foot.replaceChildren();
    if (!routine) return;
    if (!editing) {
      watchFoot();
      return;
    }
    if (selected && blocks().includes(selected)) {
      const move = infoOf(selected);
      const edit = button(`Edit ${move ? move.name : 'block'}`, 'btn routine-name', () => open(selected), 'more');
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
    DM.UI.hold(name, renameIt);
    const add = button(DM.CueSheets.tracks(track).find((t) => t.id === track).add, 'btn primary', track === 'moves' ? openMoves : () => DM.CueSheets.add(track, cueOn), 'plus');
    add.id = track === 'moves' ? 'add-move' : 'add-cue';
    const snapBtn = button(snap === 4 ? 'Bars' : 'Beats', 'btn snap-btn' + (snap === 4 ? ' on' : ''), () => {
      snap = snap === 4 ? 1 : 4;
      renderFoot();
    }, 'magnet');
    snapBtn.id = 'tl-snap';
    snapBtn.setAttribute('aria-label', snap === 4 ? 'Snapping to bars' : 'Snapping to beats');
    foot.append(name, snapBtn, add);
  }
  function render(body) {
    if (!routine) ensureRoutine();
    renderFoot();
    if (editing) body.append(canvas, foot);
    else body.append(words, strip, foot);
    tl.redraw();
    flow.redraw();
  }

  // ---- Opening a routine -----------------------------------------------------------
  async function openRoutine(r) {
    pause();
    stopPreview();
    routine = r;
    selected = null;
    track = 'moves';
    const from = last === r.id ? Math.max(0, DM.Project.cursor.beat || 0) : 0;
    if (last !== r.id) {
      App.setSpeed(1);
      App.setMirror(false);
      loop.on = false;
    }
    last = r.id;
    // Opening a routine makes it the active project (every screen follows).
    if (DM.Project.id() !== r.id) {
      DM.Routines.setCurrent(r.id);
      App.emit('project');
    }
    await DM.Routines.loadTakes(r);
    if (!active || routine !== r) return; // another screen has the music now
    await App.chooseDance('routine:' + r.id);
    await App.chooseSong(r.songId || null);
    if (!active || routine !== r) return; // left, or another one opened, while loading
    song = App.state.song;
    App.setPose('dance');
    App.state.playing = false;
    seek(from);
    tl.setPeaks(null);
    flow.setPeaks(null);
    tl.show(from);
    if (song) {
      const id = song.id;
      DM.Songs.peaks(song)
        .then((p) => {
          if (!song || song.id !== id) return;
          tl.setPeaks(p);
          flow.setPeaks(p);
        })
        .catch((err) => console.warn('Waveform', err));
    }
    DM.Editors.render();
    if (starting) play();
    starting = false;
  }

  function ensureRoutine() {
    routine = DM.Routines.current() || DM.Routines.create('My dance', 'builtin.seize-the-day');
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
    starting = false;
    App.setHint('');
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
          b.append(section('Its clips'));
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
        title: i === 0 ? 'This one (in use)' : `Earlier one ${i}`,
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

  const moveTiles = DM.MovePicker.tiles;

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
        b.append(el('p', 'hint', 'These are test moves for now.'));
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

  // ---- This dance: its name, music and practice -------------------------------------------
  async function renameIt() {
    if (!(await DM.DanceCare.rename(routine))) return;
    if (DM.Sheet.isOpen('routine')) DM.Sheet.setTitle(routine.name, '');
    DM.Editors.render();
  }
  async function openRoutineSheet() {
    const songs = await DM.Songs.list().catch(() => []);
    DM.Sheet.open({
      id: 'routine',
      title: routine.name,
      sub: 'This dance',
      icon: 'blocks',
      render(b) {
        const r = el('div', 'btn-row');
        r.style.marginTop = '0';
        r.append(
          button('Rename', 'btn', renameIt, 'pencil'),
          button('Copy', 'btn', () => {
            const copy = DM.DanceCare.copy(routine);
            DM.Sheet.close();
            if (copy) openRoutine(copy);
          }, 'copy'),
          button(routine.from ? 'Original' : 'Delete', 'btn danger', async () => {
            if (!(await (routine.from ? DM.DanceCare.original(routine) : DM.DanceCare.remove(routine)))) return;
            DM.Sheet.close();
            App.setMode('dance');
          }, routine.from ? 'reset' : 'trash')
        );
        b.append(r);
        b.append(
          chips('Music', [['', 'No music'], ...songs.map((s) => [s.id, s.name])], routine.songId || '', (v) => {
            DM.Project.setSong(v || null);
            DM.Sheet.close();
            openRoutine(routine);
          })
        );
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
    label: 'Dance',
    order: 10,
    icon: 'blocks',
    accent: '#60a5fa',
    flush: true,
    bar,
    render,
    enter,
    leave,
  });
  if (DM.Music) DM.Music.on((what) => {
    if (!active || !playing || !song) return;
    if (what === 'ended') (editing ? pause : finish)();
    // Something else paused it (a phone call, the headphones pulled out).
    else if (what === 'pause' && App.state.playing && DM.Music.time() < DM.Music.duration() - 0.2) pause();
  });
  document.addEventListener('visibilitychange', () => document.hidden && active && going() && pause());

  // For the headless test.
  // Loop a range (beats) — used by Capture to move a clip's range and to watch a clip just recorded.
  function setLoopTo(from, to) {
    loop.on = true;
    loop.from = from;
    loop.to = to;
    DM.Project.cursor.loop = { on: true, from, to };
  }
  function setLoop(from, to) {
    setLoopTo(from, to);
    DM.Project.cursor.beat = from;
    if (tl) tl.redraw();
  }
  async function showRange(from, to) {
    setEditing(true);
    setLoop(from, to);
    if (routine) await DM.Routines.loadTakes(routine);
    seek(from);
    tl.reveal(from);
    DM.Editors.renderBar();
    if (!playing) play();
  }
  function begin({ edit }) {
    editing = edit;
    starting = !edit;
    last = null; // from the top
  }
  DM.RoutineEditor = { begin, setEditing, editing: () => editing, going, flow, track: () => track, setLoop, showRange, openBlock, timeline: tl, routine: () => routine, selected: () => selected, playing: () => playing, message: () => message, loop: () => loop };
})();
