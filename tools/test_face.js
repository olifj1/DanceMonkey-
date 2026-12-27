// Checks the face maths without a camera: head turns from the tracker's
// transform, readings -> avatar expression, mirroring, and matching the
// Copy the face targets. Run: node tools/test_face.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = { window: {}, console, Math, Number, Infinity, Float32Array, Array, Object, Set, Map, JSON, String };
vm.createContext(ctx);
for (const f of ['engine/math.js', 'engine/rig.js', 'game/test-poses.js', 'game/head-track.js', 'game/retarget.js', 'game/face.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}
const DM = ctx.window.DM;
const { q, m4 } = DM.Math;
const F = DM.Face;
let failures = 0;
let checks = 0;
const check = (ok, msg) => {
  checks++;
  if (!ok) {
    failures++;
    console.log('FAIL', msg);
  }
};
const deg = (r) => (r * 180) / Math.PI;

// A head turned 20° to the person's left (towards +X in camera space), with the
// transform as the tracker gives it (rotation + a translation in front of the camera).
const turned = m4.fromRT(q.axisAngle([0, 1, 0], (20 * Math.PI) / 180), [0, 0, -40]);
const hq = F.headTurn(Array.from(turned));
const fwd = q.rotate(hq, [0, 0, 1]);
const yaw = deg(Math.atan2(fwd[0], fwd[2]));
check(Math.abs(yaw - 18) < 0.5, `turned 20° left -> avatar head ${yaw.toFixed(1)}° (90% copied)`);
const tr = F.turnReadings(hq);
check(tr.headTurnLeft > 0.7 && tr.headTurnRight === 0, `turn readings ${JSON.stringify(tr)}`);
check(deg(2 * Math.acos(F.headTurn(Array.from(m4.fromRT(q.axisAngle([0, 1, 0], 1.6), [0, 0, 0])))[3])) <= 55.5, 'a big turn is limited to 55°');
check(Math.abs(F.headTurn(null)[3] - 1) < 1e-9, 'no transform -> no turn');
// Looking up.
const up = F.turnReadings(F.headTurn(Array.from(m4.fromRT(q.axisAngle([1, 0, 0], -0.4), [0, 0, 0]))));
check(up.headTiltUp > 0.6, `tilting the head back reads as looking up (${up.headTiltUp.toFixed(2)})`);

// Readings -> expression, and mirroring.
const blend = { eyeBlinkLeft: 0.9, eyeBlinkRight: 0.1, jawOpen: 0.4, mouthSmileLeft: 0.6, mouthSmileRight: 0.8, browDownRight: 0.5 };
const v = F.values(blend, q.ident());
const e = F.expression(v);
check(e.blinkL === 0.9 && e.blinkR === 0.1 && Math.abs(e.smile - 0.7) < 1e-9 && e.jaw === 0.4, `expression ${JSON.stringify(e)}`);
const m = F.mirrorExpression(e);
check(m.blinkL === 0.1 && m.blinkR === 0.9 && m.browDownL === 0.5 && m.browDownR === 0, 'mirroring swaps the sides');

// Targets.
const byId = Object.fromEntries(F.TARGETS.map((t) => [t.id, t]));
const vals = (o) => F.values(o, q.ident());
check(F.match(byId.smile, vals({ mouthSmileLeft: 0.7, mouthSmileRight: 0.6 })).met, 'smile matches');
check(!F.match(byId.smile, vals({ mouthSmileLeft: 0.7, mouthSmileRight: 0.2 })).met, 'half a smile does not');
check(F.match(byId.wink, vals({ eyeBlinkLeft: 0.05, eyeBlinkRight: 0.8 })).met, 'a wink with either eye matches');
check(!F.match(byId.wink, vals({ eyeBlinkLeft: 0.8, eyeBlinkRight: 0.8 })).met, 'both eyes shut is not a wink');
check(F.match(byId.sleepy, vals({ eyeBlinkLeft: 0.8, eyeBlinkRight: 0.8 })).met, 'both eyes shut matches Eyes shut');
check(!F.match(byId.eyebrows, vals({ browOuterUpLeft: 0.6, browOuterUpRight: 0.6, jawOpen: 0.5 })).met, 'eyebrows up with mouth wide open is Surprised, not Eyebrows up');
check(F.match(byId.turn, F.values({}, F.headTurn(Array.from(m4.fromRT(q.axisAngle([0, 1, 0], -0.45), [0, 0, 0]))))).met, 'turning right matches Turn your head');
const partial = F.match(byId.kiss, vals({ mouthPucker: 0.3 }));
check(!partial.met && Math.abs(partial.score - 0.5) < 1e-9, `half-way pucker scores 0.5 (${partial.score})`);
check(F.match(byId.kiss, vals({ mouthPucker: 0.5 }), 0.75).met, 'Easier makes a smaller pucker count');
check(F.TARGETS.every((t) => !F.match(t, vals({})).met), 'a resting face matches no target');

// Smoothing settles.
const sm = new F.Smoother();
let out;
for (let i = 0; i < 12; i++) out = sm.apply({ jawOpen: i < 2 ? 0 : 1 }, q.ident());
check(out.values.jawOpen > 0.97, `smoothing reaches the new value (${out.values.jawOpen.toFixed(3)})`);

console.log(failures ? `${failures} of ${checks} checks failed` : `All ${checks} face checks passed`);
process.exit(failures ? 1 : 0);
