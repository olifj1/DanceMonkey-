#!/usr/bin/env python3
"""Cuts one item off a whole dressed figure, in the dancer's own size and place:

    python3 tools/extract_piece.py legs|shoes|hair FIGURE.glb characters/dancer.glb OUT.glb [LOW HIGH]
    python3 tools/clean_piece.py OUT.glb wardrobe/x.glb

The figure is the same girl in plain grey skin and white clothes, wearing one item in colour. Her
body is matched to the dancer's to find the item's true size and place, then once more near the item.
legs   from a smoothed waistband down to smoothed cuffs; the edges are turned in
shoes  everything below a smoothed rim round each ankle (so white soles and laces come too)
hair   everything painted like hair or its ties, cut along the paint's edge
LOW HIGH: wipe the coloured marks between these heights (metres), painting them over with what is round
them. For the logos model makers copy from real brands: those must never ship.
List the result in wardrobe/library.json with "placed": true. Needs numpy, scipy, Pillow.
"""
import sys
from collections import Counter
import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, median_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from figures import load, match, paint_at, paint_over, save, where_is

LIP, DEPTH = 0.006, 0.022  # how far the edges turn in, and then run back inside
slot, figure, dancer, out_file = sys.argv[1:5]
wipe = [float(v) for v in sys.argv[5:7]]
P, N, UV, I, im = load(figure)
H, HN = load(dancer)[:2]
at = lambda uv: paint_at(im, uv)
plain = lambda c: (c.min(1) > 90) & (np.ptp(c, 1) < 25)  # grey skin, white clothes

# ---- The same size and place as the dancer.
bare = plain(at(UV)) & (abs(P[:, 0]) < 0.2)
if slot == 'shoes': bare &= P[:, 1] > 0.25
s, t = match(P[bare], N[bare], H, HN)
Q = P * s + t
# Then where the item sits: hair fits the face and ears, shoes the shins (never a different size).
near = {'legs': None, 'shoes': bare & (Q[:, 1] < 0.45), 'hair': plain(at(UV)) & (Q[:, 1] > 1.27)}[slot]
if near is not None:
    s, t = match(P[near], N[near], H, HN, s, t, scale=slot == 'hair', keep=0.8)
P = P * s + t

# ---- What is the item's, by paint sampled all over the surface.
rng = np.random.default_rng(1)
area = np.linalg.norm(np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]), axis=1)
T = rng.choice(len(I), 900000, p=area / area.sum())
r = rng.random((len(T), 2)); r[r.sum(1) > 1] = 1 - r[r.sum(1) > 1]
w = np.c_[1 - r.sum(1), r][:, :, None]
Q = (P[I[T]] * w).sum(1)
colours = at((UV[I[T]] * w).sum(1))
cloth = ~plain(colours)
V, tris = np.c_[P, N, UV], I

def hairy(c):
    c = c.astype(float); hi, lo = c.max(-1), c.min(-1)
    return (hi - lo > 0.22 * hi) & (hi > 18) & ~((hi > 110) & (c[..., 0] == hi) & (c[..., 1] > c[..., 2] * 1.25))

def cut(f):
    """Keep what is above 0 in f (a value for each point); triangles across the edge are split along it."""
    global V, tris
    v = f(V); new, made, out = [], {}, []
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
    print('top edge' if top else 'bottom edge', f'at {c[0]:.3f} m')
    return lambda X: basis(np.arctan2(X[:, 0] - mid[0], X[:, 2] - mid[1])) @ c

if slot == 'legs':
    low = cloth & (Q[:, 1] > 0.05) & (Q[:, 1] < 1.05) & (abs(Q[:, 0]) < 0.3)
    waist = Q[low & (Q[:, 1] > np.quantile(Q[low, 1], 0.93))]
    rim = edge(waist, waist.mean(0)[[0, 2]], True, 3)
    cut(lambda X: rim(X) - 0.002 - X[:, 1])
    for side in (1, -1):
        leg = Q[low & (Q[:, 0] * side > 0)]
        cuff = leg[leg[:, 1] < leg[:, 1].min() + 0.05]
        hem = edge(cuff, cuff.mean(0)[[0, 2]], False, 2)
        cut(lambda X: np.where(X[:, 0] * side > 0, X[:, 1] - hem(X) - 0.002, 1.0))
elif slot == 'shoes':
    low = cloth & (Q[:, 1] < 0.35)
    for side in (1, -1):
        foot = Q[low & (Q[:, 0] * side > 0)]
        collar = foot[foot[:, 1] > np.quantile(foot[:, 1], 0.99) - 0.03]
        rim = edge(collar, collar.mean(0)[[0, 2]], True, 2)
        cut(lambda X: np.where(X[:, 0] * side > 0, rim(X) - 0.002 - X[:, 1], 1.0))
