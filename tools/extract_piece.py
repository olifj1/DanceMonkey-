#!/usr/bin/env python3
"""Cuts one item off a whole dressed figure, in the dancer's own size and place:

    python3 tools/extract_piece.py legs|shoes|hair|scalp|top FIGURE.glb characters/dancer.glb OUT.glb [LOW HIGH]
    python3 tools/clean_piece.py OUT.glb wardrobe/x.glb

The figure is the same girl in plain grey skin and white clothes, wearing one item in colour. Her
body is matched to the dancer's to find the item's true size and place, then once more near the item.
legs   from a smoothed waistband down to smoothed cuffs; the edges are turned in
shoes  everything below a smoothed rim round each ankle (so white soles and laces come too)
hair   everything painted like hair or its ties, cut along the paint's edge
scalp  hair with partings or baby hairs: the skin showing between the strands comes too (list it with
       "paint": { "skin": true }, and the app gives those spots the dancer's own skin colour)
top    a top or jacket, open or closed, cut along the paint's edge; long sleeves end evenly at the
       wrist, and the edges are turned in. Cream is fine; grey and white count as her
LOW HIGH: wipe the coloured marks between these heights (metres), painting them over with what is round
them. For the logos model makers copy from real brands: those must never ship.
List the result in wardrobe/library.json with "placed": true. Needs numpy, scipy, Pillow.
"""
import sys
from collections import Counter
import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, binary_opening, median_filter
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
by_edge = slot in ('hair', 'scalp', 'top')
grey = 12 if slot == 'top' else 25
plain = lambda c: (c.min(-1) > 90) & (np.ptp(c, -1) < grey)  # grey skin, white clothes

# ---- The same size and place as the dancer.
bare = plain(at(UV)) & (abs(P[:, 0]) < 0.2)
if slot == 'shoes': bare &= P[:, 1] > 0.25
s, t = match(P[bare], N[bare], H, HN)
Q = P * s + t
# Then where the item sits: hair fits the face and ears, shoes the shins (never a different size).
near = {'legs': None, 'shoes': bare & (Q[:, 1] < 0.45), 'top': None}.get(slot, plain(at(UV)) & (Q[:, 1] > 1.27))
if near is not None:
    s, t = match(P[near], N[near], H, HN, s, t, scale=slot != 'shoes', keep=0.8)
P = P * s + t

# ---- What is the item's, by paint sampled all over the surface.
rng = np.random.default_rng(1)
area = np.linalg.norm(np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]), axis=1)
T = rng.choice(len(I), 900000, p=area / area.sum())
r = rng.random((len(T), 2)); r[r.sum(1) > 1] = 1 - r[r.sum(1) > 1]
w = np.c_[1 - r.sum(1), r][:, :, None]
Q = (P[I[T]] * w).sum(1)
QN = (N[I[T]] * w).sum(1); QN /= np.linalg.norm(QN, axis=1, keepdims=True) + 1e-9
colours = at((UV[I[T]] * w).sum(1))
def is_cloth(c):
    """Not her. For tops, white or bluish linings aren't wanted either; cream is."""
    c = c.astype(int)
    lining = (c.min(-1) > 120) & (c[..., 2] >= c[..., 0] - 5) if slot == 'top' else np.zeros(c.shape[:-1], bool)
    return ~plain(c) & ~lining
cloth = is_cloth(colours)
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

def halve(mix):
    """Cut the marked triangles in four, and their neighbours to match."""
    global V, tris
    # Points doubled along the texture's seams count as one, or the two sides would crack apart.
    W = np.unique(np.round(V[:, :3], 5), axis=0, return_inverse=True)[1].reshape(-1)
    same = lambda a, b: (min(W[a], W[b]), max(W[a], W[b]))
    halves, new, made = [], [], {}
    def half(a, b):
        k = (min(a, b), max(a, b))
        if k not in made: made[k] = len(V) + len(new); new.append((V[a] + V[b]) / 2)
        return made[k]
    split = {same(*e) for tri in tris[mix] for e in ((tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0]))}
    for a, b, c_ in tris:
        m = [half(x, y) if same(x, y) in split else None for x, y in ((a, b), (b, c_), (c_, a))]
        ring = [q for pair in zip((a, b, c_), m) for q in pair if q is not None]
        if len(ring) == 6: halves += [(ring[0], ring[1], ring[5]), (ring[1], ring[2], ring[3]), (ring[3], ring[4], ring[5]), (ring[1], ring[3], ring[5])]
        else:
            # Start the fan at a halfway point, so no triangle is flat.
            k0 = next((k for k, q in enumerate(ring) if q in m), 0); ring = ring[k0:] + ring[:k0]
            halves += [(ring[0], ring[k], ring[k + 1]) for k in range(1, len(ring) - 1)]
    V = np.vstack([V, new]) if new else V
    tris = np.array(halves)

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
elif slot == 'hair':
    # Hair is brown and purple; not grey, and not the orange glow some makers leave along the hairline.
    hair = hairy(colours) & (Q[:, 1] > 1.2)
    k0 = Q[:, 1] > 1.15
    tree = cKDTree(Q[k0]); told = np.where(hair, 1.0, -1.0)[k0]
    tris = tris[P[tris][:, :, 1].min(1) > 1.2]
    def is_hair(X):
        d, j = tree.query(X[:, :3], k=24)
        near = np.exp(-(d / 0.004) ** 2) + 1e-9
        return (told[j] * near).sum(1) / near.sum(1)
    for _ in range(2):  # smaller triangles along the edge, so it can follow the paint
        v = is_hair(V)
        halve((v[tris].max(1) > -0.6) & (v[tris].min(1) < 0.6) & (np.linalg.norm(V[tris[:, 0], :3] - V[tris[:, 1], :3], axis=1) > 0.006))
    cut(lambda X: is_hair(X) - 0.15)
