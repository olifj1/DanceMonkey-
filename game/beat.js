// Finding the beat of a song: its tempo (beats per minute) and where the
// first beat falls, from the sound alone.
//
// DM.Beat.analyse(samples, sampleRate) -> { bpm, offset, confidence }
//   samples: one channel (Float32Array). offset: seconds to the first beat.
// DM.Beat.TapTempo: tap along to set or check the tempo by hand.
//
// How: the song is cut into short slices; a slice that is suddenly louder
// than the one before (a drum hit, a strummed chord) scores highly. Those
// scores repeat at the beat, so comparing the list with itself shifted
// (autocorrelation) peaks at the beat length. Dance music usually sits
// between 90 and 150 beats a minute, so tempos there are slightly preferred,
// which settles "is it 60 or 120?". The tempo is then fine-tuned over the
// whole song, and the first beat is where the beats line up with the hits.
(function () {
  const DM = (window.DM = window.DM || {});

  const HOP = 0.01; // seconds per slice
  const MIN_BPM = 60;
  const MAX_BPM = 200;
  const PREFERRED = 120; // centre of the tempo preference
  const PREF_WIDTH = 0.9; // in octaves

  // Loudness rises, slice by slice: the "onset" list. Returns the list and the
  // exact length of a slice in seconds.
  function onsets(samples, rate) {
    const hop = Math.max(1, Math.round(rate * HOP));
    const win = hop * 2;
    const n = Math.max(0, Math.floor((samples.length - win) / hop));
    // The bass (kick drums) marks the beat most reliably; the whole sound adds
    // the rest. A one-pole filter keeps just the bass.
    const bass = new Float32Array(samples.length);
    const a = 1 - Math.exp((-2 * Math.PI * 150) / rate);
    let y = 0;
    for (let k = 0; k < samples.length; k++) {
      y += a * (samples[k] - y);
      bass[k] = y;
    }
    const energy = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let lo = 0;
      let all = 0;
      const start = i * hop;
      for (let k = start; k < start + win; k++) {
        lo += bass[k] * bass[k];
        all += samples[k] * samples[k];
      }
      energy[i] = Math.log(1e-9 + lo) + 0.5 * Math.log(1e-9 + all);
    }
    const flux = new Float32Array(n);
    for (let i = 1; i < n; i++) flux[i] = Math.max(0, energy[i] - energy[i - 1]);
    // Take away the local average so only stand-out hits count.
    const out = new Float32Array(n);
    const half = Math.round(0.25 / HOP);
    let sum = 0;
    for (let i = 0; i < Math.min(n, half); i++) sum += flux[i];
    for (let i = 0; i < n; i++) {
      const add = i + half;
      const drop = i - half - 1;
      if (add < n) sum += flux[add];
      if (drop >= 0) sum -= flux[drop];
      const count = Math.min(n - 1, i + half) - Math.max(0, i - half) + 1;
      out[i] = Math.max(0, flux[i] - sum / count);
    }
    return { o: out, step: hop / rate };
  }

  // How strongly the onsets repeat every `lag` slices (fractional lags allowed).
  function repeatAt(o, lag) {
    const L = Math.floor(lag);
    const f = lag - L;
    let s = 0;
    for (let i = 0; i + L + 1 < o.length; i++) s += o[i] * (o[i + L] * (1 - f) + o[i + L + 1] * f);
    return s;
  }

  // How well beats every `period` slices starting at `phase` land on hits.
  function comb(o, period, phase) {
    let s = 0;
    let n = 0;
    for (let x = phase; x < o.length - 1; x += period) {
      const i = Math.floor(x);
      const f = x - i;
      // Allow a slice either way for slightly loose playing.
      const v = Math.max(o[i] * (1 - f) + o[i + 1] * f, o[Math.max(0, i - 1)] * 0.7, o[Math.min(o.length - 1, i + 2)] * 0.7);
      s += v;
      n++;
    }
    return n ? s / n : 0;
  }

  function bestPhase(o, period) {
    let best = 0;
    let bestScore = -1;
    for (let p = 0; p < period; p += 0.5) {
      const sc = comb(o, period, p);
      if (sc > bestScore) {
        bestScore = sc;
        best = p;
      }
    }
    return { phase: best, score: bestScore };
  }

  function analyse(samples, rate) {
    const { o, step } = onsets(samples, rate);
    if (o.length < 2 / step) return { bpm: 120, offset: 0, confidence: 0 };
    const lagOf = (bpm) => 60 / bpm / step;
    // 1. Coarse tempo: autocorrelation over the allowed range, with the preference.
    let best = PREFERRED;
    let bestScore = -Infinity;
    const scores = [];
    for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += 0.5) {
      const r = repeatAt(o, lagOf(bpm));
      const pref = Math.exp(-0.5 * Math.pow(Math.log2(bpm / PREFERRED) / PREF_WIDTH, 2));
      const sc = r * pref;
      scores.push(r);
      if (sc > bestScore) {
        bestScore = sc;
        best = bpm;
      }
    }
    // 2. Fine tempo: which nearby tempo keeps beats on the hits for the whole song.
    let fine = best;
    let fineScore = -1;
    for (let bpm = best - 1.5; bpm <= best + 1.5; bpm += 0.02) {
      const { score } = bestPhase(o, lagOf(bpm));
      if (score > fineScore) {
        fineScore = score;
        fine = bpm;
      }
    }
    // Most songs are a whole number of beats a minute: snap if it fits as well.
    const whole = Math.round(fine);
    const wholeFit = bestPhase(o, lagOf(whole)).score;
    if (Math.abs(whole - fine) < 0.35 && wholeFit >= fineScore * 0.97) fine = whole;
    // 3. Where the first beat is.
    const period = lagOf(fine);
    const { phase, score } = bestPhase(o, period);
    // Confidence: how much the beats stand out from beats placed half-way between.
    const off = comb(o, period, (phase + period / 2) % period);
    const confidence = Math.max(0, Math.min(1, (score - off) / (score + 1e-9)));
    return { bpm: Math.round(fine * 100) / 100, offset: Math.round(phase * step * 1000) / 1000, confidence: Math.round(confidence * 100) / 100 };
  }

  // Tap along: give it the time of each tap (seconds); it gives the tempo once
  // there are enough taps. Taps more than 2 s apart start again.
  function TapTempo() {
    this.taps = [];
  }
  TapTempo.prototype.tap = function (t) {
    if (this.taps.length && t - this.taps[this.taps.length - 1] > 2) this.taps = [];
    this.taps.push(t);
    if (this.taps.length > 16) this.taps.shift();
    if (this.taps.length < 4) return null;
    // Straight-line fit of tap number against time gives the steadiest tempo.
    const n = this.taps.length;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    this.taps.forEach((y, x) => {
      sx += x;
      sy += y;
      sxx += x * x;
      sxy += x * y;
    });
    const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    return slope > 0 ? Math.round((60 / slope) * 10) / 10 : null;
  };

  // Beat position at a song time: { beat (counting from 0 at the first beat), bar, inBar (0..3) }.
  function position(bpm, offset, time) {
    const beat = ((time - offset) * bpm) / 60;
    const whole = Math.floor(beat);
    return { beat, bar: Math.floor(whole / 4), inBar: ((whole % 4) + 4) % 4 };
  }

  DM.Beat = { analyse, onsets, TapTempo, position };
})();
