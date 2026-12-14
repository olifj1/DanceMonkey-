// DM.LinkFiles: sending files (videos) over the two-phone link, with progress and resume.
// The receiver drives it: it asks for the byte ranges it is missing (`file-want`), the sender sends
// them in chunks and says when a request is done (`file-sent`); the receiver asks again for anything
// lost, and once it has every byte it puts the file together and says `file-done`. If the link drops
// and the phones link again, the receiver asks for what's still missing (the sender keeps the file
// until it's confirmed).
//
//   DM.LinkFiles.send(blob, meta) → id      (sender)
//   DM.LinkFiles.onFile(fn)                 fn({ id, blob, meta }) when a whole file has arrived (receiver)
//   DM.LinkFiles.onProgress(fn)             fn({ id, dir: 'in' | 'out', done, size, meta })
//   DM.LinkFiles.pending()                  files still coming in: [{ id, done, size, meta }]
// Binary chunks: 8-byte header (transfer number u32, offset u32), then the bytes.
(function () {
  const DM = (window.DM = window.DM || {});
  const CHUNK = 16 * 1024;
  const HIGH_WATER = 1024 * 1024;

  const out = new Map(); // id -> { num, blob, meta, size }
  const inc = new Map(); // id -> { num, size, type, meta, parts: Map(offset → Uint8Array), done }
  const byNum = new Map(); // num -> incoming id
  const fileFns = [];
  const progressFns = [];
  let nextNum = 1 + Math.floor(Math.random() * 1e6);
  const progress = (e) => progressFns.forEach((fn) => fn(e));

  const Files = {
    dropEvery: 0, // tests: drop every nth chunk received, the first time round
    send(blob, meta = {}) {
      const id = `file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const num = nextNum++;
      out.set(id, { num, blob, meta, size: blob.size });
      DM.Link.send({ t: 'file-offer', id, num, size: blob.size, type: blob.type, meta });
      return id;
    },
    onFile: (fn) => fileFns.push(fn),
    onProgress: (fn) => progressFns.push(fn),
    pending: () => [...inc.entries()].map(([id, f]) => ({ id, done: f.done, size: f.size, meta: f.meta })),
    outgoing: () => [...out.keys()],
  };

  // ---- Sending ----------------------------------------------------------------------------
  let sending = Promise.resolve();
  function waitForRoom(ch) {
    if (ch.bufferedAmount < HIGH_WATER) return Promise.resolve();
    return new Promise((ok) => {
      ch.bufferedAmountLowThreshold = HIGH_WATER / 4;
      const go = () => {
        ch.removeEventListener('bufferedamountlow', go);
        clearInterval(poll);
        ok();
      };
      // Some browsers miss the event: check now and then too.
      const poll = setInterval(() => ch.bufferedAmount < HIGH_WATER / 4 && go(), 100);
      ch.addEventListener('bufferedamountlow', go);
    });
  }
  async function sendRanges(id, ranges) {
    const f = out.get(id);
    if (!f) return DM.Link.send({ t: 'file-gone', id });
    let sent = 0;
    for (const [start, end] of ranges) {
      for (let at = start; at < end; at += CHUNK) {
        const ch = DM.Link.channel();
        if (!ch || ch.readyState !== 'open') return;
        await waitForRoom(ch);
        const bytes = new Uint8Array(await f.blob.slice(at, Math.min(end, at + CHUNK)).arrayBuffer());
        const msg = new Uint8Array(8 + bytes.length);
        const dv = new DataView(msg.buffer);
        dv.setUint32(0, f.num);
        dv.setUint32(4, at);
        msg.set(bytes, 8);
        if (!DM.Link.sendBinary(msg.buffer)) return;
        sent += bytes.length;
        progress({ id, dir: 'out', done: Math.min(f.size, start + sent), size: f.size, meta: f.meta });
      }
    }
    DM.Link.send({ t: 'file-sent', id });
  }

  // ---- Receiving ----------------------------------------------------------------------------
  function missing(f) {
    const offsets = [...f.parts.keys()].sort((a, b) => a - b);
    const ranges = [];
    let at = 0;
    for (const o of offsets) {
      if (o > at) ranges.push([at, o]);
      at = Math.max(at, o + f.parts.get(o).length);
    }
    if (at < f.size) ranges.push([at, f.size]);
    return ranges;
  }
  let received = 0;
  function onChunk(buf) {
    const dv = new DataView(buf);
    const num = dv.getUint32(0);
    const offset = dv.getUint32(4);
    const id = byNum.get(num);
    const f = id && inc.get(id);
    if (!f || f.parts.has(offset)) return;
    received++;
    if (Files.dropEvery && !f.retried && received % Files.dropEvery === 0) return;
    const bytes = new Uint8Array(buf, 8);
    f.parts.set(offset, bytes);
    f.done += bytes.length;
    progress({ id, dir: 'in', done: f.done, size: f.size, meta: f.meta });
  }
  function finishOrAsk(id) {
    const f = inc.get(id);
    if (!f) return;
    const gaps = missing(f);
    if (gaps.length) {
      f.retried = true;
      DM.Link.send({ t: 'file-want', id, ranges: gaps });
      return;
    }
    const offsets = [...f.parts.keys()].sort((a, b) => a - b);
    const blob = new Blob(offsets.map((o) => f.parts.get(o)), { type: f.type || 'application/octet-stream' });
    inc.delete(id);
    byNum.delete(f.num);
    DM.Link.send({ t: 'file-done', id });
    fileFns.forEach((fn) => fn({ id, blob, meta: f.meta }));
  }

  DM.Link.on((e) => {
    if (e.type === 'binary') return onChunk(e.data);
    if (e.type === 'state' && e.state === 'open') {
      // Linked again: ask for what is still missing.
      for (const [id, f] of inc) DM.Link.send({ t: 'file-want', id, ranges: missing(f), num: f.num });
      return;
    }
    if (e.type !== 'message') return;
    const m = e.data;
    if (m.t === 'file-offer') {
      if (!inc.has(m.id)) inc.set(m.id, { num: m.num, size: m.size, type: m.type, meta: m.meta || {}, parts: new Map(), done: 0 });
      byNum.set(m.num, m.id);
      progress({ id: m.id, dir: 'in', done: 0, size: m.size, meta: m.meta || {} });
      if (m.size === 0) return finishOrAsk(m.id);
      DM.Link.send({ t: 'file-want', id: m.id, ranges: [[0, m.size]] });
    } else if (m.t === 'file-want') {
      sending = sending.then(() => sendRanges(m.id, m.ranges)).catch((err) => console.warn(err));
    } else if (m.t === 'file-sent') {
      finishOrAsk(m.id);
    } else if (m.t === 'file-done') {
      out.delete(m.id);
      progress({ id: m.id, dir: 'out', done: 1, size: 1, finished: true });
    } else if (m.t === 'file-gone') {
      const f = inc.get(m.id);
      inc.delete(m.id);
      if (f) progress({ id: m.id, dir: 'in', done: f.done, size: f.size, meta: f.meta, gone: true });
    }
  });

  DM.LinkFiles = Files;
})();
