// Cues: what changes at a place in the dance besides the moves. Each kind has its own track in a routine, beside
// `blocks`: a list of { id, beat, beats, fade } in beats from the song's first beat, in order, never overlapping.
//   routine.lights   id: a saved light (game/lights.js). In the gaps the dance's own lights are on.
//                    A light deleted since leaves { name, lighting } in the block, so the dance looks the same.
// fade: how many beats it takes to come in (0: a straight cut); a gap after it comes back as gently.
//
//   routine.cams     id: a saved camera (game/shots.js). In the gaps Dance cam looks from the front.
//
//   DM.Cues.TRACKS                    the names of the tracks: ['lights', 'cams']
//   DM.Cues.at(list, beat)            { index, block (null in a gap), prev (what was there before; null: a gap), t (0 to 1: how far it has come in) }
//   DM.Cues.place(list, block)        put a block in: what it covers is cut back or goes
//   DM.Cues.tidy(list)
//   DM.Cues.lightsAt(routine, beat)   null when the dance's own lights are on, or { key, lighting() }: key changes when the lighting does
//   DM.Cues.mixLighting(a, b, t)
(function () {
  const DM = (window.DM = window.DM || {});
  const TRACKS = ['lights', 'cams'];
  const FADE = 1;
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => t * t * (3 - 2 * t);

  function tidy(list) {
    const out = list.filter((b) => b && b.beats > 0).sort((a, b) => a.beat - b.beat);
    for (const b of out) {
      b.beat = Math.max(0, Math.round(b.beat * 4) / 4);
      b.beats = Math.max(1, Math.round(b.beats * 4) / 4);
      if (b.fade === undefined) b.fade = FADE;
    }
    for (let i = 0; i + 1 < out.length; i++) {
      const [b, next] = [out[i], out[i + 1]];
      if (b.beat + b.beats <= next.beat) continue;
      b.beats = Math.max(1, next.beat - b.beat);
      if (b.beat + b.beats > next.beat) next.beat = b.beat + b.beats;
    }
    return out;
  }

  function place(list, block) {
    const [from, to] = [block.beat, block.beat + block.beats];
    const out = [block];
    for (const b of list) {
      if (b === block) continue;
      const end = b.beat + b.beats;
      if (end <= from || b.beat >= to) out.push(b);
      else {
        // A bit after the new one goes on from there, without fading in again.
        if (end > to) out.push(Object.assign({}, b, { beat: to, beats: end - to }));
        if (b.beat < from) out.push(Object.assign(b, { beats: from - b.beat }));
      }
    }
    return tidy(out);
  }

  // Where a block can go without touching the others: the place nearest to `want` where it fits whole, or null. way: only
  // later (1) or earlier (-1) than it is now. Over the others and into the next empty space, if that is nearer.
  function spot(list, block, want, end = Infinity, way = 0) {
    let best = null;
    let from = 0;
    for (const b of [...list.filter((x) => x !== block).sort((x, y) => x.beat - y.beat), { beat: Math.max(end, block.beat + block.beats), beats: 0 }]) {
      const to = b.beat - block.beats;
      if (to >= from) {
        const at = Math.max(from, Math.min(to, want));
        if ((!way || (at - block.beat) * way > 0) && (best === null || Math.abs(at - want) < Math.abs(best - want))) best = at;
      }
      from = Math.max(from, b.beat + b.beats);
    }
    return best;
  }

  function at(list, beat) {
    beat = Math.max(0, beat); // the bit of the song before its first beat already has what's there at that beat
    let i = -1;
    for (let k = 0; k < list.length && list[k].beat <= beat; k++) i = k;
    const b = i >= 0 ? list[i] : null;
    if (!b) return { index: -1, block: null, prev: null, t: 1 };
    const inside = beat < b.beat + b.beats;
    const since = beat - (inside ? b.beat : b.beat + b.beats);
    // At the very start there is nothing to come in from: it's there from the first sound.
    const t = inside && b.beat <= 0 ? 1 : b.fade > 0 ? ease(Math.min(1, since / b.fade)) : 1;
    if (!inside) return { index: i, block: null, prev: b, t };
    const before = list[i - 1];
    return { index: i, block: b, prev: before && before.beat + before.beats >= b.beat ? before : null, t };
  }

  // ---- Lights ---------------------------------------------------------------------------
  const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const mixHex = (a, b, t) => {
    const B = parts(b);
    return '#' + parts(a).map((v, i) => Math.round(lerp(v, B[i], t)).toString(16).padStart(2, '0')).join('');
  };
  function mixLighting(a, b, t) {
    if (t <= 0) return a;
    if (t >= 1) return b;
    const near = t < 0.5 ? a : b;
    const out = Object.assign({}, near, { ambient: lerp(a.ambient, b.ambient, t) });
    for (const k of ['ambientColour', 'backdrop', 'ring']) out[k] = mixHex(a[k], b[k], t);
    out.lights = a.lights.map((l) => {
      const to = b.lights.find((x) => x.id === l.id);
      if (!to) return l;
      const m = Object.assign({}, t < 0.5 ? l : to, { on: l.on || to.on });
      m.brightness = lerp(l.on ? l.brightness : 0, to.on ? to.brightness : 0, t);
      m.colour = mixHex(l.on ? l.colour : to.colour, to.on ? to.colour : l.colour, t);
      for (const k of ['beam', 'softness']) m[k] = lerp(l[k], to[k], t);
      for (const k of ['pos', 'aim']) m[k] = l[k].map((v, i) => lerp(v, to[k][i], t));
      return m;
    });
    return out;
  }
  const lightingOf = (block, routine) => (!block ? DM.StageSetup.of(routine).lighting
    : block.lighting ? Object.assign(DM.LightingData.complete(block.lighting), { ring: block.lighting.ring || DM.Looks.get('neon').ring }) : DM.Lights.lighting(block.id));

  function lightsAt(routine, beat) {
    const list = routine.lights;
    if (!list || !list.length) return null;
    const { index, block, prev, t } = at(list, beat);
    if (!block && (!prev || t >= 1)) return null;
    const step = Math.round(t * 60) / 60;
    return {
      key: `${routine.id}|${index}|${block ? 1 : 0}|${step}`,
      lighting: () => (step >= 1 ? lightingOf(block, routine) : mixLighting(lightingOf(prev, routine), lightingOf(block, routine), step)),
    };
  }

  DM.Cues = { spot, TRACKS, FADE, tidy, place, at, lightsAt, mixLighting };
})();
