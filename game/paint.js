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
//   const p = DM.Paint.piece(canvas, uvs, indices, { trim: '#7a2fd0', keepWhite: true })
//                                           trim: its trim is this hue, not any colour (brown hair with
//                                           purple ties); keepWhite: white and cream parts stay so (soles);
//                                           skin: greys are the scalp between the strands; where hair is thin
//                                           the two are blended, by how much scalp shows
//   p.main, p.trim, p.light                 their usual colours (null if it has none); light: the white parts
//                                           kept by keepWhite, which can still be given a colour
//   p.colours(main, trim, skin, light)      a canvas; null leaves that one as it was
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

  const lightOf = (r, g, b) => Math.round(r * 0.3 + g * 0.59 + b * 0.11);

  // Repaint `from` into `to` (both rgba) with the wanted colours: [r, g, b] or null per zone.
  // byLight: only the paint's light and dark is kept, not its own hues. For cloth: a strong colour has almost
  // none of some channel, and stretching that would show as blotches. Skin keeps its blushes without it.
  function repaint(from, to, zones, usual, wanted, softness = null, byLight = false) {
    // For each zone, a table per channel: what a paint value becomes. Hair is dark, so its
    // shine would blow up on a light colour: its light and dark are drawn in.
    const tables = wanted.map((want, z) => {
      if (!want) return null;
      const soft = softness ? softness[z] : ZONES[z] === 'hair' ? 0.42 : 1;
      return [0, 1, 2].map((k) => {
        const t = new Uint8ClampedArray(256);
        const middle = Math.max(1, byLight ? lightOf(...usual[z]) : usual[z][k]);
        for (let v = 0; v < 256; v++) t[v] = want[k] * (1 - soft + (soft * v) / middle);
        return t;
      });
    });
    for (let i = 0, j = 0; i < zones.length; i++, j += 4) {
      const t = tables[zones[i]];
      if (!t) {
        to[j] = from[j];
        to[j + 1] = from[j + 1];
        to[j + 2] = from[j + 2];
      } else if (byLight) {
        const v = lightOf(from[j], from[j + 1], from[j + 2]);
        to[j] = t[0][v];
        to[j + 1] = t[1][v];
        to[j + 2] = t[2][v];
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
    // Where hair (her brows) meets skin, the paint is a bit of both: those spots, and how much of each is skin.
    const HAIR = ZONES.indexOf('hair');
    const SKIN = ZONES.indexOf('skin');
    const mixed = [];
    const [dark, pale] = [usual[HAIR], usual[SKIN]].map((c) => lightOf(...c));
    if (pale > dark + 20) {
      const near = (i, zone) => {
        for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (zones[i + y * w + x] === zone) return true;
        return false;
      };
      for (let i = 0; i < zones.length; i++) {
        const z = zones[i];
        if ((z !== HAIR && z !== SKIN) || !near(i, z === HAIR ? SKIN : HAIR)) continue;
        const p = base.data.data;
        const v = lightOf(p[i * 4], p[i * 4 + 1], p[i * 4 + 2]);
        mixed.push([i * 4, Math.max(0, Math.min(1, (v - dark) / (pale - dark)))]);
      }
    }
    // Round the eyes, what is left alone starts with a line of paint that is partly skin: how much, by how strong its colour is
    // (lashes and eye whites are plain).
    const rims = [];
    {
      const p = base.data.data;
      const strong = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b);
      const full = Math.max(1, strong(...usual[SKIN]));
      for (let i = w * 4; i < zones.length - w * 4; i++) {
        if (zones[i] !== 0) continue;
        if (![-4, -2, 2, 4, -4 * w, -2 * w, 2 * w, 4 * w].some((d) => zones[i + d] === SKIN)) continue;
        const a = Math.min(1, strong(p[i * 4], p[i * 4 + 1], p[i * 4 + 2]) / full);
        if (a > 0.05) rims.push([i * 4, a]);
      }
    }
    let out = null;
    return {
      zones,
      width: w,
      height: h,
      usual: (zone) => hexOf(usual[ZONES.indexOf(zone)]),
      colours(want) {
        if (!out) out = base.context.createImageData(w, h);
        repaint(base.data.data, out.data, zones, usual, ZONES.map((z) => (z && want[z] ? rgbOf(want[z]) : null)));
        if (want.skin) {
          const skin = rgbOf(want.skin);
          for (const [j, a] of rims) for (let k = 0; k < 3; k++) out.data[j + k] = base.data.data[j + k] + a * (skin[k] - usual[SKIN][k]);
        }
        if (want.hair || want.skin) {
          const hair = want.hair ? rgbOf(want.hair) : usual[HAIR];
          const skin = want.skin ? rgbOf(want.skin) : usual[SKIN];
          for (const [j, a] of mixed) for (let k = 0; k < 3; k++) out.data[j + k] = hair[k] * (1 - a) + skin[k] * a;
        }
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
  const hueOf = ([r, g, b]) => {
    const hi = Math.max(r, g, b);
    const d = hi - Math.min(r, g, b) || 1;
    return 60 * (hi === r ? (g - b) / d : hi === g ? 2 + (b - r) / d : 4 + (r - g) / d);
  };
  // 0: left alone, 1 and 2: cloth and trim, 3: skin.
  function sorter({ trim = null, keepWhite = false, skin = false } = {}) {
    const hue = trim ? hueOf(rgbOf(trim)) : 0;
    return (r, g, b) => {
      if (keepWhite && Math.min(r, g, b) > 110 && Math.max(r, g, b) - Math.min(r, g, b) < 60) return 0;
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      if (skin && ((Math.min(r, g, b) > 70 && spread < 25) || (Math.min(r, g, b) > 130 && spread < 70))) return 3;
      const c = colourful(r, g, b);
      if (!trim || c === 1) return c;
      const off = Math.abs(((hueOf([r, g, b]) - hue + 540) % 360) - 180);
      return off < 40 ? 2 : 1;
    };
  }
  // How much scalp shows through the hair here, 0 to 1. Hair is a strong brown, so little of its paint is blue; the scalp is pale grey.
  const ramp = (a, b, v) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  function scalp(r, g, b) {
    const low = Math.min(r, g, b);
    return ramp(48, 125, low) * ramp(0.42, 0.72, low / Math.max(1, r, g, b));
  }
  function piece(canvas, uvs, indices, options) {
    const sort = sorter(options);
    const w = canvas.width;
    const h = canvas.height;
    const base = pixels(canvas, w, h, true);
    const from = base.data.data;
    // What the piece itself uses: the paint at each triangle's middle.
    const sum = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
    const wrap = (v) => v - Math.floor(v);
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [indices[t] * 2, indices[t + 1] * 2, indices[t + 2] * 2];
      const x = Math.floor(wrap((uvs[a] + uvs[b] + uvs[c]) / 3) * w);
      const y = Math.floor(wrap((uvs[a + 1] + uvs[b + 1] + uvs[c + 1]) / 3) * h);
      const j = (y * w + x) * 4;
      const s = sum[sort(from[j], from[j + 1], from[j + 2])];
      for (let k = 0; k < 3; k++) s[k] += from[j + k];
      s[3] += 1;
    }
    const usual = sum.map((s) => s.slice(0, 3).map((v) => v / Math.max(1, s[3])));
    const main = options || sum[1][3] >= sum[2][3] ? 1 : 2;
    const other = 3 - main;
    // A few odd specks aren't a trim: then all of it is one cloth. A trim the library names may be small (a print).
    const hasTrim = sum[other][3] > (options && options.trim ? 0.008 : 0.03) * (sum[1][3] + sum[2][3]);
    const hasLight = sum[0][3] > 0.008 * (sum[0][3] + sum[1][3] + sum[2][3]);
    const zones = new Uint8Array(w * h).fill(main);
    const several = hasTrim || !!(options && (options.skin || options.keepWhite));
    if (several) for (let i = 0, j = 0; i < zones.length; i++, j += 4) zones[i] = sort(from[j], from[j + 1], from[j + 2]);
    // Dark cloth's folds would blow up on a light colour, so they are drawn in.
    const softness = usual.map((c, z) => (z === 3 ? 0.4 : Math.max(...c) < 90 ? 0.5 : 1));
    const thin = options && options.skin ? new Uint8Array(w * h) : null;
    if (thin) for (let i = 0, j = 0; i < thin.length; i++, j += 4) thin[i] = zones[i] === 3 ? 255 : Math.round(255 * scalp(from[j], from[j + 1], from[j + 2]));
    // Thin hair: the hair's colour, never lighter than the rest of it, over the skin.
    function blend(to, hair, skin) {
      const middle = Math.max(1, lightOf(...usual[main]));
      const pale = Math.max(1, lightOf(...usual[3]));
      const soft = softness[main];
      for (let i = 0, j = 0; i < thin.length; i++, j += 4) {
        const a = thin[i] / 255;
        if (a < 0.02) continue;
        const v = lightOf(from[j], from[j + 1], from[j + 2]);
        const h = 1 - soft + (soft * Math.min(v, v + (middle * 0.8 - v) * Math.min(1, a * 3))) / middle;
        const s = 0.62 + 0.38 * Math.min(1, v / pale);
        for (let k = 0; k < 3; k++) to[j + k] = hair[k] * h * (1 - a) + skin[k] * s * a;
      }
    }
    let out = null;
    return {
      main: hexOf(usual[main]),
      trim: hasTrim ? hexOf(usual[other]) : null,
      light: hasLight ? hexOf(usual[0]) : null,
      colours(wantMain, wantTrim, wantSkin = null, wantLight = null) {
        if (!out) out = base.context.createImageData(w, h);
        const want = [wantLight && hasLight ? rgbOf(wantLight) : null, null, null, wantSkin ? rgbOf(wantSkin) : null];
        if (wantMain) want[main] = rgbOf(wantMain);
        if (wantTrim && hasTrim) want[other] = rgbOf(wantTrim);
        repaint(from, out.data, zones, usual, want, softness, true);
        if (thin && wantSkin) blend(out.data, want[main] || usual[main], want[3]);
        base.context.putImageData(out, 0, 0);
        return base.canvas;
      },
    };
  }

  DM.Paint = { ZONES, open, averages, repaint, piece, colourful, scalp };
})();
