// Checks the part of a song made ready to repeat (game/loop-sound.js) on made-up sound: its length, no click where it
// goes round, and, slowed down, the pitch kept and the beats where they should be.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ctx = { window: {}, console, Math, Date, Float32Array, Array, Infinity, Promise, setTimeout };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'game/loop-sound.js'), 'utf8'), ctx, { filename: 'game/loop-sound.js' });
const L = ctx.window.DM.LoopSound;
let failures = 0;
let checks = 0;
const check = (ok, msg) => {
  checks++;
  if (!ok) {
    failures++;
    console.log('FAIL', msg);
  }
};
const RATE = 44100;
const make = (seconds, fn) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => fn(i / RATE));
// The biggest step between neighbouring samples, inside and where it goes round.
const steps = (x) => {
  let inside = 0;
  for (let i = 1; i < x.length; i++) inside = Math.max(inside, Math.abs(x[i] - x[i - 1]));
  return { inside, round: Math.abs(x[0] - x[x.length - 1]) };
};
const pitch = (x) => {
  let up = 0;
  for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) up++;
  return up / (x.length / RATE);
};
const loudest = (x, a, b) => {
  let at = 0;
  let m = -1;
  for (let i = Math.max(0, a); i < Math.min(x.length, b); i++) if (Math.abs(x[i]) > m) [m, at] = [Math.abs(x[i]), i];
  return { at, m };
};

(async () => {
  const hum = make(12, (t) => 0.5 * Math.sin(2 * Math.PI * 220.7 * t));
  const [cut] = L.cut([hum], RATE, 2.491, 6.491);
  check(cut.length === 4 * RATE, `length ${cut.length}`);
  let s = steps(cut);
  check(s.round <= s.inside * 1.2, `a click going round: ${s.round} (${s.inside} inside)`);
  check(Math.abs(cut[1000] - hum[Math.round(2.491 * RATE) + 1000]) < 1e-6, 'not the same sound');
  const [late] = L.cut([hum], RATE, 10, 14);
  check(late.length === 4 * RATE && late[3 * RATE] === 0, 'past the end of the song: silence, the length kept');

  for (const speed of [0.5, 0.75, 1.25]) {
    const began = Date.now();
    const [slow] = await L.stretch([cut], RATE, speed);
    check(slow.length === Math.round(cut.length / speed), `${speed}: length ${slow.length}`);
    check(Math.abs(pitch(slow) - 220.7) < 2, `${speed}: pitch ${pitch(slow).toFixed(1)}`);
    s = steps(slow);
    check(s.round <= s.inside * 1.2 && s.inside < steps(cut).inside * 1.6, `${speed}: clicks ${JSON.stringify(s)}`);
    console.log(`${speed}×: 4 s made ready in ${Date.now() - began} ms`);
    // Short drum hits on every beat (120 a minute), over a quiet hum.
    const drums = make(12, (t) => {
      const b = t % 0.5;
      return Math.exp(-b * 60) * Math.sin(2 * Math.PI * 180 * b) + 0.05 * Math.sin(2 * Math.PI * 330 * t);
    });
    const [beat] = await L.stretch(L.cut([drums], RATE, 2, 6), RATE, speed);
    let worst = 0;
    for (let k = 0; k < 8; k++) {
      const want = Math.round(((k * 0.5) / speed) * RATE);
      const hit = loudest(beat, want - 2646, want + 4410);
      check(hit.m > 0.3, `${speed}: beat ${k + 1} is faint (${hit.m.toFixed(2)})`);
      worst = Math.max(worst, Math.abs(hit.at - want) / RATE);
    }
    check(worst < 0.03, `${speed}: a beat is ${(worst * 1000).toFixed(0)} ms out`);
    console.log(`${speed}×: beats within ${(worst * 1000).toFixed(0)} ms`);
  }
  check((await L.stretch([cut], RATE, 0.5, () => true)) === null, 'gives up when it is old');
  console.log(failures ? `${failures} of ${checks} failed` : `All ${checks} loop sound checks passed.`);
  process.exit(failures ? 1 : 0);
})();
