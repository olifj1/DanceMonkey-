// DM.QR: making QR codes (byte mode, any version 1–40), plus the pieces reading
// them needs (tables, function patterns, format words, Reed–Solomon over GF(256)).
// Written for Dance Monkey from the QR specification (ISO/IEC 18004), after the
// structure of Project Nayuki's QR Code generator (MIT); no outside files.
//
//   DM.QR.encode(textOrBytes, { ecl: 'M' }) → { version, size, ecl, mask, modules: [[bool]] } (modules[y][x], true = dark)
//   DM.QR.draw(canvas, qr, { px, quiet })  draws it (dark on white, `quiet` modules of white border)
//   Shared with engine/qr-read.js: ECC, BLOCKS, ECL_BITS, rawModules, functionMask, formatWord, versionWord,
//   maskFn, gf (mul, exp, log, div, inv), rsDivisor, rsRemainder, charCountBits
(function () {
  const DM = (window.DM = window.DM || {});

  // [L, M, Q, H] × version (index 0 unused).
  const ECC = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  ];
  const BLOCKS = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
  ];
  const ECL_INDEX = { L: 0, M: 1, Q: 2, H: 3 };
  const ECL_BITS = [1, 0, 3, 2]; // format bits for L, M, Q, H

  // ---- GF(256) with the QR polynomial 0x11D -------------------------------------
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  }
  const gf = {
    exp: EXP,
    log: LOG,
    mul: (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]),
    div: (a, b) => (a === 0 ? 0 : EXP[(LOG[a] + 255 - LOG[b]) % 255]),
    inv: (a) => EXP[255 - LOG[a]],
    pow: (e) => EXP[((e % 255) + 255) % 255], // α^e
  };
  // Generator polynomial (roots α^0 … α^(degree−1)), highest power first, leading 1 left out.
  function rsDivisor(degree) {
    const r = new Array(degree).fill(0);
    r[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < r.length; j++) {
        r[j] = gf.mul(r[j], root);
        if (j + 1 < r.length) r[j] ^= r[j + 1];
      }
      root = gf.mul(root, 0x02);
    }
    return r;
  }
  function rsRemainder(data, divisor) {
    const r = divisor.map(() => 0);
    for (const b of data) {
      const factor = b ^ r.shift();
      r.push(0);
      for (let i = 0; i < r.length; i++) r[i] ^= gf.mul(divisor[i], factor);
    }
    return r;
  }

  // ---- Sizes ---------------------------------------------------------------------------
  function rawModules(ver) {
    let r = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const n = Math.floor(ver / 7) + 2;
      r -= (25 * n - 10) * n - 55;
      if (ver >= 7) r -= 36;
    }
    return r;
  }
  const dataCodewords = (ver, e) => Math.floor(rawModules(ver) / 8) - ECC[e][ver] * BLOCKS[e][ver];
  const charCountBits = (mode, ver) => {
    const i = ver <= 9 ? 0 : ver <= 26 ? 1 : 2;
    return { byte: [8, 16, 16], alnum: [9, 11, 13], numeric: [10, 12, 14], kanji: [8, 10, 12] }[mode][i];
  };
  function alignmentPositions(ver) {
    if (ver === 1) return [];
    const n = Math.floor(ver / 7) + 2;
    const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
    const out = [6];
    for (let pos = ver * 4 + 17 - 7; out.length < n; pos -= step) out.splice(1, 0, pos);
    return out;
  }
  function formatWord(eclIndex, mask) {
    const data = (ECL_BITS[eclIndex] << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    return ((data << 10) | rem) ^ 0x5412;
  }
  function versionWord(ver) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    return (ver << 12) | rem;
  }
  const bit = (x, i) => ((x >>> i) & 1) !== 0;
  const MASKS = [
    (x, y) => (x + y) % 2 === 0,
    (x, y) => y % 2 === 0,
    (x) => x % 3 === 0,
    (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
    (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];

  // A grid with the function patterns drawn (format bits as placeholders) and which modules they are.
  function functionGrid(ver) {
    const size = ver * 4 + 17;
    const modules = Array.from({ length: size }, () => new Array(size).fill(false));
    const isFn = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, dark) => {
      modules[y][x] = dark;
      isFn[y][x] = true;
    };
    for (let i = 0; i < size; i++) {
      set(6, i, i % 2 === 0);
      set(i, 6, i % 2 === 0);
    }
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++)
        for (let dx = -4; dx <= 4; dx++) {
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          const x = cx + dx;
          const y = cy + dy;
          if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
        }
    };
    finder(3, 3);
    finder(size - 4, 3);
    finder(3, size - 4);
    const al = alignmentPositions(ver);
    const n = al.length;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    drawFormat(set, size, 0);
    if (ver >= 7) {
      const bits = versionWord(ver);
      for (let i = 0; i < 18; i++) {
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        set(a, b, bit(bits, i));
        set(b, a, bit(bits, i));
      }
    }
    return { size, modules, isFn };
  }
  // The format word's two copies. `set(x, y, dark)`.
  function drawFormat(set, size, bits) {
    for (let i = 0; i <= 5; i++) set(8, i, bit(bits, i));
    set(8, 7, bit(bits, 6));
    set(8, 8, bit(bits, 7));
    set(7, 8, bit(bits, 8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(bits, i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(bits, i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(bits, i));
    set(8, size - 8, true);
  }
  // The order data modules are filled in: [x, y] pairs.
  function zigzag(size, isFn) {
    const out = [];
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let v = 0; v < size; v++)
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? size - 1 - v : v;
          if (!isFn[y][x]) out.push([x, y]);
        }
    }
    return out;
  }

  // ---- Making a code ---------------------------------------------------------------------
  function toBytes(data) {
    if (typeof data === 'string') return Array.from(new TextEncoder().encode(data));
    return Array.from(data);
  }
  function encode(data, { ecl = 'M', minVersion = 1, mask = -1 } = {}) {
    const bytes = toBytes(data);
    let e = ECL_INDEX[ecl];
    let ver = minVersion;
    for (; ver <= 40; ver++) {
      const need = 4 + charCountBits('byte', ver) + bytes.length * 8;
      if (need <= dataCodewords(ver, e) * 8) break;
    }
    if (ver > 40) throw new Error('Too much to fit in a QR code');
    // Use a stronger level when it still fits in this version.
    for (const better of [1, 2, 3]) {
      if (better > e && 4 + charCountBits('byte', ver) + bytes.length * 8 <= dataCodewords(ver, better) * 8) e = better;
    }
    const bits = [];
    const put = (val, n) => {
      for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    put(4, 4);
    put(bytes.length, charCountBits('byte', ver));
    for (const b of bytes) put(b, 8);
    const capacity = dataCodewords(ver, e) * 8;
    put(0, Math.min(4, capacity - bits.length));
    put(0, (8 - (bits.length % 8)) % 8);
    for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) put(pad, 8);
    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) codewords.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
    const all = interleave(codewords, ver, e);

    const grid = functionGrid(ver);
    const { size, isFn } = grid;
    const order = zigzag(size, isFn);
    let best = null;
    const masks = mask >= 0 ? [mask] : [0, 1, 2, 3, 4, 5, 6, 7];
    for (const m of masks) {
      const mods = grid.modules.map((r) => r.slice());
      order.forEach(([x, y], i) => {
        const dark = i < all.length * 8 ? bit(all[i >>> 3], 7 - (i & 7)) : false;
        mods[y][x] = dark !== MASKS[m](x, y);
      });
      drawFormat((x, y, d) => (mods[y][x] = d), size, formatWord(e, m));
      const score = penalty(mods);
      if (!best || score < best.score) best = { score, mask: m, modules: mods };
    }
    return { version: ver, size, ecl: 'LMQH'[e], mask: best.mask, modules: best.modules };
  }
  // Data codewords → blocks with their error correction, interleaved.
  function blockLayout(ver, e) {
    const numBlocks = BLOCKS[e][ver];
    const eccLen = ECC[e][ver];
    const raw = Math.floor(rawModules(ver) / 8);
    const numShort = numBlocks - (raw % numBlocks);
    const shortLen = Math.floor(raw / numBlocks);
    const blocks = [];
    for (let i = 0; i < numBlocks; i++) blocks.push({ data: shortLen - eccLen + (i < numShort ? 0 : 1), ecc: eccLen });
    return blocks;
  }
  function interleave(data, ver, e) {
    const layout = blockLayout(ver, e);
    const div = rsDivisor(layout[0].ecc);
    const blocks = [];
    let k = 0;
    for (const b of layout) {
      const dat = data.slice(k, k + b.data);
      k += b.data;
      blocks.push({ dat, ecc: rsRemainder(dat, div) });
    }
    const out = [];
    const maxData = Math.max(...layout.map((b) => b.data));
    for (let i = 0; i < maxData; i++) for (const b of blocks) if (i < b.dat.length) out.push(b.dat[i]);
    for (let i = 0; i < layout[0].ecc; i++) for (const b of blocks) out.push(b.ecc[i]);
    return out;
  }

  // Mask penalty (the four rules of the specification).
  function penalty(m) {
    const size = m.length;
    let score = 0;
    let dark = 0;
    const line = (get) => {
      let run = 1;
      for (let i = 1; i <= size; i++) {
        if (i < size && get(i) === get(i - 1)) run++;
        else {
          if (run >= 5) score += 3 + run - 5;
          run = 1;
        }
      }
      // Finder-like 1:1:3:1:1 with four light modules on one side.
      for (let i = 0; i + 6 < size; i++) {
        if (get(i) && !get(i + 1) && get(i + 2) && get(i + 3) && get(i + 4) && !get(i + 5) && get(i + 6)) {
          const lightBefore = [1, 2, 3, 4].every((d) => i - d < 0 || !get(i - d));
          const lightAfter = [7, 8, 9, 10].every((d) => i + d >= size || !get(i + d));
          if (lightBefore || lightAfter) score += 40;
        }
      }
    };
    for (let y = 0; y < size; y++) line((x) => m[y][x]);
    for (let x = 0; x < size; x++) line((y) => m[y][x]);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        if (m[y][x]) dark++;
        if (x + 1 < size && y + 1 < size && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) score += 3;
      }
    const total = size * size;
    score += Math.max(0, Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
    return score;
  }

  function draw(canvas, qr, { px = 0, quiet = 4 } = {}) {
    const n = qr.size + quiet * 2;
    const scale = px || Math.max(1, Math.floor(Math.min(canvas.width, canvas.height) / n));
    canvas.width = canvas.height = n * scale;
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = '#000';
    for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.modules[y][x]) g.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
    return canvas;
  }

  DM.QR = {
    encode,
    draw,
    ECC,
    BLOCKS,
    ECL_BITS,
    ECL_INDEX,
    rawModules,
    dataCodewords,
    charCountBits,
    alignmentPositions,
    functionGrid,
    zigzag,
    blockLayout,
    formatWord,
    versionWord,
    MASKS,
    gf,
    rsDivisor,
    rsRemainder,
  };
})();
