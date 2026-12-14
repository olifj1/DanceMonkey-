// Songs: the music to dance to. Add songs from Files; the beat is found for
// you. Each song's sheet lets it be checked by ear and eye (a click on every
// beat, the avatar dancing in time, four dots counting the bar) and corrected:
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
    await App.chooseDance('test');
    await App.chooseSong(id);
    App.setPose('dance');
    App.state.playing = true;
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
    if (App.state.mode === 'make') App.setPose('stand');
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

  function bar(barEl) {
    const add = button('Add', 'btn primary', () => fileInput.click(), 'plus');
    add.setAttribute('aria-label', 'Add a song from Files');
    barEl.append(DM.Deck.titleBlock('Songs', 'Music to dance and record to'), add);
  }

  async function render(body) {
    const my = ++renders;
    const songs = await DM.Songs.list();
    if (my !== renders || !DM.Editors.isOpen('songs')) return;
    // The project's song first; the others can be swapped in.
    const project = DM.Project.active();
    const mine = project && project.songId;
    const top = el('div', 'list');
    const others = el('div', 'list');
    body.append(section(project ? `${project.name}: its song` : 'Songs'), top);
    if (project && !songs.some((x) => x.id === mine)) top.append(el('p', 'hint', 'This project has no song yet: choose one below.'));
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
        meta: `${fmtBpm(s.bpm)} · ${time(s.duration || 0)}${s.builtIn ? ' · built in' : ''}${s.id === mine ? ' · this project' : ''}`,
        on: s.id === mine,
        onClick: () => openSong(s.id),
        trail,
      });
      r.dataset.song = s.id;
      list.append(r);
    }
    if (message) body.append(el('p', 'hint info', message));
    message = '';
    body.append(el('p', 'hint', 'Tap a song to check and fix its beat. Only add music you’re allowed to use: music from Pixabay is free to use in apps.'));
  }

  // ---- A song's sheet: check the beat by ear and eye, and fix it -------------------
  let openId = null;
  async function openSong(id) {
    const song = await DM.Songs.get(id);
    if (!song || !DM.Editors.isOpen('songs')) return;
    openId = id;
    DM.Sheet.open({
      id: 'song',
      title: song.name,
      sub: song.credit || song.artist || (song.builtIn ? 'Built in' : 'Added from Files'),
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

  function songSheet(panel, song) {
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

    // Tempo.
    panel.append(section('Tempo'));
    const big = el('div', 'big-number');
    big.append(document.createTextNode(String(Math.round(song.bpm * 100) / 100)), el('small', null, 'BPM'));
    panel.append(big);
    const nudge = el('div', 'chips');
    nudge.style.marginTop = '10px';
    for (const d of [-1, -0.1, 0.1, 1]) {
      nudge.append(button(`${d > 0 ? '+' : '−'}${Math.abs(d)}`, 'chip', () => change(song, { bpm: Math.max(40, Math.round((song.bpm + d) * 100) / 100) })));
    }
    nudge.append(button('½×', 'chip', () => change(song, { bpm: song.bpm / 2 })), button('2×', 'chip', () => change(song, { bpm: song.bpm * 2 })));
    panel.append(nudge);
    const tapRow = el('div', 'tap-row');
    tapRow.style.marginTop = '10px';
    const tapBtn = el('button', 'tap-pad', 'Tap along');
    tapBtn.type = 'button';
    const useTap = button(tapped ? `Use ${fmtBpm(tapped)}` : 'Use it', 'btn', () => tapped && change(song, { bpm: tapped }));
    useTap.hidden = !tapped;
    tapBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const bpm = tapper.tap(performance.now() / 1000);
      if (bpm) {
        tapped = bpm;
        tapBtn.textContent = `${fmtBpm(bpm)} — keep tapping`;
        useTap.textContent = `Use ${fmtBpm(bpm)}`;
        useTap.hidden = false;
      }
    });
    tapRow.append(tapBtn, useTap);
    panel.append(tapRow);

    // First beat.
    panel.append(section('First beat'));
    const first = el('div', 'big-number');
    first.append(document.createTextNode(song.offset.toFixed(2)), el('small', null, 'seconds in'));
    panel.append(first);
    const firstChips = el('div', 'chips');
    firstChips.style.marginTop = '10px';
    for (const d of [-0.05, -0.01, 0.01, 0.05]) {
      firstChips.append(button(`${d > 0 ? '+' : '−'}${Math.abs(d)} s`, 'chip', () => change(song, { offset: Math.max(0, Math.round((song.offset + d) * 1000) / 1000) })));
    }
    panel.append(firstChips);
    const barLen = (4 * 60) / song.bpm;
    panel.append(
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
    if (message) panel.append(el('p', 'hint', message));
    message = '';

    // Find again, reset, rename, delete.
    panel.append(section('More'));
    panel.append(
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
      panel.append(
        button('Put the beat back to how it came', 'btn wide', async () => {
          await DM.Songs.resetBuiltIn(song.id);
          if (App.state.songId === song.id) await App.refreshSong();
          App.emit('songs');
          openSong(id);
        }, 'reset')
      );
    }
    if (!song.builtIn) {
      panel.append(
        button('Rename', 'btn wide', async () => {
          const name = prompt('Name this song', song.name);
          if (name && name.trim()) await change(song, { name: name.trim() });
        }, 'pencil'),
        button('Delete this song', 'btn danger wide', async () => {
          if (!confirm(`Delete “${song.name}”? Takes recorded to it keep their dance but lose the music.`)) return;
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

  App.on((what) => what === 'project' && DM.Editors.isOpen('songs') && DM.Editors.render());

  DM.Editors.register({
    id: 'songs',
    order: 40,
    label: 'Songs',
    icon: 'notes',
    accent: '#34d399',
    bar,
    render,
    leave: () => stopPreview(),
  });
})();
