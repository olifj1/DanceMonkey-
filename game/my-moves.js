// The player's own moves, made from clips (editors/move-maker.js), and the ones published into the app
// (content/moves.json, written by tools/bake_dance.py). Each holds its own copy of the movement: what happens to the clip
// it was made from doesn't touch it. DM.Moves.get finds them all; routines use them like any other move.
//
//   await DM.MyMoves.learnt       older ones know how far they travel (see `learn`)
//   await DM.MyMoves.ready        they are read (a routine's block with one that isn't yet plays as the bounce)
//   DM.MyMoves.list()             [{ id 'move-…', name, beats, colour, hold, mine, app }]: the player's own first.
//                                 mine: kept on this phone; app: it came with the app too, so there is one to go back to
//   await DM.MyMoves.add(move)    keep one (from DM.ClipMove.bake); returns its id
//   await DM.MyMoves.replace(id, move)   the same move danced another way: its name, colour and place in routines stay
//   DM.MyMoves.from(id)           where it was made from (DM.ClipMove.source), or null: made before 0.56.0, or came with the app
//   DM.MyMoves.record(id)         the player's own, as it's kept
//   await DM.MyMoves.rename(id, name), remove(id) (also out of the routines, unless the app has one of the same id)
//   DM.MyMoves.uses(id)           the names of the routines it is in ('' if none)
//   DM.MyMoves.json(id), read(j)  as text for a file (game/publish.js), and back;  inApp(id): as it is in the app, or null
//   event 'moves'                 the list changed
// Kept in IndexedDB, store 'moves': { id, name, created, colour, … } and what DM.ClipMove.bake gives, and `from`
// (only a note for editing it again; it never goes into a published file).
(function () {
  const DM = (window.DM = window.DM || {});
  const COLOURS = ['#fb7185', '#fbbf24', '#34d399', '#38bdf8', '#a78bfa', '#f472b6', '#facc15', '#4ade80', '#22d3ee', '#c084fc'];
  const { tx, req } = DM.DB;
  const emit = () => DM.App && DM.App.emit('moves');
  let mine = [];
  let app = [];

  const as64 = (a) => {
    const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return btoa(s);
  };
  const from64 = (t) => new Int16Array(Uint8Array.from(atob(t), (c) => c.charCodeAt(0)).buffer);
  const FIELDS = ['id', 'name', 'beats', 'hold', 'colour', 'source', 'bones', 'frames'];
  const asJson = (m) => ({ ...Object.fromEntries(FIELDS.map((k) => [k, m[k]])), ...(m.step ? { step: m.step, turn: m.turn || 0 } : {}), ...(m.blend ? { blend: m.blend } : {}), ...(m.path ? { path: m.path } : {}), ...(m.hands ? { hands: m.hands } : {}), ...(m.feet ? { feet: m.feet } : {}), root: as64(m.root), rot: as64(m.rot) });
  const read = (j) => ({ ...j, root: from64(j.root), rot: from64(j.rot) });

  // As DM.Moves wants them. One whose path was changed (`path`, game/path-shape.js) keeps the dancing as it was filmed and
  // is bent when it's danced.
  function bent(m) {
    let made = null;
    const it = () => made || (made = DM.PathShape.loop({ pose: (b) => DM.ClipMove.pose(m, b), beats: m.beats, hold: m.hold, step: m.step, turn: m.turn, blend: m.blend }, m.path));
    return {
      id: m.id, name: m.name, beats: m.beats, colour: m.colour, hold: m.hold,
      get travel() {
        return m.hold ? null : { step: it().step, turn: it().turn, blend: m.blend };
      },
      make: (b) => Object.assign(it().pose(b), { air: 0, absolute: true }),
    };
  }
  const asMove = (m) => (m.path ? bent(m) : { id: m.id, name: m.name, beats: m.beats, colour: m.colour, hold: m.hold, travel: m.step ? { step: m.step, turn: m.turn || 0, blend: m.blend } : null, make: (b) => Object.assign(DM.ClipMove.pose(m, b), { air: 0, absolute: true }) });
  function tell() {
    DM.Moves.setMade([...app, ...mine].map(asMove)); // the player's own version wins
    if (DM.Routines) DM.Routines.stale();
    emit();
  }

  const ready = (async () => {
    const [own, shipped] = await Promise.all([
      tx(['moves'], 'readonly', (t) => req(t.objectStore('moves').getAll())).catch(() => []),
      fetch('content/moves.json').then((r) => (r.ok ? r.json() : null)).then((j) => ((j && j.moves) || []).map(read)).catch(() => []),
    ]);
    mine = (own || []).sort((a, b) => String(b.created).localeCompare(String(a.created)));
    app = shipped;
    tell();
  })();

  const own = (id) => mine.find((m) => m.id === id);
  const built = (id) => app.find((m) => m.id === id);
  const put = (m) => tx(['moves'], 'readwrite', (t) => void t.objectStore('moves').put(m));
  const users = (id) => DM.Routines.list().filter((r) => r.blocks.some((b) => b.moveId === id));

  // Moves from before 0.60.0 don't know how far they travel (`step` missing). Their clip does: the one they are joined to, or
  // the one they turn out to be from. The dancing stays as it was, unless it was made when travel was still evened out
  // (before 0.55.0). null: not found, and not looked for again.
  async function learn() {
    await ready;
    const old = mine.filter((m) => !m.hold && m.step === undefined);
    if (!old.length) return;
    const clips = await DM.Takes.list();
    const left = new Set(old);
    for (const c of clips) {
      const mayBe = [...left].filter((m) => !m.from || m.from.clip === c.id);
      if (!mayBe.length) continue;
      const clip = await DM.Takes.get(c.id).catch(() => null);
      if (!clip) continue;
      const take = { ...clip, hands: null, feet: null }; // as it was filmed
      for (const m of mayBe) {
        const how = m.from ? DM.ClipMove.again(m.from, take) : DM.ClipMove.find(m, take);
        if (!how) continue;
        const again = DM.ClipMove.bake(take, how, m.name);
        const same = again.frames === m.frames && again.root.every((v, i) => Math.abs(v - m.root[i]) < 300);
        Object.assign(m, same ? { step: again.step, turn: again.turn } : again, { from: m.from || DM.ClipMove.source(take, how) });
        left.delete(m);
        await put(m);
      }
      await new Promise((r) => setTimeout(r)); // the screen goes first
    }
    for (const m of left) {
      m.step = null;
      await put(m);
    }
    tell();
  }
  const learnt = new Promise((r) => setTimeout(r, 1500)).then(learn).catch((err) => console.warn('Moves', err));

  DM.MyMoves = {
    learnt,
    ready,
    list: () => [
      ...mine.map((m) => ({ m, mine: true, app: !!built(m.id) })),
      ...app.filter((m) => !own(m.id)).map((m) => ({ m, mine: false, app: true })),
    ].map(({ m, ...more }) => ({ id: m.id, name: m.name, beats: m.beats, colour: m.colour, hold: m.hold, source: m.source, ...more })),
    async add(move) {
      await ready;
      const m = { ...move, id: `move-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, created: new Date().toISOString(), colour: move.colour || COLOURS[mine.length % COLOURS.length] };
      await put(m);
      mine.unshift(m);
      tell();
      return m.id;
    },
    async replace(id, move) {
      const i = mine.findIndex((m) => m.id === id);
      if (i < 0) return;
      const { name, created, colour } = mine[i];
      const m = { ...move, id, name, created, colour };
      await put(m);
      mine[i] = m;
      tell();
    },
    record: (id) => own(id) || null,
    from: (id) => (own(id) && own(id).from) || null,
    async rename(id, name) {
      const m = own(id);
      if (!m) return;
      m.name = name;
      await put(m);
      tell();
    },
    async remove(id) {
      if (!built(id)) {
        for (const r of users(id)) r.blocks = r.blocks.filter((b) => b.moveId !== id);
        DM.Routines.save();
      }
      await tx(['moves'], 'readwrite', (t) => void t.objectStore('moves').delete(id));
      mine = mine.filter((m) => m.id !== id);
      tell();
      if (DM.App) DM.App.emit('routines');
    },
    uses: (id) => users(id).map((r) => `“${r.name}”`).join(' and '),
    json: (id) => (own(id) || built(id) ? asJson(own(id) || built(id)) : null),
    inApp: (id) => (built(id) ? asJson(built(id)) : null),
    read,
  };
})();
