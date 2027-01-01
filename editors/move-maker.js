// Making a move from a clip: the sheet *Make a move*, opened from a clip or from the one just filmed.
//   DM.MoveMaker.open(take info, move id?)     with a move made from that clip: opened as it was left, to change it
//   DM.MoveMaker.open(null, move id)           the same when that clip is gone: the move itself is what there is to work with
// The strip shows how much the body moves along the clip, under the beats of the move. The beats stay put: drag to slide
// the clip under them, pinch to stretch it, and what is between the first and the last beat is the move (so lining up,
// trimming and tempo are one thing). Under it the whole clip, small: tap or drag there to go somewhere else in it.
// The dancer does the move over and over to a song while it's being changed. The sums are in game/clip-move.js.
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.UI) return;
  const { el, button, iconButton, chips, toggle, about, fold, flip } = DM.UI;
  const LENGTHS = [[2, '½ bar'], [4, '1 bar'], [8, '2 bars'], [16, '4 bars'], [32, '8 bars']];
  const DRAFT = 'move-draft';
  const SIDE = 0.1; // of the strip, each side of the move
  const SPEEDS = [[0.5, '½×'], [0.75, '¾×'], [1, '1×'], [1.5, '1½×'], [2, '2×']];
  const WATCH = [[1, '1×'], [0.75, '¾×'], [0.5, '½×'], [0.25, '¼×']]; // how fast it's looked at: not part of the move
  const songBpm = () => (m.song ? m.song.bpm : 120);
  // The dancer's speed against the clip's own: the bigger the faster (the clip's tempo, `bpm`, goes the other way).
  const speed = () => songBpm() / m.bpm;
  const clampBpm = (v) => Math.max(songBpm() / 4, Math.min(songBpm() * 4, v));

  let m = null; // what is being made, while the sheet is open

  // ---- The part of the clip ----------------------------------------------------------
  const seconds = () => (m.beats * 60) / m.bpm;
  // Slid so a beat of the clip (`m.grid`, the time of one) falls on a beat of the move.
  function settle() {
    const spb = 60 / m.bpm;
    if (m.lock && m.grid !== null) m.start = m.grid + Math.round((m.start - m.grid) / spb) * spb;
    if (m.take.round) {
      m.start = DM.ClipMove.wrap(m.start + 1e-6, m.take.duration) - 1e-6;
      return;
    }
    const most = Math.max(0, m.take.duration - seconds());
    // Whole beats back inside the clip.
    if (m.lock && m.grid !== null) {
      while (m.start > most + 0.02 && m.start - spb >= -0.02) m.start -= spb;
      while (m.start < -0.02) m.start += spb;
    } else m.start = Math.max(0, Math.min(most, m.start));
  }
  // A pose of the move where it really goes: a repeating one comes back to its start in its last beat, but what it travels
  // is kept with it (DM.ClipMove.plan), and in a routine the next time round goes on from there.
  const travelled = (b) => DM.Hands.fix(m.shaped.real(b), m.hands);
  // Its path: as filmed, or changed on the floor (game/path-shape.js). `under` is what that needs of the dancing.
  const pathOf = () => (m.path && (DM.PathShape.changed(m.path) || m.path.along) ? JSON.parse(JSON.stringify(m.path)) : null);
  function reshape(under = null) {
    const { travel } = m.plan;
    const as = (shape, base) => DM.PathShape.loop({ pose: m.plan, beats: m.beats, hold: !m.repeats, step: travel && travel.step, turn: travel ? travel.turn : 0, blend: m.blend }, shape, base);
    m.shaped = as(m.path, under);
    // Looped on one spot: kept so, whatever changes under it. (Not while it is so already: its ends keep their handles.)
    if (joined() && apart() > 0.001) {
      DM.PathShape.join(m.path.points, m.shaped.base);
      m.shaped = as(m.path, m.shaped.base);
    }
    const changedIt = !!pathOf();
    DM.TravelLines.move({ colour: '#38bdf8', beats: m.beats, at: m.shaped.line, even: true, was: changedIt ? m.shaped.base.path : null });
    if (m.pathBtns) m.pathBtns();
  }
  const joined = () => m.repeats && !!m.path.join;
  const apart = () => Math.hypot(...[0, 1].map((k) => m.shaped.path(m.beats)[k] - m.shaped.path(0)[k]));
  function setJoin(on) {
    if (on) {
      m.path.join = true;
      return;
    }
    if (!m.path.join) return;
    delete m.path.join;
    const l = m.path.points;
    l[l.length - 1] = { b: m.beats, d: [0, 0] };
    delete l[0].s;
    DM.PathShape.follow(l);
  }
  // Everything a clean loop needs, or none of it: danced once, as it was filmed.
  function setLoop(on) {
    m.repeats = on;
    setJoin(on);
    if (on) Object.assign(m, { blend: 2, way: null });
    DM.PathTool.choose(-1);
    changed();
    DM.Sheet.render();
  }
  // The dancer at a point of the path, still.
  function lookAt(b) {
    stopTapping();
    if (m.playing) pause();
    showStart();
    App.state.beat = m.songBeat + Math.min(m.beats - 0.001, m.shaped.beatAt(b));
  }
  function changed() {
    const filmed = DM.ClipMove.plan(m.take, m);
    m.plan = DM.Feet.move(filmed, { beats: m.beats, seconds: seconds(), feet: m.feet, hold: !m.repeats, step: filmed.travel && filmed.travel.step, blend: m.blend });
    // Another length: its points stay where they are along it.
    if (m.pathBeats !== m.beats) for (const list of [m.path.points, m.path.turns, m.path.speeds]) for (const p of list || []) p.b *= m.beats / m.pathBeats;
    m.pathBeats = m.beats;
    reshape();
    DM.UI.setText(m.startEl, `${m.start.toFixed(2)} s`);
    if (m.showWay) m.showWay();
    draw();
  }
  // Another tempo, around the middle of what is showing.
  // The clip has to be long enough: fewer beats then, or (while pinching) no further.
  function setBpm(bpm, pinching) {
    const mid = m.start + seconds() / 2;
    m.bpm = clampBpm(bpm);
    const beats = m.beats;
    if (pinching) m.bpm = Math.max(m.bpm, (m.beats * 60) / m.take.duration);
    else while (m.beats > 2 && seconds() > m.take.duration + 0.05) m.beats /= 2;
    m.start = mid - seconds() / 2;
    settle();
    changed();
    showTempo();
    if (!pinching) showLength();
    if (m.beats !== beats) {
      placeMusic();
      if (m.playing) play();
    }
  }
  function setSpeed(v) {
    m.known = '';
    setBpm(songBpm() / v);
  }

  // ---- Trying it: the dancer does it round and round, to a song -------------------------
  // The draft is danced as an ordinary block. It begins a round before the music's part does, so it's already going.
  function draft() {
    App.state.clip = null;
    App.state.routine = { id: 'preview', blocks: [{ moveId: DRAFT, beat: m.songBeat - m.beats, beats: 1e9, mirror: false }] };
  }
  const songTime = (beat) => m.song.offset + (beat * 60) / m.song.bpm;
  // From a beat of the move: its start, if none is given.
  async function play(from = 0) {
    const mine = m;
    stopTapping();
    m.playing = true;
    showPlay();
    // In the tap itself, so the phone lets it sound.
    DM.Music.prime();
    if (m.song) DM.Music.setRange(songTime(m.songBeat), songTime(m.songBeat + m.beats));
    if (m.song && App.state.songId !== m.song.id) await App.chooseSong(m.song.id);
    if (m !== mine || !m.playing) return;
    App.setMirror(false);
    if (m.song) await DM.Music.load(m.song).catch(() => {});
    if (m !== mine || !m.playing) return;
    App.setSpeed(m.watch);
    draft();
    App.state.beat = m.songBeat + from;
    App.setPose('dance');
    if (!m.song) return;
    DM.Music.setLoop(false);
    try {
      await DM.Music.play(songTime(m.songBeat + from));
    } catch (err) {
      /* danced without the music */
    }
    if (m !== mine || !m.playing) DM.Music.pause();
  }
  // Stopped where it is.
  function pause() {
    if (!m) return;
    const b = headBeat();
    m.playing = false;
    DM.Music.pause();
    App.state.playing = false;
    showPlay();
    showAt(b);
  }
  // Where in the move the dancer is.
  const headBeat = () => (((App.state.beat - m.songBeat) % m.beats) + m.beats) % m.beats;
  const playOn = () => play(headBeat() > m.beats - 0.05 ? 0 : headBeat());
  function toStart() {
    stopTapping();
    if (m.playing) play();
    else showStart();
  }
  function toEnd() {
    stopTapping();
    if (m.playing) pause();
    showAt(m.beats - 0.001);
  }
  function watchNext() {
    m.watch = WATCH[(WATCH.findIndex(([v]) => v === m.watch) + 1) % WATCH.length][0];
    showWatch();
    App.setSpeed(m.watch);
  }
  function showWatch() {
    const says = WATCH.find(([v]) => v === m.watch)[1];
    m.watchBtn.textContent = says;
    m.watchBtn.setAttribute('aria-label', `Playing at ${says}. Tap to change`);
  }
  // The playhead under a finger: the dancer goes with it, and plays on from there after if it was playing.
  let goOn = false;
  function scrub(b, phase) {
    if (phase === 'start') {
      stopTapping();
      goOn = m.playing;
      if (goOn) pause();
    }
    showAt(Math.min(b, m.beats - 0.001));
    if (phase === 'end' && goOn) {
      goOn = false;
      playOn();
    }
  }
  // Still, at a beat of the move. At its start: the frame it starts on, also while the clip is slid along.
  function showAt(b) {
    draft();
    App.setPose('dance');
    App.state.playing = false;
    App.state.beat = m.songBeat + b;
  }
  const showStart = () => showAt(0);
  // The start, a frame of the clip at a time.
  function step(by) {
    stopTapping();
    pause();
    showStart();
    m.lock = false;
    m.showLock();
    m.start = (Math.round(m.start * 30) + by) / 30;
    settle();
    changed();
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
    const at = m.tapping ? App.state.time : m.start + headBeat() * (60 / m.bpm);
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
  function tap(t) {
    if (!m.tapping) {
      m.pad.textContent = 'Now tap on every beat';
      startTapping();
      return;
    }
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
  const { RULER } = DM.CurveTrack;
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
    const round = m.take.round; // past its end it goes on from its start
    const wave = (from, step, left, right, top, height) => {
      const mid = top + height / 2;
      for (let x = Math.floor(left); x < right; x += 3) {
        const a = Math.floor((from + (x - left) * step) * perSecond);
        const b = Math.max(a + 1, Math.floor((from + (x + 3 - left) * step) * perSecond));
        if (!round && (b <= 0 || a >= data.length)) continue;
        let v = 0;
        if (round) for (let i = a; i < b; i++) v = Math.max(v, data[DM.ClipMove.wrap(i, data.length)]);
        else for (let i = Math.max(0, a); i < Math.min(data.length, b); i++) v = Math.max(v, data[i]);
        const y = Math.max(1, v * (height / 2 - 3));
        g.fillRect(x, mid - y, 2, y * 2);
      }
    };
    // The clip, and the move in it.
    g.fillStyle = 'rgba(255,255,255,0.07)';
    const c0 = round ? 0 : Math.max(0, x0 - m.start * pps);
    const c1 = round ? w : Math.min(w, x0 + (long - m.start) * pps);
    g.fillRect(c0, RULER, Math.max(0, c1 - c0), bottom - RULER);
    g.fillStyle = `color-mix(in srgb, ${accent} 26%, transparent)`;
    g.fillRect(x0, RULER, x1 - x0, bottom - RULER);
    g.fillStyle = accent;
    g.globalAlpha = 0.35;
    wave(m.start - x0 / pps, 1 / pps, 0, w, RULER, bottom - RULER);
    g.globalAlpha = 1;
    wave(m.start, 1 / pps, x0, x1, RULER, bottom - RULER);
    // Where its end begins to turn into its start, and how far it has got.
    if (m.repeats && !round) {
      const lead = DM.ClipMove.leadOf(m.beats, m.blend);
      const bx0 = x1 - (lead / m.beats) * (x1 - x0);
      const high = bottom - RULER - 4;
      const fade = g.createLinearGradient(bx0, 0, x1, 0);
      fade.addColorStop(0, 'rgba(255,255,255,0.04)');
      fade.addColorStop(1, 'rgba(255,255,255,0.42)');
      g.fillStyle = fade;
      g.fillRect(bx0, RULER, x1 - bx0, bottom - RULER);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2;
      g.beginPath();
      for (let i = 0; i <= 24; i++) g.lineTo(bx0 + (i / 24) * (x1 - bx0), bottom - 2 - DM.ClipMove.back(m.beats, m.beats - lead * (1 - Math.min(i / 24, 0.9999)), m.blend) * high);
      g.stroke();
      g.lineWidth = 1;
    }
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
        g.fillText(ppb > 16 ? String((b % 4) + 1) : String(b / 4 + 1), x, 9);
      }
    }
    // Where the dancer is.
    const px = x0 + (m.head - m.start) * pps;
    if (px >= 0 && px <= w) DM.CurveTrack.playhead(g, px, bottom);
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

  // One finger moves the playhead (by its handle, the numbers, or its line), slides the clip, or goes somewhere on the small
  // one; two stretch.
  const GRAB = 14; // pixels either side of the playhead's line
  function touch(canvas, awake) {
    const fingers = new Map();
    let from = null;
    let head = null; // the finger on the playhead: { id, off: how far from the line it took hold }
    const beatAt = (x) => {
      const { x0, x1 } = shape();
      return Math.max(0, Math.min(1, (x - x0) / (x1 - x0))) * m.beats;
    };
    const at = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const jump = (x) => {
      if (!m.playing) showStart();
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
      if (head) return;
      const p = at(e);
      if (!fingers.size) {
        const { x0, pps, bottom } = shape();
        const off = p.x - (x0 + (m.head - m.start) * pps);
        if (p.y < RULER || (p.y < bottom && Math.abs(off) < GRAB)) {
          head = { id: e.pointerId, off: Math.abs(off) < GRAB ? off : 0, x: p.x, tap: p.y < RULER, on: false };
          head.b = beatAt(p.x - head.off);
          return;
        }
      }
      if (!awake()) return; // tapped first, or scrolling over it would slide the clip
      fingers.set(e.pointerId, p);
      stopTapping();
      begin();
      if (from.whole) jump(from.x);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (head && head.id === e.pointerId) {
        const { x } = at(e);
        if (!head.on && Math.abs(x - head.x) < 6) return;
        if (!head.on) scrub(head.b, 'start');
        head.on = true;
        scrub((head.b = beatAt(x - head.off)), 'move');
        return;
      }
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, at(e));
      const [a, b] = [...fingers.values()];
      if (b) {
        // Wider: the clip is stretched, so fewer of its seconds make a beat.
        m.known = '';
        m.lock = false;
        m.showLock();
        setBpm(Math.round(from.bpm * (Math.max(20, Math.abs(a.x - b.x)) / from.apart) * 10) / 10, true);
      } else if (from.whole) jump(a.x);
      else {
        if (!from.slid && Math.abs(a.x - from.x) < 3) return;
        from.slid = true;
        if (!m.playing) showStart();
        m.start = from.start - (a.x - from.x) / shape().pps;
        settle();
        changed();
      }
    });
    for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, (e) => {
      if (head && head.id === e.pointerId) {
        const { b, on, tap } = head;
        head = null;
        if (!on && (!tap || e.type === 'pointercancel')) return;
        if (!on) scrub(b, 'start');
        scrub(b, 'end');
        return;
      }
      if (fingers.size === 2) showLength();
      fingers.delete(e.pointerId);
      begin();
    });
  }

  // ---- The sheet ----------------------------------------------------------------------
  function showTempo() {
    showSettings();
    if (!m.tempoEl) return;
    const v = speed();
    DM.UI.setText(m.tempoEl, `${Number(v.toFixed(2))}×`);
    m.tempoSays = () => `${m.known} The dancing in the clip is at ${Math.round(m.bpm * 10) / 10} beats a minute${m.song ? `, “${m.song.name}” at ${Math.round(m.song.bpm * 10) / 10}` : ''}.`.trim();
    if (m.speeds) m.speeds.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', Math.abs(Number(c.dataset.v) - v) < 0.005));
  }
  // The lengths the clip has room for at this speed.
  function showLength() {
    showSettings();
    if (!m.lengthEl) return;
    const next = about(chips('Length', LENGTHS.filter(([n]) => n === m.beats || (n * 60) / m.bpm <= m.take.duration + 0.05), m.beats, (v) => {
      m.beats = Number(v);
      placeMusic();
      settle();
      changed();
      showSettings();
      if (m.playing) play(); // the music goes round the new length
      else showStart();
    }), 'length');
    next.id = 'maker-length';
    m.lengthEl.replaceWith(next);
    if (m.showBlend) m.showBlend();
    m.lengthEl = next;
  }

  async function open(info, moveId) {
    if (DM.CaptureEditor) DM.CaptureEditor.stopCamera();
    const record = info ? null : DM.MyMoves.record(moveId);
    if (!info && !record) return;
    const songs = await DM.Songs.list().catch(() => []);
    const project = App.alone() ? null : await DM.Project.song().catch(() => null);
    const usual = project || songs[0] || null;
    const whole = record ? DM.ClipMove.asTake(record, usual ? usual.bpm : 120) : await DM.Takes.get(info.id);
    const take = whole && { ...whole, hands: null, feet: null }; // its hands and feet as filmed: the move has its own way with them
    if (!take || !(take.duration > 0.5)) {
      DM.Ask.card({ title: 'This clip is too short', text: 'A move needs at least half a second.', yes: 'OK', no: 'Close' });
      return;
    }
    DM.Sheet.close();
    if (DM.MovePicker) DM.MovePicker.stop();
    const activity = DM.ClipMove.activity(take);
    const filmedTo = take.song && songs.find((s) => s.id === take.song.id);
    const song = filmedTo || usual;
    m = {
      take, activity, song, songs, record, songBeat: 0,
      bpm: filmedTo ? filmedTo.bpm : DM.ClipMove.guess(activity),
      known: filmedTo ? `Filmed to “${filmedTo.name}”, so its tempo is known.` : 'This is a guess: if the steps miss the beat, tap along.',
      grid: filmedTo ? filmedTo.offset - take.song.start : null, // the time in the clip of one of its beats
      lock: !!filmedTo,
      start: 0, beats: 8, repeats: false, blend: 2, way: null, centre: false, hands: whole.hands || null, feet: whole.feet || null, path: DM.PathShape.fresh(8), pathBeats: 8, shaped: null,
      watch: 1, speedBefore: App.state.speed, n: ++opened, playing: false, tapping: false, taps: [], head: 0, raf: 0, plan: null,
    };
    // A guess can be half or double: the one nearest the clip's own speed.
    if (!filmedTo) m.bpm = [m.bpm / 2, m.bpm, m.bpm * 2].sort((a, b) => Math.abs(Math.log(songBpm() / a)) - Math.abs(Math.log(songBpm() / b)))[0];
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
    // A move made from it before: just as it was left.
    if (moveId) m.edits = { id: moveId, name: DM.Moves.get(moveId).name };
    if (record) Object.assign(m, { bpm: songBpm(), grid: 0, lock: false, start: 0, beats: record.beats, repeats: !record.hold, blend: record.blend });
    else if (moveId) m.blend = undefined; // from before it could be chosen
    const from = info && moveId && DM.MyMoves.from(moveId);
    if (from) {
      const was = songs.find((s) => s.id === from.song);
      Object.assign(m, DM.ClipMove.again(from, take), { known: '' });
      if (was) m.song = was;
    }
    // The path it was given, if it was.
    const kept = moveId && DM.MyMoves.record(moveId);
    if (kept && kept.path) m.path = JSON.parse(JSON.stringify(kept.path));
    if (kept) Object.assign(m, { hands: kept.hands || null, feet: kept.feet || null });
    m.pathBeats = kept ? kept.beats : m.beats;
    if (!kept) m.path = DM.PathShape.fresh(m.beats);
    else if (!kept.path) m.path = DM.PathShape.fresh(kept.beats);
    placeMusic();
    settle();

    const canvas = el('canvas', 'clip-strip');
    canvas.id = 'clip-strip';
    canvas.setAttribute('aria-label', 'The clip under the beats of the move: drag to slide it, pinch to stretch it. Drag the numbers to move the playhead');
    m.canvas = canvas;
    m.strip = el('div');
    m.strip.append(canvas);
    touch(canvas, DM.UI.arm(canvas, m.strip, RULER));
    m.playBtn = iconButton('play', 'Play', () => (m.playing ? pause() : playOn()), 'btn round primary');
    m.playBtn.id = 'maker-play';
    m.startEl = el('span', 'maker-start');
    m.pad = el('button', 'tap-pad', 'Tap along');
    m.pad.type = 'button';
    DM.UI.tapPad(m.pad, () => App.state.time, tap);
    m.showLock = () => {
      const box = m.lockEl && m.lockEl.querySelector('input');
      if (box) box.checked = m.lock;
      if (m.lockEl) m.lockEl.hidden = m.grid === null;
    };
    // The move being made, for the dancer (DM.Moves.get finds the kept ones only).
    DM.MoveMaker.draft = { id: DRAFT, name: 'New move', beats: 1e9, colour: '#38bdf8', hold: true, make: (b) => Object.assign(travelled(b % m.beats), { air: 0, absolute: true }) };
    DM.Moves.setDraft(DM.MoveMaker.draft);
    changed();
    if (kept && kept.path && m.repeats && apart() < 0.01) m.path.join = true; // joined before that was kept with it
    m.opened = JSON.stringify(now());

    DM.Sheet.open({
      id: 'make-move',
      title: m.edits ? 'Edit the move' : 'Make a move',
      sub: m.edits ? m.edits.name : take.name,
      icon: 'scissors',
      unsaved: () => m && JSON.stringify(now()) !== m.opened,
      onClose: close,
      render,
    });
    DM.PathTool.edit({
      shape: () => m.path,
      get beats() {
        return m.beats;
      },
      colour: '#38bdf8',
      filmed: (b) => m.shaped.base.path(b),
      line: (b) => m.shaped.line(b),
      path: (b) => m.shaped.path(b),
      fixed: (i) => i === 0 || (joined() && i === m.path.points.length - 1),
      // A repeating one comes back to how it faced by its end, so it isn't turned there.
      facing: (b) => (m.repeats && b > m.beats - 0.5 ? null : m.shaped.facing(m.shaped.beatAt(b))),
      turn(b, by) {
        m.path.turns = DM.CurveTrack.nudge(m.path.turns, m.beats, m.shaped.beatAt(b), by);
        reshape(m.shaped.base);
        lookAt(b);
      },
      change() {
        reshape(m.shaped.base);
        const p = m.path.points[DM.PathTool.chosen()];
        if (p) lookAt(p.b);
      },
      chose(i, b) {
        if (i >= 0) lookAt(b);
        if (m.pathBtns) m.pathBtns();
      },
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

  // ---- What is on the sheet. In view: what most moves need. The rest is folded away under its name (DM.UI.fold), and what
  // things do is behind their “i” (editors/help.js).
  // How long and how fast, beside *Settings*.
  const showSettings = () => m.saysEl && DM.UI.setText(m.saysEl, `${LENGTHS.find(([n]) => n === m.beats)?.[1] || `${m.beats} beats`} · ${Number(speed().toFixed(2))}×`);

  function renderLoop(b) {
    const loop = flip('Loop', m.repeats, setLoop);
    loop.id = 'maker-loop';
    m.showBlend = m.showWay = null;
    b.append(fold('loop', 'Loop', (box) => {
      if (!m.repeats) {
        box.append(el('p', 'hint', 'Turn Loop on to choose how it goes round.'));
        return;
      }
      if (!m.record) { // without its clip it's blended already: what came after isn't in it
        const blend = el('div');
        m.showBlend = () => {
          const all = [0.5, 1, 2, 4].filter((n) => n <= m.beats / 2);
          blend.replaceChildren(about(chips('Blend', all.map((n) => [n, n === 0.5 ? '½ beat' : n === 1 ? '1 beat' : `${n} beats`]), DM.ClipMove.leadOf(m.beats, m.blend), (v) => {
            m.blend = Number(v);
            changed();
          }), 'blend'));
        };
        m.showBlend();
        // Which way to turn, when it doesn't end facing as it starts.
        const way = el('div');
        way.id = 'maker-way';
        m.showWay = () => {
          const { short = 0 } = m.plan.round || {};
          const key = Math.abs(short) > 0.25 ? String(m.way) : '';
          if (way.dataset.key === key) return;
          way.dataset.key = key;
          way.replaceChildren(...(!key ? [] : [about(chips('Turn back', [['best', 'Best way'], ['left', 'Left'], ['right', 'Right']], m.way || 'best', (v) => {
            m.way = v === 'best' ? null : v;
            changed();
          }), 'way', () => {
            const seen = Math.round(((m.plan.round || {}).seen * 180) / Math.PI / 5) * 5;
            return `Now: ${Math.abs(seen)}° to the ${seen > 0 ? 'right' : 'left'}.`;
          })]));
        };
        m.showWay();
        box.append(blend, way);
      }
      box.append(about(toggle('Finish where it starts', joined(), (on) => {
        setJoin(on);
        DM.PathTool.choose(-1);
        changed();
      }), 'join'));
    }, { control: loop, about: 'loop' }));
  }

  function renderSettings(b) {
    m.lockEl = m.speeds = m.lengthEl = m.tempoEl = null;
    m.saysEl = el('span', 'fold-says');
    b.append(fold('settings', 'Settings', (box) => {
      m.lengthEl = el('div');
      box.append(m.lengthEl);
      showLength();
      m.speeds = about(chips('Speed', SPEEDS, 0, (v) => setSpeed(Number(v))), m.record ? 'speed-alone' : 'speed');
      m.speeds.id = 'maker-speeds';
      m.tempoEl = el('span', 'field-value');
      m.tempoEl.id = 'maker-speed';
      m.speeds.querySelector('.info').before(m.tempoEl);
      box.append(m.speeds);
      const line = el('div', 'maker-speed');
      const by = (d) => () => setSpeed(Math.max(0.25, Math.min(4, Math.round((speed() + d) * 100) / 100)));
      line.append(button('A bit slower', 'btn', by(-0.02)), button('A bit faster', 'btn', by(0.02)));
      box.append(line);
      const start = el('div', 'maker-speed');
      start.append(iconButton('prev', 'One frame earlier', () => step(-1), 'btn'), m.startEl, iconButton('next', 'One frame later', () => step(1), 'btn'));
      box.append(about(DM.UI.section('Start frame'), 'frame'), start);
      if (!m.record) { // a move is on the beat already
        const taps = el('div', 'tap-row');
        taps.append(m.pad);
        box.append(about(DM.UI.section('Match the beat'), 'beat', () => m.tempoSays()), taps);
      }
      m.lockEl = about(toggle('Slide by whole beats', m.lock, (on) => {
        m.lock = on;
        settle();
        changed();
      }), 'lock');
      box.append(m.lockEl);
      m.showLock();
      if (m.songs.length > 1) box.append(chips('Try it with', m.songs.map((s) => [s.id, s.name]), m.song && m.song.id, trySong));
      showTempo();
    }, { control: m.saysEl, about: 'settings' }));
    showSettings();
  }
  function trySong(id) {
    const was = songBpm();
    m.song = m.songs.find((s) => s.id === id);
    if (m.record) {
      // A move goes as fast as its song.
      const k = songBpm() / was;
      m.take = DM.ClipMove.asTake(m.record, songBpm());
      m.activity = DM.ClipMove.activity(m.take);
      m.start /= k;
      m.bpm *= k;
    }
    placeMusic();
    setBpm(m.bpm);
    play();
  }

  function renderCentre(b) {
    const centre = flip('Centre', m.centre, (on) => {
      m.centre = on;
      changed();
    });
    centre.id = 'maker-centre';
    b.append(fold('centre', 'Centre', null, { control: centre, about: 'centre' }));
  }

  // Where it goes: changed on the floor itself (editors/path-tool.js); here is what goes with it.
  function renderPath(b) {
    const dot = el('div');
    let back = null;
    m.pathBtns = () => {
      const i = DM.PathTool.chosen();
      const mid = i > 0 && i < m.path.points.length - 1;
      if (back) back.hidden = !pathOf();
      if (dot.dataset.on === String(mid)) return;
      dot.dataset.on = mid;
      dot.replaceChildren(...(mid ? [button('Remove this dot', 'btn wide', () => DM.PathTool.remove(), 'trash')] : []));
    };
    b.append(dot, fold('path', 'Path', (box) => {
      back = button('Back to as filmed', 'btn wide', () => {
        m.path = { ...DM.PathShape.fresh(m.beats), feet: m.path.feet };
        DM.PathTool.choose(-1);
        reshape(m.shaped.base);
        DM.Sheet.render();
      }, 'refresh');
      box.append(
        about(toggle('Turn with the path', !!m.path.along, (on) => {
          m.path.along = on;
          reshape(m.shaped.base);
        }), 'along'),
        about(toggle('Keep the feet on the floor', m.path.feet !== false, (on) => {
          m.path.feet = on ? undefined : false;
          reshape(m.shaped.base);
        }), 'feet'),
        back
      );
      m.pathBtns();
    }, { about: 'path' }));
    m.pathBtns();
  }

  function render(b) {
    const line = el('div', 'maker-transport');
    m.watchBtn = button('', 'btn maker-watch', watchNext);
    m.watchBtn.id = 'maker-watch';
    showWatch();
    const keepBtn = button('Save', 'btn primary maker-save', m.edits ? saveEdit : save, 'check');
    keepBtn.id = 'maker-save';
    line.append(iconButton('skip-back', 'Go to the start', toStart, 'btn round'), m.playBtn, iconButton('skip-forward', 'Go to the end', toEnd, 'btn round'), m.watchBtn, keepBtn);
    // One track at a time in the same place: the clip, turning, and speed along the path.
    const slot = el('div', 'maker-slot');
    const showTrack = (v) => {
      m.slot = v;
      if (v === 'clip') slot.replaceChildren(m.strip);
      else slot.replaceChildren(DM.CurveTrack.make({
        kind: v,
        beats: () => m.beats,
        list: () => m.path[v] || null,
        set(list) {
          if (list) m.path[v] = list;
          else delete m.path[v];
          reshape(m.shaped.base);
        },
        head: headBeat,
        scrub,
        look(at) {
          if (m.playing) return; // it's seen the next time round
          showStart();
          App.state.beat = m.songBeat + Math.min(m.beats - 0.001, at);
        },
      }).el);
      tell.replaceChildren(DM.UI.info(v !== 'clip' ? v : m.record ? 'make-move-alone' : 'make-move'));
      draw();
    };
    const tell = el('span');
    const tabs = DM.UI.seg([['clip', m.record ? 'Move' : 'Clip'], ['turns', 'Rotation'], ['speeds', 'Speed']], m.slot || 'clip', showTrack, 'Track');
    tabs.id = 'maker-tracks';
    const top = el('div', 'with-info');
    top.append(tabs, tell);
    // The clip and what plays it, together; then a line for each thing about the move.
    const block = el('div', 'maker-top');
    block.append(top, slot, line);
    b.append(block);
    showTrack(m.slot || 'clip');
    renderSettings(b);
    renderLoop(b);
    renderCentre(b);
    renderPath(b);
    b.append(DM.HandsLine.make(() => m.hands, (hands) => (m.hands = hands)));
    b.append(DM.FeetLine.make(() => m.feet, (feet) => {
      m.feet = feet;
      changed();
    }));
    requestAnimationFrame(draw);
  }

  function close() {
    if (!m) return;
    cancelAnimationFrame(m.raf);
    pause();
    App.setSpeed(m.speedBefore);
    DM.Music.setRange();
    m = null;
    DM.TravelLines.move(null);
    DM.PathTool.edit(null);
    DM.Moves.setDraft(null);
    App.state.routine = null;
    App.state.clip = null;
    App.state.dance = 'test';
    App.setPose('stand');
  }

  // ---- Undo: everything on the sheet that belongs to the move ------------------------------
  let opened = 0;
  const PARTS = ['start', 'bpm', 'beats', 'repeats', 'blend', 'way', 'centre', 'hands', 'feet', 'lock', 'grid', 'known', 'path', 'pathBeats'];
  const now = () => Object.fromEntries(PARTS.map((k) => [k, m[k] === undefined ? null : m[k]]));
  DM.Undo.add({
    order: 10,
    // A move without its clip goes at the speed of the song: another song starts afresh.
    when: () => (m && DM.Sheet.isOpen('make-move') ? `maker ${m.n} ${m.record && m.song ? m.song.id : ''}` : null),
    get: now,
    set(was) {
      const beats = m.beats;
      DM.PathTool.choose(-1);
      Object.assign(m, was, { blend: was.blend || undefined });
      if (m.beats !== beats) placeMusic();
      changed();
      DM.Sheet.render();
      if (!m.playing) showStart();
      else if (m.beats !== beats) play(); // the music goes round the new length
    },
  });

  // What is on the sheet now, to be kept as a move.
  function ready() {
    const { take } = m;
    const how = { ...m };
    const path = pathOf();
    const { hands, feet } = m;
    return () => ({ ...DM.ClipMove.bake(take, how, ''), ...(path ? { path } : {}), ...(hands ? { hands } : {}), ...(feet ? { feet } : {}), from: how.record ? null : DM.ClipMove.source(take, how) });
  }
  async function keep(fn) {
    try {
      return (await fn()) || true;
    } catch (err) {
      console.warn(err);
      DM.Ask.card({ title: 'It couldn’t be saved', text: 'There may not be enough room on this phone.', yes: 'OK', no: 'Close' });
      return null;
    }
  }
  function saveEdit() {
    const { id, name } = m.edits;
    const used = DM.MyMoves.uses(id);
    const made = ready();
    DM.Ask.menu({
      title: 'Save your changes',
      sub: used ? `“${name}” is in ${used}, and will change there too.` : '',
      items: [
        ['check', `Change “${name}”`, async () => {
          if (!(await keep(() => DM.MyMoves.replace(id, made())))) return;
          DM.Sheet.close();
          DM.MovePicker.play(id);
          DM.Editors.render(true);
        }],
        ['copy', 'Save as a new move', save],
      ],
    });
  }

  async function save() {
    const made = ready();
    const name = await DM.Ask.name({ title: 'Name your move', value: m.edits ? m.edits.name : m.take.name });
    if (!name) return;
    const id = await keep(() => DM.MyMoves.add({ ...made(), name }));
    if (!id) return;
    m.opened = JSON.stringify(now()); // nothing to lose now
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
