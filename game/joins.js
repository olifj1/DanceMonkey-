// Where one move of a routine goes over into the next, so the dancer's standing foot doesn't slide. Three things that can each be
// switched on for a routine (`routine.joins`: { line, hold, match }, missing: off), tried on the page *Joins* (editors/joins-sheet.js):
//   line    the next move is put where its standing foot comes down on the spot where the dancer stands already. Without it the
//           hips are lined up, and both feet glide to new places
//   hold    that foot is kept still while one move turns into the other (game/feet.js), and the other one steps
//   match   a looped move begins on whichever of its beats suits the feet best (whole beats, so the steps stay on the music);
//           `block.begin` is such a beat chosen by hand, and counts whatever the switch says
// Nothing is kept of what is worked out. Used by game/routines.js.
//   DM.Joins.fit(key, before, after, { line, beats })   → { begin, by: [x, z] }: which beat to begin on and how far to move it
//        before(t), after(t, begin): the two poses t beats after the join;  beats: those it may begin on;  key: what it depends on
//   DM.Joins.steady(pose, from, to)        → fn(pose, beat): the same with the feet held, coming in and going out at its ends
//   DM.Joins.slide(pose)                   cm that the dancer slides at a join: how far the stillest foot on the floor goes. pose(t)
//   DM.Joins.report(routine, i)            the same for block i of a routine: { slide, plain (with none of this), begin }
(function () {
  const DM = (window.DM = window.DM || {});
  const { q, v3 } = DM.Math;
  const SIDES = ['L', 'R'];
  const BLEND = 0.5; // beats, as in game/routines.js
  const ROUND = 0.25; // beats looked at either side of it
  const DOWN = 0.04; // metres: a foot lower than this may be standing
  const FAR = 0.25; // metres the body may be moved without it counting against a foot
  const PER = 2; // beats a second: near enough to tell a step from a foot standing still
  const ease = (k) => k * k * (3 - 2 * k);

  // Where the feet are: ankle and ball on the floor, and how high.
  function feet(pose) {
    const skel = DM.PathShape.skel();
    const p = { rot: pose.rot, root: [pose.root[0], 0, pose.root[2]] };
    p.root[1] = DM.Retarget.groundOffset(skel, p) + (pose.air || 0);
    return SIDES.map((s) => {
      const l = DM.PathShape.leg(p, s);
      const ball = v3.add(l.ankle, q.rotate(l.foot, [0, -0.06, 0.1]));
      const toe = v3.add(l.ankle, q.rotate(l.foot, [0, -0.06, 0.14]));
      return { low: Math.min(l.ankle[1] - 0.08, toe[1] - 0.02), at: [[l.ankle[0], l.ankle[2]], [ball[0], ball[2]]] };
    });
  }
  const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function slide(pose, each = 1 / 32) {
    let sum = 0;
    let was = null;
    for (let t = -ROUND; t <= BLEND + ROUND + 1e-6; t += each) {
      const now = feet(pose(t));
      if (was) {
        const still = now.map((f, i) => (f.low < DOWN && was[i].low < DOWN ? Math.min(...f.at.map((a, k) => gap(a, was[i].at[k]))) : Infinity));
        const least = Math.min(...still);
        if (least < Infinity) sum += least * 100;
      }
      was = now;
    }
    return sum;
  }

  const shifted = (p, by) => ({ ...p, root: [p.root[0] + by[0], p.root[1], p.root[2] + by[1]] });
  const mixed = (before, after) => (t) => {
    if (t <= 0) return before(t);
    if (t >= BLEND) return after(t);
    const [a, b] = [before(t), after(t)];
    const k = ease(t / BLEND);
    return Object.assign(DM.Rig.blendPoses(a, b, k), { air: (a.air || 0) + ((b.air || 0) - (a.air || 0)) * k });
  };
  const known = new Map();
  function fit(key, before, after, { line, beats }) {
    if (known.has(key)) return known.get(key);
    const STEP = 1 / 16;
    const keep = (fn) => {
      const had = new Map();
      return (t) => {
        const k = Math.round(t / STEP);
        if (!had.has(k)) had.set(k, fn(k * STEP));
        return had.get(k);
      };
    };
    const a = keep(before);
    const mid = BLEND / 2;
    const here = feet(a(mid));
    let best = null;
    for (const begin of beats) {
      const b = keep((t) => after(t, begin));
      const tries = [[0, 0]];
      if (line) {
        const there = feet(b(mid));
        SIDES.forEach((_, i) => tries.push([0, 1].map((j) => here[i].at[1][j] - there[i].at[1][j])));
      }
      tries.forEach((by) => {
        const cost = slide(mixed(a, (t) => shifted(b(t), by)), STEP) + Math.max(0, Math.hypot(...by) - FAR) * 100 + (begin === beats[0] ? 0 : 1);
        if (!best || cost < best.cost) best = { cost, begin, by };
      });
    }
    if (known.size > 400) known.clear();
    known.set(key, best);
    return best;
  }

  function steady(pose, from, to) {
    const made = DM.Feet.plan((t) => pose(from + t * PER), { seconds: (to - from) / PER, feet: DM.Feet.USUAL, edge: Math.min(0.5, (to - from) / PER / 4) });
    return (p, beat) => made.apply(p, (beat - from) / PER);
  }

  function report(routine, i) {
    const b = routine.blocks[i];
    const of = (r) => slide((t) => DM.Routines.sample(r, b.beat + t));
    // (One of its own, so what is kept for the routine stays.)
    const plain = { ...routine, joins: null, blocks: routine.blocks.slice(Math.max(0, i - 1), i + 1).map((x) => ({ ...x, begin: undefined })) };
    return { slide: of(routine), plain: of(plain), begin: (DM.Routines.places(routine) || [])[i]?.begin || 0 };
  }

  DM.Joins = { fit, steady, slide, report, BLEND };
})();
