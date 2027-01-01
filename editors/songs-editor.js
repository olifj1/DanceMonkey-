// Songs (in the Library): the music to dance to. Add songs from Files; the beat is found for
// you. Each song's sheet lets it be checked by ear and eye (a click on every
// beat, four dots counting the bar; the dancer just stands there, this is for listening) and corrected:
// nudge the tempo, tap along, move the first beat, or tap on a "1".
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Songs) return;
  const { el, button, iconButton, row, section, toggle, time } = DM.UI;

  let previewing = null; // song id playing
  let clickOn = false;
  let raf = 0;
  let lastBeat = null;
  let clickCtx = null;
  let message = '';
  let renders = 0; // pages are drawn after a database read: only the newest may draw

  const fmtBpm = (b) => `${Math.round(b * 100) / 100} BPM`;

  // ---- Preview --------------------------------------------------------------
  function click(accent) {
    if (!clickCtx) return;
    const t = clickCtx.currentTime;
    const o = clickCtx.createOscillator();
    const g = clickCtx.createGain();
    o.frequency.value = accent ? 1600 : 1000;
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g).connect(clickCtx.destination);
    o.start(t);
    o.stop(t + 0.06);
  }

  async function startPreview(id) {
    stopPreview();
    if (!clickCtx) {
      try {
        clickCtx = new (window.AudioContext || window.webkitAudioContext)();
      } catch (err) {
        clickCtx = null;
      }
    }
    if (clickCtx && clickCtx.state === 'suspended') clickCtx.resume();
    await App.chooseSong(id);
    DM.Music.setRate(1);
    DM.Music.setLoop(true);
    previewing = id;
    lastBeat = null;
    try {
      await DM.Music.play(0);
    } catch (err) {
      previewing = null;
      message = 'The music couldn’t start. Tap ▶ again.';
    }
    tick();
    DM.Editors.render();
    if (DM.Sheet.isOpen('song')) DM.Sheet.render();
  }

  function stopPreview() {
    if (!previewing) return;
    previewing = null;
    cancelAnimationFrame(raf);
    DM.Music.pause();
  }

  // Beat dots and the click, while previewing. Writes to the page only when the beat changes.
  function tick() {
    cancelAnimationFrame(raf);
    if (!previewing) return;
    raf = requestAnimationFrame(tick);
    const song = App.state.song;
    if (!song) return;
    const pos = DM.Beat.position(song.bpm, song.offset, DM.Music.time());
    const whole = Math.floor(pos.beat);
    if (whole === lastBeat) return;
    lastBeat = whole;
    if (clickOn && pos.beat >= 0) click(pos.inBar === 0);
    const dots = document.querySelectorAll('.beat-dot');
    dots.forEach((d, i) => d.classList.toggle('on', pos.beat >= 0 && i === pos.inBar));
    const label = document.querySelector('.beat-label');
    if (label) label.textContent = pos.beat >= 0 ? `Bar ${pos.bar + 1} · beat ${pos.inBar + 1}` : 'Before the first beat';
  }

  // ---- Changing the beat ---------------------------------------------------------
  async function change(song, changes) {
    await DM.Songs.update(song.id, changes);
    if (App.state.songId === song.id) await App.refreshSong();
    App.emit('songs');
    lastBeat = null;
    DM.Editors.render();
    if (DM.Sheet.isOpen('song')) openSong(song.id);
  }

  const tapper = new DM.Beat.TapTempo();
  let tapped = null;

  // ---- The list ------------------------------------------------------------------
  const fileInput = el('input');
  fileInput.type = 'file';
  fileInput.accept = 'audio/*';
  fileInput.hidden = true;
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    message = `Adding “${file.name}” and finding its beat…`;
    DM.Editors.render();
    try {
      const song = await DM.Songs.importFile(file);
      message = `Added “${song.name}”: ${fmtBpm(song.bpm)}${song.confidence < 0.4 ? ' (not sure — check it by ear)' : ''}.`;
      App.emit('songs');
      DM.Editors.render();
      openSong(song.id);
    } catch (err) {
      console.warn(err);
      message = `That file couldn’t be used: ${err.message || err}`;
      DM.Editors.render();
    }
  });
  document.body.append(fileInput);

  async function render(body) {
    const my = ++renders;
    const songs = await DM.Songs.list();
    if (my !== renders || !DM.Library.isOpen('songs')) return;
    // The project's song first; the others can be swapped in.
    const project = DM.Project.active();
    const mine = project && project.songId;
    const top = el('div', 'list');
    const others = el('div', 'list');
    body.append(DM.UI.about(section(project ? `${project.name}: its song` : 'Songs'), 'songs'), top);
    if (project && !songs.some((x) => x.id === mine)) top.append(el('p', 'hint', 'This routine has no song yet: choose one below.'));
    if (songs.some((x) => x.id !== mine)) body.append(section(project ? 'Other songs' : ''), others);
    for (const s of songs) {
      const list = s.id === mine ? top : others;
      const playing = previewing === s.id;
      const play = iconButton(playing ? 'stop' : 'play', playing ? `Stop ${s.name}` : `Play ${s.name}`, (e) => {
        e.stopPropagation();
        if (playing) {
          stopPreview();
          DM.Editors.render();
        } else startPreview(s.id);
      }, 'btn icon-only' + (playing ? ' on' : ''));
      const trail = [play];
      if (project && s.id !== mine) {
        const use = button('Use', 'btn use-song', (e) => {
          e.stopPropagation();
          DM.Project.setSong(s.id);
          message = `“${s.name}” is now ${project.name}’s song.`;
          DM.Editors.render();
        }, 'check');
        use.setAttribute('aria-label', `Use ${s.name} for this project`);
        trail.unshift(use);
      }
      const r = row({
        icon: 'note',
        title: s.name,
        meta: `${fmtBpm(s.bpm)} · ${time(s.duration || 0)}${s.builtIn ? ' · preset' : ''}${s.id === mine ? ' · this routine' : ''}`,
        on: s.id === mine,
        onClick: () => openSong(s.id),
        trail,
      });
      r.dataset.song = s.id;
      list.append(r);
    }
    if (message) body.append(el('p', 'hint info', message));
    message = '';
  }

  // ---- A song's sheet: check the beat by ear and eye, and fix it -------------------
  let openId = null;
  async function openSong(id) {
    const song = await DM.Songs.get(id);
    if (!song || !DM.Library.isOpen('songs')) return;
    openId = id;
    DM.Sheet.open({
      id: 'song',
      title: song.name,
      sub: [fmtBpm(song.bpm), song.credit || song.artist || (song.builtIn ? 'Preset' : 'From Files')].join(' · '),
      icon: 'note',
      onClose: () => {
        openId = null;
        tapped = null;
        DM.Editors.render();
      },
      render: (b) => songSheet(b, song),
    });
    DM.Editors.render();
  }

  let shownSong = null;
  DM.Undo.add({ order: 10, when: () => (openId && shownSong && shownSong.id === openId && DM.Sheet.isOpen('song') ? `song ${openId}` : null), get: () => ({ bpm: shownSong.bpm, offset: shownSong.offset, name: shownSong.name }), set(s) {
    Object.assign(shownSong, s);
    change(shownSong, s);
  } });
  function songSheet(panel, song) {
    shownSong = song;
    const id = song.id;
    const playing = previewing === id;
    // Listen: play / stop, the beat dots, the click.
    const listen = el('div', 'beat-check');
    listen.append(
      button(playing ? 'Stop' : 'Play', 'btn primary song-play', () => (playing ? (stopPreview(), DM.Sheet.render(), DM.Editors.render()) : startPreview(id)), playing ? 'stop' : 'play')
    );
    const dots = el('div', 'beat-dots');
    for (let i = 0; i < 4; i++) dots.append(el('span', 'beat-dot' + (i === 0 ? ' one' : '')));
    listen.append(dots, el('div', 'beat-label', playing ? '' : 'Play to see the beat'));
    panel.append(listen, toggle('Click on every beat', clickOn, (on) => (clickOn = on)));

    panel.append(DM.UI.fold('song-beat', 'Beat options', (box) => {
      // Tempo.
      box.append(section('Tempo'));
      const big = el('div', 'big-number');
      big.append(document.createTextNode(String(Math.round(song.bpm * 100) / 100)), el('small', null, 'BPM'));
      box.append(big);
      const nudge = el('div', 'chips');
      nudge.style.marginTop = '10px';
      for (const d of [-1, -0.1, 0.1, 1]) {
        nudge.append(button(`${d > 0 ? '+' : '−'}${Math.abs(d)}`, 'chip', () => change(song, { bpm: Math.max(40, Math.round((song.bpm + d) * 100) / 100) })));
      }
      nudge.append(button('½×', 'chip', () => change(song, { bpm: song.bpm / 2 })), button('2×', 'chip', () => change(song, { bpm: song.bpm * 2 })));
      box.append(nudge);
      const tapRow = el('div', 'tap-row');
      tapRow.style.marginTop = '10px';
      const tapBtn = el('button', 'tap-pad', 'Tap along');
      tapBtn.type = 'button';
      const useTap = button(tapped ? `Use ${fmtBpm(tapped)}` : 'Use it', 'btn', () => tapped && change(song, { bpm: tapped }));
      useTap.hidden = !tapped;
      DM.UI.tapPad(tapBtn, () => performance.now() / 1000, (at) => {
        const bpm = tapper.tap(at);
        if (bpm) {
          tapped = bpm;
          tapBtn.textContent = `${fmtBpm(bpm)} — keep tapping`;
          useTap.textContent = `Use ${fmtBpm(bpm)}`;
          useTap.hidden = false;
        }
      });
      tapRow.append(tapBtn, useTap);
      box.append(tapRow);

      // First beat.
      box.append(section('First beat'));
      const first = el('div', 'big-number');
      first.append(document.createTextNode(song.offset.toFixed(2)), el('small', null, 'seconds in'));
      box.append(first);
      const firstChips = el('div', 'chips');
      firstChips.style.marginTop = '10px';
      for (const d of [-0.05, -0.01, 0.01, 0.05]) {
        firstChips.append(button(`${d > 0 ? '+' : '−'}${Math.abs(d)} s`, 'chip', () => change(song, { offset: Math.max(0, Math.round((song.offset + d) * 1000) / 1000) })));
      }
      box.append(firstChips);
      const barLen = (4 * 60) / song.bpm;
      box.append(
        button('Tap here on a “1” (the start of a bar)', 'btn wide', () => {
          if (previewing !== id) {
            message = 'Play the song first, then tap on a “1”.';
            DM.Sheet.render();
            return;
          }
          const t = DM.Music.time();
          change(song, { offset: Math.round((((t % barLen) + barLen) % barLen) * 1000) / 1000 });
        }, 'hand')
      );
      // Find it again, or back to how it came.
      box.append(
        button('Find the beat again', 'btn wide', async (e) => {
          e.currentTarget.lastChild.textContent = 'Finding the beat…';
          try {
            const found = await DM.Songs.analyse(await DM.Songs.blobOf(song));
            message = `Found ${fmtBpm(found.bpm)}${found.confidence < 0.4 ? ' (not sure — check it by ear)' : ''}.`;
            await change(song, { bpm: found.bpm, offset: found.offset });
          } catch (err) {
            message = `Couldn’t find the beat: ${err.message || err}`;
            DM.Sheet.render();
          }
        }, 'waveform')
      );
      if (song.builtIn && song.edited) {
        box.append(
          button('Put the beat back to how it came', 'btn wide', async () => {
            await DM.Songs.resetBuiltIn(song.id);
            if (App.state.songId === song.id) await App.refreshSong();
            App.emit('songs');
            openSong(id);
          }, 'reset')
        );
      }
    }, { about: 'song-beat' }));
    if (message) panel.append(el('p', 'hint', message));
    message = '';

    if (!song.builtIn) {
      panel.append(
        button('Rename', 'btn wide', async () => {
          const name = await DM.Ask.name({ title: 'Name this song', value: song.name });
          if (name) await change(song, { name });
        }, 'pencil'),
        button('Delete this song', 'btn danger wide', async () => {
          if (!(await DM.Ask.sure(`Delete “${song.name}”?`, { text: 'Clips filmed to it keep their moves but lose the music.', yes: 'Delete' }))) return;
          stopPreview();
          await DM.Songs.remove(song.id);
          if (App.state.songId === song.id) await App.chooseSong(null);
          App.emit('songs');
          DM.Sheet.close();
        }, 'trash')
      );
    }
    if (playing) {
      lastBeat = null;
      tick();
    }
  }

  App.on((what) => what === 'project' && DM.Library.isOpen('songs') && DM.Editors.render());

  // Shown in the Library (editors/library-editor.js).
  DM.SongsPanel = { render, add: () => fileInput.click(), leave: () => stopPreview() };
})();
