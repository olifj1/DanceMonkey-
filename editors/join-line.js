// *Join*, the line on a move's page in a routine: how it comes out of the move before it (game/joins.js). Only this one: a looped move
// can begin on any of its beats, each with how far the feet would slide from there. At the top is its window (editors/join-window.js),
// with what plays it. Choosing a beat never starts it playing: the picture and the dancer change, and if it's playing it goes on.
//   DM.JoinLine.make(routine, block, hooks)   → the line, or null if nothing ends there
//     changed(redraw)   something in it changed; redraw: the page has to be made again
//     dance(from, to, at), pause, going, seek(beat), watch(speed), open(block)
(function () {
  const DM = (window.DM = window.DM || {});
  const { el, button, iconButton, toggle, about, fold, row } = DM.UI;
  const R = DM.Routines;
  const J = DM.Joins;
  const AROUND = 4; // beats danced either side of it
  const cm = (v) => (v < 0.95 ? '<1 cm' : `${Math.round(v)} cm`);
  const grade = (v) => (v < 3 ? 'good' : v < 8 ? 'fair' : 'poor');
  const tell = (node, v, words = '') => {
    node.textContent = words + cm(v);
    node.dataset.grade = grade(v);
  };
  const name = (b) => (R.info(b) || { name: 'Missing move' }).name;
  const WATCH = [[1, '1×'], [0.75, '¾×'], [0.5, '½×'], [0.25, '¼×']]; // how fast it's looked at
  const shownFor = new WeakSet();
  let turn = 0; // only the latest measuring goes on

  function make(routine, block, hooks) {
    const i = routine.blocks.indexOf(block);
    if (!J.joined(routine, i)) return null;
    const mine = ++turn;
    // Measured one a picture, so nothing waits for it. (The beats only once the line is open.)
    const jobs = [];
    let on = 0;
    const step = () => {
      on = 0;
      if (mine !== turn || !line.isConnected || !jobs.length) return;
      jobs.shift()();
      on = requestAnimationFrame(step);
    };
    const measure = (fn) => {
      jobs.push(fn);
      if (!on) on = requestAnimationFrame(step);
    };
    const says = el('span', 'fold-says slides', '…');
    const ends = el('span', 'slides', '…'); // the next one's
    let slid = null; // cm, as it is now
    const tellAll = () => {
      slid = J.at(routine, i);
      tell(says, slid, 'Slides ');
      if (ends.isConnected) tell(ends, J.at(routine, i + 1));
    };
    measure(tellAll);
    const from = Math.max(0, block.beat - AROUND);
    const to = block.beat + Math.min(AROUND, block.beats);
    const State = DM.App.state;
    const dance = (at) => hooks.dance(from, to, at >= from && at < to - 0.05 ? at : from);
    const beats = R.turnsRound(block) ? Math.floor(DM.Moves.get(block.moveId).beats) : 0;
    const begin = () => (beats && Number.isFinite(block.begin) ? block.begin % beats : 0);
    const picks = [];
    // How long it takes: a chosen one is kept on the block, the usual one isn't.
    const blend = () => R.blendOf(routine, i);
    const last = routine.blocks[i - 1];
    const most = [Math.min(AROUND, last.beats / 2), Math.min(AROUND, block.beats / 2)];
    const part = (v) => `${v >= 1 ? Math.floor(v) : ''}${{ 0.25: '¼', 0.5: '½', 0.75: '¾' }[v % 1] || ''}` || '0';
    const beatsOf = (v) => `${part(v)} ${v > 1 ? 'beats' : 'beat'}`;
    const long = el('span', 'join-long');
    const usual = button('Usual', 'btn', () => stretch([0, J.BLEND], 'end'), 'reset');
    usual.id = 'join-usual';
    function tellBlend() {
      const [early, late] = blend();
      long.textContent = early && late ? `${part(early)} before, ${part(late)} after` : `${beatsOf(early || late)} ${early ? 'before' : 'after'}`;
      usual.disabled = !block.blend;
    }
    const values = []; // the beats' own numbers, to be measured
    const measureBeats = () => values.forEach((v, k) => measure(() => tell(v, J.at(routine, i, { begin: k }))));
    function stretch([early, late], phase) {
      if (early === 0 && late === J.BLEND) delete block.blend;
      else block.blend = [early, late];
      tellBlend();
      hooks.changed(false);
      slid = null;
      if (phase !== 'end') return;
      jobs.length = 0;
      measure(tellAll);
      measureBeats();
    }
    let soon = 0;
    function beginOn(k) {
      if (k === begin()) return;
      if (k) block.begin = k;
      else delete block.begin;
      hooks.changed(false);
      slid = null;
      picks.forEach((b, n) => {
        b.classList.toggle('on', n === k);
        b.setAttribute('aria-pressed', n === k ? 'true' : 'false');
      });
      // Standing still: shown where this move has just begun, unless the playhead is in it already.
      if (!hooks.going() && !(State.beat > block.beat + 0.05 && State.beat < to)) hooks.seek(block.beat + blend()[1]);
      clearTimeout(soon); // the beats' own numbers stay as they are
      soon = setTimeout(() => measure(tellAll), 120);
    }
    // The playhead under a finger: it plays on from there after, if it was playing.
    let goOn = false;
    function scrub(beat, phase) {
      if (phase === 'start') {
        goOn = hooks.going();
        if (goOn) hooks.pause();
      }
      const at = Math.max(from, Math.min(to - 0.01, beat));
      hooks.seek(at);
      if (phase === 'end' && goOn) dance(at);
    }
    function top() {
      const playBtn = iconButton('play', 'Play', () => (hooks.going() ? hooks.pause() : dance(State.beat)), 'btn round primary');
      playBtn.id = 'join-play';
      let was = false;
      const view = DM.JoinWindow.make(routine, block, {
        around: AROUND,
        begin,
        blend,
        most,
        stretch,
        slide: beginOn,
        says: () => (slid === null ? null : { text: cm(slid), grade: grade(slid) }),
        scrub,
        tick() {
          const now = !!hooks.going();
          if (now === was) return;
          was = now;
          playBtn.replaceChildren(DM.Icons.el(now ? 'pause' : 'play'));
          playBtn.setAttribute('aria-label', now ? 'Pause' : 'Play');
        },
      });
      const speed = button('', 'btn maker-watch', () => {
        const at = WATCH.findIndex(([v]) => v === State.speed);
        hooks.watch(WATCH[(at + 1) % WATCH.length][0]);
        showSpeed();
      });
      speed.id = 'join-speed';
      const showSpeed = () => {
        const text = (WATCH.find(([v]) => v === State.speed) || WATCH[0])[1];
        speed.textContent = text;
        speed.setAttribute('aria-label', `Playing at ${text}. Tap to change`);
      };
      showSpeed();
      const start = iconButton('skip-back', 'Go to the start', () => {
        if (hooks.going()) dance(from);
        else hooks.seek(from);
      }, 'btn round');
      const transport = el('div', 'maker-transport');
      transport.append(start, playBtn, speed);
      // A beat at a time, with the window in view.
      if (beats) for (const [id, icon, words, by] of [['join-back', 'prev', 'Start one beat back in the move', -1], ['join-on', 'next', 'Start one beat on in the move', 1]]) {
        const b = iconButton(icon, words, () => beginOn((begin() + by + beats) % beats), 'btn round');
        b.id = id;
        transport.append(b);
      }
      const box = el('div', 'maker-top join-top');
      box.append(view.el, transport);
      return box;
    }
    const line = fold('block-join', 'Join', (box) => {
      const window_ = top();
      box.append(window_);
      if (!shownFor.has(block)) {
        shownFor.add(block); // just opened: all of it in view, and the dancer at the join
        requestAnimationFrame(() => {
          if (!window_.isConnected) return;
          window_.scrollIntoView({ block: 'nearest' });
          if (!hooks.going() && !(State.beat >= from && State.beat < to)) hooks.seek(block.beat);
        });
      }
      picks.length = values.length = 0;
      const length = el('div', 'join-length');
      length.append(long, usual);
      tellBlend();
      box.append(about(el('div', 'section-title', 'Transition'), 'join-blend'), length);
      if (beats) {
        const now = begin();
        const pick = el('div', 'beat-picks');
        pick.setAttribute('role', 'group');
        pick.setAttribute('aria-label', 'Starts on beat');
        for (let k = 0; k < beats; k++) {
          const b = button('', 'beat-pick' + (k === now ? ' on' : ''), () => beginOn(k));
          picks.push(b);
          const v = el('span', 'slides', '…');
          b.append(el('b', null, String(k + 1)), v);
          b.setAttribute('aria-pressed', k === now ? 'true' : 'false');
          b.dataset.beat = k + 1;
          pick.append(b);
          values.push(v);
        }
        measureBeats();
        box.append(about(el('div', 'section-title', 'Starts on beat'), 'join-begin'), pick);
      } else box.append(el('p', 'hint', 'Only a move that loops can start on another beat.'));
      const still = toggle('Keep the feet still', !!(block.line || block.hold), (on) => {
        for (const k of ['line', 'hold']) {
          if (on) block[k] = true;
          else delete block[k];
        }
        hooks.changed(true);
      });
      still.id = 'join-still';
      box.append(about(still, 'join-still'));
      // Where this one ends changes with the beat it begins on: how that is, and on to there.
      if (J.joined(routine, i + 1)) {
        const next = routine.blocks[i + 1];
        const r = row({ icon: 'next', title: `Next: ${name(next)}`, meta: 'Its own join', trail: [ends], chevron: true, onClick: () => hooks.open(next) });
        r.id = 'join-next';
        box.append(r);
        measure(tellAll);
      }
    }, { control: says, about: 'join' });
    line.id = 'block-join';
    return line;
  }

  DM.JoinLine = { make };
})();
