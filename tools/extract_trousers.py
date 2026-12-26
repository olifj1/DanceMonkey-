#!/usr/bin/env python3
"""Cuts the trousers off a whole dressed figure, in the dancer's own size and place:

    python3 tools/extract_trousers.py FIGURE.glb characters/dancer.glb OUT.glb
    python3 tools/clean_piece.py OUT.glb wardrobe/x.glb

The figure is a model of the same girl in plain grey skin and a white top, wearing trousers in any
other colours. Model makers scale every figure to the same height, so a bald one comes out bigger
than one with a high hairstyle: the grey and white parts are matched to the dancer's body to find
the size and place. The trousers are cut along a smoothed waistband and cuffs, and the edges are
turned in. List the result in wardrobe/library.json with "placed": true. Needs numpy, scipy, Pillow.
"""
import io, json, struct, sys
from collections import Counter
import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

LIP, DEPTH = 0.006, 0.022  # how far the edges turn in, and then run back inside

def load(path):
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

P, N, UV, I, im = load(sys.argv[1])
H, HN = load(sys.argv[2])[:2]
paint = np.asarray(im).astype(int)
def at(uv):
    h, w = paint.shape[:2]
    return paint[np.clip((uv[:, 1] % 1 * h).astype(int), 0, h - 1), np.clip((uv[:, 0] % 1 * w).astype(int), 0, w - 1)]
plain = lambda c: (c.min(1) > 110) & (np.ptp(c, 1) < 25)  # grey skin, white top

# ---- The same size and place as the dancer: her body and the figure's, nearest points matched.
sel = plain(at(UV)) & (abs(P[:, 0]) < 0.2)
S, SN = P[sel], N[sel]
s, t, tree = 0.955, np.array([0, 0, 0.05]), cKDTree(H)
for _ in range(80):
    d, j = tree.query(S * s + t)
    ok = (d < np.quantile(d, 0.7)) & ((SN * HN[j]).sum(1) > 0.6)  # hair and clothes don't match
    a, b = S[ok], H[j[ok]]
    ma, mb = a.mean(0), b.mean(0)
    s = ((a - ma) * (b - mb)).sum() / ((a - ma) ** 2).sum()
    t = mb - s * ma
print(f'size {s:.3f}, moved {np.round(t * 100, 1)} cm, bodies agree to {np.sqrt((((a * s + t) - b) ** 2).sum(1).mean()) * 1000:.0f} mm')
P = P * s + t

# ---- Where the trousers end: paint sampled all over the surface, the edge smoothed round each opening.
rng = np.random.default_rng(1)
area = np.linalg.norm(np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]), axis=1)
T = rng.choice(len(I), 400000, p=area / area.sum())
r = rng.random((len(T), 2)); r[r.sum(1) > 1] = 1 - r[r.sum(1) > 1]
w = np.c_[1 - r.sum(1), r][:, :, None]
Q = (P[I[T]] * w).sum(1)
cloth = ~plain(at((UV[I[T]] * w).sum(1)))
low = cloth & (Q[:, 1] > 0.05) & (Q[:, 1] < 1.05) & (abs(Q[:, 0]) < 0.3)

def edge(pts, mid, top, waves):
    """The end of the cloth as a height for each direction from `mid` (x, z), smoothed to a few waves."""
    turn = np.arctan2(pts[:, 0] - mid[0], pts[:, 2] - mid[1])
    bins = np.floor((turn + np.pi) / (2 * np.pi) * 72).astype(int) % 72
    a, y = [], []
    for k in range(72):
        q = pts[bins == k, 1]
        if len(q) > 5:
            a.append((k + 0.5) / 72 * 2 * np.pi - np.pi)
            y.append(np.quantile(q, 0.985 if top else 0.015))
    basis = lambda v: np.column_stack([np.ones_like(v)] + [f(m * v) for m in range(1, waves + 1) for f in (np.cos, np.sin)])
    a, y = np.array(a), np.array(y); keep = np.ones(len(a), bool)
    for _ in range(4):
        c = np.linalg.lstsq(basis(a[keep]), y[keep], rcond=None)[0]
        off = abs(basis(a) @ c - y); keep = off < max(0.004, 2 * np.median(off))
    print('waistband' if top else 'cuff', f'at {c[0]:.3f} m')
    return lambda X: basis(np.arctan2(X[:, 0] - mid[0], X[:, 2] - mid[1])) @ c

waist = Q[low & (Q[:, 1] > np.quantile(Q[low, 1], 0.93))]
rim = edge(waist, waist.mean(0)[[0, 2]], True, 3)
fields = [lambda X: rim(X) - 0.002 - X[:, 1]]
for side in (1, -1):
    leg = Q[low & (Q[:, 0] * side > 0)]
    cuff = leg[leg[:, 1] < leg[:, 1].min() + 0.05]
    hem = edge(cuff, cuff.mean(0)[[0, 2]], False, 2)
    fields.append(lambda X, hem=hem, side=side: np.where(X[:, 0] * side > 0, X[:, 1] - hem(X) - 0.002, 1.0))

