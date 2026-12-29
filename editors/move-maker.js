// Making a move from a clip: the sheet *Make a move*, opened from a clip or from the one just filmed.
//   DM.MoveMaker.open(take info)
// The strip shows how much the body moves along the clip, under the beats of the move. The beats stay put: drag to slide
// the clip under them, pinch to stretch it, and what is between the first and the last beat is the move (so lining up,
// trimming and tempo are one thing). Under it the whole clip, small: tap or drag there to go somewhere else in it.
// The dancer does the move over and over to a song while it's being changed. The sums are in game/clip-move.js.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.UI) return;
  const { el, button, iconButton, section, chips, toggle } = DM.UI;
  const LENGTHS = [[2, '½ bar'], [4, '1 bar'], [8, '2 bars'], [16, '4 bars'], [32, '8 bars']];
  const DRAFT = 'move-draft';
  const SIDE = 0.1; // of the strip, each side of the move
  const clampBpm = (v) => Math.max(40, Math.min(240, v));

  let m = null; // what is being made, while the sheet is open

  // ---- The part of the clip ----------------------------------------------------------
  const seconds = () => (m.beats * 60) / m.bpm;
  // Slid so a beat of the clip (`m.grid`, the time of one) falls on a beat of the move.
  function settle() {
    const spb = 60 / m.bpm;
    if (m.lock && m.grid !== null) m.start = m.grid + Math.round((m.start - m.grid) / spb) * spb;
    const most = Math.max(0, m.take.duration - seconds());
    // Whole beats back inside the clip.
    if (m.lock && m.grid !== null) {
      while (m.start > most + 0.02 && m.start - spb >= -0.02) m.start -= spb;
      while (m.start < -0.02) m.start += spb;
    } else m.start = Math.max(0, Math.min(most, m.start));
  }
  function changed() {
    m.plan = DM.ClipMove.plan(m.take, m);
    draw();
  }
  // Another tempo, around the middle of what is showing.
  function setBpm(bpm) {
    const mid = m.start + seconds() / 2;
    m.bpm = clampBpm(bpm);
    m.start = mid - seconds() / 2;
    settle();
    changed();
    showTempo();
  }

  // ---- Trying it: the dancer does it round and round, to a song -------------------------
  // The draft is danced as an ordinary block. It begins a round before the music's part does, so it's already going.
  function draft() {
    App.state.clip = null;
    App.state.routine = { id: 'preview', blocks: [{ moveId: DRAFT, beat: m.songBeat - m.beats, beats: 1e9, mirror: false }] };
  }
  const songTime = (beat) => m.song.offset + (beat * 60) / m.song.bpm;
  async function play() {
    const mine = m;
    stopTapping();
    m.playing = true;
    showPlay();
    // In the tap itself, so the phone lets it sound.
    DM.Music.prime();
    if (m.song) DM.Music.setRange(songTime(m.songBeat), songTime(m.songBeat + m.beats));
    if (m.song && App.state.songId !== m.song.id) await App.chooseSong(m.song.id);
    if (m !== mine || !m.playing) return;
    App.setSpeed(1);
    App.setMirror(false);
    if (m.song) await DM.Music.load(m.song).catch(() => {});
    if (m !== mine || !m.playing) return;
    draft();
    App.state.beat = m.songBeat;
    App.setPose('dance');
    if (!m.song) return;
    DM.Music.setLoop(false);
    try {
      await DM.Music.play(songTime(m.songBeat));
    } catch (err) {
      /* danced without the music */
    }
    if (m !== mine || !m.playing) DM.Music.pause();
  }
  function pause() {
    if (!m) return;
    m.playing = false;
    DM.Music.pause();
    App.state.playing = false;
    showPlay();
  }
  function showPlay() {
    const icon = m.playing ? 'pause' : 'play';
    m.playBtn.replaceChildren(DM.Icons.el(icon, 20));
    m.playBtn.setAttribute('aria-label', m.playing ? 'Pause' : 'Play');
  }
  function tick() {
    if (!m) return;
    m.raf = requestAnimationFrame(tick);
    // Until the exact loop is ready the music is sent back by hand (game/music.js).
    if (m.playing && m.song && DM.Music.playing() && !DM.Music.looping() && App.state.beat >= m.songBeat + m.beats) DM.Music.seek(songTime(m.songBeat));
    const at = m.tapping ? App.state.time : m.start + ((((App.state.beat - m.songBeat) % m.beats) + m.beats) % m.beats) * (60 / m.bpm);
    if (Math.abs(at - m.head) > 0.004) {
      m.head = at;
      draw();
    }
  }

  // ---- Tap along: the clip as it was danced, no music ---------------------------------
  async function startTapping() {
    const mine = m;
    pause();
    m.tapping = true;
    m.taps = [];
    App.state.routine = null;
    await App.chooseDance(m.take.id);
    if (m !== mine || !m.tapping) return;
    App.setSpeed(1);
    App.state.time = Math.max(0, m.start - 1);
    App.setPose('dance');
  }
  function stopTapping() {
    if (!m || !m.tapping) return;
    m.tapping = false;
    App.state.clip = null;
    App.state.dance = 'test';
    App.state.playing = false;
    m.pad.textContent = 'Tap along';
  }
  function tap() {
    if (!m.tapping) {
      m.pad.textContent = 'Now tap on every beat';
      startTapping();
      return;
    }
    const t = App.state.time;
    const last = m.taps[m.taps.length - 1];
    if (m.taps.length && (t <= last || t - last > 2)) m.taps = []; // it went back to the start, or a rest: begin again
    m.taps.push(t);
    const n = m.taps.length;
    if (n < 4) {
      m.pad.textContent = `Keep tapping: ${n}`;
      return;
    }
    // The line through the taps: how far apart, and where one falls.
    const mx = (n - 1) / 2;
    const my = m.taps.reduce((a, b) => a + b) / n;
    let up = 0;
    let along = 0;
    m.taps.forEach((y, x) => {
      up += (x - mx) * (y - my);
      along += (x - mx) ** 2;
    });
    const spb = up / along;
    m.grid = my - mx * spb;
    m.lock = true;
    m.known = 'By your taps.';
    setBpm(Math.round((60 / spb) * 10) / 10);
    m.pad.textContent = `${m.bpm} beats a minute. Keep tapping`;
    m.showLock();
  }

  // ---- The strip ----------------------------------------------------------------------
  const RULER = 20;
  const WHOLE = 26; // the whole clip, along the bottom
  function shape() {
    const c = m.canvas;
    const w = c.clientWidth;
    const x0 = w * SIDE;
    const pps = (w - x0 * 2) / seconds(); // pixels a second of the clip
    return { w, h: c.clientHeight, x0, x1: w - x0, pps, bottom: c.clientHeight - WHOLE - 8 };
  }
  function draw() {
    if (!m || !m.canvas.clientWidth) return;
    const { w, h, x0, x1, pps, bottom } = shape();
    const c = m.canvas;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#60a5fa';
    const { data, perSecond } = m.activity;
    const long = m.take.duration;
    const wave = (from, step, left, right, top, height) => {
      const mid = top + height / 2;
      for (let x = Math.floor(left); x < right; x += 3) {
        const a = Math.floor((from + (x - left) * step) * perSecond);
        const b = Math.max(a + 1, Math.floor((from + (x + 3 - left) * step) * perSecond));
        if (b <= 0 || a >= data.length) continue;
        let v = 0;
        for (let i = Math.max(0, a); i < Math.min(data.length, b); i++) v = Math.max(v, data[i]);
        const y = Math.max(1, v * (height / 2 - 3));
        g.fillRect(x, mid - y, 2, y * 2);
      }
    };
    // The clip, and the move in it.
    g.fillStyle = 'rgba(255,255,255,0.07)';
    const c0 = Math.max(0, x0 - m.start * pps);
    const c1 = Math.min(w, x0 + (long - m.start) * pps);
    g.fillRect(c0, RULER, Math.max(0, c1 - c0), bottom - RULER);
    g.fillStyle = `color-mix(in srgb, ${accent} 26%, transparent)`;
    g.fillRect(x0, RULER, x1 - x0, bottom - RULER);
    g.fillStyle = accent;
    g.globalAlpha = 0.35;
    wave(m.start - x0 / pps, 1 / pps, 0, w, RULER, bottom - RULER);
    g.globalAlpha = 1;
    wave(m.start, 1 / pps, x0, x1, RULER, bottom - RULER);
    // Its beats.
    g.font = '600 11px -apple-system, system-ui, sans-serif';
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    const ppb = (x1 - x0) / m.beats;
    for (let b = 0; b <= m.beats; b++) {
      const x = Math.round(x0 + b * ppb) + 0.5;
      const bar = b % 4 === 0;
      if (!bar && ppb < 8) continue;
      g.strokeStyle = bar ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.22)';
      g.beginPath();
      g.moveTo(x, RULER);
      g.lineTo(x, bottom);
      g.stroke();
      if (b < m.beats && (bar || ppb > 16)) {
        g.fillStyle = bar ? '#ffffff' : '#a5a1bd';
        g.fillText(ppb > 16 ? String((b % 4) + 1) : String(b / 4 + 1), x, RULER / 2 + 1);
      }
    }
    // Where the dancer is.
    const px = x0 + (m.head - m.start) * pps;
    if ((m.playing || m.tapping) && px >= 0 && px <= w) {
      g.fillStyle = '#ffffff';
      g.fillRect(Math.round(px) - 1, RULER - 4, 2, bottom - RULER + 4);
    }
    // All of it.
    const top = h - WHOLE;
    g.fillStyle = 'rgba(255,255,255,0.07)';
    g.fillRect(0, top, w, WHOLE);
    g.fillStyle = '#a5a1bd';
    g.globalAlpha = 0.7;
    wave(0, long / w, 0, w, top, WHOLE);
    g.globalAlpha = 1;
    const bx = (m.start / long) * w;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 2;
    g.strokeRect(bx + 1, top + 1, Math.max(6, Math.min(w - bx, (seconds() / long) * w) - 2), WHOLE - 2);
    g.lineWidth = 1;
  }

  // One finger slides (or goes somewhere, on the small one); two stretch.
  function touch(canvas) {
    const fingers = new Map();
    let from = null;
    const at = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const jump = (x) => {
      m.start = (x / canvas.clientWidth) * m.take.duration - seconds() / 2;
      settle();
      changed();
    };
    const begin = () => {
      const [a, b] = [...fingers.values()];
      if (b) from = { apart: Math.max(20, Math.abs(a.x - b.x)), bpm: m.bpm };
      else if (a) from = { x: a.x, start: m.start, whole: a.y > canvas.clientHeight - WHOLE - 6 };
      else from = null;
    };
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (err) {
        /* fine */
      }
      fingers.set(e.pointerId, at(e));
      stopTapping();
      begin();
      if (from.whole) jump(from.x);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, at(e));
      const [a, b] = [...fingers.values()];
      if (b) {
        // Wider: the clip is stretched, so fewer of its seconds make a beat.
        m.known = '';
        m.lock = false;
        m.showLock();
        setBpm(Math.round(from.bpm * (Math.max(20, Math.abs(a.x - b.x)) / from.apart) * 10) / 10);
      } else if (from.whole) jump(a.x);
      else {
        m.start = from.start - (a.x - from.x) / shape().pps;
        settle();
        changed();
      }
    });
    for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, (e) => {
      fingers.delete(e.pointerId);
      begin();
    });
  }

  // ---- The sheet ----------------------------------------------------------------------
  function showTempo() {
    if (!m.tempoEl) return;
    DM.UI.setText(m.tempoEl, String(Math.round(m.bpm * 10) / 10));
    const times = m.song ? m.song.bpm / m.bpm : 1;
    const speed = Math.abs(times - 1) < 0.02 ? 'the speed it was filmed' : `${times.toFixed(times < 1.095 && times > 0.905 ? 2 : 1)} times the speed it was filmed`;
    DM.UI.setText(m.tempoHint, `${m.known} ${m.song ? `With “${m.song.name}” it goes at ${speed}.` : ''}`.trim());
  }

  async function open(info) {
    if (DM.CaptureEditor) DM.CaptureEditor.stopCamera();
    const [take, songs] = await Promise.all([DM.Takes.get(info.id), DM.Songs.list().catch(() => [])]);
    if (!take || !(take.duration > 0.5)) {
      DM.Ask.card({ title: 'This clip is too short', text: 'A move needs at least half a second.', yes: 'OK', no: 'Close' });
      return;
    }
    DM.Sheet.close();
    if (DM.MovePicker) DM.MovePicker.stop();
    const activity = DM.ClipMove.activity(take);
    const filmedTo = take.song && songs.find((s) => s.id === take.song.id);
    const project = App.alone() ? null : await DM.Project.song().catch(() => null);
    const song = filmedTo || project || songs[0] || null;
    m = {
      take, activity, song, songs, songBeat: 0,
      bpm: filmedTo ? filmedTo.bpm : DM.ClipMove.guess(activity),
      known: filmedTo ? `Filmed to “${filmedTo.name}”, so its tempo is known.` : 'This is a guess: check it by playing, or tap along.',
      grid: filmedTo ? filmedTo.offset - take.song.start : null, // the time in the clip of one of its beats
      lock: !!filmedTo,
      start: 0, beats: 8, repeats: true, front: take.source === 'bvh',
      playing: false, tapping: false, taps: [], head: 0, raf: 0, plan: null,
    };
    // The longest up to two bars that the clip has room for.
    const fits = LENGTHS.filter(([n]) => (n * 60) / m.bpm <= take.duration + 0.05).map(([n]) => n);
    m.beats = fits.includes(8) ? 8 : fits[fits.length - 1] || 2;
    if (filmedTo) {
      // The first whole bar in it (or the bars it was recorded for), and the same place in the song.
      const spb = 60 / filmedTo.bpm;
      const bar = take.clip ? take.clip.from : Math.max(0, Math.ceil(((take.song.start - filmedTo.offset) / spb - 0.1) / 4) * 4);
      m.start = m.grid + bar * spb;
      m.songBeat = bar;
    } else {
      const go = activity.data.findIndex((v) => v > 0.25); // where the dancing begins
      m.start = Math.max(0, go / activity.perSecond);
    }
    placeMusic();
    settle();

    const canvas = el('canvas', 'clip-strip');
    canvas.id = 'clip-strip';
    canvas.setAttribute('aria-label', 'The clip under the beats of the move: drag to slide it, pinch to stretch it');
    m.canvas = canvas;
    touch(canvas);
    m.playBtn = iconButton('play', 'Play', () => (m.playing ? pause() : play()), 'btn round primary');
    m.playBtn.id = 'maker-play';
    m.pad = el('button', 'tap-pad', 'Tap along');
    m.pad.type = 'button';
    m.pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      tap();
    });
    m.pad.addEventListener('click', (e) => e.detail === 0 && tap()); // from a keyboard
    m.showLock = () => {
      const box = m.lockEl && m.lockEl.querySelector('input');
      if (box) box.checked = m.lock;
      if (m.lockEl) m.lockEl.hidden = m.grid === null;
    };
    // The move being made, for the dancer (DM.Moves.get finds the kept ones only).
    DM.MoveMaker.draft = { id: DRAFT, name: 'New move', beats: 1e9, colour: '#38bdf8', hold: true, make: (b) => Object.assign(m.plan(m.repeats ? b : b % m.beats), { air: 0, absolute: true }) };
    DM.Moves.setDraft(DM.MoveMaker.draft);
    changed();

    DM.Sheet.open({
      id: 'make-move',
      title: 'Make a move',
      sub: take.name,
      icon: 'scissors',
      onClose: close,
      render,
    });
    draw();
    tick();
    play();
  }

  // Where in the song it is tried: where it was danced, or a few bars in, when the song has got going.
  function placeMusic() {
    if (!m.song) return;
    if (!(m.take.song && m.take.song.id === m.song.id)) m.songBeat = 32;
    const last = Math.floor((((m.song.duration || 60) - m.song.offset) * m.song.bpm) / 60) - m.beats;
    m.songBeat = Math.max(0, Math.min(m.songBeat, Math.floor(last / 4) * 4));
  }

  function render(b) {
    const line = el('div', 'maker-line');
    line.append(m.playBtn, button('Save as a move', 'btn primary', save, 'check'));
    b.append(m.canvas, line, el('p', 'hint', 'Drag to slide the clip under the beats. Pinch to stretch it.'));
    b.append(chips('Length', LENGTHS.filter(([n]) => n === m.beats || (n * 60) / m.bpm <= m.take.duration + 0.05), m.beats, (v) => {
      m.beats = Number(v);
      placeMusic();
      settle();
      changed();
      if (m.playing) play(); // the music goes round the new length
    }));
    m.lockEl = toggle('Slide by whole beats', m.lock, (on) => {
      m.lock = on;
      settle();
      changed();
    });
    b.append(m.lockEl);
    m.showLock();

    b.append(section('Its tempo'));
    const big = el('div', 'big-number');
    m.tempoEl = el('span');
    big.append(m.tempoEl, el('small', null, 'beats a minute'));
    m.tempoHint = el('p', 'hint');
    const nudge = el('div', 'chips');
    const to = (fn) => () => {
      m.known = '';
      setBpm(Math.round(fn(m.bpm) * 10) / 10);
    };
    for (const d of [-1, -0.1, 0.1, 1]) nudge.append(button(`${d > 0 ? '+' : '−'}${Math.abs(d)}`, 'chip', to((v) => v + d)));
    nudge.append(button('½×', 'chip', to((v) => v / 2)), button('2×', 'chip', to((v) => v * 2)));
    const taps = el('div', 'tap-row');
    taps.append(m.pad);
    b.append(big, m.tempoHint, nudge, taps);
    showTempo();

    b.append(section('More'),
      toggle('Repeats', m.repeats, (on) => {
        m.repeats = on;
        changed();
      }),
      el('p', 'hint', 'Turn this off for an ending: it’s danced once and holds its last pose.'),
      toggle('Start facing the front', m.front, (on) => {
        m.front = on;
        changed();
      }));
    if (m.songs.length > 1) b.append(chips('Try it with', m.songs.map((s) => [s.id, s.name]), m.song && m.song.id, (id) => {
      m.song = m.songs.find((s) => s.id === id);
      placeMusic();
      showTempo();
      play();
    }));
    requestAnimationFrame(draw);
  }

  function close() {
    if (!m) return;
    cancelAnimationFrame(m.raf);
    pause();
    DM.Music.setRange();
    m = null;
    DM.Moves.setDraft(null);
    App.state.routine = null;
    App.state.clip = null;
    App.state.dance = 'test';
    App.setPose('stand');
  }

  async function save() {
    const { take } = m;
    const how = { start: m.start, bpm: m.bpm, beats: m.beats, repeats: m.repeats, front: m.front };
    const name = await DM.Ask.name({ title: 'Name your move', value: take.name });
    if (!name) return;
    let id;
    try {
      id = await DM.MyMoves.add(DM.ClipMove.bake(take, how, name));
    } catch (err) {
      console.warn(err);
      DM.Ask.card({ title: 'It couldn’t be saved', text: 'There may not be enough room on this phone.', yes: 'OK', no: 'Close' });
      return;
    }
    const items = [
      ['scissors', 'Make another from this clip', () => {}],
      ['folder', 'See it in the Library', () => {
        DM.Sheet.close();
        if (App.state.mode === 'capture') App.setMode('library');
        DM.Library.open('moves');
      }],
    ];
    if (!App.alone()) items.unshift(['plus', 'Add it to my routine', () => {
      DM.Sheet.close();
      DM.Editors.open('routines');
      DM.RoutineEditor.addMove(id);
    }]);
    DM.Ask.menu({ title: `“${name}” is saved`, sub: 'It’s in the Library, under Moves. The clip stays as it was.', items });
  }

  DM.MoveMaker = { open, state: () => m, draft: null };
})();
