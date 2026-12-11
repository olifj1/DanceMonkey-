// Checks the beat finder on made-up music (clicks at known tempos, with
// off-beat notes and noise) and, if given, a real song file decoded to raw
// 32-bit floats (mono): node tools/test_beat.js [song.f32 rate expectBpm]
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ctx = { window: {}, console, Math, Number, Infinity, Float32Array, Array, Object, JSON };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'game/beat.js'), 'utf8'), ctx, { filename: 'game/beat.js' });
const B = ctx.window.DM.Beat;

let seed = 3;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
let failures = 0;
let checks = 0;
const check = (ok, msg) => {
  checks++;
  if (!ok) {
    failures++;
    console.log('FAIL', msg);
  }
};

// A drum-like track: kick on every beat, quieter hi-hat on the off-beats, a held note and noise.
function track(bpm, offset, seconds, rate = 22050) {
  const s = new Float32Array(seconds * rate);
  const hit = (t, amp, freq, len) => {
    const start = Math.round(t * rate);
    for (let k = 0; k < len * rate && start + k < s.length; k++) {
      s[start + k] += amp * Math.exp(-k / (rate * len * 0.25)) * Math.sin((2 * Math.PI * freq * k) / rate);
    }
  };
  for (let b = 0; offset + (b * 60) / bpm < seconds; b++) {
    const t = offset + (b * 60) / bpm;
    hit(t, 0.8, 60 + 40 * Math.exp(-0), 0.15); // kick
    hit(t + 30 / bpm, 0.25, 6000, 0.04); // off-beat hat
  }
  for (let i = 0; i < s.length; i++) s[i] += 0.1 * Math.sin((2 * Math.PI * 220 * i) / rate) + 0.03 * (rand() * 2 - 1);
  return { s, rate };
}

for (const [bpm, offset] of [[120, 0.3], [128, 0.05], [95, 0.71], [140, 1.2], [104.5, 0.4]]) {
  const { s, rate } = track(bpm, offset, 30);
  const r = B.analyse(s, rate);
  const period = 60 / bpm;
  let phaseErr = Math.abs(((r.offset - offset) % period + period * 1.5) % period - period / 2);
  check(Math.abs(r.bpm - bpm) < 0.3, `${bpm} BPM -> ${r.bpm}`);
  check(phaseErr < 0.03, `${bpm} BPM first beat ${offset}s -> ${r.offset}s (${(phaseErr * 1000).toFixed(0)} ms out)`);
  console.log(`made-up ${bpm} BPM: found ${r.bpm} BPM, first beat ${r.offset}s, confidence ${r.confidence}`);
}

// Tap along at 100 BPM with a little wobble.
const tt = new B.TapTempo();
let got = null;
for (let i = 0; i < 10; i++) got = tt.tap(i * 0.6 + (rand() - 0.5) * 0.03) || got;
check(got && Math.abs(got - 100) < 2, `tapping at 100 BPM -> ${got}`);
check(B.position(120, 0.5, 2.5).beat === 4 && B.position(120, 0.5, 2.5).bar === 1, 'beat position');

if (process.argv[2]) {
  const buf = fs.readFileSync(process.argv[2]);
  const samples = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
  const t0 = Date.now();
  const r = B.analyse(samples, Number(process.argv[3] || 22050));
  console.log(`${path.basename(process.argv[2])}: ${r.bpm} BPM, first beat ${r.offset}s, confidence ${r.confidence} (${Date.now() - t0} ms)`);
  if (process.argv[4]) check(Math.abs(r.bpm - Number(process.argv[4])) < 0.5, `expected about ${process.argv[4]} BPM`);
}

console.log(failures ? `${failures} of ${checks} checks failed` : `All ${checks} beat checks passed`);
process.exit(failures ? 1 : 0);
