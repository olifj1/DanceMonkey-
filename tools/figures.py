"""Shared by the makers' tools: reading and writing one-mesh .glb figures, and matching one figure's
body to another's. Model makers scale every figure to the same height, so hair or thick soles change
the size of everything else; matching the bodies finds the true size and place."""
import io, json, struct
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree

def load(path):
    """positions, normals, uvs, triangles, colour picture"""
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    g = json.loads(b[20:20 + n]); B = b[28 + n:]
    def acc(i):
        a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]
        k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
        return np.frombuffer(B, {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']], a['count'] * k, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, k)
    p = g['meshes'][0]['primitives'][0]
    v = g['bufferViews'][g['images'][g['textures'][g['materials'][p.get('material', 0)]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]['bufferView']]
    im = Image.open(io.BytesIO(B[v.get('byteOffset', 0):][:v['byteLength']])).convert('RGB')
    return [acc(p['attributes'][k]).astype(float) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0')] + [acc(p['indices']).reshape(-1, 3).astype(int), im]

def paint_at(im, uv):
    a = np.asarray(im).astype(int)
    h, w = a.shape[:2]
    return a[np.clip((uv[:, 1] % 1 * h).astype(int), 0, h - 1), np.clip((uv[:, 0] % 1 * w).astype(int), 0, w - 1)]

def where_is(P, UV, I, size):
    """For every spot of a size × size picture, the point of the surface it is on (nan: none)."""
    out = np.full((size, size, 3), np.nan)
    for t in I:
        a, b, c = UV[t] * size
        x0, y0 = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1, 0)
        x1, y1 = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1, size)
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9 or x1 <= x0 or y1 <= y0: continue
        yy, xx = np.mgrid[y0:y1, x0:x1] + 0.5
        v = ((xx - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (yy - a[1])) / d
        w = ((b[0] - a[0]) * (yy - a[1]) - (xx - a[0]) * (b[1] - a[1])) / d
        k = (v >= -0.05) & (w >= -0.05) & (v + w <= 1.05)
        out[y0:y1, x0:x1][k] = ((1 - v - w)[..., None] * P[t[0]] + v[..., None] * P[t[1]] + w[..., None] * P[t[2]])[k]
    return out

def paint_over(a, bad, good):
    """The spots `bad` of a picture take the colour of the nearest `good` spot."""
    _, (iy, ix) = distance_transform_edt(~good, return_indices=True)
    a = a.copy(); a[bad] = a[iy, ix][bad]
    return a

def match(S, SN, H, HN, s=0.955, t=(0, 0, 0.0), scale=True, keep=0.7, rounds=80):
    """Scale and shift that put the points S (with normals SN) on the body H: nearest points, the best `keep` of them."""
    t, tree = np.array(t, float), cKDTree(H)
    for _ in range(rounds):
        d, j = tree.query(S * s + t)
        ok = (d <= np.quantile(d, keep)) & ((SN * HN[j]).sum(1) > 0.6)
        a, b = S[ok], H[j[ok]]
        ma, mb = a.mean(0), b.mean(0)
        if scale: s = ((a - ma) * (b - mb)).sum() / ((a - ma) ** 2).sum()
        t = mb - s * ma
    off = np.sqrt((((a * s + t) - b) ** 2).sum(1).mean())
    print(f'size {s:.4f}, moved {np.round(t * 100, 1)} cm, agree to {off * 1000:.1f} mm')
    return s, t

def save(path, V, tris, im, by):
    """V: position, normal, uv in columns"""
    png = io.BytesIO(); im.save(png, 'PNG')
    parts = [V[:, :3].astype('<f4').tobytes(), V[:, 3:6].astype('<f4').tobytes(), V[:, 6:8].astype('<f4').tobytes(), tris.astype('<u4').tobytes(), png.getvalue()]
    views, blob = [], b''
    for p in parts:
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(p)}); blob += p + b'\0' * (-len(p) % 4)
    acc = lambda i, c, n, t: {'bufferView': i, 'componentType': c, 'count': n, 'type': t}
    doc = {'asset': {'version': '2.0', 'generator': by}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0}],
           'meshes': [{'primitives': [{'attributes': {'POSITION': 0, 'NORMAL': 1, 'TEXCOORD_0': 2}, 'indices': 3, 'material': 0}]}],
           'materials': [{'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}}}], 'textures': [{'source': 0}],
           'images': [{'bufferView': 4, 'mimeType': 'image/png'}], 'buffers': [{'byteLength': len(blob)}], 'bufferViews': views,
           'accessors': [{**acc(0, 5126, len(V), 'VEC3'), 'min': V[:, :3].min(0).tolist(), 'max': V[:, :3].max(0).tolist()}, acc(1, 5126, len(V), 'VEC3'), acc(2, 5126, len(V), 'VEC2'), acc(3, 5125, tris.size, 'SCALAR')]}
    h = json.dumps(doc).encode(); h += b' ' * (-len(h) % 4)
    open(path, 'wb').write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(h) + len(blob), len(h), 0x4E4F534A) + h + struct.pack('<II', len(blob), 0x004E4942) + blob)
