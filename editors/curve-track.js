// A track with a line on it: flat is as it was filmed, up and down change it. Tap the line for a point, drag it, and pull the
// handles of the chosen one to ease in and out. For the rotation and speed of a path (game/path-shape.js: turns, speeds).
//   const t = DM.CurveTrack.make({
//     kind          'turns' or 'speeds' (KINDS)
//     beats()       how long it is
//     list()        its points [{ b, v, s? }] in beats, or null: flat
//     set(list, done)   changed (null: flat); done: the finger is off
//     head()        the beat the dancer is at, from its start (null: not shown)
//     look(b)       the dancer is wanted at this beat
//     scrub(b, phase)   the playhead is dragged to a beat: 'start', 'move' or 'end' (left out: it can't be)
//   DM.CurveTrack.playhead(g, x, bottom)   the line where the dancer is, with its handle under the numbers (RULER)
//   }) → { el, chosen() }   it draws itself while it's on the page
(function () {
  const DM = window.DM;
  const { el, button } = DM.UI;
  const S = DM.PathShape;
  const TAU = Math.PI * 2;
  // most: the value at the top; way: 1 if up is more; stops: values it catches on; colour.
  const KINDS = {
    turns: { name: 'Rotation', most: Math.PI, way: -1, stops: [0, Math.PI / 2, -Math.PI / 2], up: 'Left', down: 'Right', colour: '#fbbf24', hint: 'The line flat in the middle is as it was filmed. Tap the track, then tap the line for a point and drag it: up turns to the left, down to the right. The arrow on the floor does the same.' },
    speeds: { name: 'Speed', most: 1, way: 1, stops: [0], up: 'Faster', down: 'Slower', colour: '#34d399', hint: 'Tap the track, then tap the line for a point and drag it: up is faster along the path, down slower. It still ends on the last beat, so the rest makes up for it. The dancing stays on the beat.' },
  };
  const GRIP = 24; // pixels
  const RULER = 30; // the numbers, and the playhead's handle under them: all of it moves the playhead

  function playhead(g, x, bottom) {
    g.fillStyle = '#ffffff';
    g.fillRect(x - 1, RULER - 4, 2, bottom - RULER + 4);
    g.beginPath();
    g.moveTo(x - 7, RULER - 13);
    g.lineTo(x + 7, RULER - 13);
    g.lineTo(x + 7, RULER - 5);
    g.lineTo(x, RULER + 3);
    g.lineTo(x - 7, RULER - 5);
    g.closePath();
    g.fill();
  }

  function make(o) {
    const kind = KINDS[o.kind];
    const box = el('div', 'curve-track');
    const canvas = el('canvas', 'clip-strip');
    canvas.setAttribute('aria-label', `${kind.name} track`);
    const foot = el('div', 'btn-row');
    const holder = el('div');
    holder.append(canvas);
    box.append(holder, foot);
    const awake = DM.UI.arm(canvas, holder, RULER); // tapped first, or scrolling over it would change it
    let chosen = -1;
    let drag = null;
    let drawn = '';

    const flat = () => [{ b: 0, v: 0 }, { b: o.beats(), v: 0 }];
    const points = () => o.list() || flat();
    const frame = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const x0 = 14;
      return { w, h, x0, long: w - x0 * 2, mid: (RULER + h) / 2, tall: (h - RULER) / 2 - 10 };
    };
    const xOf = (b, f) => f.x0 + (b / o.beats()) * f.long;
    const beatAt = (x, f) => Math.max(0, Math.min(o.beats(), ((x - f.x0) / f.long) * o.beats()));
    const yOf = (v, f) => f.mid - (v * kind.way * f.tall) / kind.most;
    const reach = (l, i) => Math.min(i ? l[i].b - l[i - 1].b : Infinity, l[i + 1] ? l[i + 1].b - l[i].b : Infinity) / 3;
    function handles(l, f) {
      const p = l[chosen];
      if (!p) return [];
      const far = Math.max(reach(l, chosen), (26 / f.long) * o.beats());
      return [-1, 1].filter((d) => (d < 0 ? chosen > 0 : chosen < l.length - 1)).map((d) => ({ d, far, x: xOf(p.b + d * far, f), y: yOf(p.v + d * far * (p.s || 0), f) }));
    }

    function draw() {
      const f = frame();
      const l = points();
      const head = o.head();
      const sign = `${f.w} ${f.h} ${o.beats()} ${chosen} ${head === null ? '' : head.toFixed(2)} ${JSON.stringify(l)}`;
      if (sign === drawn || !f.w) return;
      drawn = sign;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      canvas.width = Math.round(f.w * dpr);
      canvas.height = Math.round(f.h * dpr);
      const g = canvas.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = 'rgba(255,255,255,0.07)';
      g.fillRect(0, RULER, f.w, f.h - RULER);
      g.font = '600 11px -apple-system, system-ui, sans-serif';
      g.textBaseline = 'middle';
      g.textAlign = 'center';
      const n = o.beats();
      const gapX = f.long / n;
      for (let b = 0; b <= n; b++) {
        const bar = b % 4 === 0;
        if (!bar && gapX < 8) continue;
        const x = Math.round(xOf(b, f)) + 0.5;
        g.fillStyle = bar ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.13)';
        g.fillRect(x, RULER, 1, f.h - RULER);
        if (b < n && (bar || gapX > 16)) {
          g.fillStyle = bar ? '#ffffff' : '#a5a1bd';
          g.fillText(gapX > 16 ? String((b % 4) + 1) : String(b / 4 + 1), x, 9);
        }
      }
      g.fillStyle = 'rgba(255,255,255,0.3)';
      for (let x = 0; x < f.w; x += 8) g.fillRect(x, f.mid, 4, 1);
      g.textAlign = 'left';
      g.fillStyle = '#a5a1bd';
      g.fillText(kind.up, 6, RULER + 10);
      g.fillText(kind.down, 6, f.h - 9);
      g.strokeStyle = kind.colour;
      g.lineWidth = 2.5;
      g.beginPath();
      for (let x = 0; x <= f.long; x += 2) g.lineTo(f.x0 + x, Math.max(RULER + 2, Math.min(f.h - 2, yOf(S.curve(l, (x / f.long) * n, true), f))));
      g.stroke();
      if (head !== null) {
        playhead(g, xOf(head, f), f.h);
      }
      const ring = (x, y, r, fill, line) => {
        g.beginPath();
        g.arc(x, y, r, 0, TAU);
        g.fillStyle = fill;
        g.fill();
        g.strokeStyle = line;
        g.lineWidth = 2;
        g.stroke();
      };
      for (const h of handles(l, f)) {
        g.strokeStyle = 'rgba(255,255,255,0.75)';
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(xOf(l[chosen].b, f), yOf(l[chosen].v, f));
        g.lineTo(h.x, h.y);
        g.stroke();
        ring(h.x, h.y, 4, '#ffffff', '#ffffff');
      }
      l.forEach((p, i) => ring(xOf(p.b, f), yOf(p.v, f), i === chosen ? 8 : 6, i === chosen ? '#111827' : kind.colour, '#ffffff'));
    }
    let shown = '';
    function buttons() {
      const l = o.list();
      const middle = l && chosen > 0 && chosen < l.length - 1;
      const key = `${!!l} ${middle}`;
      if (key === shown) return;
      shown = key;
      foot.replaceChildren();
      if (middle) foot.append(button('Remove this point', 'btn', () => {
        const next = o.list().slice();
        next.splice(chosen, 1);
        chosen = -1;
        o.set(next, true);
      }, 'trash'));
      if (l) foot.append(button('Flat again', 'btn', () => {
        chosen = -1;
        o.set(null, true);
      }, 'refresh'));
    }
    function frameLoop() {
      if (!box.isConnected) {
        if (started) return (running = false);
      } else started = true;
      const l = points();
      if (chosen >= l.length) chosen = -1;
      draw();
      buttons();
      requestAnimationFrame(frameLoop);
      return true;
    }
    let started = false;
    let running = true;
    requestAnimationFrame(frameLoop);

    const at = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (drag) return;
      e.preventDefault();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (err) {
        /* fine */
      }
      const f = frame();
      const l = points().map((p) => ({ ...p }));
      const { x, y } = at(e);
      if (o.scrub && y < RULER) {
        drag = { scrub: true, id: e.pointerId, x, b: beatAt(x, f) };
        return;
      }
      if (!awake()) return;
      let best = null;
      for (const h of handles(l, f)) {
        const d = Math.hypot(h.x - x, h.y - y) - 4;
        if (d < GRIP && (!best || d < best.d)) best = { d, handle: h };
      }
      l.forEach((p, i) => {
        const d = Math.hypot(xOf(p.b, f) - x, yOf(p.v, f) - y);
        if (d < GRIP && (!best || d < best.d)) best = { d, i };
      });
      const b = beatAt(x, f);
      if (!best) {
        // On the line: another point.
        const v = S.curve(l, b, true);
        const near = Math.round(b * 4) / 4;
        if (Math.abs(yOf(v, f) - y) < GRIP + 6 && l.every((p) => Math.abs(p.b - near) > 0.2)) {
          const i = l.findIndex((p) => p.b > near);
          l.splice(i, 0, { b: near, v: S.curve(l, near, true) });
          chosen = i;
          drag = { i, x, y, was: { ...l[i] }, id: e.pointerId };
          o.set(l, false);
          o.look(near);
        } else chosen = -1;
        return;
      }
      if (best.handle) drag = { handle: best.handle, x, y, was: { ...l[chosen] }, id: e.pointerId };
      else {
        chosen = best.i;
        drag = { i: best.i, x, y, was: { ...l[best.i] }, id: e.pointerId };
        o.look(l[best.i].b);
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const f = frame();
      if (drag.scrub) {
        const { x } = at(e);
        if (!drag.moved && Math.abs(x - drag.x) < 6) return;
        if (!drag.moved) o.scrub(drag.b, 'start');
        drag.moved = true;
        o.scrub((drag.b = beatAt(x, f)), 'move');
        return;
      }
      const l = points().map((p) => ({ ...p }));
      const p = l[chosen];
      if (!p) return;
      const { x, y } = at(e);
      if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 3) return;
      drag.moved = true;
      const value = (dy) => (-dy / f.tall) * kind.most * kind.way;
      if (drag.handle) {
        const { d, far } = drag.handle;
        const s = (drag.was.s || 0) + (d * value(y - drag.y)) / far;
        p.s = Math.abs(s * far) < kind.most * 0.03 ? undefined : s;
        if (p.s === undefined) delete p.s;
      } else {
        if (drag.i > 0 && drag.i < l.length - 1) {
          const b = Math.round((drag.was.b + ((x - drag.x) / f.long) * o.beats()) * 4) / 4;
          p.b = Math.max(l[drag.i - 1].b + 0.25, Math.min(l[drag.i + 1].b - 0.25, b));
        }
        const v = Math.max(-kind.most, Math.min(kind.most, drag.was.v + value(y - drag.y)));
        const stop = kind.stops.find((q) => Math.abs(q - v) < kind.most * 0.05);
        p.v = stop !== undefined ? stop : v;
      }
      o.set(l, false);
      o.look(p.b);
    });
    for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      if (drag.scrub) {
        const { b, moved } = drag;
        drag = null;
        if (!moved && e.type === 'pointercancel') return; // the page was scrolled
        if (!moved) o.scrub(b, 'start');
        o.scrub(b, 'end');
        return;
      }
      drag = null;
      if (o.list()) o.set(o.list(), true);
    });
    return { el: box, canvas, chosen: () => chosen, running: () => running };
  }

  // One turned a bit further at a beat: from the arrow on the floor. Gives the new list.
  function nudge(list, beats, b, by) {
    const l = (list || [{ b: 0, v: 0 }, { b: beats, v: 0 }]).map((p) => ({ ...p }));
    let p = l.find((x) => Math.abs(x.b - b) < 0.13);
    if (!p) {
      p = { b: Math.round(b * 100) / 100, v: S.curve(l, b, true) };
      l.splice(l.findIndex((x) => x.b > b), 0, p);
    }
    p.v = Math.max(-TAU, Math.min(TAU, p.v + by));
    return l;
  }
  DM.CurveTrack = { make, nudge, KINDS, RULER, playhead };
})();
