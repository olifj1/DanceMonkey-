// *Join*, the line on a move's page in a routine: how it comes out of the move before it (game/joins.js). Only this one: a looped move
// can begin on any of its beats, each with how far the feet would slide from there, and a tap dances it over and over.
//   DM.JoinLine.make(routine, block, { changed, dance(from, to), pause, going, open(block) })   → the line, or null if nothing ends there
(function () {
  const DM = (window.DM = window.DM || {});
  const { el, button, toggle, about, fold, row } = DM.UI;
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
    measure(() => tell(says, J.at(routine, i), 'Slides '));
    const dance = () => hooks.dance(Math.max(0, block.beat - AROUND), block.beat + Math.min(AROUND, block.beats));
    const change = (fn) => {
      fn();
      hooks.changed();
    };
    const line = fold('block-join', 'Join', (box) => {
      if (R.turnsRound(block)) {
        const beats = Math.floor(DM.Moves.get(block.moveId).beats);
        const now = Number.isFinite(block.begin) ? block.begin % beats : 0;
        const pick = el('div', 'beat-picks');
        pick.setAttribute('role', 'group');
        pick.setAttribute('aria-label', 'Starts on beat');
        for (let k = 0; k < beats; k++) {
          const b = button('', 'beat-pick' + (k === now ? ' on' : ''), () => {
            dance(); // inside the tap, so the phone lets it sound
            change(() => {
              if (k) block.begin = k;
              else delete block.begin;
            });
          });
          const v = el('span', 'slides', '…');
          b.append(el('b', null, String(k + 1)), v);
          b.setAttribute('aria-pressed', k === now ? 'true' : 'false');
          b.dataset.beat = k + 1;
          pick.append(b);
          measure(() => tell(v, k === now ? J.at(routine, i) : J.at(routine, i, { begin: k })));
        }
        box.append(about(el('div', 'section-title', 'Starts on beat'), 'join-begin'), pick);
      } else box.append(el('p', 'hint', 'Only a move that loops can start on another beat.'));
      const still = toggle('Keep the feet still', !!(block.line || block.hold), (on) => change(() => {
        for (const k of ['line', 'hold']) {
          if (on) block[k] = true;
          else delete block[k];
        }
      }));
      still.id = 'join-still';
      box.append(about(still, 'join-still'));
      const going = hooks.going();
      const watch = button(going ? 'Stop' : 'Watch this join', 'btn wide', () => {
        if (hooks.going()) hooks.pause();
        else dance();
        hooks.changed(false);
      }, going ? 'pause' : 'play');
      watch.id = 'join-watch';
      box.append(watch);
      // Where this one ends changes with the beat it begins on: how that is, and on to there.
      if (J.joined(routine, i + 1)) {
        const next = routine.blocks[i + 1];
        const v = el('span', 'slides', '…');
        const r = row({ icon: 'next', title: `Next: ${name(next)}`, meta: 'Its own join', trail: [v], chevron: true, onClick: () => hooks.open(next) });
        r.id = 'join-next';
        box.append(r);
        measure(() => tell(v, J.at(routine, i + 1)));
      }
    }, { control: says, about: 'join' });
    line.id = 'block-join';
    return line;
  }

  DM.JoinLine = { make };
})();
