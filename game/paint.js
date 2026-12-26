// Recolouring a character's painted texture: her hair, hair ties, skin, top and leggings.
// A zones picture (tools/paint_zones.py) says what every spot of the paint is. The new
// colour takes the place of a zone's usual colour, keeping its strands, folds and blushes.
//
//   const paint = DM.Paint.open(image, zonesImage)
//   paint.colours({ hair: '#e3b55f', … })   a canvas to use as the texture (missing: as it was)
//   paint.usual(zone)                       a zone's own colour, '#rrggbb'
//
// A piece of clothing needs no zones picture: its cloth and its coloured trim (stripes, piping)
// are told apart by how colourful the paint is.
//   const p = DM.Paint.piece(canvas, uvs, indices)
//   p.main, p.trim                          their usual colours (trim: null if it has none)
//   p.colours(main, trim)                   a canvas; null leaves that one as it was
(function () {
  const DM = (window.DM = window.DM || {});
  const ZONES = ['', 'hair', 'ties', 'skin', 'top', 'legs']; // the picture's values ÷ 40
  const STEP = 40;

  const hexOf = (c) => '#' + c.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
  const rgbOf = (hex) => DM.Renderer.hex(hex).map((x) => x * 255);

  function pixels(image, w, h, smooth) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingEnabled = smooth;
    x.drawImage(image, 0, 0, w, h);
    return { canvas: c, context: x, data: x.getImageData(0, 0, w, h) };
  }

  // Each zone's usual colour: the average of its paint.
  function averages(rgba, zones) {
    const sum = ZONES.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < zones.length; i += 7) {
      const s = sum[zones[i]];
      for (let k = 0; k < 3; k++) s[k] += rgba[i * 4 + k];
      s[3] += 1;
    }
    return sum.map((s) => s.slice(0, 3).map((v) => v / Math.max(1, s[3])));
  }

  // Repaint `from` into `to` (both rgba) with the wanted colours: [r, g, b] or null per zone.
  function repaint(from, to, zones, usual, wanted, softness = null) {
    // For each zone, a table per channel: what a paint value becomes. Hair is dark, so its
    // shine would blow up on a light colour: its light and dark are drawn in.
    const tables = wanted.map((want, z) => {
      if (!want) return null;
      const soft = softness ? softness[z] : ZONES[z] === 'hair' ? 0.42 : 1;
      return [0, 1, 2].map((k) => {
        const t = new Uint8ClampedArray(256);
        for (let v = 0; v < 256; v++) t[v] = want[k] * (1 - soft + (soft * v) / Math.max(1, usual[z][k]));
        return t;
      });
    });
    for (let i = 0, j = 0; i < zones.length; i++, j += 4) {
      const t = tables[zones[i]];
      if (!t) {
        to[j] = from[j];
        to[j + 1] = from[j + 1];
        to[j + 2] = from[j + 2];
      } else {
        to[j] = t[0][from[j]];
        to[j + 1] = t[1][from[j + 1]];
        to[j + 2] = t[2][from[j + 2]];
      }
      to[j + 3] = 255;
    }
  }

  function open(image, zonesImage) {
    const w = image.naturalWidth || image.width;
    const h = image.naturalHeight || image.height;
    const base = pixels(image, w, h, true);
    const zones = new Uint8Array(w * h);
    const marks = pixels(zonesImage, w, h, false).data.data;
    for (let i = 0; i < zones.length; i++) zones[i] = Math.min(ZONES.length - 1, Math.round(marks[i * 4] / STEP));
    const usual = averages(base.data.data, zones);
    let out = null;
    return {
      zones,
      width: w,
      height: h,
      usual: (zone) => hexOf(usual[ZONES.indexOf(zone)]),
      colours(want) {
        if (!out) out = base.context.createImageData(w, h);
        repaint(base.data.data, out.data, zones, usual, ZONES.map((z) => (z && want[z] ? rgbOf(want[z]) : null)));
        base.context.putImageData(out, 0, 0);
        return base.canvas;
      },
      // What the paint is at a texture position (0 to 1).
      at(u, v) {
        const x = Math.max(0, Math.min(w - 1, Math.floor(u * w)));
        const y = Math.max(0, Math.min(h - 1, Math.floor(v * h)));
        return ZONES[zones[y * w + x]];
      },
    };
  }

  // 1: plain (greys, black, white), 2: colourful.
  const colourful = (r, g, b) => {
    const hi = Math.max(r, g, b);
    return hi > 64 && hi - Math.min(r, g, b) > hi * 0.35 ? 2 : 1;
  };
  function piece(canvas, uvs, indices) {
    const w = canvas.width;
    const h = canvas.height;
    const base = pixels(canvas, w, h, true);
    const from = base.data.data;
    // What the piece itself uses: the paint at each triangle's middle.
    const sum = [0, 1, 2].map(() => [0, 0, 0, 0]);
    const wrap = (v) => v - Math.floor(v);
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [indices[t] * 2, indices[t + 1] * 2, indices[t + 2] * 2];
      const x = Math.floor(wrap((uvs[a] + uvs[b] + uvs[c]) / 3) * w);
      const y = Math.floor(wrap((uvs[a + 1] + uvs[b + 1] + uvs[c + 1]) / 3) * h);
      const j = (y * w + x) * 4;
      const s = sum[colourful(from[j], from[j + 1], from[j + 2])];
      for (let k = 0; k < 3; k++) s[k] += from[j + k];
      s[3] += 1;
    }
    const usual = sum.map((s) => s.slice(0, 3).map((v) => v / Math.max(1, s[3])));
    const main = sum[1][3] >= sum[2][3] ? 1 : 2;
    const other = 3 - main;
    // A few odd specks aren't a trim: then all of it is one cloth.
    const hasTrim = sum[other][3] > 0.03 * (sum[1][3] + sum[2][3]);
    const zones = new Uint8Array(w * h).fill(main);
    if (hasTrim) for (let i = 0, j = 0; i < zones.length; i++, j += 4) zones[i] = colourful(from[j], from[j + 1], from[j + 2]);
    // Dark cloth's folds would blow up on a light colour, so they are drawn in.
    const softness = usual.map((c) => (Math.max(...c) < 90 ? 0.5 : 1));
    let out = null;
    return {
      main: hexOf(usual[main]),
      trim: hasTrim ? hexOf(usual[other]) : null,
      colours(wantMain, wantTrim) {
        if (!out) out = base.context.createImageData(w, h);
        const want = [null, null, null];
        if (wantMain) want[main] = rgbOf(wantMain);
        if (wantTrim && hasTrim) want[other] = rgbOf(wantTrim);
        repaint(from, out.data, zones, usual, want, softness);
        base.context.putImageData(out, 0, 0);
        return base.canvas;
      },
    };
  }

  DM.Paint = { ZONES, open, averages, repaint, piece, colourful };
})();