# ---- Cut: triangles across an edge are split along it.
V = np.c_[P, N, UV]
tris = I
for f in fields:
    v = f(V[:, :3]); new, made, out = [], {}, []
    def cross(a, b):
        k = (min(a, b), max(a, b))
        if k not in made:
            u = v[a] / (v[a] - v[b])
            made[k] = len(V) + len(new); new.append(V[a] * (1 - u) + V[b] * u)
        return made[k]
    for tri in tris:
        ins = v[tri] > 0
        if ins.all(): out.append(tuple(tri)); continue
        if not ins.any(): continue
        poly = []
        for k in range(3):
            a, b = tri[k], tri[(k + 1) % 3]
            if v[a] > 0: poly.append(a)
            if (v[a] > 0) != (v[b] > 0): poly.append(cross(a, b))
        out += [(poly[0], poly[k], poly[k + 1]) for k in range(1, len(poly) - 1)]
    if new: V = np.vstack([V, new])
    tris = np.array(out)

def weld(tris):
    return np.unique(np.round(V[:, :3], 5), axis=0, return_inverse=True)[1].reshape(-1)
# The hands hang below the waistband too, but aren't joined to the trousers.
J = weld(tris); K = J[tris]
_, lab = connected_components(coo_matrix((np.ones(len(K) * 2), (np.r_[K[:, 0], K[:, 1]], np.r_[K[:, 1], K[:, 2]])), shape=(J.max() + 1,) * 2), directed=False)
mid = V[tris, 6:8].mean(1)
part = Counter(lab[K[~plain(at(mid)), 0]]).most_common(1)[0][0]
tris = tris[lab[K[:, 0]] == part]; K = J[tris]

# ---- Turn the edges in: a narrow lip, then a strip back inside, so they look like cloth with thickness.
count = Counter(tuple(sorted(e)) for k in K for e in ((k[0], k[1]), (k[1], k[2]), (k[2], k[0])))
open_edges = [(t[a], t[b]) for t, k in zip(tris, K) for a, b in ((0, 1), (1, 2), (2, 0)) if count[tuple(sorted((k[a], k[b])))] == 1]
ends = np.unique(open_edges)
_, loop = connected_components(coo_matrix((np.ones(len(open_edges)), (J[[e[0] for e in open_edges]], J[[e[1] for e in open_edges]])), shape=(J.max() + 1,) * 2), directed=False)
print(len(set(loop[J[ends]])), 'openings,', len(open_edges), 'edge pieces')
extra, faces = [], []
place = {}
for l in set(loop[J[ends]]):
    ids = [i for i in ends if loop[J[i]] == l]
    c = V[ids, :3].mean(0); down = -1 if c[1] > 0.5 else 1
    for i in ids:
        p, uv = V[i, :3], V[i, 6:8]
        inward = (c - p) * [1, 0, 1]; inward /= np.linalg.norm(inward)
        up = np.array([0, -down, 0])
        place[i] = len(V) + len(extra)
        a = p + inward * LIP; b = a + np.array([0, down * DEPTH, 0]) + inward * 0.002
        extra += [np.r_[p, up, uv], np.r_[a, up, uv], np.r_[a, inward, uv], np.r_[b, inward, uv]]
for a, b in open_edges:
    A, B = place[a], place[b]
    faces += [(B, A, A + 1), (B, A + 1, B + 1), (B + 2, A + 2, A + 3), (B + 2, A + 3, B + 3)]
V = np.vstack([V, extra]); tris = np.vstack([tris, faces])
used, tris = np.unique(tris, return_inverse=True); tris = tris.reshape(-1, 3); V = V[used]
V[:, 3:6] /= np.linalg.norm(V[:, 3:6], axis=1, keepdims=True)
print(len(tris), 'triangles from', V[:, 1].min().round(3), 'to', V[:, 1].max().round(3), 'm')

png = io.BytesIO(); im.save(png, 'PNG')
parts = [V[:, :3].astype('<f4').tobytes(), V[:, 3:6].astype('<f4').tobytes(), V[:, 6:8].astype('<f4').tobytes(), tris.astype('<u4').tobytes(), png.getvalue()]
views, blob = [], b''
for p in parts:
    views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(p)}); blob += p + b'\0' * (-len(p) % 4)
acc = lambda i, c, n, t: {'bufferView': i, 'componentType': c, 'count': n, 'type': t}
doc = {'asset': {'version': '2.0', 'generator': 'tools/extract_trousers.py'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0}],
       'meshes': [{'primitives': [{'attributes': {'POSITION': 0, 'NORMAL': 1, 'TEXCOORD_0': 2}, 'indices': 3, 'material': 0}]}],
       'materials': [{'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}}}], 'textures': [{'source': 0}],
       'images': [{'bufferView': 4, 'mimeType': 'image/png'}], 'buffers': [{'byteLength': len(blob)}], 'bufferViews': views,
       'accessors': [{**acc(0, 5126, len(V), 'VEC3'), 'min': V[:, :3].min(0).tolist(), 'max': V[:, :3].max(0).tolist()}, acc(1, 5126, len(V), 'VEC3'), acc(2, 5126, len(V), 'VEC2'), acc(3, 5125, tris.size, 'SCALAR')]}
h = json.dumps(doc).encode(); h += b' ' * (-len(h) % 4)
open(sys.argv[3], 'wb').write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(h) + len(blob), len(h), 0x4E4F534A) + h + struct.pack('<II', len(blob), 0x004E4942) + blob)
