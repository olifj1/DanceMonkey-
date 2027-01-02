// The window of *Join* (editors/join-line.js): where one move goes over into the next, like the one of *Make a move*. Two lanes: the move
// before on top, going out; this one under it, coming in; and the curve along which one turns into the other. Between them, for the
// left and the right foot, when it stands: in the move before (upper bar) and in this one (lower bar). Where they meet, the feet match. A looped move is slid along under the one before, a
// whole beat at a time.
//   DM.JoinWindow.make(routine, block, {
//     around       beats shown either side of the join
//     blend()      how long it takes: [beats before the join, after it];  most: the longest both can be;  stretch([early, late], phase)   an end of
//                  the curve is dragged: 'move' or 'end'
//     begin()      the beat this move begins on, from 0;  slide(k)   it was slid to another (null if it doesn't loop)
//     says()       how far it slides: { text, grade }, or null while it's measured
//     tick()       every picture
//     scrub(beat, phase)   the playhead is dragged to a beat of the song: 'start', 'move' or 'end'
//   }) → { el, redraw() }   it draws itself while it's on the page
(function () {
  const DM = (window.DM = window.DM || {});
  const { el } = DM.UI;
  const R = DM.Routines;
  const PER = 16; // looked at so many times a beat
  const STILL = 0.25; // m/s: a foot on the floor slower than this is standing
  const SIDE = 13; // pixels free at both sides
  const WAVE = 30;
  const FOOT = 7; // one foot's bar
  const SHORT = 0.25; // beats: the shortest it can be, and its steps
  const GRAB = 14; // either side of the playhead's line

  // How much a move moves and which feet stand, from beat `from` to `to` of it. What goes round is looked at once round.
  const kept = new Map();
  function profile(block, from, to) {
    const loop = R.turnsRound(block);
    const beats = loop ? DM.Moves.get(block.moveId).beats : 0;
    const key = [block.moveId, !!block.mirror, block.takeFrom || 0, block.bpm || 0, loop ? '' : `${from} ${to}`].join('|');
    const what = R.isTake(block) ? R.takeCache.get(R.takeId(block)) : DM.Moves.get(block.moveId);
    const had = kept.get(key);
    if (had && had.what === what) return had;
    const a = loop ? 0 : Math.max(0, from);
    const n = Math.round((loop ? beats : to - a) * PER);
    // Danced by itself, really going where it goes.
    const own = { moveId: block.moveId, mirror: block.mirror, takeFrom: block.takeFrom, bpm: block.bpm, beat: 0, beats: 64 + to };
    const alone = { id: 'join-window', travel: 'carry', blocks: [own] };
    const at = (i) => R.placed(alone, 0, (loop ? beats : 0) + a + i / PER);
    const speed = [];
    const feet = [];
    let before = null;
    for (let i = -1; i <= n; i++) {
      const p = at(i < 0 && !loop && !a ? 0 : i);
      feet.push(DM.Joins.feet(p));
      let s = 0;
      if (before) {
        s = Math.hypot(...[0, 2].map((k) => p.root[k] - before.root[k])) * 3;
        for (const bone of Object.keys(p.rot)) {
          const [x, y] = [p.rot[bone], before.rot[bone]];
          if (y && !/\d/.test(bone)) s += 2 * Math.acos(Math.min(1, Math.abs(x[0] * y[0] + x[1] * y[1] + x[2] * y[2] + x[3] * y[3])));
        }
      }
      speed.push(s);
      before = p;
    }
    const most = Math.max(0.001, [...speed].sort((x, y) => x - y)[Math.floor(speed.length * 0.95)]);
    const stands = (side) => Array.from({ length: n }, (_, i) => {
      const [x, y] = [feet[i][side], feet[Math.min(feet.length - 1, i + 2)][side]];
      const go = Math.min(...x.at.map((p, k) => Math.hypot(p[0] - y.at[k][0], p[1] - y.at[k][1])));
      return feet[i + 1][side].low < 0.045 && (go * PER * DM.Joins.PER) / 2 < STILL;
    });
    const wave = Array.from({ length: n }, (_, i) => Math.min(1, speed[i + 1] / most));
    const out = { what, wave, feet: [stands(0), stands(1)], index: (b) => {
      const i = Math.floor((b - a) * PER);
      return loop ? ((i % n) + n) % n : i < 0 || i >= n ? -1 : i;
    } };
    if (kept.size > 60) kept.clear();
    kept.set(key, out);
    return out;
  }

  function make(routine, block, o) {
    const last = routine.blocks[routine.blocks.indexOf(block) - 1];
    const loop = R.turnsRound(block);
    const beats = loop ? DM.Moves.get(block.moveId).beats : 0;
    const { RULER } = DM.CurveTrack;
    const N = o.around;
    const holder = el('div', 'join-window');
    const canvas = el('canvas', 'clip-strip join-strip');
    canvas.id = 'join-strip';
    canvas.setAttribute('aria-label', 'Where one move turns into the next: drag the ends of the curve to make it longer or shorter, the lower move to start it on another beat. Drag the numbers to move the playhead');
    holder.append(canvas);
    holder.classList.toggle('turns', loop);
    const awake = DM.UI.arm(canvas, holder, RULER); // tapped first, or scrolling over it would change it
    const lastLoop = R.turnsRound(last);
    const lastBegin = ((R.places(routine) || [])[routine.blocks.indexOf(last)] || {}).begin || 0;
    const ends = last.beats + (lastLoop ? lastBegin : 0); // the beat of its own the last one has got to
    const A = profile(last, last.beats - N, last.beats + N);
    const B = profile(block, 0, N + 1);
    const colour = (b) => (R.info(b) || { colour: '#888888' }).colour;
    const name = (b) => (R.info(b) || { name: 'Missing move' }).name;

    const frame = () => {
      const w = canvas.clientWidth;
      const top = RULER + 2;
      return { w, h: canvas.clientHeight, ppb: (w - SIDE * 2) / (N * 2), x: (t) => SIDE + ((t + N) * (w - SIDE * 2)) / (N * 2), a: top, feet: top + WAVE + 4, b: top + WAVE + FOOT * 4 + 10, bottom: top + WAVE * 2 + FOOT * 4 + 10 };
    };
    // Where the ends of the curve are: it begins low and ends high.
    const knobs = (f) => o.blend().map((v, i) => ({ i, x: f.x(i ? v : -v), y: i ? f.a + 5 : f.bottom - 5 }));
    const accent = '#60a5fa';
    let drag = null;
    let pull = 0; // beats the finger has the lower one away from where it snaps
    let drawn = '';
    function draw() {
      const f = frame();
      if (!f.w) return;
      const t0 = DM.App.state.beat - block.beat;
      const head = t0 >= -N && t0 <= N ? f.x(t0) : null;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      const begin = loop ? o.begin() : 0;
      const slid = o.says();
      const [early, late] = o.blend();
      const open = awake();
      const sign = [early, late, open, slid ? slid.text : '', f.w, f.h, dpr, head === null ? '' : head.toFixed(1), begin, pull.toFixed(3)].join(' ');
      if (sign === drawn) return;
      drawn = sign;
      if (canvas.width !== Math.round(f.w * dpr) || canvas.height !== Math.round(f.h * dpr)) {
        canvas.width = Math.round(f.w * dpr);
        canvas.height = Math.round(f.h * dpr);
      }
      const g = canvas.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, f.w, f.h);
      const how = (t) => {
        const k = Math.max(0, Math.min(1, (t + early) / (early + late)));
        return k * k * (3 - 2 * k);
      };
      g.fillStyle = 'rgba(255,255,255,0.05)';
      g.fillRect(SIDE, f.a, f.w - SIDE * 2, WAVE);
      g.fillRect(SIDE, f.b, f.w - SIDE * 2, WAVE);
      // A move's shape and its feet: clear where it's danced, faint where it isn't.
      const lane = (p, to, seen, tint, top, low) => {
        g.fillStyle = tint;
        for (let x = SIDE; x < f.w - SIDE; x += 3) {
          const t = (x - SIDE) / f.ppb - N;
          const i = p.index(to(t));
          if (i < 0) continue;
          g.globalAlpha = 0.16 + 0.84 * seen(t);
          const y = Math.max(1, p.wave[i] * (WAVE / 2 - 2));
          g.fillRect(x, top + WAVE / 2 - y, 2, y * 2);
          for (const s of [0, 1]) if (p.feet[s][i]) g.fillRect(x, f.feet + s * (FOOT * 2 + 3) + low * FOOT, 3, FOOT - 1);
        }
        g.globalAlpha = 1;
      };
      lane(A, (t) => ends + t, (t) => 1 - how(t), colour(last), f.a, 0);
      lane(B, (t) => begin - pull + t, how, colour(block), f.b, 1);
      // Where one turns into the other.
      const [x0, x1] = [f.x(-early), f.x(late)];
      const band = g.createLinearGradient(x0, 0, x1, 0);
      band.addColorStop(0, 'rgba(255,255,255,0.06)');
      band.addColorStop(1, 'rgba(255,255,255,0.26)');
      g.fillStyle = band;
      g.fillRect(x0, f.a, x1 - x0, f.bottom - f.a);
      g.font = '600 11px -apple-system, system-ui, sans-serif';
      g.textBaseline = 'middle';
      g.textAlign = 'center';
      for (let k = -N; k <= N; k++) {
        const x = Math.round(f.x(k)) + 0.5;
        const beat = block.beat + k;
        const bar = ((beat % 4) + 4) % 4 === 0;
        g.strokeStyle = k === 0 ? '#ffffff' : bar ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.16)';
        g.beginPath();
        g.moveTo(x, RULER);
        g.lineTo(x, f.bottom);
        g.stroke();
        if (k === N) continue;
        g.fillStyle = bar ? '#ffffff' : '#a5a1bd';
        g.fillText(String((((beat % 4) + 4) % 4) + 1), x, 9);
      }
      // The lower one's own beats, along its foot: the one at the join is the one it begins on.
      if (loop) {
        for (let k = -N - 1; k <= N; k++) {
          const x = f.x(k + pull);
          if (x < SIDE - 1 || x > f.w - SIDE - 6) continue;
          const on = k === 0 && Math.abs(pull) < 0.02;
          g.fillStyle = on ? '#ffffff' : k >= 0 ? '#c9c5dd' : '#6f6a88';
          g.font = `${on ? 800 : 600} ${on ? 13 : 11}px -apple-system, system-ui, sans-serif`;
          g.fillText(String((((begin + k) % beats) + beats) % beats + 1), x, f.bottom + 10);
        }
      }
      g.strokeStyle = '#ffffff';
      g.lineWidth = 2;
      g.beginPath();
      for (let i = 0; i <= 20; i++) g.lineTo(x0 + ((x1 - x0) * i) / 20, f.bottom - 2 - how(-early + ((early + late) * i) / 20) * (f.bottom - f.a - 4));
      g.stroke();
      g.lineWidth = 1;
      // Which is which.
      g.textAlign = 'left';
      g.font = '650 11px -apple-system, system-ui, sans-serif';
      const label = (text, x, y, right, tint = '#ffffff') => {
        const wide = g.measureText(text).width;
        const at = right ? x - wide : x;
        g.fillStyle = 'rgba(15,12,32,0.72)';
        g.fillRect(at - 4, y - 7, wide + 8, 14);
        g.fillStyle = tint;
        g.fillText(text, at, y);
      };
      const room = (text) => {
        let s = text;
        while (s.length > 3 && g.measureText(s).width > f.w / 2 - 40) s = `${s.slice(0, -2).trim()}…`;
        return s;
      };
      label(room(name(last)), SIDE + 5, f.a + 8);
      label(room(name(block)), f.w - SIDE - 5, f.b + WAVE - 8, true);
      if (slid) label(`Slides ${slid.text}`, SIDE + 5, f.b + WAVE - 8, false, { good: '#34d399', fair: '#ffffff', poor: '#f87171' }[slid.grade]);
      // Its two ends, to drag.
      for (const end of knobs(f)) {
        g.beginPath();
        g.arc(end.x, end.y, open ? 7 : 4, 0, Math.PI * 2);
        g.fillStyle = drag && drag.end === end.i ? accent : '#ffffff';
        g.fill();
        g.strokeStyle = '#111827';
        g.lineWidth = 2;
        g.stroke();
        g.lineWidth = 1;
      }
      g.font = '700 9px -apple-system, system-ui, sans-serif';
      g.fillStyle = '#a5a1bd';
      ['L', 'R'].forEach((s, i) => g.fillText(s, 2, f.feet + i * (FOOT * 2 + 3) + FOOT));
      if (head !== null) DM.CurveTrack.playhead(g, head, f.bottom);
    }

    // One finger: the playhead (by the numbers, its handle or its line), or the lower move (all of it, once it was tapped).
    const at = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const beatAt = (x) => block.beat + Math.max(-N, Math.min(N - 0.01, (x - SIDE) / frame().ppb - N));
    canvas.addEventListener('pointerdown', (e) => {
      if (drag) return;
      const p = at(e);
      const f = frame();
      const t0 = DM.App.state.beat - block.beat;
      const off = t0 >= -N && t0 <= N ? p.x - f.x(t0) : Infinity;
      const near = Math.abs(off) < GRAB;
      const reach = (k) => Math.hypot(p.x - k.x, p.y - k.y);
      const knob = awake() && p.y > RULER - 4 ? knobs(f).sort((a, b) => reach(a) - reach(b))[0] : null;
      if (knob && reach(knob) < 24) drag = { id: e.pointerId, end: knob.i, x: p.x, was: o.blend(), on: false };
      else if (p.y < RULER || (near && p.y < (awake() ? f.b - 4 : f.bottom))) drag = { id: e.pointerId, head: true, x: p.x, off: near ? off : 0, tap: p.y < RULER, on: false };
      else if (awake() && loop) drag = { id: e.pointerId, x: p.x, begin: o.begin(), on: false };
      else return;
      e.preventDefault();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (err) {
        /* fine */
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const { x } = at(e);
      if (!drag.on && Math.abs(x - drag.x) < 6) return;
      if (drag.head) {
        if (!drag.on) o.scrub(beatAt(drag.x - drag.off), 'start');
        drag.on = true;
        o.scrub(beatAt(x - drag.off), 'move');
        return;
      }
      drag.on = true;
      const by = (x - drag.x) / frame().ppb;
      if (drag.end !== undefined) {
        // A quarter of a beat at a time, and never shorter than one.
        const next = drag.was.slice();
        const least = Math.max(0, SHORT - drag.was[1 - drag.end]);
        next[drag.end] = Math.max(least, Math.min(o.most[drag.end], Math.round((drag.was[drag.end] + (drag.end ? by : -by)) / SHORT) * SHORT));
        o.stretch(next, 'move');
        draw();
        return;
      }
      const whole = Math.round(by);
      const k = (((drag.begin - whole) % beats) + beats) % beats;
      if (k !== o.begin()) o.slide(k);
      pull = by - whole;
      draw();
    });
    for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const d = drag;
      drag = null;
      pull = 0;
      if (d.end !== undefined && d.on) o.stretch(o.blend(), 'end');
      if (d.head && (d.on || (d.tap && end === 'pointerup'))) {
        const b = beatAt(at(e).x - d.off);
        if (!d.on) o.scrub(b, 'start');
        o.scrub(b, 'end');
      }
      draw();
    });

    let waited = 0;
    const tick = () => {
      if (!canvas.isConnected) {
        if (waited++ > 30) return; // the page was redrawn or closed
      } else {
        waited = 0;
        o.tick();
        draw();
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return { el: holder, redraw: () => ((drawn = ''), draw()) };
  }

  DM.JoinWindow = { make };
})();
