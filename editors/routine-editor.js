// The Dance screen: one dance (a routine: moves laid along a song on a beat timeline), to watch and to change.
// Both have the dance's name with the camera and Edit / Done, and under them the same playing controls in the same
// places: play, back to the start, previous / next move, loop, speed and mirror. The rest is what each needs:
//   watching   a low deck (body.watching, no navigation): the song and the dance flowing past a playhead (drag to
//              move through it, tap a block to go to it), who dances, and a countdown before it plays (off, 3, 5 or 10
//              seconds, kept in dancemonkey.play.v1). It waits for Play.
//   changing   the clock, the timeline (editors/timeline.js) and under it snapping and "Add move", or, when a block is chosen,
//              "Edit" and "Done". The name opens the dance's sheet.
//   DM.RoutineEditor.begin({ edit })   what the next opening of the screen is for: changing it, or watching it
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
  let gap = null; // or the empty space chosen: { track, beat, beats }
  let snap = 4; // 4: to bars, 1: to beats
  let active = false; // the screen is open in Make
  let playing = false;
  let preview = null; // { beat, moveId } while a move from the sheet dances on its own
  let track = 'moves'; // the track being changed: the moves, or one beside them (game/cues.js)
  let raf = 0;
  let message = '';
  let editing = true;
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
      gap = null;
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
      gap = null;
      renderFoot();
      tl.redraw();
    },
    // An empty space: chosen, and tapped again something is added there.
    gap: () => room(),
    onEmpty(space) {
      const again = room();
      if (again && again.track === space.track && again.beat === space.beat) {
        addHere();
        return;
      }
      stopPreview();
      DM.Sheet.close();
      selected = null;
      gap = space;
      renderFoot();
      tl.redraw();
    },
    onOpen(block) {
      stopPreview();
      open(block);
    },
    onScrub(beat) {
      stopPreview();
      if (gap) {
        gap = null; // now it's the playhead that says where
        renderFoot();
      }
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
  strip.setAttribute('aria-label', 'The song and the routine: drag to move through it');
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
  // (Before the song's first beat it's the one that begins there.)
  const moveAt = (beat) => routine.blocks.find((b) => Math.max(0, beat) >= b.beat && beat < b.beat + b.beats) || null;
  const nextMove = (beat) => routine.blocks.find((b) => b.beat > beat) || null;
  // While looping, the loop goes along to the move that was chosen.
  function loopHere(beat) {
    const b = loop.on && (moveAt(beat) || nextMove(beat));
    if (b) setLoopTo(b.beat, b.beat + b.beats);
  }

  // Who dances: the saved looks as pictures, tapped without stopping the dance. It is this dance's dancer that changes.
  function openWho() {
    DM.Sheet.open({ id: 'who', title: 'Who dances', sub: 'In this routine', icon: 'user', render: renderWho });
  }
  function renderWho(b) {
    const { list, now, draft } = DM.Wardrobe.outfits();
    if (!list.length) {
      b.append(el('p', 'hint', 'Save some looks in Dancer, then choose one here.'));
      return;
    }
    b.append(DM.Dressing.looksRow({ list, now, draft, after: () => DM.Sheet.render() }));
  }

  // The sheets of the other tracks (editors/cue-sheets.js) work through this.
  const cueOn = {
    routine: () => routine,
    at: () => Math.max(0, Math.floor(playBeat() / snap) * snap),
    room: () => room(),
    total: totalBeats,
    snap: () => snap,
    changed: () => changed(),
    select(block) {
      selected = block;
      gap = null;
      renderFoot();
      tl.redraw();
    },
    close() {
      renderFoot();
      tl.redraw();
    },
  };
  const blocks = () => (track === 'moves' ? routine.blocks : routine[track] || []);
  // The empty space that is chosen, if it's still empty.
  const room = () => {
    if (gap && (gap.track !== track || blocks().some((b) => b.beat < gap.beat + gap.beats && b.beat + b.beats > gap.beat))) gap = null;
    return gap;
  };
  const addHere = () => (track === 'moves' ? openMoves() : DM.CueSheets.add(track, cueOn));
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
  // Watching: a countdown in seconds first, to get into place.
  const KEY = 'dancemonkey.play.v1';
  const COUNTS = [0, 3, 5, 10];
  const keep = (more) => DM.Storage.write(KEY, { ...DM.Storage.read(KEY), version: 1, ...more });
  let countFrom = (DM.Storage.read(KEY) || {}).countdown;
  // Travel lines on the floor while changing (game/travel-lines.js): of the move looked at and those either side of it, of all of them, or none.
  const LINES = { near: ['The move before, this one and the next', 'near'], all: ['Where every move goes', 'all'], off: ['Travel lines off'] };
  let lines = ((v) => (v === false ? 'off' : v === true ? 'all' : LINES[v] ? v : 'near'))((DM.Storage.read(KEY) || {}).travel); // (true / false: from before 0.77.0)
  // The blocks that is, the one at the playhead (or chosen) in the middle; in a gap the two beside it.
  function linesOf(block) {
    if (lines !== 'near') return null;
    const i = block ? blocks().indexOf(block) : blocks().filter((b) => b.beat <= App.state.beat).length - 1;
    return [block ? i - 1 : i, i + 1];
  }
  if (!COUNTS.includes(countFrom)) countFrom = 3;
  const countEl = $('countdown');
  function countIn() {
    if (DM.Music) DM.Music.prime();
    App.setPose('dance');
    App.state.playing = false;
    if (song) DM.Music.load(song).catch(() => {}); // ready when the count is over
    let n = countFrom;
    const count = () => {
      if (n === 0) {
        stopCount();
        play(true);
        return;
      }
      setText(countEl, String(n));
      countEl.hidden = false;
      n -= 1;
      counting = setTimeout(count, 1000);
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
    } else if (App.state.beat >= endBeat() - 0.5) seek(minBeat());
    if (loop.on && (App.state.beat < loop.from || App.state.beat >= loop.to)) seek(loop.from);
    if (!editing && !counted && countFrom) {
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
    seek(minBeat());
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
  const SPEEDS = [[1, 'full'], [0.75, 'three quarters', '¾'], [0.5, 'half', '½']];
  const camBtn = DM.Cam.button('btn icon-only cam-btn'); // made once: it keeps itself up to date
  function setEditing(on) {
    if (editing === on) return;
    if (counting) pause();
    stopPreview();
    editing = on;
    selected = null;
    App.setHint('');
    DM.Sheet.close();
    size();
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
    const top0 = iconButton('rewind', 'Back to the start', toStart);
    top0.id = 'tl-start';
    const clock = el('div', 'tl-clock');
    timeEl = el('span', 'tl-time', '0:00.0');
    timeEl.id = 'tl-time';
    posEl = el('span', 'tl-pos', 'Bar 1 · 1');
    posEl.id = 'tl-pos';
    clock.append(timeEl, posEl);
    shown.time = shown.pos = shown.play = '';
    const loopBtn = iconButton('loop', loop.on ? 'Looping: tap to stop' : 'Loop a part', toggleLoop, 'btn icon-only loop-btn' + (loop.on ? ' on' : ''));
    loopBtn.id = 'tl-loop';
    const at = Math.max(0, SPEEDS.findIndex(([v]) => v === App.state.speed));
    const slow = iconButton('gauge', `Speed: ${SPEEDS[at][1]}`, () => {
      const to = SPEEDS[(at + 1) % SPEEDS.length];
      App.setSpeed(to[0]);
      tell(to[2] ? `Speed: ${to[1]}` : 'Full speed');
      DM.Editors.renderBar();
    }, 'btn icon-only' + (at ? ' on' : ''));
    if (at) slow.replaceChildren(el('b', null, SPEEDS[at][2]));
    slow.id = 'tl-speed';
    const mirror = iconButton('mirror', 'Mirror', () => {
      App.setMirror(!App.state.mirror);
      tell(App.state.mirror ? 'Mirrored' : 'Not mirrored');
      DM.Editors.renderBar();
    }, 'btn icon-only' + (App.state.mirror ? ' on' : ''));
    mirror.id = 'tl-mirror';
    mirror.setAttribute('aria-pressed', App.state.mirror ? 'true' : 'false');
    const controls = el('div', 'play-row');
    controls.append(playBtn, top0, prev, next);
    if (editing) controls.append(clock);
    else {
      const count = iconButton('timer', countFrom ? `Countdown: ${countFrom} seconds` : 'Countdown: off', () => {
        if (counting) pause();
        countFrom = COUNTS[(COUNTS.indexOf(countFrom) + 1) % COUNTS.length];
        keep({ countdown: countFrom });
        tell(countFrom ? `Countdown: ${countFrom} seconds` : 'No countdown');
        DM.Editors.renderBar();
      }, 'btn icon-only' + (countFrom ? ' on' : ''));
      if (countFrom) count.replaceChildren(el('b', null, `${countFrom}s`));
      count.id = 'tl-count';
      controls.append(el('span', 'bar-spacer'), count);
    }
    controls.append(loopBtn, slow, mirror);

    // Above them: which dance it is.
    const top = el('div', 'name-row');
    let name;
    if (editing) {
      name = button(routine ? routine.name : '', 'dance-name', openRoutineSheet);
      name.append(DM.Icons.el('down', 16));
      DM.UI.hold(name, renameIt);
    } else name = el('strong', 'dance-name', routine ? routine.name : '');
    name.id = 'routine-name';
    top.append(name);
    if (!editing) {
      const who = iconButton('user', 'Who dances', openWho);
      who.id = 'watch-who';
      top.append(who);
    }
    const edit = button(editing ? 'Done' : 'Edit', 'btn edit-btn' + (editing ? ' on' : ''), () => (editing ? setEditing(false) : change()), editing ? 'check' : 'pencil');
    edit.id = 'tl-edit';
    top.append(...(editing ? [DM.Undo.buttons()] : []), camBtn, edit);
    barEl.classList.add('two');
    barEl.append(top, controls);
  }
  // One that came with the app: change it, or a new one made from it?
  async function change() {
    const d = await DM.DanceCare.toChange(routine);
    if (!d || !active) return;
    if (d !== routine) openRoutine(d);
    setEditing(true);
  }
  // Watching takes less room, so the dancer gets more.
  function size() {
    const low = active && !editing;
    if (document.body.classList.contains('watching') === low) return;
    document.body.classList.toggle('watching', low);
    App.emit('view');
  }

  // What a button that switches something just did, for a moment (there are no tooltips on a phone).
  let telling = 0;
  function tell(text) {
    clearTimeout(telling);
    App.setHint(text);
    telling = setTimeout(() => {
      const h = $('play-hint');
      if (h && h.textContent === text) App.setHint('');
    }, 1600);
  }

  // All the way back: to where the song begins, which can be a little before its first beat. Playing goes on from there; repeating a part further on stops.
  function toStart() {
    stopPreview();
    if (counting) pause();
    if (loop.on && loop.from > 0) toggleLoop();
    App.setHint('');
    const to = loop.on ? loop.from : minBeat();
    seek(to);
    tl.reveal(to);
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
      target = before.length ? before[before.length - 1] : minBeat();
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
  // Tell the music which part to repeat.
  function loopMusic() {
    if (!DM.Music) return;
    if (loop.on && song && active) DM.Music.setRange(Math.max(0, timeOf(loop.from)), Math.max(0, timeOf(loop.to)));
    else DM.Music.setRange();
  }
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
    loopMusic(); // inside the tap, so the phone lets it sound
    tell(loop.on ? 'Repeating this part' : 'Not repeating');
    DM.Editors.renderBar();
    tl.redraw();
  }

  // Every frame while open: labels written only when they change; the strip
  // redraws itself only when something changed.
  function tick() {
    raf = requestAnimationFrame(tick);
    if (!routine || !timeEl) return;
    DM.Routines.warm(routine);
    const looked = selected && track === 'moves' ? selected : moveAt(App.state.beat);
    DM.TravelLines.show(editing && lines !== 'off' && !preview ? routine : null, looked, linesOf(looked));
    // Its dots, to drag: of the move chosen, or while paused the one at the playhead.
    const held = editing && lines !== 'off' && !preview && track === 'moves' && !going() ? selected || moveAt(App.state.beat) : null;
    if (editing || DM.RoutinePath.state()) DM.RoutinePath.show(routine, held, pathHooks);
    // Looping: back to the start of the range at its end.
    // The music goes round by itself, exactly (DM.Music.setRange); without music, or until that is ready, go back here.
    loopMusic();
    if (loop.on && playing && App.state.beat >= loop.to && !(song && DM.Music.looping())) seek(loop.from);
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
    flow.frame();
  }

  let footFor = '';
  const pathHooks = {
    seek,
    pause: () => going() && pause(),
    changed: () => changed(),
    chose() {
      const d = DM.RoutinePath.dot();
      const now = d ? `dot ${d.placed}` : '';
      if (now !== footFor) renderFoot();
    },
  };

  // ---- The body: the timeline, and under it the routine's name and Add move ------
  const foot = el('div', 'tl-foot');
  function renderFoot() {
    foot.replaceChildren();
    if (!routine) return;
    // A dot on the floor is chosen.
    const dot = editing && DM.RoutinePath.dot();
    footFor = dot ? `dot ${dot.placed}` : '';
    if (dot) {
      const back = button('Put this dot back', 'btn routine-name', () => DM.RoutinePath.putBack(), 'refresh');
      back.id = 'dot-back';
      back.disabled = !dot.placed;
      const ok = button('Done', 'btn primary', () => DM.PathTool.choose(-1), 'check');
      ok.id = 'dot-done';
      foot.append(back, ok);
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
    const add = button(DM.CueSheets.tracks(track).find((t) => t.id === track).add, 'btn primary', addHere, 'plus');
    add.id = track === 'moves' ? 'add-move' : 'add-cue';
    const snapBtn = button(snap === 4 ? 'Bars' : 'Beats', 'btn snap-btn' + (snap === 4 ? ' on' : ''), () => {
      snap = snap === 4 ? 1 : 4;
      renderFoot();
    }, 'magnet');
    snapBtn.id = 'tl-snap';
    snapBtn.setAttribute('aria-label', snap === 4 ? 'Snapping to bars' : 'Snapping to beats');
    const travel = iconButton('footprints', `Travel lines: ${LINES[lines][0]}`, () => {
      const ways = Object.keys(LINES);
      lines = ways[(ways.indexOf(lines) + 1) % ways.length];
      keep({ travel: lines });
      tell(LINES[lines][0]);
      renderFoot();
    }, 'btn icon-only lines-btn' + (lines === 'off' ? '' : ' on'));
    travel.id = 'tl-travel';
    if (LINES[lines][1]) travel.append(el('small', null, LINES[lines][1]));
    foot.append(snapBtn, travel, add);
  }
  function render(body) {
    if (!routine) ensureRoutine();
    renderFoot();
    if (editing) body.append(canvas, foot);
    else body.append(strip);
    tl.redraw();
    flow.redraw();
  }

  // ---- Opening a routine -----------------------------------------------------------
  async function openRoutine(r) {
    pause();
    stopPreview();
    routine = r;
    selected = null;
    gap = null;
    track = 'moves';
    const on = last === r.id ? DM.Project.cursor.beat || 0 : null; // where it was, or (null) the start of the song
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
    if (r.joins) {
      await DM.MyMoves.ready;
      if (DM.Routines.settle(r)) DM.Routines.save();
    }
    DM.TravelLines.forget();
    if (!active || routine !== r) return; // another screen has the music now
    await App.chooseDance('routine:' + r.id);
    await App.chooseSong(r.songId || null);
    if (!active || routine !== r) return; // left, or another one opened, while loading
    song = App.state.song;
    App.setPose('dance');
    App.state.playing = false;
    const from = on === null ? minBeat() : Math.max(minBeat(), on);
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
  }

  function ensureRoutine() {
    routine = DM.Routines.current() || DM.Routines.create('My routine', 'builtin.seize-the-day');
    return routine;
  }

  function enter() {
    active = true;
    size();
    ensureRoutine();
    cancelAnimationFrame(raf);
    tick();
    openRoutine(routine);
  }
  function leave() {
    active = false;
    DM.TravelLines.show(null);
    DM.RoutinePath.show(null, null);
    size();
    pause();
    if (DM.Music) DM.Music.setRange();
    stopPreview();
    selected = null;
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
  // A step earlier or later; over the others, if the next empty space it fits in is past them.
  function nudge(block, way) {
    const beat = DM.Cues.spot(routine.blocks, block, block.beat + way * snap, totalBeats(), way);
    if (beat === null) return;
    block.beat = beat;
    routine.blocks.sort((x, y) => x.beat - y.beat);
    changed();
    openBlock(block);
  }
  const where = (b) => `Bar ${Math.floor(b.beat / 4) + 1}${b.beat % 4 ? `, beat ${(b.beat % 4) + 1}` : ''}`;
  const len = (n) => (n % 4 === 0 ? `${n / 4} bar${n === 4 ? '' : 's'}` : `${n} beat${n === 1 ? '' : 's'}`);
  const blockSub = (b) => `${where(b)} · ${len(b.beats)}${b.mirror ? ' · mirrored' : ''}`;

  // A part of the music danced round and round while something is tried out on a page; the loop is then as it was before.
  let before = null;
  function danceRound(from, to, at = from) {
    if (!before) before = { ...loop };
    setLoop(from, to);
    seek(at);
    loopMusic(); // inside the tap, so the phone lets it sound
    tl.reveal(from);
    if (!playing) play();
  }
  let speed = 0; // what it was before it was looked at slower there
  function watchAt(v) {
    speed = speed || App.state.speed;
    App.setSpeed(v);
  }
  function danceOn() {
    if (speed) App.setSpeed(speed);
    speed = 0;
    if (!before) return;
    pause();
    Object.assign(loop, before);
    DM.Project.cursor.loop = loop.on ? { ...before } : null;
    before = null;
    loopMusic();
    DM.Editors.renderBar();
  }

  // Its page: one line for each thing, like *Make a move*.
  const PLACES = [['carry', 'Carry on'], ['turn', 'Carry on, turned too'], ['own', 'Its own place']];
  function openBlock(block) {
    selected = block;
    gap = null;
    const name = () => (DM.Routines.info(block) || { name: 'Missing move' }).name;
    const again = () => {
      if (!DM.Sheet.isOpen('block') || selected !== block) return;
      DM.Sheet.setTitle(name(), blockSub(block));
      DM.Sheet.render();
    };
    const { fold, flip } = DM.UI;
    const says = (text) => el('span', 'fold-says', text);
    DM.Sheet.open({
      id: 'block',
      title: name(),
      sub: blockSub(block),
      swatch: (DM.Routines.info(block) || { colour: '#888' }).colour,
      about: 'block',
      onClose: () => {
        danceOn();
        // Still chosen, so it can be dragged or stretched straight away.
        renderFoot();
        tl.redraw();
      },
      render(b) {
        b.append(fold('block-settings', 'Settings', (box) => settings(box, block), { control: says(len(block.beats)) }));
        const join = DM.JoinLine.make(routine, block, {
          changed(redraw) {
            changed();
            if (redraw) again();
          },
          seek,
          watch: watchAt,
          dance: danceRound,
          pause,
          going,
          open: (next) => openBlock(next),
        });
        if (join) b.append(join);
        b.append(fold('block-mirror', 'Mirror', null, { about: 'flip', control: flip('Mirror', !!block.mirror, (on) => {
          block.mirror = on;
          changed();
          again();
        }) }));
        const mode = DM.Routines.modeOf(routine, block);
        b.append(fold('block-position', 'Position', (box) => {
          box.append(chips('Where this move begins', PLACES, mode, (v) => {
            block.travel = v;
            changed();
            again();
          }));
          const made = DM.Moves.isMade(block.moveId) && DM.Moves.get(block.moveId);
          if (made && !made.hold && !made.travel) box.append(el('p', 'hint', 'This move goes back to its start each time round: the clip it was made from isn’t here. Make it again from its clip to let it travel.'));
        }, { about: 'position', control: says((PLACES.find(([v]) => v === mode) || PLACES[2])[1]) }));
        DM.RoutinePath.section(b, routine, block, pathHooks);
        if (DM.Routines.isTake(block)) b.append(fold('block-clips', 'Its clips', (box) => box.append(takeList(block))));
        b.append(DM.UI.addSwap((how) => moveTiles(how === 'swap' ? block.moveId : null, (m) => {
          if (how === 'swap') {
            block.moveId = m.id;
            for (const k of ['takeFrom', 'bpm', 'alts', 'begin']) delete block[k];
            changed();
            openBlock(block);
            return;
          }
          const more = DM.Routines.insert(routine, { moveId: m.id, beat: block.beat + block.beats, beats: usualBeats(m), mirror: false });
          changed();
          openBlock(more);
        })));
      },
    });
    tl.redraw();
  }
  function settings(b, block) {
    b.append(chips('Length', [[2, '½ bar'], [4, '1 bar'], [8, '2 bars'], [16, '4 bars']], block.beats, (v) => setLength(block, Number(v))));
    const unit = snap === 4 ? 'bar' : 'beat';
    const r = el('div', 'btn-row');
    r.append(button(`Earlier ${unit}`, 'btn', () => nudge(block, -1), 'prev'), button(`Later ${unit}`, 'btn', () => nudge(block, 1), 'next'));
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
    b.append(r, r2);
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

  // An ending of one's own is as long as it was made; the others are at least two bars.
  const usualBeats = (move) => (!move.hold ? Math.max(8, move.beats) : DM.Moves.isMade(move.id) ? move.beats : 4);
  // space: the empty one it goes in, which it fills (an ending only as far as it goes).
  function putIn(move, beat, space = null) {
    const beats = !space ? usualBeats(move) : move.hold ? Math.min(space.beats, usualBeats(move)) : space.beats;
    gap = null;
    const block = DM.Routines.insert(routine, { moveId: move.id, beat, beats, mirror: false });
    changed();
    message = `Added ${move.name}.`;
    // Ready for the next one, straight after it.
    seek(block.beat + block.beats);
    tl.show(block.beat);
  }
  // From where a move was just made (editors/move-maker.js): at the playhead, on a bar.
  function addMove(id) {
    const move = DM.Moves.get(id);
    if (!move || !routine) return;
    setEditing(true);
    putIn(move, Math.max(0, Math.floor(DM.Project.cursor.beat / 4) * 4));
  }

  // ---- The moves sheet: see a move, then add it at the playhead -------------------
  function openMoves() {
    let chosen = null;
    const space = room();
    const at = () => (space ? space.beat : Math.max(0, Math.floor(playBeat() / snap) * snap));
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
          DM.Sheet.close();
          putIn(chosen, beat, space);
        }, 'plus');
        addBtn.id = 'add-at-playhead';
        addBtn.disabled = !chosen;
        addBtn.style.marginTop = '0';
        b.append(addBtn);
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
      sub: 'This routine',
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
        const more = el('div', 'list routine-more');
        more.append(...DM.Cues.TRACKS.map((t) => DM.CueSheets.usual(t, cueOn)));
        b.append(more);
        b.append(
          DM.UI.about(toggle('Moves carry on', !!routine.travel && routine.travel !== 'own', (on) => {
            if (on) routine.travel = 'carry';
            else delete routine.travel;
            changed();
          }), 'carry')
        );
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
    if (what === 'moves' && routine) {
      tl.redraw();
      flow.redraw();
    }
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
    last = null; // from the top
  }
  // Undo: all of the routine being changed (moves, lights, cameras, music, its look and its dancer), on any of its screens.
  DM.Undo.add({
    order: 50,
    when: () => (App.state.mode === 'make' && DM.Project.active() && (editing || !active) ? DM.Project.active().id : null),
    get: () => ({ routine: DM.Project.active(), fits: DM.Editors.isOpen('avatar') ? DM.Dressing.fits() : null }),
    set({ routine: was, fits }) {
      const r = DM.Project.active();
      const at = selected ? blocks().indexOf(selected) : -1;
      const [song0, dancer, light] = [r.songId, JSON.stringify(r.dancer), JSON.stringify([r.look, r.lighting])];
      stopPreview();
      DM.PathTool.choose(-1);
      for (const k of Object.keys(r)) if (!(k in was)) delete r[k];
      Object.assign(r, was);
      DM.Routines.stale();
      changed();
      DM.TravelLines.refresh();
      if (r.songId !== song0 || JSON.stringify([r.look, r.lighting]) !== light) App.emit('project');
      if (JSON.stringify(r.dancer) !== dancer) DM.DanceDancer.show(r).then(() => App.emit('wardrobe'));
      DM.Dressing.putFits(fits);
      if (!active) {
        DM.LightingEditor.again();
        return;
      }
      // The block that was open, as it is now.
      selected = blocks()[at] || null;
      if (DM.Sheet.isOpen('block') || DM.Sheet.isOpen('cue')) {
        if (selected) open(selected);
        else DM.Sheet.close();
      } else if (DM.Sheet.isOpen()) DM.Sheet.render();
      DM.Editors.renderBar();
      renderFoot();
      tl.redraw();
    },
  });
  DM.RoutineEditor = { begin, setEditing, editing: () => editing, going, flow, track: () => track, setLoop, showRange, addMove, openBlock, timeline: tl, routine: () => routine, selected: () => selected, playing: () => playing, message: () => message, loop: () => loop };
})();