else:
    # Judged patch by patch and smoothed along the surface: cloth lies close over an arm but isn't joined
    # to it there, so the arm has no say.
    end = None
    if slot == 'top':
        # Out along each forearm the sleeve is everything up to where its colour stops.
        elbow, wrist = np.array([0.232, 1.0]), np.array([0.352, 0.855])
        way = (wrist - elbow) / np.linalg.norm(wrist - elbow)
        out = lambda X: (np.column_stack([abs(X[:, 0]), X[:, 1]]) - elbow) @ way
        c = colours.astype(int); strong = np.ptp(c, 1) > 50; arm = abs(Q[:, 0]) > 0.2
        steps = np.arange(0.02, 0.3, 0.004); far = out(Q); end = None
        for v in steps:  # the furthest ring that is mostly in strong colours is the cuff's end
            ring = arm & (far > v) & (far < v + 0.004)
            if v > 0.12 and ring.sum() > 50 and strong[ring].mean() > 0.3: end = v + 0.004
        if end:
            end = min(end, 0.203)  # not onto the back of the hand
            print(f'sleeves end {end * 100:.1f} cm past the elbow')
            print(f'sleeves end {end * 100:.1f} cm past the elbow')
    grid = np.array([(i + 1 / 3, j + 1 / 3) for i in range(5) for j in range(5 - i)]) / 5
    grid = np.c_[1 - grid.sum(1), grid]
    def patches():
        """How much of each triangle is the item's, -1 to 1."""
        got = np.zeros(len(tris))
        for g_ in grid:
            X = (V[tris] * g_[None, :, None]).sum(1); c = at(X[:, 6:8])
            if slot == 'top':
                w_ = is_cloth(c)
                if end: w_ = np.where((abs(X[:, 0]) > 0.2) & (out(X) > 0.05), out(X) < end + 0.02, w_)
            else: w_ = hairy(c) & ((X[:, 1] > 1.42) | (X[:, 2] < 0.05) | (abs(X[:, 0]) > 0.1))
            got += np.where(w_, 1.0, -1.0) / len(grid)
        return got
    size_of = lambda: np.linalg.norm(np.cross(V[tris[:, 1], :3] - V[tris[:, 0], :3], V[tris[:, 2], :3] - V[tris[:, 0], :3]), axis=1) / 2
    tris = tris[P[tris][:, :, 1].min(1) > {'top': 0.73, 'scalp': 0.98}[slot]]
    if slot == 'top': halve(abs(patches()) < 0.95)
    J = np.unique(np.round(V[:, :3], 5), axis=0, return_inverse=True)[1].reshape(-1)
    K = J[tris]; got, area_ = patches(), size_of()
    many = J.max() + 1
    field = np.zeros(many); weight = np.zeros(many)
    for q in range(3): np.add.at(field, K[:, q], got * area_); np.add.at(weight, K[:, q], area_)
    field /= np.maximum(weight, 1e-12)
    e = np.vstack([K[:, [0, 1]], K[:, [1, 2]], K[:, [2, 0]]]); e = np.vstack([e, e[:, ::-1]])
    link = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(many, many)).tocsr()
    each = np.maximum(np.asarray(link.sum(1)).ravel(), 1)
    for _ in range(4): field = 0.4 * field + 0.6 * (link @ field) / each
    if slot == 'scalp': field += 0.45  # with a little skin round the strands
    # Pinholes are filled and loose flecks dropped: small patches take the side of what is round them.
    for side, most in ((-1, 0.0012), (1, 0.002)):
        inside = np.where((field > 0) == (side > 0))[0]
        n_, lab_ = connected_components(link[inside][:, inside], directed=False)
        big = np.zeros(n_); np.add.at(big, lab_, weight[inside] / 3)
        field[inside[big[lab_] < most]] = -side * 0.3
    lookup = field[J]
    cut(lambda X: lookup)
    if end: cut(lambda X: np.where(abs(X[:, 0]) > 0.2, end - out(X), 1.0))
