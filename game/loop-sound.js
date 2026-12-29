// A part of a song made ready to repeat without a gap: cut to the exact sample, its end led into its start, and for
// slower practice stretched with its pitch kept. Only numbers in and out, so tools/test_loop_sound.js can check it.
//
//   DM.LoopSound.cut(channels, rate, from, to)    from / to in seconds → one Float32Array per channel. The last few
//                                                 milliseconds fade into what comes just before `from`, so going
//                                                 round is the same as the song simply reaching `from`.
//   await DM.LoopSound.stretch(channels, rate, speed, isOld?)   the same loop lasting 1 / speed as long (null if isOld()
//                                                 said it isn't wanted any more). It lets the screen draw in between.
(function () {
  const DM = (window.DM = window.DM || {});
  const LEAD = 0.008; // seconds of the end that fade into the lead-up to the start

  function cut(channels, rate, from, to) {
    const a = Math.round(from * rate);
    const n = Math.max(1, Math.round((to - from) * rate));
    const lead = Math.min(Math.round(LEAD * rate), n >> 1);
    return channels.map((ch) => {
      const at = (i) => (i >= 0 && i < ch.length ? ch[i] : 0); // past the song's ends: silence, so the length stays right
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = at(a + i);
      for (let i = 0; i < lead; i++) {
        const k = (i + 1) / lead;
        out[n - lead + i] = out[n - lead + i] * (1 - k) + at(a - lead + i) * k;
      }
      return out;
    });
  }

  // Overlapping pieces of the loop laid out further apart (WSOLA). Each piece is moved a little to where it carries on
  // smoothly from the one before. Everything goes round: the last piece overlaps the first, and piece 0 is centred on
  // the start, so the first beat is exactly on time.
  async function stretch(channels, rate, speed, isOld = () => false) {
    const n = channels[0].length;
    const m = Math.max(1, Math.round(n / speed));
    const half = Math.round(rate * 0.025); // half a piece
    const pieces = Math.max(2, Math.round(m / half));
    const reach = Math.round(rate * 0.012); // how far a piece may move
    const step = Math.max(1, Math.round(rate / 11025)); // compare every few samples: enough to line up
    const mod = (i) => ((i % n) + n) % n;
    const mono = new Float32Array(n);
    for (const ch of channels) for (let i = 0; i < n; i++) mono[i] += ch[i];
    const out = channels.map(() => new Float32Array(m));
    const weight = new Float32Array(m);
    // How well a piece centred on `c` carries on from where the last one would have gone (`want`).
    const alike = (c, want) => {
      let ab = 0;
      let aa = 1e-9;
      for (let j = -half; j < half; j += step) {
        const x = mono[mod(c + j)];
        ab += x * mono[mod(want + j)];
        aa += x * x;
      }
      return ab / Math.sqrt(aa);
    };
    let before = 0;
    let rested = Date.now();
    for (let k = 0; k < pieces; k++) {
      const at = Math.round((k * m) / pieces);
      const hop = at - Math.round(((k - 1) * m) / pieces);
      const ideal = Math.round((k * n) / pieces);
      let c = ideal;
      if (k) {
        const want = before + hop;
        const last = k === pieces - 1; // it must also lead into piece 0
        let best = -Infinity;
        for (let d = -reach; d <= reach; d += step) {
          let s = alike(ideal + d, want);
          if (last) s += alike(ideal + d, -(m - at));
          if (s > best) {
            best = s;
            c = ideal + d;
          }
        }
      }
      before = c;
      for (let j = -half; j < half; j++) {
        const w = 0.5 + 0.5 * Math.cos((Math.PI * j) / half);
        const o = (((at + j) % m) + m) % m;
        weight[o] += w;
        for (let ch = 0; ch < channels.length; ch++) out[ch][o] += channels[ch][mod(c + j)] * w;
      }
      if (Date.now() - rested > 8) {
        await new Promise((r) => setTimeout(r, 0));
        if (isOld()) return null;
        rested = Date.now();
      }
    }
    for (const ch of out) for (let i = 0; i < m; i++) if (weight[i] > 1e-3) ch[i] /= weight[i];
    return out;
  }

  DM.LoopSound = { cut, stretch };
})();
