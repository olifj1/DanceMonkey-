// Clips: every dance captured or imported (called takes in the code), listed in the Library
// with the open dance's first. Each opens its sheet: watch it with play, scrubber, speed and
// mirror; add it to the routine; rename, process its video again, delete.
//   DM.Clips.node                 the list (kept between renders); refresh() redraws it
//   DM.Clips.open(take, autoplay) a clip's sheet
//   DM.Clips.addToRoutine(take)   into the open dance: at its own place in the song, or at the end
//   DM.Clips.newDance(take)       a new routine with it in, opened
//   DM.Clips.remove(id)           delete it, and take it out of any dance it's in
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.UI) return;
  const { el, button, iconButton, row, section, toggle, empty, time } = DM.UI;
  const mb = (bytes) => `${Math.max(1, Math.round(bytes / 1e6))} MB`;

  const Capture = () => DM.CaptureEditor; // loaded later; it processes videos
  const kindOf = (t) => ({ bvh: 'Mocap', video: 'Video', multi: 'Two phones' })[t.source] || 'Live';
  const barsOf = ({ from, to }) => (to - from > 4 ? `bars ${Math.floor(from / 4) + 1}–${Math.ceil(to / 4)}` : `bar ${Math.floor(from / 4) + 1}`);
  const takesList = el('div', 'list takes');

  let refreshes = 0; // two refreshes can overlap: only the newest may draw
  let videoById = new Map();
  async function refreshTakes() {
    const my = ++refreshes;
    let rows;
    let videos = [];
    try {
      rows = await DM.Takes.list();
      videos = await DM.Takes.listVideos();
      if (my !== refreshes) return;
    } catch (err) {
      takesList.replaceChildren(el('p', 'hint', 'Clips can’t be saved on this device.'));
      return;
    }
    const waiting = videos.filter((v) => !v.takeId);
    videoById = new Map(videos.map((v) => [v.id, v]));
    if (!rows.length && !waiting.length) {
      takesList.replaceChildren(empty('camera', 'Nothing here yet. Dance in Capture, or import a video or a mocap file.'));
      return;
    }
    const takeRow = (t) => {
      const kind = kindOf(t);
      const play = iconButton('play', `Dance ${t.name}`, (e) => {
        e.stopPropagation();
        takeSheet(t, true);
      });
      const r = row({
        icon: t.source === 'bvh' ? 'file' : t.source === 'video' || t.source === 'multi' ? 'film' : 'camera',
        title: t.name,
        meta: `${kind} · ${time(t.duration)}${t.clip ? ` · ${barsOf(t.clip)}` : ''}${t.songId ? ' · with music' : ''}${t.videoId && videoById.has(t.videoId) ? (videoById.get(t.videoId).pair ? ' · filmed by 2 phones' : ' · video kept') : ''}`,
        onClick: () => takeSheet(t),
        trail: [play],
      });
      r.classList.add('take-row');
      r.dataset.take = t.id;
      return r;
    };
    // This project's takes first, then the rest.
    const pid = DM.Project.id();
    // In the Library on its own no routine is open: one list.
    const project = App.alone() ? null : DM.Project.active();
    const mine = project ? rows.filter((t) => t.projectId && t.projectId === pid) : [];
    const rest = project ? rows.filter((t) => !(t.projectId && t.projectId === pid)) : rows;
    const parts = waiting.map((v) => {
      const r = row({ icon: 'film', title: v.name, meta: `${v.pair && v.pair.view === 2 ? `Second camera${v.pair.lineup ? (v.pair.lineup.by === 'sound' ? ' · lined up by sound' : ' · lined up by clock') : ''}` : 'Video'} · not processed · ${mb(v.size)}`, onClick: () => videoSheet(v), chevron: true });
      r.classList.add('take-row', 'waiting');
      return r;
    });
    if (project) {
      parts.push(section(project.name));
      if (!mine.length) parts.push(el('p', 'hint', 'No clips for this routine yet.'));
      parts.push(...mine.map(takeRow));
      if (rest.length) parts.push(section('Other clips'));
    }
    parts.push(...rest.map(takeRow));
    takesList.replaceChildren(...parts);
  }

  // ---- A take's sheet: watch it (play, scrub, speed, mirror), rename, process again, delete.
  let watching = null; // { take, raf } while a take's sheet is open
  async function takeSheet(t, autoplay) {
    Capture().stopCamera();
    if (watching) cancelAnimationFrame(watching.raf);
    // Opened from Capture, the list may not have been read yet.
    if (t.videoId && !videoById.has(t.videoId)) videoById = new Map((await DM.Takes.listVideos().catch(() => [])).map((x) => [x.id, x]));
    const v = t.videoId && videoById.get(t.videoId);
    await App.chooseDance(t.id);
    App.state.playing = false;
    App.state.time = 0;
    App.setPose('dance');
    App.state.playing = false;
    const clip = App.state.clip;
    const song = clip && clip.song && App.state.song && App.state.song.id === clip.song.id ? App.state.song : null;
    watching = { take: t, raf: 0 };

    const playBtn = iconButton('play', 'Play', () => (App.state.playing ? pauseTake() : playTake()), 'btn round primary');
    playBtn.id = 'take-play';
    const scrub = el('input');
    scrub.type = 'range';
    scrub.min = 0;
    scrub.max = (clip ? clip.duration : t.duration).toFixed(2);
    scrub.step = 0.01;
    scrub.value = 0;
    scrub.id = 'take-scrub';
    scrub.setAttribute('aria-label', 'Where in the clip');
    const clock = el('span', 'tl-time', '0:00');
    const scrubBox = DM.UI.slide(scrub);
    const fillScrub = () => scrub.style.setProperty('--p', `${(Number(scrub.value) / Number(scrub.max)) * 100}%`);
    scrub.addEventListener('input', () => {
      App.state.time = Number(scrub.value);
      if (song) DM.Music.seek(clip.song.start + App.state.time);
      fillScrub();
    });

    async function playTake() {
      if (App.state.time >= clip.duration - 0.05) App.state.time = 0;
      App.setPose('dance');
      if (song) {
        DM.Music.setRate(App.state.speed);
        DM.Music.setLoop(false);
        try {
          await DM.Music.play(clip.song.start + App.state.time);
        } catch (err) {
          /* plays without the music */
        }
      }
      App.state.playing = true;
    }
    function pauseTake() {
      App.state.playing = false;
      if (DM.Music) DM.Music.pause();
    }
    // Keep the button, the slider and the clock in step (written only when they change).
    let shownIcon = '';
    let shownTime = '';
    function tick() {
      if (!watching) return;
      watching.raf = requestAnimationFrame(tick);
      const icon = App.state.playing ? 'pause' : 'play';
      if (icon !== shownIcon) {
        shownIcon = icon;
        playBtn.replaceChildren(DM.Icons.el(icon, 20));
        playBtn.setAttribute('aria-label', App.state.playing ? 'Pause' : 'Play');
      }
      const now = Math.max(0, Math.min(clip.duration, App.state.time));
      const text = `${time(now)} / ${time(clip.duration)}`;
      if (text !== shownTime) {
        shownTime = text;
        clock.textContent = text;
      }
      if (App.state.playing && Math.abs(Number(scrub.value) - now) > 0.04) {
        scrub.value = now.toFixed(2);
        fillScrub();
      }
    }

    DM.Sheet.open({
      id: 'take',
      title: t.name,
      sub: `${kindOf(t)} · ${time(t.duration)}${song ? ' · with its music' : ''}`,
      icon: t.source === 'bvh' ? 'file' : t.source === 'video' ? 'film' : 'camera',
      onClose: () => {
        cancelAnimationFrame(watching ? watching.raf : 0);
        watching = null;
        pauseTake();
        App.state.clip = null;
        App.state.dance = 'test';
        App.setPose('stand');
      },
      render(b) {
        const player = el('div', 'take-player');
        // Mocap files can say the wrong speed: what looks right here can be made the clip's own.
        const keep = t.source === 'bvh' && !t.songId ? button('', 'btn wide', () => redo(t, { speed: (t.speed || 1) * App.state.speed })) : null;
        const showKeep = () => {
          if (!keep) return;
          keep.hidden = App.state.speed === 1;
          DM.UI.setText(keep, `Always play this clip at ${App.state.speed === 0.5 ? '½' : '¾'} speed`);
        };
        showKeep();
        const line = el('div', 'take-line');
        line.append(playBtn, scrubBox);
        player.append(line, clock);
        b.append(player);
        b.append(
          DM.UI.seg([[0.5, '½ speed'], [0.75, '¾ speed'], [1, 'Full speed']], App.state.speed, (val) => {
            App.setSpeed(Number(val));
            showKeep();
            if (DM.Music) DM.Music.setRate(App.state.speed);
          }, 'Speed'),
          ...(keep ? [keep] : []),
          DM.UI.about(toggle('Mirror', App.state.mirror, (on) => App.setMirror(on)), 'flip')
        );
        b.append(button('Make a move', 'btn primary wide', () => DM.MoveMaker.open(t), 'scissors'));
        if (App.alone()) b.append(button('Make a routine with it', 'btn wide', () => newDance(t), 'plus'));
        else b.append(button('Add to my routine', 'btn wide', () => addToRoutine(t), 'plus'));
        // Filmed before 0.69.0: the same video gives a much better likeness now.
        if (v && t.source === 'video' && (t.fit || 1) < 2) b.append(DM.UI.about(button('Follow my moves better', 'btn wide', () => again(t, v), 'wand'), 'again'));
        b.append(section('This clip'));
        const r = el('div', 'btn-row');
        r.style.marginTop = '0';
        r.append(
          button('Rename', 'btn', async () => {
            const next = await DM.Ask.name({ title: 'Name your clip', value: t.name });
            if (next) {
              await DM.Takes.rename(t.id, next);
              t.name = next;
              DM.Sheet.setTitle(t.name);
              App.emit('takes');
            }
          }, 'pencil'),
          button('Delete', 'btn danger', async () => {
            const used = DM.Routines.usesTake(t.id);
            const made = DM.MyMoves.list().some((m) => (DM.MyMoves.from(m.id) || {}).clip === t.id);
            if (!(await DM.Ask.sure(`Delete “${t.name}”?`, { text: `${used ? `It’s in ${used}, and will be taken out. ` : ''}${made ? 'Moves made from it stay, but editing them will only have what’s in the move to work with. ' : ''}This can’t be undone.`, yes: 'Delete' }))) return;
            DM.Sheet.close();
            await remove(t.id);
          }, 'trash')
        );
        b.append(r);
        b.append(DM.HandsLine.make(() => t.hands || null, (hands) => setPart(t, 'hands', hands)));
        b.append(DM.FeetLine.make(() => t.feet || null, (feet) => setPart(t, 'feet', feet)));
        const old = /^(live|video|multi)$/.test(t.source) && (t.head || 1) < 2;
        if (v || old || song || (t.roam ?? 1) !== 1 || (t.speed || 1) !== 1) b.append(DM.UI.fold('take', 'Clip options', (box) => {
          if (song) {
            const says = el('b', null, '');
            let moved = 0;
            const show = () => (says.textContent = moved ? `${Math.abs(moved).toFixed(2)} s ${moved > 0 ? 'later' : 'earlier'}` : 'As it is');
            const go = async (by) => {
              const now = await DM.Timing.shift(t.id, by);
              if (!now) return;
              moved += by;
              if (Math.abs(moved) < 0.005) moved = 0;
              if (App.state.clip) App.state.clip.song = now.song;
              show();
            };
            const line = el('div', 'maker-speed');
            line.append(button('Earlier', 'btn', () => go(-0.02)), says, button('Later', 'btn', () => go(0.02)));
            const told = el('p', 'hint');
            box.append(DM.UI.about(section('Timing with the music'), 'timing'), line, button('Match the beat', 'btn wide', async () => {
              const found = DM.Timing.beat(await DM.Takes.get(t.id), song);
              if (found && Math.abs(found.by) >= 0.01) await go(found.by);
              told.textContent = found ? (Math.abs(found.by) >= 0.01 ? 'Lined up with the beat.' : 'It’s on the beat already.') : 'The beat isn’t clear enough in this clip. Use Earlier and Later.';
            }, 'wand'), told);
            show();
          }
          if ((t.roam ?? 1) !== 1) box.append(section('Its movement'), el('p', 'hint', 'This clip was kept nearer the middle, which makes the feet slide.'), button('Back to how it was filmed', 'btn wide', () => redo(t, { asFilmed: true }), 'refresh'));
          if ((t.speed || 1) !== 1) box.append(section('Its speed'), el('p', 'hint', `Kept at ${Math.round(t.speed * 100)}% of the speed it came at.`), button('Back to how it came', 'btn wide', () => redo(t, { speed: 1 }), 'refresh'));
          // Filmed before the head was tracked properly.
          if (/^(live|video|multi)$/.test(t.source) && (t.head || 1) < 2) {
            const fix = button('Fix the head', 'btn wide', async () => {
              const take = await DM.Takes.get(t.id);
              if (!take) return;
              const done = DM.VideoProcess.redoHead(take, App.skel);
              await DM.Takes.save(done);
              t.head = 2;
              App.state.clip = done;
              App.emit('takes');
              note.textContent = 'Done. It has changed wherever this clip is used.';
              row.remove();
            }, 'wand');
            const note = el('p', 'hint');
            const row = DM.UI.about(fix, 'head');
            box.append(row, note);
          }
          if (v) {
            box.append(DM.UI.about(section(`Its video (${mb(v.size)})`), 'video'));
            const extra = el('div', 'take-extra btn-row');
            extra.append(
              button('Process again', 'btn', () => again(t, v), 'refresh'),
              button('Delete the video', 'btn', async () => {
                if (!(await DM.Ask.sure('Delete the video?', { text: 'The clip made from it is kept, but it can’t be processed again.', yes: 'Delete' }))) return;
                await DM.Takes.removeVideo(v.id);
                DM.Sheet.close();
                App.emit('takes');
              }, 'trash')
            );
            box.append(extra);
          }
        }));
        fillScrub();
      },
    });
    tick();
    if (autoplay) playTake();
  }

  // Its hands worked out from its arms and its feet held (`hands`, `feet`), or as filmed: wherever the clip is used. Moves made from it have their own.
  let saving = Promise.resolve();
  const waiting = {};
  function setPart(t, part, v) {
    t[part] = v;
    if (App.state.clip && App.state.clip.id === t.id) App.state.clip[part] = v;
    // One after another, so the last one chosen is the one kept; once a slider has come to rest.
    const key = `${t.id} ${part}`;
    clearTimeout(waiting[key]);
    waiting[key] = setTimeout(() => {
      saving = saving.then(async () => {
        const take = await DM.Takes.get(t.id);
        if (!take) return;
        take[part] = v;
        await DM.Takes.save(take);
        DM.Routines.redoneTake(take);
      }).catch((err) => console.warn(part, err));
    }, 250);
  }

  // Work its video out once more: it stays the same clip, wherever it's used.
  async function again(t, v) {
    DM.Sheet.close();
    const full = await DM.Takes.getVideo(v.id);
    if (!full) return;
    if (!App.alone() || App.state.mode !== 'capture') DM.Library.open('clips');
    Capture().processVideo(full.blob, t.name, { videoId: v.id });
  }

  // Change the clip itself. It changes wherever it's used; moves already made from it don't.
  async function redo(t, how) {
    const take = await DM.Takes.get(t.id);
    if (!take) return;
    const done = DM.ClipMove.redo(take, how);
    await DM.Takes.save(done);
    DM.Routines.redoneTake(done, done.duration / take.duration);
    Object.assign(t, { speed: done.speed, roam: done.roam ?? 1, duration: done.duration });
    DM.Sheet.close();
    App.setSpeed(1);
    await takeSheet(t, true);
    App.emit('takes');
  }

  function videoSheet(v) {
    DM.Sheet.open({
      id: 'video',
      title: v.name,
      sub: `Video · not processed yet · ${mb(v.size)}`,
      icon: 'film',
      about: 'process',
      render(b) {
        b.append(
          ...(v.pair
            ? [
                DM.UI.about(button('Put both views together', 'btn primary wide', () => {
                  DM.Sheet.close();
                  Capture().processPair(v.pair.id, { name: v.name.replace(/ \(second camera\)$/, '') });
                }, 'wand'), 'both'),
              ]
            : []),
          button(v.pair ? 'Process this view only' : 'Process it now', v.pair ? 'btn wide' : 'btn primary wide', async () => {
            DM.Sheet.close();
            const full = await DM.Takes.getVideo(v.id);
            if (full) Capture().processVideo(full.blob, v.name, { videoId: v.id });
          }, 'wand'),
          button('Delete the video', 'btn danger wide', async () => {
            if (!(await DM.Ask.sure(`Delete “${v.name}”?`, { text: 'This can’t be undone.', yes: 'Delete' }))) return;
            await DM.Takes.removeVideo(v.id);
            DM.Sheet.close();
            App.emit('takes');
          }, 'trash')
        );
      },
    });
  }

  // ---- Into the open dance ----------------------------------------------------------
  // From the Library or Capture on their own: a new routine, with this clip in it, opened in the studio.
  async function newDance(t) {
    DM.Sheet.close();
    const r = DM.Project.create(t.name, t.songId || 'builtin.seize-the-day');
    DM.Project.open(r.id);
    App.startedAs = 'play';
    App.setMode('make');
    await addToRoutine(t);
  }

  async function addToRoutine(t) {
    const project = DM.Project.active();
    const take = await DM.Takes.get(t.id);
    if (!project || !take) return;
    const song = await DM.Project.song().catch(() => null);
    const bpm = song ? song.bpm : App.state.bpm;
    const spb = 60 / bpm;
    const onSong = song && take.song && take.song.id === song.id;
    let from;
    let to;
    let takeFrom = 0;
    if (onSong) {
      // Recorded to this song: where it was danced.
      const start = (take.song.start - song.offset) / spb;
      from = take.clip ? take.clip.from : Math.max(0, Math.ceil(start - 0.05));
      to = take.clip ? take.clip.to : Math.floor(start + take.duration / spb);
      takeFrom = song.offset + from * spb - take.song.start;
      if (project.blocks.some((b) => b.beat < to && b.beat + b.beats > from) && !(await DM.Ask.sure('Swap the moves for this clip?', { text: 'There are moves in that place already.', yes: 'Swap' }))) return;
    } else {
      from = Math.ceil(DM.Routines.length(project) / 4) * 4;
      to = from + Math.max(1, Math.floor(take.duration / spb));
    }
    if (to <= from) to = from + 1;
    DM.Routines.placeTake(project, take, from, to, { bpm, takeFrom });
    DM.Routines.save();
    App.emit('routines');
    DM.Editors.open('routines');
    if (DM.RoutineEditor) DM.RoutineEditor.timeline.reveal(from);
    App.setHint(`Added at bar ${Math.floor(from / 4) + 1}`);
    setTimeout(() => App.setHint(''), 2500);
  }

  async function remove(id) {
    DM.Routines.dropTake(id);
    await DM.Takes.remove(id);
    App.emit('routines');
    App.emit('takes');
  }


  DM.Clips = { node: takesList, refresh: refreshTakes, open: takeSheet, addToRoutine, newDance, remove };
  App.on((what) => (what === 'takes' || what === 'project') && takesList.isConnected && refreshTakes());
})();