V[:, 3:6] /= np.linalg.norm(V[:, 3:6], axis=1, keepdims=True)

# ---- Only what is joined to the item: hands hang below a waistband too.
J = np.unique(np.round(V[:, :3], 5), axis=0, return_inverse=True)[1].reshape(-1)
def parts(K):
    return connected_components(coo_matrix((np.ones(len(K) * 2), (np.r_[K[:, 0], K[:, 1]], np.r_[K[:, 1], K[:, 2]])), shape=(J.max() + 1,) * 2), directed=False)[1]
K = J[tris]; K_ok = (K[:, 0] != K[:, 1]) & (K[:, 1] != K[:, 2]) & (K[:, 0] != K[:, 2]); tris, K = tris[K_ok], K[K_ok]
lab = parts(K)[K[:, 0]]
own = Counter(lab[~plain(at(V[tris, 6:8].mean(1)))])
keep = [p for p, n in own.most_common({'legs': 1, 'shoes': 2, 'top': 1}.get(slot, 99)) if n > (12 if slot == 'hair' else 60)]
tris = tris[np.isin(lab, keep)]; K = J[tris]
print('parts', [own[p] for p in keep])

if slot == 'top':
    # Linings nobody can see go: they would show through her or through the cloth. Looked at from all
    # round, with her in it, what is never in front is hidden. (An open hood's inside is seen, and stays.)
    HV, HNV, _, HI, _ = load(dancer)
    def spread(X, F, count):
        ar = np.linalg.norm(np.cross(X[F[:, 1]] - X[F[:, 0]], X[F[:, 2]] - X[F[:, 0]]), axis=1)
        t_ = rng.choice(len(F), count, p=ar / ar.sum()); q_ = rng.random((count, 2)); q_[q_.sum(1) > 1] = 1 - q_[q_.sum(1) > 1]
        return t_, (X[F[t_]] * np.c_[1 - q_.sum(1), q_][:, :, None]).sum(1)
    ti, dots = spread(V[:, :3], tris, 700000)
    fn = np.cross(V[tris[:, 1], :3] - V[tris[:, 0], :3], V[tris[:, 2], :3] - V[tris[:, 0], :3]); fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12
    def shown(HX):
        """How much of the way round each triangle can be seen, 0 to 1."""
        solid = np.vstack([dots, spread(HX, HI, 500000)[1]])
        seen_, faced = np.zeros(len(tris)), np.zeros(len(tris))
        ways = 90
        for i in range(ways):
            y_ = 1 - 2 * (i + 0.5) / ways; an = i * 2.399963; rad = np.sqrt(1 - y_ * y_)
            to = np.array([rad * np.cos(an), y_, rad * np.sin(an)]); u_ = np.cross(to, [0.3, 0.9, 0.1]); u_ /= np.linalg.norm(u_); v_ = np.cross(to, u_)
            cell = lambda X: ((X @ u_ + 1.5) / 0.004).astype(int) * 1000 + ((X @ v_ + 2) / 0.004).astype(int)
            front = np.full(1000 * 1000, -9.0); np.maximum.at(front, cell(solid) % 1000000, solid @ to)
            ok_ = (fn[ti] @ to > 0.15) & (dots @ to > front[cell(dots) % 1000000] - 0.007)
            seen_ += np.bincount(ti, ok_, len(tris)) / np.maximum(np.bincount(ti, minlength=len(tris)), 1) * (fn @ to > 0.15); faced += fn @ to > 0.15
        return seen_ / np.maximum(faced, 1)
    # Where she stands out of the cloth she would hide it, so also with her slimmer: but then only for what
    # faces the way her skin does (a lining faces her).
    near_ = cKDTree(HV).query(V[tris, :3].mean(1), k=6)[1]
    outward = (fn * HNV[near_].mean(1)).sum(1) > 0.3
    share_ = np.maximum(shown(HV), np.where(outward, shown(HV - HNV * 0.02), 0))
    # Smoothed over the surface, and no small patches either way.
    many = J.max() + 1; f_ = np.zeros(many); w_ = np.zeros(many); ar = np.linalg.norm(np.cross(V[tris[:, 1], :3] - V[tris[:, 0], :3], V[tris[:, 2], :3] - V[tris[:, 0], :3]), axis=1) / 2
    for q in range(3): np.add.at(f_, K[:, q], np.where(share_ > 0.06, 1.0, -1.0) * ar); np.add.at(w_, K[:, q], ar)
    f_ /= np.maximum(w_, 1e-12)
    e = np.vstack([K[:, [0, 1]], K[:, [1, 2]], K[:, [2, 0]]]); e = np.vstack([e, e[:, ::-1]])
    link = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(many, many)).tocsr(); each = np.maximum(np.asarray(link.sum(1)).ravel(), 1)
    for _ in range(3): f_ = 0.5 * f_ + 0.5 * (link @ f_) / each
    for side in (-1, 1):
        inside = np.where((f_ > 0) == (side > 0))[0]
        n_, lab_ = connected_components(link[inside][:, inside], directed=False)
        big = np.zeros(n_); np.add.at(big, lab_, w_[inside] / 3); f_[inside[big[lab_] < 0.002]] = -side * 0.3
    hidden = (f_[K] <= 0).all(1)
    tris = tris[~hidden]; K = J[tris]
    lab = parts(K)[K[:, 0]]; tris = tris[lab == Counter(lab).most_common(1)[0][0]]; K = J[tris]
    print(hidden.sum(), 'hidden lining triangles dropped')

