// The dancer's paint and the pieces she wears: node tools/test_pieces.js
// Uses the real dancer and the made-up pieces in tools/fixtures/pieces (tools/make_test_pieces.py).
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
global.window = global;
window.DM = {};
for (const f of ['engine/math.js', 'engine/glb.js', 'game/paint.js', 'game/piece-fit.js']) eval(fs.readFileSync(path.join(root, f), 'utf8'));
DM.Renderer = { hex: (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) };
let bad = 0;
let count = 0;
const check = (name, ok, more = '') => {
  count++;
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${name}${more !== '' ? ` (${more})` : ''}`);
};
const read = (f) => {
  const b = fs.readFileSync(path.join(root, f));
  return DM.GLB.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};
const F = DM.PieceFit;

// ---- Paint
const Z = DM.Paint.ZONES;
const from = Uint8ClampedArray.from([60, 35, 28, 255, 120, 80, 60, 255, 240, 235, 245, 255, 10, 20, 30, 255]);
const zones = Uint8Array.from([Z.indexOf('hair'), Z.indexOf('hair'), Z.indexOf('top'), 0]);
const usual = Z.map((z) => (z === 'hair' ? [60, 35, 28] : [240, 235, 245]));
const to = new Uint8ClampedArray(16);
DM.Paint.repaint(from, to, zones, usual, Z.map((z) => (z === 'hair' ? [220, 174, 92] : null)));
check('a zone’s usual colour becomes the new one', Math.abs(to[0] - 220) < 2 && Math.abs(to[1] - 174) < 2 && Math.abs(to[2] - 92) < 2, [...to.slice(0, 3)]);
check('lighter strands stay lighter', to[5] > to[1] && to[6] > to[2]);
check('other zones and the face are left alone', [...to.slice(8)].join() === [...from.slice(8)].join());

// Teal piping to pink: a speck with a little more red mustn't turn blotchy.
const teal = Uint8ClampedArray.from([20, 180, 178, 255, 34, 182, 176, 255]);
const pink = new Uint8ClampedArray(8);
DM.Paint.repaint(teal, pink, Uint8Array.from([1, 1]), [null, [22, 180, 178]], [null, [255, 111, 174]], [1, 1], true);
check('a strong colour is recoloured evenly', Math.abs(pink[0] - pink[4]) < 8 && Math.abs(pink[1] - pink[5]) < 8 && pink[0] > 240, [...pink].join());

// ---- Fitting
const her = read('characters/dancer.glb');
const m = her.meshes[0];
const names = her.skin.joints;
const body = F.body({ ...m, names });
const tops = (w, i) => {
  let b = 0;
  for (let k = 1; k < 4; k++) if (w.weights[i * 4 + k] > w.weights[i * 4 + b]) b = k;
  return names[w.joints[i * 4 + b]];
};
const fitted = {};
for (const [file, slot, dir = 'tools/fixtures/pieces'] of [['skirt', 'legs'], ['loose-top', 'top'], ['boots', 'shoes'], ['bob', 'hair'], ['space-buns', 'hair', 'wardrobe'], ['high-tops', 'shoes', 'wardrobe'], ['faraway', 'legs']]) {
  const mesh = F.join(read(`${dir}/${file}.glb`).meshes);
  const start = F.place(body, mesh, slot);
  const s = F.shape(mesh, start, {});
  const w = F.weights(body, mesh, s.positions, slot);
  fitted[file] = { mesh, start, s, w, box: F.boxOf(s.positions) };
  let sums = true;
  for (let i = 0; i < s.positions.length / 3; i++) sums = sums && Math.abs(w.weights[i * 4] + w.weights[i * 4 + 1] + w.weights[i * 4 + 2] + w.weights[i * 4 + 3] - 1) < 1e-3;
  check(`${file}: every point follows her (weights add up to 1)`, sums);
  check(`${file}: ${file === 'faraway' ? 'brought to her' : 'left where it was made'}`, start.guessed === (file === 'faraway'));
}
const near = (a, b) => a.every((v, k) => Math.abs(v - b[k]) < 0.05);
const far = fitted.faraway.box;
check('a piece in centimetres, off to one side and lying down lands on her legs', near(far.mid, body.box.legs.mid) && Math.abs(far.size[1] - body.box.legs.size[1] * 1.06) < 0.01, far.mid.map((v) => v.toFixed(2)));
const used = (f, fn) => {
  const { s, w } = fitted[f];
  for (let i = 0; i < s.positions.length / 3; i++) if (!fn(tops(w, i), s.positions.subarray(i * 3, i * 3 + 3))) return false;
  return true;
};
check('the skirt never follows an arm or a hand', used('skirt', (b) => /^(hips|spine|upperLeg|lowerLeg)/.test(b)));
check('each boot follows its own foot', used('boots', (b, p) => /^(foot|lowerLeg)/.test(b) && b.endsWith(p[0] > 0 ? '.L' : '.R')));
check('the sleeves follow the arms', !used('loose-top', (b) => !/pperArm/.test(b)));
check('hair follows the head', used('bob', (b) => b === 'head'));
// Between the legs the skirt shares both, with no jump from one point to the next.
{
  const { mesh, w } = fitted.skirt;
  const row = (i) => names.map((n, b) => [0, 1, 2, 3].reduce((sum, k) => sum + (w.joints[i * 4 + k] === b ? w.weights[i * 4 + k] : 0), 0));
  let worst = 0;
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const [a, b] = [row(mesh.indices[t]), row(mesh.indices[t + 1])];
    worst = Math.max(worst, a.reduce((sum, v, k) => sum + Math.abs(v - b[k]), 0) / 2);
  }
  check('the skirt’s cloth doesn’t tear (largest jump between neighbours)', worst < 0.4, worst.toFixed(2));
}
check('the trainers and the space buns sit where they should', fitted['high-tops'].box.lo[1] < -0.01 && fitted['high-tops'].box.hi[1] < 0.2 && fitted['space-buns'].box.lo[1] > 1.25 && Math.abs(fitted['space-buns'].box.mid[0]) < 0.02);
{
  // Under hair her face gives way only a little, and nothing below her head does.
  const u = F.under(body, [{ ...fitted['space-buns'].s, slot: 'hair' }]);
  let most = 0;
  let below = 0;
  for (let i = 0; i < u.positions.length; i += 3) {
    const d = Math.hypot(u.positions[i] - m.positions[i], u.positions[i + 1] - m.positions[i + 1], u.positions[i + 2] - m.positions[i + 2]);
    most = Math.max(most, d);
    if (d > 1e-6 && m.positions[i + 1] < 1.25) below++;
  }
  check('hair doesn’t bend her face or ears', most <= 0.0121 && below === 0, `most ${(most * 1000).toFixed(0)} mm`);
}
{
  // Hair is settled onto her head: nothing at its edge is inside it, and her face, just past the edge, stays where it was.
  for (const file of ['braided-ponytail', 'space-buns']) {
    const mesh = F.join(read(`wardrobe/${file}.glb`).meshes);
    const s = F.shape(mesh, F.place(body, mesh, 'hair', true), {});
    const t0 = Date.now();
    const l = F.lay(body, mesh, s);
    const took = Date.now() - t0;
    const u = F.under(body, [{ ...l, slot: 'hair' }]);
    let sunk = 0;
    let face = 0;
    let most = 0;
    for (let i = 0; i < l.rim.length; i++) {
      const at = l.positions.subarray(i * 3, i * 3 + 3);
      most = Math.max(most, Math.hypot(...[0, 1, 2].map((k) => at[k] - s.positions[i * 3 + k])));
      if (l.rim[i] > 0.004) continue;
      let best = Infinity;
      let ear = Infinity; // the crease behind an ear is out of sight
      let high = 0;
      for (let j = 0; j < m.positions.length / 3; j++) {
        if (body.main[j] !== 'head') continue;
        const d = Math.hypot(at[0] - m.positions[j * 3], at[1] - m.positions[j * 3 + 1], at[2] - m.positions[j * 3 + 2]);
        if (body.thin[j]) {
          ear = Math.min(ear, d);
          continue;
        }
        if (d < best) [best, high] = [d, [0, 1, 2].reduce((sum, k) => sum + (at[k] - m.positions[j * 3 + k]) * m.normals[j * 3 + k], 0)];
      }
      if (best < 0.015 && ear > 0.008) sunk = Math.max(sunk, -high);
    }
    for (let j = 0; j < m.positions.length / 3; j++) {
      if (body.main[j] !== 'head') continue;
      let edge = Infinity;
      for (let i = 0; i < l.rim.length; i++) if (l.rim[i] < 0.004) edge = Math.min(edge, Math.hypot(...[0, 1, 2].map((k) => l.positions[i * 3 + k] - m.positions[j * 3 + k])));
      if (edge < 0.008 || body.thin[j]) face = Math.max(face, Math.hypot(...[0, 1, 2].map((k) => u.positions[j * 3 + k] - m.positions[j * 3 + k])));
    }
    check(`${file}: lies on her head, with no step at the hairline and whole ears`, sunk < 0.002 && face < 0.003 && most < 0.021, `edge at most ${(sunk * 1000).toFixed(1)} mm in, skin there moved ${(face * 1000).toFixed(1)} mm, hair moved ${(most * 1000).toFixed(1)} mm, ${took} ms`);
  }
}
check('thick soles reach below her feet', fitted.boots.box.lo[1] < -0.03);
{
  const u = F.under(body, [fitted['loose-top'].s]);
  let moved = 0;
  let most = 0;
  for (let i = 0; i < u.positions.length; i += 3) {
    const d = Math.hypot(u.positions[i] - m.positions[i], u.positions[i + 1] - m.positions[i + 1], u.positions[i + 2] - m.positions[i + 2]);
    if (d > 1e-6) moved++;
    most = Math.max(most, d);
  }
  check('her body is drawn in a little under a top, and only there', moved > 300 && moved < m.positions.length / 6 && most < 0.008, `${moved} points`);
}
// Real trousers (tools/extract_piece.py), and the same ones standing 7 cm further back.
{
  const mesh = F.join(read('wardrobe/dance-trousers.glb').meshes);
  const back = { ...mesh, positions: mesh.positions.map((v, i) => (i % 3 === 2 ? v - 0.07 : v)) };
  const moved = F.place(body, back, 'legs');
  check('trousers cut from another figure are lined up with her', !moved.guessed && Math.abs(moved.shift[2] - 0.07) < 0.02 && moved.shift[0] === 0 && moved.shift[1] === 0, moved.shift.map((v) => v.toFixed(3)));
  const start = F.place(body, mesh, 'legs', true);
  check('ones already in place are left there', start.scale === 1 && start.shift.every((v) => v === 0));
  const at = F.boxOf(mesh.positions);
  check('the waistband sits at her hips, below her waist', at.hi[1] > 0.92 && at.hi[1] < 0.96 && at.lo[1] > 0.1 && at.lo[1] < 0.13, `${at.lo[1].toFixed(2)} to ${at.hi[1].toFixed(2)} m`);
  const s = F.shape(mesh, start, {});
  const u = F.under(body, [{ ...s, slot: 'legs' }]);
  const { lo, hi } = F.boxOf(s.positions);
  let above = 0;
  let below = 0;
  let most = 0;
  for (let i = 0; i < u.positions.length; i += 3) {
    const d = Math.hypot(u.positions[i] - m.positions[i], u.positions[i + 1] - m.positions[i + 1], u.positions[i + 2] - m.positions[i + 2]);
    if (d > 1e-6 && m.positions[i + 1] > hi[1] - 0.005) above++;
    if (d > 1e-6 && m.positions[i + 1] < lo[1] - 0.01) below++;
    most = Math.max(most, d);
  }
  check('she is pulled in where she stood out of them, but not above the waistband or below the cuffs', above === 0 && below === 0 && most > 0.0065 && most <= 0.0451, `above ${above}, below ${below}, most ${(most * 100).toFixed(1)} cm`);
}
// Real tops: every sleeve hem goes with its arm, and the hem at her waist doesn't.
for (const [name, sleeve] of [['varsity-jacket', 0.36], ['flash-tee', 0.2]]) {
  const mesh = F.join(read(`wardrobe/${name}.glb`).meshes);
  const w = F.weights(body, mesh, mesh.positions, 'top');
  const arm = (i) => [0, 1, 2, 3].reduce((s, k) => s + (/Arm|hand/.test(body.names[w.joints[i * 4 + k]]) ? w.weights[i * 4 + k] : 0), 0);
  let least = 1;
  let waist = 0;
  for (let i = 0; i < mesh.positions.length / 3; i++) {
    const x = Math.abs(mesh.positions[i * 3]);
    if (x > sleeve) least = Math.min(least, arm(i));
    if (x < 0.06 && mesh.positions[i * 3 + 1] < 1) waist = Math.max(waist, arm(i));
  }
  check(`${name}: sleeves go with her arms, the waist with her body`, least > 0.8 && waist < 0.1, `${least.toFixed(2)}, ${waist.toFixed(2)}`);
}
{
  const lib = JSON.parse(fs.readFileSync(path.join(root, 'wardrobe/library.json'), 'utf8')).pieces;
  const wrong = lib.filter((p) => F.join(read(p.file.split('?')[0]).meshes).indices.length / 3 !== p.triangles);
  check('the library lists every piece’s size rightly', wrong.length === 0, wrong.map((p) => p.id).join());
}
// Cloth and trim are told apart.
check('hair is hair, scalp is scalp, thin hair between', DM.Paint.scalp(110, 60, 40) < 0.02 && DM.Paint.scalp(40, 22, 18) === 0 && DM.Paint.scalp(190, 185, 185) > 0.98 && DM.Paint.scalp(130, 95, 82) > 0.15 && DM.Paint.scalp(130, 95, 82) < 0.85);
check('greys are cloth, colours are trim', DM.Paint.colourful(40, 38, 44) === 1 && DM.Paint.colourful(5, 2, 9) === 1 && DM.Paint.colourful(240, 238, 245) === 1 && DM.Paint.colourful(160, 75, 220) === 2);
const grown = F.boxOf(F.shape(fitted.skirt.mesh, fitted.skirt.start, { size: 1.5, y: 0.1 }).positions);
check('size and moves work about the piece’s middle', Math.abs(grown.size[0] / fitted.skirt.box.size[0] - 1.5) < 0.01 && Math.abs(grown.mid[1] - fitted.skirt.box.mid[1] - 0.1) < 1e-3);
{
  // 40,000 loose triangles: more points than one mesh can hold.
  const all = Uint32Array.from({ length: 120000 }, (_, i) => i);
  const parts = F.split(0, all.length, all);
  check('a big model is cut into drawable parts', parts.length === 2 && parts.every((p) => p.points.length <= 65535) && parts.reduce((n, p) => n + p.indices.length, 0) === 120000);
}
console.log(`${count - bad} of ${count} passed`);
process.exit(bad ? 1 : 0);
