// Reading a .glb model (glTF 2.0, binary): the shapes, their skin and textures.
//
//   DM.GLB.parse(arrayBuffer)
//     → { meshes: [{ name, positions, normals, uvs, joints, weights, indices, colour, image, bone }],
//         skin: { joints: [names], inverseBind: [mat4], extras } | null,
//         nodes: [{ name, parent, translation }], images: [{ mime, bytes }] }
//   DM.GLB.picture(image)  a promise of an <img> ready to upload
// Handles one-file models without Draco or meshopt compression: what our own tools make
// (tools/rig_character.py) and pieces from model makers. Meshes without a skin come out where
// the file's nodes put them. Anything else fails with a plain message.
(function () {
  const DM = (window.DM = window.DM || {});
  const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

  function parse(buffer) {
    const dv = new DataView(buffer);
    if (buffer.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) throw new Error('This isn’t a .glb model.');
    let doc = null;
    let bin = 0;
    for (let at = 12; at + 8 <= buffer.byteLength; ) {
      const length = dv.getUint32(at, true);
      const kind = dv.getUint32(at + 4, true);
      if (kind === 0x4e4f534a) doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, at + 8, length)));
      else if (kind === 0x004e4942 && !bin) bin = at + 8;
      at += 8 + length;
    }
    if (!doc) throw new Error('This model file is damaged.');
    const needs = (doc.extensionsRequired || []).filter((e) => e !== 'KHR_materials_unlit');
    if (needs.length) throw new Error('This model is compressed in a way the app can’t read. Export it without compression.');

    function read(i) {
      const a = doc.accessors[i];
      const v = doc.bufferViews[a.bufferView];
      const Type = TYPES[a.componentType];
      const k = SIZE[a.type];
      const start = bin + (v.byteOffset || 0) + (a.byteOffset || 0);
      const step = v.byteStride || k * Type.BYTES_PER_ELEMENT;
      const out = new Type(a.count * k);
      const src = new Uint8Array(buffer);
      const dst = new Uint8Array(out.buffer);
      const row = k * Type.BYTES_PER_ELEMENT;
      for (let n = 0; n < a.count; n++) dst.set(src.subarray(start + n * step, start + n * step + row), n * row);
      return { data: out, normalised: !!a.normalized };
    }
    const asFloats = ({ data, normalised }) => {
      if (data instanceof Float32Array) return data;
      const top = normalised ? { 1: data instanceof Int8Array ? 127 : 255, 2: data instanceof Int16Array ? 32767 : 65535 }[data.BYTES_PER_ELEMENT] : 1;
      return Float32Array.from(data, (x) => x / top);
    };

    const nodes = (doc.nodes || []).map((n) => ({ name: n.name || '', parent: -1, translation: n.translation || [0, 0, 0] }));
    (doc.nodes || []).forEach((n, i) => (n.children || []).forEach((c) => (nodes[c].parent = i)));

    // Where each node puts its mesh, through its parents.
    const { m4 } = DM.Math;
    const own = (n) => {
      if (n.matrix) return n.matrix;
      const m = m4.fromRT(n.rotation || [0, 0, 0, 1], n.translation || [0, 0, 0]);
      const s = n.scale || [1, 1, 1];
      return m.map((v, k) => (k < 12 ? v * s[k >> 2] : v));
    };
    const world = (i) => (nodes[i].parent < 0 ? own(doc.nodes[i]) : m4.mul(world(nodes[i].parent), own(doc.nodes[i])));

    const meshes = [];
    (doc.nodes || []).forEach((n, i) => {
      if (n.mesh === undefined) return;
      for (const p of doc.meshes[n.mesh].primitives) {
        if (p.mode !== undefined && p.mode !== 4) continue;
        const at = p.attributes;
        const mat = (doc.materials || [])[p.material] || {};
        const pbr = mat.pbrMetallicRoughness || {};
        const positions = asFloats(read(at.POSITION));
        const indices = p.indices === undefined ? Uint32Array.from({ length: positions.length / 3 }, (_, k) => k) : read(p.indices).data;
        const tex = pbr.baseColorTexture;
        const normals = at.NORMAL === undefined ? flatNormals(positions, indices) : asFloats(read(at.NORMAL));
        if (n.skin === undefined) move(world(i), positions, normals, indices);
        meshes.push({
          name: n.name || mat.name || '',
          positions,
          normals,
          uvs: at.TEXCOORD_0 === undefined ? null : asFloats(read(at.TEXCOORD_0)),
          joints: at.JOINTS_0 === undefined ? null : read(at.JOINTS_0).data,
          weights: at.WEIGHTS_0 === undefined ? null : asFloats(read(at.WEIGHTS_0)),
          indices,
          colour: (pbr.baseColorFactor || [1, 1, 1, 1]).slice(0, 3),
          image: tex ? doc.textures[tex.index].source : null,
          node: i,
        });
      }
    });

    let skin = null;
    if (doc.skins && doc.skins.length) {
      const s = doc.skins[0];
      const m = asFloats(read(s.inverseBindMatrices));
      skin = { joints: s.joints.map((j) => nodes[j].name), inverseBind: s.joints.map((_, k) => m.slice(k * 16, k * 16 + 16)), extras: s.extras || {} };
    }
    const images = (doc.images || []).map((im) => {
      const v = doc.bufferViews[im.bufferView];
      return { mime: im.mimeType || 'image/png', bytes: new Uint8Array(buffer, bin + (v.byteOffset || 0), v.byteLength) };
    });
    return { meshes, skin, nodes, images };
  }

  // Put a mesh where its node says, in place. A mirrored one has its triangles turned round again.
  function move(m, P, N, I) {
    if (m.every((v, k) => v === (k % 5 ? 0 : 1))) return;
    const col = [0, 4, 8].map((k) => [m[k], m[k + 1], m[k + 2]]);
    const size = col.map((c) => c[0] * c[0] + c[1] * c[1] + c[2] * c[2] || 1);
    for (let i = 0; i < P.length; i += 3) {
      const p = [P[i], P[i + 1], P[i + 2]];
      const n = [N[i] / size[0], N[i + 1] / size[1], N[i + 2] / size[2]];
      for (let k = 0; k < 3; k++) {
        P[i + k] = col[0][k] * p[0] + col[1][k] * p[1] + col[2][k] * p[2] + m[12 + k];
        N[i + k] = col[0][k] * n[0] + col[1][k] * n[1] + col[2][k] * n[2];
      }
      const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
      for (let k = 0; k < 3; k++) N[i + k] /= l;
    }
    const { v3 } = DM.Math;
    if (v3.dot(v3.cross(col[0], col[1]), col[2]) < 0) for (let t = 0; t < I.length; t += 3) [I[t], I[t + 1]] = [I[t + 1], I[t]];
  }

  // Smooth normals for a mesh that has none.
  function flatNormals(P, I) {
    const N = new Float32Array(P.length);
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3];
      const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
      const v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (const k of [a, b, c]) for (let x = 0; x < 3; x++) N[k + x] += n[x];
    }
    for (let i = 0; i < N.length; i += 3) {
      const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
      for (let x = 0; x < 3; x++) N[i + x] /= l;
    }
    return N;
  }

  function picture({ mime, bytes }) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('The model’s picture couldn’t be read.'));
      };
      img.src = url;
    });
  }

  DM.GLB = { parse, picture };
})();
