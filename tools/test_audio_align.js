// Lining two recordings up by sound (game/audio-align.js), on made-up music heard by two microphones:
// different delays, levels, tone (one muffled), noise, lengths and sample rates.
//   node tools/test_audio_align.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ctx = { console, Math, Float32Array };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'game/audio-align.js'), 'utf8'), ctx);
const A = ctx.DM.AudioAlign;
let checks = 0;
let failures = 0;
const check = (ok, what) => {
  checks++;
  if (!ok) {
    failures++;
    console.log('FAIL', what);
  }
  if (process.argv.includes('-v')) console.log(ok ? 'ok  ' : 'FAIL', what);
};
let seed = 3;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

// A song: drums at 118 BPM with fills, a bass note per beat, hi-hats, all slightly irregular.
function song(seconds, rate) {
  const out = new Float32Array(Math.floor(seconds * rate));
  const spb = 60 / 118;
  for (let beat = 0; beat * spb < seconds; beat += 0.5) {
    const t0 = beat * spb + (rand() - 0.5) * 0.01;
    const kick = beat % 1 === 0 && (beat % 4 !== 3 || rand() < 0.5);
    const amp = kick ? 0.8 : 0.25 + rand() * 0.2;
    const f = kick ? 60 + rand() * 20 : 4000 + rand() * 3000;
    const len = kick ? 0.25 : 0.05;
    const s0 = Math.floor(t0 * rate);
    for (let k = 0; k < len * rate && s0 + k < out.length; k++) {
      if (s0 + k < 0) continue;
      const t = k / rate;
      out[s0 + k] += amp * Math.exp(-t * (kick ? 18 : 60)) * (kick ? Math.sin(2 * Math.PI * f * t) : rand() * 2 - 1);
    }
  }
  for (let i = 0; i < out.length; i++) out[i] += 0.05 * Math.sin((2 * Math.PI * 220 * i) / rate) * (1 + Math.sin(i / rate));
  return out;
}
// What a microphone records: from `start` seconds into the song, for `seconds`, at `rate`.
function mic(src, srcRate, start, seconds, rate, { gain = 1, muffle = 0, noise = 0.01 } = {}) {
  const out = new Float32Array(Math.floor(seconds * rate));
  let low = 0;
  for (let i = 0; i < out.length; i++) {
    const t = start + i / rate;
    const j = Math.round(t * srcRate);
    let v = j >= 0 && j < src.length ? src[j] : 0;
    low += (v - low) * (1 - muffle);
    out[i] = gain * low + noise * (rand() * 2 - 1);
  }
  return out;
}
const RATE = 22050;
const music = song(40, RATE);
const cases = [
  ['same level, 1.237 s later', 3.0, 4.237, {}, {}, RATE, 0],
  ['quieter and muffled, 0.48 s later', 2.0, 2.48, {}, { gain: 0.2, muffle: 0.85, noise: 0.02 }, RATE, 0.3],
  ['B started first (−0.731 s)', 5.0, 4.269, { noise: 0.05 }, { gain: 3 }, RATE, -0.4],
  ['different sample rates', 1.0, 2.111, {}, { gain: 0.5 }, 16000, 0.5],
  ['noisy room', 6.0, 6.9, { noise: 0.15 }, { noise: 0.15, muffle: 0.5 }, RATE, -0.6],
];
for (const [name, startA, startB, optA, optB, rateB, hintErr] of cases) {
  const a = mic(music, RATE, startA, 20, RATE, optA);
  const b = mic(music, RATE, startB, 18, rateB, optB);
  const want = startB - startA; // B started this much later in the song… so at A time t + lag
  // A moment at song time s is A time s − startA and B time s − startB: A time = B time + (startB − startA).
  const r = A.lag(A.envelope(a, RATE), A.envelope(b, rateB), { hint: want + hintErr, window: 1.5 });
  check(Math.abs(r.lag - want) < 0.006 && r.margin > 0.08, `${name}: ${r.lag.toFixed(4)} s (want ${want.toFixed(4)}), score ${r.score.toFixed(2)}, margin ${r.margin.toFixed(2)}`);
}
// A plain click every half second: many equally good places, so the margin must be small.
{
  const click = new Float32Array(20 * RATE);
  for (let t = 0; t < 20; t += 0.5) for (let k = 0; k < 200; k++) click[Math.floor(t * RATE) + k] = Math.exp(-k / 30) * Math.sin(k);
  const r = A.lag(A.envelope(click, RATE), A.envelope(click.slice(Math.floor(0.3 * RATE)), RATE), { hint: 0, window: 1.5 });
  check(r.margin < 0.08, `a metronome is ambiguous (margin ${r.margin.toFixed(2)})`);
}
// Silence: nothing to match.
{
  const quiet = new Float32Array(10 * RATE).map(() => (rand() - 0.5) * 1e-4);
  const r = A.lag(A.envelope(quiet, RATE), A.envelope(quiet.slice(1000), RATE), { hint: 0.2, window: 1 });
  check(r.margin < 0.15 || r.score < 0.15, `silence gives no clear match (score ${r.score.toFixed(2)}, margin ${r.margin.toFixed(2)})`);
}
console.log(failures ? `${failures} of ${checks} line-up checks failed` : `All ${checks} line-up checks passed`);
process.exit(failures ? 1 : 0);
