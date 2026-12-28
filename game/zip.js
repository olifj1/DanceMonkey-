// Zip files: made without squeezing (what goes in is squeezed already), read whether squeezed or not.
//   await DM.Zip.make([[name, Blob | string]], onProgress?)   a Blob
//   await DM.Zip.open(blob)   Map of name -> () => promise of a Blob
(function () {
  const DM = (window.DM = window.DM || {});
  const TABLE = new Uint32Array(256).map((_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  function crc(bytes, c = 0) {
    c = ~c >>> 0;
    for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return ~c >>> 0;
  }
  const PART = 4 << 20; // big videos are read a bit at a time
  async function crcOf(blob) {
    let c = 0;
    for (let at = 0; at < blob.size; at += PART) c = crc(new Uint8Array(await blob.slice(at, at + PART).arrayBuffer()), c);
    return c;
  }

  // numbers: [size in bytes, value]
  function record(...numbers) {
    const out = new DataView(new ArrayBuffer(numbers.reduce((sum, [n]) => sum + n, 0)));
    let at = 0;
    for (const [n, v] of numbers) {
      if (n === 2) out.setUint16(at, v, true);
      else out.setUint32(at, v, true);
      at += n;
    }
    return out.buffer;
  }

  async function make(files, onProgress = () => {}) {
    const now = new Date();
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const parts = [];
    const list = [];
    let at = 0;
    for (let i = 0; i < files.length; i++) {
      const [name, what] = files[i];
      const blob = what instanceof Blob ? what : new Blob([what]);
      const id = new TextEncoder().encode(name);
      const sum = await crcOf(blob);
      const same = [[2, 20], [2, 0x800], [2, 0], [2, time], [2, date], [4, sum], [4, blob.size], [4, blob.size], [2, id.length], [2, 0]];
      parts.push(record([4, 0x04034b50], ...same), id, blob);
      list.push(record([4, 0x02014b50], [2, 20], ...same, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]), id);
      at += 30 + id.length + blob.size;
      if (at > 0xffff0000) throw new Error('This is too big for one file. Leave the videos out.');
      onProgress((i + 1) / files.length);
    }
    const size = list.reduce((sum, p) => sum + p.byteLength, 0);
    const end = record([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, at], [2, 0]);
    return new Blob([...parts, ...list, end], { type: 'application/zip' });
  }

  async function open(blob) {
    const bad = () => new Error('This isn’t a zip file, or it is damaged.');
    const from = Math.max(0, blob.size - 66000);
    const tail = new DataView(await blob.slice(from).arrayBuffer());
    let e = tail.byteLength - 22;
    while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw bad();
    const count = tail.getUint16(e + 10, true);
    const start = tail.getUint32(e + 16, true);
    const dir = new DataView(await blob.slice(start, start + tail.getUint32(e + 12, true)).arrayBuffer());
    const files = new Map();
    let at = 0;
    for (let i = 0; i < count; i++) {
      if (at + 46 > dir.byteLength || dir.getUint32(at, true) !== 0x02014b50) throw bad();
      const [method, sum, size, idLen, extra, note, where] = [
        dir.getUint16(at + 10, true), dir.getUint32(at + 16, true), dir.getUint32(at + 20, true),
        dir.getUint16(at + 28, true), dir.getUint16(at + 30, true), dir.getUint16(at + 32, true), dir.getUint32(at + 42, true),
      ];
      const name = new TextDecoder().decode(new Uint8Array(dir.buffer, at + 46, idLen));
      files.set(name, async () => {
        const head = new DataView(await blob.slice(where, where + 30).arrayBuffer());
        const data = where + 30 + head.getUint16(26, true) + head.getUint16(28, true);
        let out = blob.slice(data, data + size);
        if (method === 8) out = await new Response(out.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
        else if (method !== 0) throw bad();
        if ((await crcOf(out)) !== sum) throw new Error('This file is damaged: part of it is missing or changed.');
        return out;
      });
      at += 46 + idLen + extra + note;
    }
    return files;
  }

  DM.Zip = { make, open, crc };
})();
