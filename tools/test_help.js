// The explanations (editors/help.js): every “i” has one, every one is used, all in the same shape, and short.   node tools/test_help.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
global.window = global;
eval(fs.readFileSync(path.join(root, 'editors/help.js'), 'utf8'));
let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${name} ${more}`);
};
const src = fs.readdirSync(path.join(root, 'editors')).filter((f) => f !== 'help.js').map((f) => fs.readFileSync(path.join(root, 'editors', f), 'utf8')).join('\n');
const ids = Object.keys(DM.Help);
// Put together from a track's name: the curve tracks and the ones beside the moves.
const made = ['turns', 'speeds', 'add-lights', 'add-cams', 'usual-lights', 'usual-cams'];
const unused = ids.filter((id) => !made.includes(id) && !src.includes(`'${id}'`));
check('every explanation is used', !unused.length, unused.join(', '));
const asked = [...src.matchAll(/(?:\bi?about: |\binfo\()'([\w-]+)'/g), ...src.matchAll(/^.*\babout\(.*$/gm)].flatMap((m) => m[1] || []);
check('every “i” has one', asked.length > 10 && asked.every((id) => ids.includes(id)), asked.filter((id) => !ids.includes(id)).join(', '));
const all = ids.map((id) => [id, DM.Help[id]]);
const text = ([, h]) => [h.title, h.text, h.tip || '', ...(h.list || []).flat()].join(' ');
check('all in the same shape', all.every(([, h]) => h.title && /[.]$/.test(h.text) && (!h.tip || /[.]$/.test(h.tip)) && (h.list || []).every(([a, b]) => a && !/[.]$/.test(a) && /[.]$/.test(b))), all.filter(([, h]) => !/[.]$/.test(h.text)).map(([id]) => id).join());
check('short', all.every((x) => text(x).split(' ').length <= 95), all.filter((x) => text(x).split(' ').length > 95).map(([id]) => id).join());
check('no dancer is called she or he', !all.some((x) => /\b(she|her|hers|he|his|him)\b/i.test(text(x))));
console.log(bad ? `${bad} failed` : 'All good.');
process.exit(bad ? 1 : 0);
