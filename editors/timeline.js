// The timeline strip: bar numbers, the song's waveform, and a track of move
// blocks, drawn on one canvas. Used by the Routines tab (and later Create mode).
//
//   const tl = new DM.Timeline(canvas, {
//     routine(), song(), beat(), playing(), snap() -> 1 | 4,
//     selected() -> block | null, onSelect(block | null), onOpen(block),
//     onScrub(beat, done), onChange(block), totalBeats(),
//     loop() -> { on, from, to } (beats), onLoop(range) })
//   tracks() -> [{ id, name, empty }], track() -> the one being changed, info(id, block) -> { name, colours },
//   onTrack(id, block | null)   the tracks under the moves (game/cues.js): the one being changed is full height,
//                               the others are thin; a tap on a thin one changes to it. Left out if there's no room.
//   follow: true           only for watching (the player): the playhead stays in the middle and the dance flows
//                          past it; drag anywhere to move through the song, tap a block for onSelect. No bar
//                          numbers. The block being danced stands out.
//   tl.setPeaks(peaks)   the waveform ({ perSecond, data }) or null
//   tl.frame()           call every animation frame: redraws only when something changed
//
// Touch: drag the bar numbers or the waveform to move the playhead; drag the
// track (blocks or not) to slide along the routine; pinch to zoom. Tap a block
// to choose it (outline, a length handle and a ⋯ button); then drag it to move
// it, drag its handle to change its length, or tap it again (or ⋯) to open its
// pop-up. It goes over the others into the next empty space it fits in. Tap an empty bit of track to choose that
// (gap(), onEmpty(gap)): what is added then goes there; tap it again to add.
// With the loop on, its range shows over the bar numbers and the waveform: drag
// its ends (or its middle) along the bar numbers; they snap to bars or beats.
(function () {
  const DM = (window.DM = window.DM || {});

  const RULER = 22;
  const GAP = 4;
  const HANDLE = 18;
  const THIN = 19; // a track that isn't being changed
  const MOVES = { id: 'moves', name: 'Moves', empty: 'Empty: press “Add move” to put a move here.' };
  const MIN_PPB = 3;
  const MAX_PPB = 90;

  class Timeline {
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.o = opts;
      this.follow = !!opts.follow;
      this.ruler = this.follow ? 0 : RULER;
      this.ppb = this.follow ? 20 : 12; // pixels per beat (a bar is 48 px)
      this.start = -1; // the beat at the left edge
      this.peaks = null;
      this.dirty = true;
      this.sig = '';
      this.pointers = new Map();
      this.g = null; // the gesture under way
      canvas.style.touchAction = 'none';
      canvas.addEventListener('pointerdown', (e) => this.down(e));
      canvas.addEventListener('pointermove', (e) => this.move(e));
      canvas.addEventListener('pointerup', (e) => this.up(e));
      canvas.addEventListener('pointercancel', (e) => this.up(e, true));
    }

    setPeaks(p) {
      this.peaks = p;
      this.dirty = true;
    }
    redraw() {
      this.dirty = true;
    }

    // ---- Beats, time and pixels ----------------------------------------------
    get width() {
      return this.canvas.clientWidth;
    }
    get height() {
      return this.canvas.clientHeight;
    }
    minBeat() {
      const s = this.o.song();
      return s ? (-s.offset * s.bpm) / 60 : 0;
    }
    xOf(beat) {
      return (beat - this.start) * this.ppb;
    }
    beatAt(x) {
      return this.start + x / this.ppb;
    }
    clampView() {
      if (this.follow) {
        this.start = this.o.beat() - this.width / 2 / this.ppb;
        return;
      }
      const span = this.width / this.ppb;
      const max = Math.max(this.minBeat(), this.o.totalBeats() - span * 0.6);
      this.start = Math.max(this.minBeat() - 1, Math.min(max, this.start));
    }
    zoom(factor, aroundBeat) {
      const x = this.xOf(aroundBeat);
      this.ppb = Math.max(MIN_PPB, Math.min(MAX_PPB, this.ppb * factor));
      this.start = aroundBeat - x / this.ppb;
      this.clampView();
      this.dirty = true;
    }
    show(beat) {
      // Scroll so the beat is a little in from the left.
      this.start = beat - (this.width * 0.15) / this.ppb;
      this.clampView();
      this.dirty = true;
    }
    // The tracks showing. The one being changed is 30–40 px tall; the waveform gets the rest (up to 56 px).
    tracks() {
      const all = this.o.tracks && !this.follow ? this.o.tracks() : [MOVES];
      const now = this.track();
      const room = this.height - this.ruler - 14 - GAP - 34;
      return room >= (all.length - 1) * (THIN + 3) ? all : all.filter((t) => t.id === now);
    }
    track() {
      return this.o.track ? this.o.track() : 'moves';
    }
    list(track = this.track()) {
      const r = this.o.routine();
      return track === 'moves' ? r.blocks : r[track] || [];
    }
    free() {
      return this.height - this.ruler - GAP - (this.tracks().length - 1) * (THIN + 3);
    }
    trackH() {
      const most = this.follow ? 48 : 40;
      return Math.max(30, Math.min(most, Math.round(this.free() * (this.follow ? 0.5 : 0.45))));
    }
    waveH() {
      return Math.max(14, Math.min(56, this.free() - this.trackH() - 4));
    }
    // [{ id, top, h, on }]
    rows() {
      let top = this.trackTop();
      const now = this.track();
      return this.tracks().map((t) => {
        const on = t.id === now;
        const row = Object.assign({ top, h: on ? this.trackH() : THIN, on }, t);
        top += row.h + 3;
        return row;
      });
    }
    rowAt(y) {
      const rows = this.rows();
      return rows.find((r) => y < r.top + r.h + 3) || rows[rows.length - 1];
    }
    // Scroll just enough to show a beat that's out of view.
    reveal(beat) {
      const x = this.xOf(beat);
      if (x < 0 || x > this.width - 20) this.show(beat);
    }
    trackTop() {
      return this.ruler + this.waveH() + GAP;
    }

    blockAt(x, track) {
      let beat = this.beatAt(x);
      if (track && track !== 'moves' && beat >= this.minBeat()) beat = Math.max(0, beat); // it covers what is before the first beat too
      return this.list(track).find((b) => beat >= b.beat && beat < b.beat + b.beats) || null;
    }
    // The empty space at x: { track, beat, beats }. A long one in parts of two bars.
    gapAt(x, track = this.track()) {
      const beat = Math.max(0, this.beatAt(x));
      let from = 0;
      let to = this.o.totalBeats();
      for (const b of this.list(track)) {
        if (b.beat + b.beats <= beat) from = Math.max(from, b.beat + b.beats);
        else if (b.beat > beat) to = Math.min(to, b.beat);
        else return null; // in a block
      }
      if (beat >= to || to - from < 1) return null;
      if (to - from > 16) {
        from += Math.floor((beat - from) / 8) * 8;
        to = Math.min(to, from + 8);
      }
      return to - from < 1 ? null : { track, beat: from, beats: to - from };
    }
    neighbours(block) {
      const bl = this.list();
      const i = bl.indexOf(block);
      return { prev: bl[i - 1] || null, next: bl[i + 1] || null };
    }

    // ---- Touch ---------------------------------------------------------------------
    local(e) {
      const r = this.canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    down(e) {
      e.preventDefault();
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch (err) {
        /* fine */
      }
      const p = this.local(e);
      this.pointers.set(e.pointerId, p);
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.g = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, ppb0: this.ppb, around: this.beatAt((a.x + b.x) / 2), mid0: (a.x + b.x) / 2 };
        return;
      }
      if (this.pointers.size > 2) return;
      const g = { type: 'pan', x0: p.x, y0: p.y, moved: false, start0: this.start };
      if (this.follow) {
        g.type = 'flow';
        g.beat0 = this.o.beat();
        g.block = p.y >= this.trackTop() ? this.blockAt(p.x) : null;
        this.g = g;
        return;
      }
      const loop = this.o.loop && this.o.loop();
      if (loop && loop.on && p.y < this.ruler + 6) {
        const xf = this.xOf(loop.from);
        const xt = this.xOf(loop.to);
        if (Math.abs(p.x - xf) < 16) g.type = 'loop-from';
        else if (Math.abs(p.x - xt) < 16) g.type = 'loop-to';
        else if (p.x > xf && p.x < xt) g.type = 'loop-move';
        if (g.type !== 'pan') {
          g.from0 = loop.from;
          g.to0 = loop.to;
          this.g = g;
          return;
        }
      }
      if (p.y < this.trackTop()) {
        g.type = 'scrub';
        this.scrub(p.x, false);
      } else {
        const row = this.rowAt(p.y);
        const block = this.blockAt(p.x, row.id);
        g.block = block;
        g.track = row.id;
        // Only the chosen block can be moved or stretched; any other touch slides the view.
        if (block && block === this.o.selected()) {
          const right = this.xOf(block.beat + block.beats);
          g.type = p.x > right - HANDLE - 8 ? 'resize' : 'block';
          g.grab = this.beatAt(p.x) - block.beat;
          g.beats0 = block.beats;
        }
      }
      this.g = g;
    }
    move(e) {
      if (!this.pointers.has(e.pointerId)) return;
      const p = this.local(e);
      this.pointers.set(e.pointerId, p);
      const g = this.g;
      if (!g) return;
      if (g.type === 'pinch') {
        if (this.pointers.size < 2) return;
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        this.ppb = Math.max(MIN_PPB, Math.min(MAX_PPB, (g.ppb0 * d) / g.d0));
        const mid = (a.x + b.x) / 2;
        this.start = g.around - mid / this.ppb;
        this.clampView();
        this.dirty = true;
        return;
      }
      const dx = p.x - g.x0;
      if (!g.moved && Math.abs(dx) < 6 && Math.abs(p.y - g.y0) < 6) return;
      g.moved = true;
      const grid = this.o.snap();
      if (g.type.startsWith('loop-')) {
        const total = this.o.totalBeats();
        const d = Math.round(dx / this.ppb / grid) * grid;
        let { from0: from, to0: to } = g;
        if (g.type === 'loop-from') from = Math.max(0, Math.min(to - grid, from + d));
        else if (g.type === 'loop-to') to = Math.min(total, Math.max(from + grid, to + d));
        else {
          const len = to - from;
          from = Math.max(0, Math.min(total - len, from + d));
          to = from + len;
        }
        this.o.onLoop({ from, to });
        this.dirty = true;
        return;
      }
      if (g.type === 'flow') {
        g.beat = Math.max(this.minBeat(), Math.min(this.o.totalBeats(), g.beat0 - dx / this.ppb));
        this.o.onScrub(g.beat, false);
        this.dirty = true;
      } else if (g.type === 'scrub') this.scrub(p.x, false);
      else if (g.type === 'pan') {
        this.start = g.start0 - dx / this.ppb;
        this.clampView();
        this.dirty = true;
      } else if (g.type === 'block') {
        g.x = p.x;
        this.carry(g);
      } else if (g.type === 'resize') {
        const { next } = this.neighbours(g.block);
        const end = Math.round(this.beatAt(p.x) / grid) * grid;
        let beats = Math.max(1, end - g.block.beat);
        if (next) beats = Math.min(beats, next.beat - g.block.beat);
        if (beats !== g.block.beats && beats >= 1) {
          g.block.beats = beats;
          g.changed = true;
          this.dirty = true;
        }
      }
    }
    // The chosen block under the finger: to the nearest empty space it fits in, over the others if need be.
    carry(g) {
      const grid = this.o.snap();
      const list = this.list();
      const beat = DM.Cues.spot(list, g.block, Math.round((this.beatAt(g.x) - g.grab) / grid) * grid, this.o.totalBeats());
      if (beat === null || beat === g.block.beat) return;
      g.block.beat = beat;
      list.sort((a, b) => a.beat - b.beat);
      g.changed = true;
      this.dirty = true;
    }
    up(e, cancelled) {
      this.pointers.delete(e.pointerId);
      const g = this.g;
      if (!g) return;
      if (g.type === 'pinch') {
        if (this.pointers.size === 0) this.g = null;
        return;
      }
      this.g = null;
      if (g.type === 'flow' && g.moved) {
        this.o.onScrub(g.beat, true);
        return;
      }
      if (cancelled) return;
      if (g.type === 'flow') {
        if (g.block) this.o.onSelect(g.block);
        return;
      }
      if (g.type === 'scrub') {
        this.scrub(this.local(e).x, true);
        return;
      }
      if (g.type.startsWith('loop-')) return;
      if (g.changed) this.o.onChange(g.block);
      if (g.moved) return;
      // A tap: choose a block; a tap on the chosen one (or its ⋯) opens it; empty track lets go.
      const gap = !g.block && g.track && this.o.onEmpty ? this.gapAt(g.x0, g.track) : null;
      if (g.track && g.track !== this.track()) this.o.onTrack(g.track, g.block);
      else if (g.block && g.block === this.o.selected()) this.o.onOpen(g.block);
      else if (!gap) this.o.onSelect(g.block || null);
      if (gap) this.o.onEmpty(gap);
    }
    scrub(x, done) {
      const beat = Math.max(this.minBeat(), Math.min(this.o.totalBeats(), this.beatAt(x)));
      this.o.onScrub(beat, done);
      this.dirty = true;
    }

    // ---- Drawing ------------------------------------------------------------------
    frame() {
      const w = this.width;
      const h = this.height;
      if (!w || !h) return;
      const beat = this.o.beat();
      if (this.follow) this.clampView();
      // A block held at the edge: the view goes along.
      const held = this.g && this.g.type === 'block' && this.g.moved ? this.g : null;
      const over = held ? (held.x > w - 28 ? 1 : held.x < 28 ? -1 : 0) : 0;
      if (over) {
        const was = this.start;
        this.start += (over * 5) / this.ppb;
        this.clampView();
        if (this.start !== was) this.carry(held);
      }
      // Keep the playhead in view while playing (unless a finger is on the strip).
      if (!this.follow && this.o.playing() && !this.g) {
        const x = this.xOf(beat);
        if (x > w * 0.85 || x < 0) this.show(beat);
      }
      const r = this.o.routine();
      const sel = this.o.selected();
      const lp = this.o.loop ? this.o.loop() : null;
      const sig = [w, h, this.ppb, this.start, beat.toFixed(3), r.blocks.length, this.track(), sel ? this.list().indexOf(sel) : -1, lp && lp.on ? `${lp.from}-${lp.to}` : ''].join('|');
      if (!this.dirty && sig === this.sig) return;
      this.sig = sig;
      this.dirty = false;
      this.draw(w, h, beat);
    }

    draw(w, h, playBeat) {
      const c = this.canvas;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      const g = c.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const top = this.trackTop();
      const WAVE = this.waveH();
      const song = this.o.song();
      const total = this.o.totalBeats();
      const ppb = this.ppb;

      // Colours: the screen's accent for the playhead and the music.
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#60a5fa';
      // Background: the song's length is lighter than beyond it.
      if (!this.follow) {
        g.fillStyle = '#0e0b18';
        g.fillRect(0, 0, w, h);
      }
      const x0 = Math.max(0, this.xOf(this.minBeat()));
      const x1 = Math.min(w, this.xOf(total));
      g.fillStyle = this.follow ? 'rgba(255,255,255,0.05)' : '#171327';
      g.fillRect(x0, this.ruler, Math.max(0, x1 - x0), h - this.ruler);

      // Waveform.
      if (song && this.peaks) {
        const { perSecond, data } = this.peaks;
        const mid = this.ruler + WAVE / 2;
        const spb = 60 / song.bpm;
        g.fillStyle = accent;
        g.globalAlpha = 0.45;
        for (let x = Math.floor(x0); x < x1; x += 2) {
          const t0 = song.offset + this.beatAt(x) * spb;
          const t1 = song.offset + this.beatAt(x + 2) * spb;
          let m = 0;
          const i1 = Math.min(data.length, Math.ceil(t1 * perSecond));
          for (let i = Math.max(0, Math.floor(t0 * perSecond)); i < i1; i++) if (data[i] > m) m = data[i];
          const hh = Math.max(1, m * (WAVE / 2 - 3));
          g.fillRect(x, mid - hh, 1.5, hh * 2);
        }
        g.globalAlpha = 1;
      } else if (song) {
        g.fillStyle = '#6d7282';
        g.font = '12px -apple-system, system-ui, sans-serif';
        g.fillText('Reading the music…', 8, this.ruler + WAVE / 2 + 4);
      }

      // Beat and bar lines; bar numbers far enough apart to read.
      const first = Math.floor(this.beatAt(0));
      const last = Math.ceil(this.beatAt(w));
      let every = 1;
      while (every * 4 * ppb < 30) every *= 2;
      g.font = '600 10.5px -apple-system, system-ui, sans-serif';
      g.textBaseline = 'middle';
      for (let b = Math.max(0, first); b <= Math.min(total, last); b++) {
        const x = Math.round(this.xOf(b)) + 0.5;
        const bar = b % 4 === 0;
        if (!bar && ppb < 7) continue;
        g.strokeStyle = bar ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.05)';
        g.beginPath();
        g.moveTo(x, bar ? 0 : this.ruler);
        g.lineTo(x, h);
        g.stroke();
        if (this.ruler && bar && (b / 4) % every === 0) {
          g.fillStyle = '#8a90a0';
          g.fillText(String(b / 4 + 1), x + 4, this.ruler / 2 + 1);
        }
      }
      g.strokeStyle = 'rgba(255,255,255,0.08)';
      g.beginPath();
      g.moveTo(0, this.ruler + 0.5);
      g.lineTo(w, this.ruler + 0.5);
      g.moveTo(0, top - GAP / 2);
      g.lineTo(w, top - GAP / 2);
      g.stroke();

      // The moves, and what else changes along the song.
      for (const row of this.rows()) {
        if (!row.on && !this.follow) {
          g.fillStyle = 'rgba(255,255,255,0.045)';
          g.fillRect(x0, row.top + 1, Math.max(0, x1 - x0), row.h + 2);
        }
        this.drawRow(g, w, playBeat, row);
      }

      // The loop range, over the bar numbers and the waveform.
      const lp = this.o.loop ? this.o.loop() : null;
      if (lp && lp.on) {
        const lx0 = this.xOf(lp.from);
        const lx1 = this.xOf(lp.to);
        g.fillStyle = accent;
        g.globalAlpha = 0.16;
        g.fillRect(lx0, 0, lx1 - lx0, top - GAP);
        g.globalAlpha = 1;
        g.fillRect(lx0, 0, lx1 - lx0, 4);
        for (const x of this.follow ? [] : [lx0, lx1]) {
          g.fillRect(Math.round(x) - 1, 0, 2, top - GAP);
          roundRect(g, x - 5, 2, 10, this.ruler - 4, 4);
          g.fill();
        }
      }

      // Playhead.
      const px = Math.round(this.xOf(playBeat)) + 0.5;
      if (px >= 0 && px <= w) {
        g.strokeStyle = '#ffffff';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(px, 0);
        g.lineTo(px, h);
        g.stroke();
        g.lineWidth = 1;
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.moveTo(px - 6, 0);
        g.lineTo(px + 6, 0);
        g.lineTo(px, 8);
        g.closePath();
        g.fill();
      }
    }

    drawRow(g, w, playBeat, { id, top, h, on: now, empty }) {
      const sel = now ? this.o.selected() : null;
      const bh = Math.min(h, this.height - top - 4);
      const list = this.list(id);
      const cues = id !== 'moves';
      for (const b of list) {
        // Lights and cameras at the very start are there from the first sound (game/cues.js).
        const bx0 = this.xOf(cues && b.beat <= 0 ? Math.min(0, this.minBeat()) : b.beat);
        const bx1 = this.xOf(b.beat + b.beats);
        if (bx1 < 0 || bx0 > w) continue;
        const move = cues ? this.o.info(id, b) : DM.Routines.info(b);
        const x = bx0 + 1;
        const bw = Math.max(2, bx1 - bx0 - 2);
        g.fillStyle = move ? move.colour : '#888';
        if (move && move.colours) {
          g.fillStyle = g.createLinearGradient(x, 0, x + bw, 0);
          move.colours.forEach((c, i) => g.fillStyle.addColorStop(i / Math.max(1, move.colours.length - 1), c));
        }
        const on = this.follow && playBeat >= b.beat && playBeat < b.beat + b.beats;
        g.globalAlpha = this.follow ? (on ? 1 : 0.5) : !now ? 0.72 : sel && sel !== b ? 0.55 : 0.92;
        roundRect(g, x, top + 2, bw, bh, now ? 8 : 5);
        g.fill();
        g.globalAlpha = 1;
        // How long it takes to come in: a wedge at its start.
        if (cues && b.fade > 0 && b.beat > 0) {
          g.fillStyle = 'rgba(10,11,15,0.45)';
          g.beginPath();
          g.moveTo(x, top + 2);
          g.lineTo(x + Math.min(bw, b.fade * this.ppb), top + 2);
          g.lineTo(x, top + 2 + bh);
          g.fill();
        }
        // Where a longer block starts its move again.
        if (move && !cues && !move.hold && b.beats > move.beats) {
          g.strokeStyle = 'rgba(0,0,0,0.3)';
          g.setLineDash([3, 3]);
          g.beginPath();
          for (let k = move.beats; k < b.beats - 1e-6; k += move.beats) {
            const xx = Math.round(this.xOf(b.beat + k)) + 0.5;
            g.moveTo(xx, top + 6);
            g.lineTo(xx, top + bh - 2);
          }
          g.stroke();
          g.setLineDash([]);
        }
        // Name, clipped to the block.
        g.save();
        g.beginPath();
        g.rect(x + 2, top, Math.max(0, bw - 4 - (sel === b ? HANDLE : 0)), bh + 4);
        g.clip();
        g.fillStyle = '#0a0b0f';
        g.font = this.follow ? '700 15px ui-rounded, -apple-system, system-ui, sans-serif' : `650 ${now ? 12.5 : 11}px -apple-system, system-ui, sans-serif`;
        // While it's danced, its name stays in view as the block slides by.
        const nx = this.follow ? Math.min(Math.max(x + 9, 8), x + bw - g.measureText(move ? move.name : '').width - 9) : x + 6;
        g.fillText((b.mirror ? '⇆ ' : '') + (move ? move.name : 'Missing'), Math.max(x + 6, nx), top + 2 + bh / 2);
        g.restore();
        if (sel === b) {
          g.lineWidth = 2.5;
          g.strokeStyle = '#ffffff';
          roundRect(g, x, top + 2, bw, bh, 8);
          g.stroke();
          g.lineWidth = 1;
          // The length handle.
          g.fillStyle = '#ffffff';
          roundRect(g, x + bw - HANDLE, top + 2, HANDLE, bh, 8);
          g.fill();
          // The ⋯ button (tap the chosen block again to open its pop-up).
          if (bw > HANDLE + 44) {
            const px0 = x + bw - HANDLE - 34;
            g.fillStyle = 'rgba(10,11,15,0.75)';
            roundRect(g, px0, top + 7, 28, 18, 9);
            g.fill();
            g.fillStyle = '#ffffff';
            for (const k of [-6, 0, 6]) {
              g.beginPath();
              g.arc(px0 + 14 + k, top + 16, 1.8, 0, Math.PI * 2);
              g.fill();
            }
          }
          g.strokeStyle = '#0a0b0f';
          g.beginPath();
          for (const dx of [-3, 3]) {
            g.moveTo(x + bw - HANDLE / 2 + dx + 0.5, top + bh / 2 - 6);
            g.lineTo(x + bw - HANDLE / 2 + dx + 0.5, top + bh / 2 + 10);
          }
          g.stroke();
        }
      }
      // The empty space that was chosen.
      const gap = now && this.o.gap ? this.o.gap() : null;
      if (gap && gap.track === id) {
        const gx = this.xOf(gap.beat) + 1.5;
        const gw = Math.max(6, gap.beats * this.ppb - 3);
        g.fillStyle = 'rgba(255,255,255,0.12)';
        g.strokeStyle = '#ffffff';
        g.lineWidth = 1.5;
        g.setLineDash([5, 4]);
        roundRect(g, gx, top + 2.5, gw, bh - 1, 8);
        g.fill();
        g.stroke();
        g.setLineDash([]);
        g.lineWidth = 1;
        if (gw > 22) {
          g.fillStyle = '#ffffff';
          g.fillRect(gx + gw / 2 - 6, top + 1 + bh / 2, 12, 2);
          g.fillRect(gx + gw / 2 - 1, top - 4 + bh / 2, 2, 12);
        }
      } else if (!list.length && !this.follow) {
        g.fillStyle = '#8a90a0';
        g.font = `${now ? 13 : 11.5}px -apple-system, system-ui, sans-serif`;
        g.fillText(empty, 12, top + bh / 2 + 2);
      }
    }
  }

  function roundRect(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  DM.Timeline = Timeline;
})();
