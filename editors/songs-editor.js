// Songs: the music to dance to. Add songs from Files; the beat is found for
// you, and can be checked by ear (a click on every beat, the avatar dancing in
// time, four dots counting the bar) and corrected: nudge the tempo, tap along,
// move the first beat, or tap on a "1".
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Songs) return;
  const { el, button, toggle } = DM.UI;

  let selected = null; // song id open on its own page
  let previewing = null; // song id playing
  let clickOn = false;
  let raf = 0;
  let lastBeat = null;
  let clickCtx = null;
  let message = '';
  let renders = 0; // pages are drawn after a database read: only the newest may draw

  const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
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
  }

  const tapper = new DM.Beat.TapTempo();
  let tapped = null;

  // ---- Pages ----------------------------------------------------------------------
  async function listPage(panel, my) {
    const songs = await DM.Songs.list();
    if (my !== renders || !DM.Editors.isOpen('songs') || selected) return;
    panel.append(el('p', 'hint', 'Music to dance and record to. Tap a song to check and fix its beat.'));
    for (const s of songs) {
      const row = el('div', 'part-row');
      const pick = button('', 'part-pick', () => {
        selected = s.id;
        DM.Editors.render();
      });
      pick.append(el('span', 'part-name', s.name), el('span', 'take-length', `${fmtBpm(s.bpm)} · ${time(s.duration || 0)}`));
      const play = button(previewing === s.id ? '■' : '▶', 'eye', () => (previewing === s.id ? (stopPreview(), DM.Editors.render()) : startPreview(s.id)));
      play.setAttribute('aria-label', previewing === s.id ? `Stop ${s.name}` : `Play ${s.name}`);
      row.append(pick, play);
      panel.append(row);
    }
    const input = el('input');
    input.type = 'file';
    input.accept = 'audio/*';
    input.hidden = true;
    const info = el('p', 'hint', message);
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      info.textContent = `Adding “${file.name}” and finding its beat…`;
      try {
        const song = await DM.Songs.importFile(file);
        message = `Added “${song.name}”: ${fmtBpm(song.bpm)}${song.confidence < 0.4 ? ' (not sure — check it by ear)' : ''}.`;
        App.emit('songs');
        selected = song.id;
      } catch (err) {
        console.warn(err);
        message = `That file couldn’t be used: ${err.message || err}`;
      }
      DM.Editors.render();
    });
    panel.append(button('Add a song from Files…', 'wide', () => input.click()), input, info);
    panel.append(el('p', 'hint', 'Only add music you’re allowed to use. Music from Pixabay is free to use in apps.'));
  }

  async function songPage(panel, id, my) {
    const song = await DM.Songs.get(id);
    if (my !== renders || !DM.Editors.isOpen('songs') || selected !== id) return;
    if (!song) {
      selected = null;
      DM.Editors.render();
      return;
    }
    panel.append(
      button('‹ All songs', 'back', () => {
        selected = null;
        tapped = null;
        DM.Editors.render();
      }),
      el('h3', 'part-title', song.name)
    );
    if (song.artist || song.credit) panel.append(el('p', 'hint', song.credit || song.artist));

    // Listen: play / stop, the beat dots, the click.
    const listen = el('div', 'song-listen');
    const playing = previewing === id;
    listen.append(button(playing ? '■ Stop' : '▶ Play', 'primary wide song-play', () => (playing ? (stopPreview(), DM.Editors.render()) : startPreview(id))));
    const dots = el('div', 'beat-dots');
    for (let i = 0; i < 4; i++) dots.append(el('span', 'beat-dot' + (i === 0 ? ' one' : '')));
    listen.append(dots, el('div', 'beat-label', playing ? '' : 'Play to see and hear the beat'));
    listen.append(toggle('Click on every beat', clickOn, (on) => (clickOn = on)));
    panel.append(listen);

    // Tempo.
    panel.append(el('h4', 'group', `Tempo: ${fmtBpm(song.bpm)}`));
    const nudge = el('div', 'chips');
    for (const d of [-1, -0.1, 0.1, 1]) {
      nudge.append(button(`${d > 0 ? '+' : '−'}${Math.abs(d)}`, 'chip', () => change(song, { bpm: Math.max(40, Math.round((song.bpm + d) * 100) / 100) })));
    }
    nudge.append(button('½×', 'chip', () => change(song, { bpm: song.bpm / 2 })), button('2×', 'chip', () => change(song, { bpm: song.bpm * 2 })));
    panel.append(nudge);
    const tapRow = el('div', 'tap-row');
    const tapBtn = el('button', 'tap-pad', 'Tap along');
    tapBtn.type = 'button';
    const tapInfo = el('span', 'hint', tapped ? `You tapped ${fmtBpm(tapped)}` : 'Tap 4+ times on the beat');
    const useTap = button('Use it', 'chip', () => tapped && change(song, { bpm: tapped }));
    useTap.hidden = !tapped;
    tapBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const bpm = tapper.tap(performance.now() / 1000);
      if (bpm) {
        tapped = bpm;
        tapInfo.textContent = `You tapped ${fmtBpm(bpm)}`;
        useTap.hidden = false;
      }
    });
    tapRow.append(tapBtn, tapInfo, useTap);
    panel.append(tapRow);

    // First beat.
    panel.append(el('h4', 'group', `First beat: ${song.offset.toFixed(2)} s`));
    const first = el('div', 'chips');
    for (const d of [-0.05, -0.01, 0.01, 0.05]) {
      first.append(button(`${d > 0 ? '+' : '−'}${Math.abs(d)} s`, 'chip', () => change(song, { offset: Math.max(0, Math.round((song.offset + d) * 1000) / 1000) })));
    }
    panel.append(first);
    const barLen = (4 * 60) / song.bpm;
    panel.append(
      button('Tap here on a “1” (the start of a bar)', 'wide', () => {
        if (previewing !== id) {
          message = 'Play the song first, then tap on a “1”.';
          DM.Editors.render();
          return;
        }
        const t = DM.Music.time();
        change(song, { offset: Math.round((((t % barLen) + barLen) % barLen) * 1000) / 1000 });
      })
    );
    if (message) panel.append(el('p', 'hint', message));
    message = '';

    // Find again, reset, rename, delete.
    panel.append(
      button('Find the beat again', 'wide', async (e) => {
        e.currentTarget.textContent = 'Finding the beat…';
        try {
          const found = await DM.Songs.analyse(await DM.Songs.blobOf(song));
          message = `Found ${fmtBpm(found.bpm)}${found.confidence < 0.4 ? ' (not sure — check it by ear)' : ''}.`;
          await change(song, { bpm: found.bpm, offset: found.offset });
        } catch (err) {
          message = `Couldn’t find the beat: ${err.message || err}`;
          DM.Editors.render();
        }
      })
    );
    if (song.builtIn && song.edited) {
      panel.append(
        button('Put the beat back to how it came', 'wide', async () => {
          await DM.Songs.resetBuiltIn(song.id);
          if (App.state.songId === song.id) await App.refreshSong();
          App.emit('songs');
          DM.Editors.render();
        })
      );
    }
    if (!song.builtIn) {
      panel.append(
        button('Rename', 'wide', async () => {
          const name = prompt('Name this song', song.name);
          if (name && name.trim()) await change(song, { name: name.trim() });
        }),
        button('Delete this song', 'danger wide', async () => {
          if (!confirm(`Delete “${song.name}”? Takes recorded to it keep their dance but lose the music.`)) return;
          stopPreview();
          await DM.Songs.remove(song.id);
          if (App.state.songId === song.id) await App.chooseSong(null);
          selected = null;
          App.emit('songs');
          DM.Editors.render();
        })
      );
    }
    if (playing) {
      lastBeat = null;
      tick();
    }
  }

  DM.Editors.register({
    id: 'songs',
    label: 'Songs',
    render(panel) {
      const my = ++renders;
      if (selected) songPage(panel, selected, my);
      else listPage(panel, my);
    },
    leave: () => stopPreview(),
  });

  App.on((what) => {
    if (what === 'mode') stopPreview();
  });
})();
