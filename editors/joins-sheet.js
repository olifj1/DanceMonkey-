// *Joins*: where one move of a routine goes over into the next (game/joins.js). Three switches for the whole routine, and every
// join with how far the feet slide there, measured as it is now. A tap on one dances it over and over, and shows which beat its
// move begins on.
//   DM.JoinsSheet.open(routine, { changed, play(from, to), pause, going, done }, block)    block: the one whose join is chosen to begin with
(function () {
  const DM = (window.DM = window.DM || {});
  const { el, row, toggle, chips, section, about, empty } = DM.UI;
  const R = DM.Routines;
  const AROUND = 4; // beats danced either side of a join
  const cm = (v) => (v < 0.95 ? 'under 1 cm' : `${Math.round(v)} cm`);
  const grade = (v) => (v < 3 ? 'good' : v < 8 ? 'fair' : 'poor');

  function open(routine, hooks, block = null) {
    let chosen = block;
    let turn = 0; // only the latest measuring goes on
    const name = (b) => (R.info(b) || { name: 'Missing move' }).name;
    const joins = () => routine.blocks.map((b, i) => i).filter((i) => i && routine.blocks[i - 1].beat + routine.blocks[i - 1].beats >= routine.blocks[i].beat);
    const dance = (b) => hooks.play(Math.max(0, b.beat - AROUND), b.beat + Math.min(AROUND, b.beats));

    function change(fn) {
      fn();
      hooks.changed();
      DM.Sheet.render();
    }
    const flip = (key, label, help) => {
      const t = toggle(label, !!(routine.joins || {})[key], (on) => change(() => {
        const j = { ...routine.joins, [key]: on };
        for (const k of Object.keys(j)) if (!j[k]) delete j[k];
        if (Object.keys(j).length) routine.joins = j;
        else delete routine.joins;
      }));
      t.id = `joins-${key}`;
      return about(t, help);
    };

    function render(b) {
      b.append(flip('line', 'Line up the feet', 'joins-line'), flip('hold', 'Hold the standing foot', 'joins-hold'), flip('match', 'Match the feet', 'joins-match'));
      if (!routine.travel || routine.travel === 'own') {
        b.append(el('p', 'hint', 'In this routine each move goes back to its own place, so the feet can’t be lined up. Moves carry on lets them.'));
        const t = about(toggle('Moves carry on', false, () => change(() => (routine.travel = 'carry'))), 'carry');
        t.id = 'joins-carry';
        b.append(t);
      }
      b.append(section('How far the feet slide'));
      const list = joins();
      if (!list.length) {
        b.append(empty('blocks', 'No joins yet', 'Put two moves next to each other.'));
        return;
      }
      const sum = el('p', 'hint', 'Measuring …');
      sum.id = 'joins-sum';
      const rows = el('div', 'list joins');
      b.append(sum, rows);
      const says = new Map();
      for (const i of list) {
        const now = routine.blocks[i];
        const v = el('span', 'join-slide', '…');
        const r = row({
          swatch: (R.info(now) || { colour: '#888' }).colour,
          title: `${name(routine.blocks[i - 1])} → ${name(now)}`,
          meta: `Bar ${Math.floor(now.beat / 4) + 1}`,
          on: now === chosen,
          onClick: () => {
            if (now === chosen && hooks.going()) hooks.pause();
            else dance(now);
            chosen = now;
            DM.Sheet.render();
          },
          trail: [v, DM.Icons.el(now === chosen && hooks.going() ? 'pause' : 'play', 18)],
        });
        says.set(i, [v, r.querySelector('.row-meta')]);
        rows.append(r);
        if (now === chosen && R.turnsRound(now)) {
          const beats = Math.floor(DM.Moves.get(now.moveId).beats);
          const auto = (routine.joins || {}).match ? 'Best one' : 'As made';
          const c = about(chips('Begins on beat', [['', auto], ...Array.from({ length: beats }, (_, k) => [k, String(k + 1)])], Number.isFinite(now.begin) ? now.begin : '', (to) => {
            change(() => {
              if (to === '') delete now.begin;
              else now.begin = Number(to);
            });
            dance(now);
          }), 'joins-begin');
          c.id = 'joins-begin';
          rows.append(c);
        }
      }
      measure(list, says, sum);
    }

    // One join a picture, so nothing stops for it.
    function measure(list, says, sum) {
      const mine = ++turn;
      const all = [];
      const next = () => {
        if (mine !== turn || !sum.isConnected) return;
        const i = list[all.length];
        if (i === undefined) {
          const mean = (k) => all.reduce((n, x) => n + x[k], 0) / all.length;
          sum.textContent = `On average ${cm(mean('slide'))}${Object.keys(routine.joins || {}).length || routine.blocks.some((x) => Number.isFinite(x.begin)) ? `, and ${cm(mean('plain'))} with all of this off` : ''}.`;
          return;
        }
        const r = DM.Joins.report(routine, i);
        all.push(r);
        const [v, meta] = says.get(i);
        v.textContent = r.slide < 0.95 ? '<1 cm' : cm(r.slide);
        v.dataset.grade = grade(r.slide);
        if (r.begin) meta.textContent += ` · begins on beat ${r.begin + 1}`;
        requestAnimationFrame(next);
      };
      requestAnimationFrame(next);
    }

    DM.Sheet.open({ id: 'joins', title: 'Joins', sub: routine.name, icon: 'link', about: 'joins', render, onClose() {
      turn++;
      hooks.done();
    } });
  }

  DM.JoinsSheet = { open };
})();
