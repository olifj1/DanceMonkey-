// DM.AudioAlign: lining two recordings up by their sound (the two phones both hear the music).
// Each recording becomes an onset curve (rises in loudness, 200 a second, on a log scale so the two
// microphones' levels don't matter); the curves are slid against each other near the clocks' guess and
// the best match wins, refined between frames.
//
//   DM.AudioAlign.envelope(samples, rate) → Float32Array (200 per second)
//   DM.AudioAlign.lag(envA, envB, { hint, window }) → { lag, score, margin }
//        lag: seconds B started after A (a moment at B time t is at A time t + lag)
//        score: the match (0–1); margin: how much better it is than any other place (0–1)
//   DM.AudioAlign.pair(pairId) → Promise<lineup>   lines up a saved two-phone pair and stores
//        lineup = { lag, by: 'sound' | 'clock', score, margin } on both videos
(function () {
  const DM = (window.DM = window.DM || {});
  const FPS = 200;

  function envelope(samples, rate) {
    const hop = rate / FPS;
    const n = Math.floor(samples.length / hop);
    const e = new Float32Array(n);
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * hop);
      const b = Math.min(samples.length, Math.floor((i + 1) * hop));
      let s = 0;
      for (let k = a; k < b; k++) s += samples[k] * samples[k];
      const level = Math.log(1e-6 + s / Math.max(1, b - a));
      e[i] = Math.max(0, level - prev);
      prev = level;
    }
    // Zero mean, unit spread.
    let mean = 0;
    for (const v of e) mean += v;
    mean /= n || 1;
    let sd = 0;
    for (let i = 0; i < n; i++) {
      e[i] -= mean;
      sd += e[i] * e[i];
    }
    sd = Math.sqrt(sd / (n || 1)) || 1;
    for (let i = 0; i < n; i++) e[i] /= sd;
    return e;
  }

  // Correlation of a[i] with b[i − L] over their overlap, for L in frames.
  function corrAt(a, b, L) {
    const from = Math.max(0, L);
    const to = Math.min(a.length, b.length + L);
    if (to - from < FPS) return -1; // under a second of overlap: no
    let s = 0;
    for (let i = from; i < to; i++) s += a[i] * b[i - L];
    return s / (to - from);
  }
  function lag(a, b, { hint = 0, window = 3 } = {}) {
    const lo = Math.round((hint - window) * FPS);
    const hi = Math.round((hint + window) * FPS);
    const scores = [];
    let best = lo;
    for (let L = lo; L <= hi; L++) {
      const c = corrAt(a, b, L);
      scores.push(c);
      if (c > scores[best - lo]) best = L;
    }
    const peak = scores[best - lo];
    // Next best away from the peak (more than 40 ms off).
    let second = -1;
    for (let L = lo; L <= hi; L++) if (Math.abs(L - best) > 8) second = Math.max(second, scores[L - lo]);
    // Refine between frames (a parabola through the peak and its neighbours).
    let fine = best;
    if (best > lo && best < hi) {
      const y0 = scores[best - lo - 1];
      const y1 = peak;
      const y2 = scores[best - lo + 1];
      const d = y0 - 2 * y1 + y2;
      if (d < 0) fine = best + (0.5 * (y0 - y2)) / d;
    }
    return { lag: fine / FPS, score: Math.max(0, peak), margin: peak > 0 ? Math.max(0, (peak - Math.max(0, second)) / peak) : 0 };
  }

  async function pair(pairId) {
    const videos = (await DM.Takes.listVideos()).filter((v) => v.pair && v.pair.id === pairId);
    const a = videos.find((v) => v.pair.view === 1);
    const b = videos.find((v) => v.pair.view === 2 && v.pair.clock !== undefined) || videos.find((v) => v.pair.view === 2);
    if (!a || !b) return null;
    const hint = a.pair.start != null && b.pair.start != null ? (b.pair.start - a.pair.start) / 1000 : 0;
    let lineup = { lag: hint, by: 'clock', score: 0, margin: 0 };
    try {
      const [fa, fb] = await Promise.all([DM.Takes.getVideo(a.id), DM.Takes.getVideo(b.id)]);
      const [da, db] = [await DM.Songs.decode(fa.blob), await DM.Songs.decode(fb.blob)];
      await new Promise((r) => setTimeout(r, 20));
      // The clocks are right to a few tenths of a second (the recorders start a little late, differently on
      // each phone), so search ±0.75 s: wide enough for that, narrow enough to rule out most beats away.
      const r = lag(envelope(da.samples, da.rate), envelope(db.samples, db.rate), { hint, window: 0.75 });
      // Trust the sound only when the match is clear; otherwise keep the clocks' guess.
      if (r.score > 0.15 && r.margin > 0.08) lineup = { lag: r.lag, by: 'sound', score: r.score, margin: r.margin, clockLag: hint };
      else lineup = Object.assign(lineup, { score: r.score, margin: r.margin, soundLag: r.lag });
    } catch (err) {
      lineup.why = String(err.message || err);
    }
    for (const v of [a, b]) await DM.Takes.updateVideo(v.id, { pair: Object.assign({}, v.pair, { lineup }) });
    if (DM.App) DM.App.emit('takes');
    return lineup;
  }

  DM.AudioAlign = { FPS, envelope, lag, pair };
})();