else:
    # Brown and purple; not grey, and not the orange glow some makers leave along the hairline.
    hair = hairy(colours) & (Q[:, 1] > 1.2)
    tree = cKDTree(Q[Q[:, 1] > 1.15]); told = np.where(hair, 1.0, -1.0)[Q[:, 1] > 1.15]
    tris = tris[P[tris][:, :, 1].min(1) > 1.2]
    def is_hair(X):
        d, j = tree.query(X[:, :3], k=24)
        near = np.exp(-(d / 0.004) ** 2) + 1e-9
        return (told[j] * near).sum(1) / near.sum(1)
    for _ in range(2):  # smaller triangles along the edge, so it can follow the paint
        v = is_hair(V)
        mix = (v[tris].max(1) > -0.6) & (v[tris].min(1) < 0.6) & (np.linalg.norm(V[tris[:, 0], :3] - V[tris[:, 1], :3], axis=1) > 0.006)
        halves, new, made = [], [], {}
        def half(a, b):
            k = (min(a, b), max(a, b))
            if k not in made: made[k] = len(V) + len(new); new.append((V[a] + V[b]) / 2)
            return made[k]
        split = {tuple(sorted(e)) for tri in tris[mix] for e in ((tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0]))}
        for a, b, c_ in tris:
            m = [half(x, y) if tuple(sorted((x, y))) in split else None for x, y in ((a, b), (b, c_), (c_, a))]
            ring = [q for pair in zip((a, b, c_), m) for q in pair if q is not None]
            if len(ring) == 6: halves += [(ring[0], ring[1], ring[5]), (ring[1], ring[2], ring[3]), (ring[3], ring[4], ring[5]), (ring[1], ring[3], ring[5])]
            else:
                # Start the fan at a halfway point, so no triangle is flat.
                k0 = next((k for k, q in enumerate(ring) if q in m), 0); ring = ring[k0:] + ring[:k0]
                halves += [(ring[0], ring[k], ring[k + 1]) for k in range(1, len(ring) - 1)]
        V = np.vstack([V, new]) if new else V
        tris = np.array(halves)
    cut(lambda X: is_hair(X) - 0.15)
V[:, 3:6] /= np.linalg.norm(V[:, 3:6], axis=1, keepdims=True)

# ---- Only what is joined to the item: hands hang below a waistband too.
J = np.unique(np.round(V[:, :3], 5), axis=0, return_inverse=True)[1].reshape(-1)
def parts(K):
    return connected_components(coo_matrix((np.ones(len(K) * 2), (np.r_[K[:, 0], K[:, 1]], np.r_[K[:, 1], K[:, 2]])), shape=(J.max() + 1,) * 2), directed=False)[1]
K = J[tris]; K_ok = (K[:, 0] != K[:, 1]) & (K[:, 1] != K[:, 2]) & (K[:, 0] != K[:, 2]); tris, K = tris[K_ok], K[K_ok]
lab = parts(K)[K[:, 0]]
own = Counter(lab[~plain(at(V[tris, 6:8].mean(1)))])
keep = [p for p, n in own.most_common({'legs': 1, 'shoes': 2, 'hair': 99}[slot]) if n > 12]
tris = tris[np.isin(lab, keep)]; K = J[tris]
print('parts', [own[p] for p in keep])

count = Counter(tuple(sorted(e)) for k in K for e in ((k[0], k[1]), (k[1], k[2]), (k[2], k[0])))
open_edges = [(t[a], t[b]) for t, k in zip(tris, K) for a, b in ((0, 1), (1, 2), (2, 0)) if count[tuple(sorted((k[a], k[b])))] == 1]
if slot == 'hair':
    # The edge goes a little into the skin, so no gap shows under it.
    rim = np.unique(J[np.unique(open_edges)]); on = np.isin(J, rim)
    V[on, :3] -= V[on, 3:6] * 0.004
else:
    # The edges turn in: a narrow lip, then a strip back inside, so they look like cloth with thickness.
    ends = np.unique(open_edges)
    loop = connected_components(coo_matrix((np.ones(len(open_edges)), (J[[e[0] for e in open_edges]], J[[e[1] for e in open_edges]])), shape=(J.max() + 1,) * 2), directed=False)[1]
    print(len(set(loop[J[ends]])), 'openings')
    extra, faces, place = [], [], {}
    for l in set(loop[J[ends]]):
        ids = [i for i in ends if loop[J[i]] == l]
        c = V[ids, :3].mean(0); down = -1 if slot == 'shoes' or c[1] > 0.5 else 1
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
print(len(tris), 'triangles from', V[:, 1].min().round(3), 'to', V[:, 1].max().round(3), 'm')
# ---- The picture: no skin along the hairline, no logos.
a = np.asarray(im); size = len(a)
if slot == 'hair':
    good = hairy(a); on = ~np.isnan(where_is(V[:, :3], V[:, 6:8], tris, size)[..., 0])
    good &= binary_dilation(on, iterations=2)
    im = Image.fromarray(paint_over(a, ~good, good))
if wipe:
    y = where_is(V[:, :3], V[:, 6:8], tris, size)[..., 1]
    c = a.astype(int); mark = (np.ptp(c, 2) > 40) & (y > wipe[0]) & (y < wipe[1])
    mark = binary_dilation(mark, iterations=5) & (y > wipe[0] - 0.004)
    over = paint_over(a, mark, ~mark & ~np.isnan(y))
    smooth = np.dstack([median_filter(over[..., k], 9) for k in range(3)])
    over[mark] = smooth[mark]
    im = Image.fromarray(over)
save(out_file, V, tris, im, 'tools/extract_piece.py')