def smooth_edges(times):
    """Ragged open edges are drawn straight: each edge point goes towards its neighbours along the edge."""
    count = Counter(tuple(sorted(e)) for k in K for e in ((k[0], k[1]), (k[1], k[2]), (k[2], k[0])))
    beside = {}
    for (a, b), n in count.items():
        if n == 1: beside.setdefault(a, []).append(b); beside.setdefault(b, []).append(a)
    pos = np.zeros((J.max() + 1, 3)); pos[J] = V[:, :3]; first = pos.copy()
    for _ in range(times):
        new = pos.copy()
        for i, ns in beside.items():
            if len(ns) == 2: new[i] = (pos[i] * 2 + pos[ns[0]] + pos[ns[1]]) / 4
        pos = new
    # The points just inside follow part of the way, so no triangle folds over.
    push = pos - first; share = np.zeros((len(pos), 3)); seen = np.zeros(len(pos))
    for k in K:
        for a in k:
            for b in k:
                if a != b and a not in beside and b in beside: share[a] += push[b]; seen[a] += 1
    push += np.where(seen[:, None] > 0, share / np.maximum(seen, 1)[:, None] * 0.6, 0)
    V[:, :3] += push[J]
if slot in ('top', 'scalp'): smooth_edges(25 if slot == 'top' else 8)

count = Counter(tuple(sorted(e)) for k in K for e in ((k[0], k[1]), (k[1], k[2]), (k[2], k[0])))
open_edges = [(t[a], t[b]) for t, k in zip(tris, K) for a, b in ((0, 1), (1, 2), (2, 0)) if count[tuple(sorted((k[a], k[b])))] == 1]
if slot in ('hair', 'scalp'):
    # The edge goes a little into the skin, so no gap shows under it.
    rim = np.unique(J[np.unique(open_edges)]); on = np.isin(J, rim)
    V[on, :3] -= V[on, 3:6] * 0.004
elif slot == 'top':
    # The edges turn in, whichever way they face: a narrow lip, so they look like cloth with thickness.
    ends = np.unique(open_edges); back = {}
    for a, b in open_edges:
        for i in (a, b): back.setdefault(J[i], []).append(i)
    inside, norm = {}, {}
    for tri, k in zip(tris, K):
        for q in range(3):
            if k[q] in back:
                inside.setdefault(k[q], []).append(V[tri, :3].mean(0) - V[tri[q], :3]); norm.setdefault(k[q], []).append(V[tri[q], 3:6])
    extra, faces, place = [], [], {}
    for i in ends:
        n = np.mean(norm[J[i]], 0); n /= np.linalg.norm(n) + 1e-9
        d = np.mean(inside[J[i]], 0); d -= n * (d @ n); d /= np.linalg.norm(d) + 1e-9
        p, uv = V[i, :3], V[i, 6:8]; a = p - n * 0.005 + d * 0.003
        place[i] = len(V) + len(extra); extra += [np.r_[p, n, uv], np.r_[a, n, uv]]  # facing out, so the app has it follow the same skin
    for a, b in open_edges:
        A, B = place[a], place[b]; faces += [(B, A, A + 1), (B, A + 1, B + 1)]
    V = np.vstack([V, extra]); tris = np.vstack([tris, faces])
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
if slot in ('hair', 'top'):
    good = hairy(a) if slot == 'hair' else ~binary_dilation(binary_opening(~is_cloth(a), iterations=4), iterations=7); on = ~np.isnan(where_is(V[:, :3], V[:, 6:8], tris, size)[..., 0])
    good &= binary_dilation(on, iterations=2)
    if slot == 'top':  # a pale, bluish shine baked into a sleeve's underside, where cloth touched cloth
        c = a.astype(int); good &= ~binary_dilation((c[..., :3].min(2) > 90) & (c[..., 2] > c[..., 0] + 30) & (c[..., 1] < c[..., 0] + 25), iterations=6)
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
