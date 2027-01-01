// Undo and redo, the same everywhere. Nothing has to say that it changed: whatever is being changed now (a "scope") is looked at
// a few times a second, and when it is different and no finger is down, that is a step back that can be taken.
//   DM.Undo.add({ order, when, get, set })   something that can be changed. The first by order whose when() gives a key is the one.
//        when()   a key while it's being changed ('routine-…'), else null. Each key has its own steps, while the app is open
//        get()    all of it, as plain data;   set(data)   put back
//   DM.Undo.buttons()   the two buttons, for a bar or a header: they keep themselves up to date
//   DM.Undo.undo(), redo(), can() → { undo, redo }
(function () {
  const DM = window.DM;
  const { el, iconButton } = DM.UI;
  const MOST = 80;
  const scopes = [];
  const kept = new Map(); // key -> { now, back: [], on: [] }, all as text
  const nodes = new Set();
  const fingers = new Set();
  let touched = false; // by the player, since the last step: what the app tidies up by itself is no step
  let seen = '';

  function find() {
    for (const s of scopes) {
      const key = s.when();
      if (key) return { s, key };
    }
    return null;
  }
  const text = (s) => JSON.stringify(s.get());
  // Take a step if there is one. sure: without waiting to see if it has settled.
  function look(sure = false) {
    const at = find();
    if (!at) return null;
    let k = kept.get(at.key);
    if (!k) {
      if (kept.size > 12) kept.delete(kept.keys().next().value);
      kept.set(at.key, (k = { now: text(at.s), back: [], on: [] }));
      touched = false;
      return { ...at, k };
    }
    const now = text(at.s);
    if (now === k.now) return { ...at, k };
    if (!touched) k.now = now;
    else if (sure || (seen === now && !fingers.size)) {
      k.back.push(k.now);
      if (k.back.length > MOST) k.back.shift();
      k.on = [];
      k.now = now;
      touched = false;
    }
    seen = now;
    return { ...at, k };
  }
  function go(from, to) {
    const at = look(true);
    if (!at || !at.k[from].length) return;
    at.k[to].push(at.k.now);
    at.s.set(JSON.parse(at.k[from].pop()));
    at.k.now = text(at.s);
    touched = false;
    show();
  }

  function show() {
    const at = find();
    const k = at && kept.get(at.key);
    for (const n of nodes) {
      if (!n.isConnected && n.dataset.was) {
        nodes.delete(n);
        continue;
      }
      if (n.isConnected) n.dataset.was = '1';
      const [redo, undo] = n.children;
      if (n.hidden !== !at) n.hidden = !at;
      const some = !!k && k.back.length > 0;
      if (undo.disabled === some) undo.disabled = !some;
      const more = !!k && k.on.length > 0;
      if (redo.hidden === more) redo.hidden = !more;
    }
  }
  function buttons() {
    const n = el('span', 'undo');
    const redo = iconButton('redo', 'Redo', () => go('on', 'back'));
    const undo = iconButton('undo', 'Undo', () => go('back', 'on'));
    n.append(redo, undo);
    n.hidden = true;
    undo.disabled = true;
    redo.hidden = true;
    nodes.add(n);
    requestAnimationFrame(show);
    return n;
  }

  // A new touch: what the last one did is a step of its own.
  window.addEventListener('pointerdown', (e) => {
    look(true);
    fingers.add(e.pointerId);
    touched = true;
  }, true);
  for (const end of ['pointerup', 'pointercancel']) window.addEventListener(end, (e) => fingers.delete(e.pointerId), true);
  for (const what of ['keydown', 'input', 'change']) window.addEventListener(what, () => (touched = true), true);
  document.addEventListener('visibilitychange', () => document.hidden && fingers.clear());
  setInterval(() => {
    if (document.hidden) return;
    look();
    show();
  }, 200);

  DM.Undo = {
    add(scope) {
      scopes.push(scope);
      scopes.sort((a, b) => a.order - b.order);
    },
    buttons,
    undo: () => go('back', 'on'),
    redo: () => go('on', 'back'),
    can() {
      const at = look(true);
      return { undo: !!at && at.k.back.length > 0, redo: !!at && at.k.on.length > 0 };
    },
  };
})();
