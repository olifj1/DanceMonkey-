#!/usr/bin/env python3
"""Checks a piece before it is handed over: python3 tools/check_piece.py PIECE.glb hair|top|legs|shoes|extras [dancer.fitting.glb]

Says how the app will see it: its size, its place on the body, and which paint it takes for the main
colour, the accent, the white parts and the scalp. FIX: it won't work. LOOK: probably wrong, check by eye.
It can't see logos, painted-in light or ugly seams: look for those. See docs/MAKING_CHARACTERS.md.
Stands on its own; needs numpy and Pillow.
"""
import colorsys, io, json, os, struct, sys
import numpy as np
from PIL import Image

SLOTS = ('hair', 'top', 'legs', 'shoes', 'extras')
if len(sys.argv) < 3 or sys.argv[2] not in SLOTS:
    sys.exit(__doc__)
here = os.path.dirname(os.path.abspath(__file__))
places = [os.path.join(here, 'dancer.fitting.glb'), os.path.join(here, '..', 'characters', 'dancer.fitting.glb')]
body = sys.argv[3] if len(sys.argv) > 3 else next((p for p in places if os.path.exists(p)), None)
slot, fixes, looks = sys.argv[2], [], []

def load(path):
    raw = open(path, 'rb').read()
    if raw[:4] != b'glTF': sys.exit(f'FIX   {path} is not a .glb')
    n = struct.unpack('<I', raw[12:16])[0]
    return json.loads(raw[20:20 + n]), raw[28 + n:], len(raw)

def reader(g, blob):
    def acc(i):
        a = g['accessors'][i]
        v = g['bufferViews'][a['bufferView']]
        k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
        dt = np.dtype({5126: '<f4', 5125: '<u4', 5123: '<u2', 5121: 'u1'}[a['componentType']])
        step = v.get('byteStride', dt.itemsize * k)
        at = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        b = np.frombuffer(blob, 'u1')
        rows = at + np.arange(a['count'])[:, None] * step + np.arange(dt.itemsize * k)
        return np.frombuffer(b[rows].tobytes(), dt).reshape(-1, k)
    return acc

g, blob, size = load(sys.argv[1])
acc = reader(g, blob)
if g.get('extensionsRequired'):
    sys.exit('FIX   packed with ' + ', '.join(g['extensionsRequired']) + ': export without compression')
prims = [p for m in g.get('meshes', []) for p in m['primitives']]
if len(prims) != 1: sys.exit(f'FIX   {len(prims)} meshes or materials: join them into one mesh with one material and one picture')
if any(k in node for node in g.get('nodes', []) for k in ('matrix', 'rotation', 'scale', 'translation') if 'mesh' in node or 'children' in node):
    fixes.append('the object still has a move, turn or scale on it: apply it, so the points themselves are in place')
if g.get('skins'): fixes.append('it has bones: hand it over without; the app makes it follow the body')
prim = prims[0]
P = acc(prim['attributes']['POSITION']).astype(float)
I = acc(prim['indices']).astype(int).reshape(-1, 3)
if 'NORMAL' not in prim['attributes']: fixes.append('no normals: export them')
if 'TEXCOORD_0' not in prim['attributes']: sys.exit('FIX   no texture positions (UVs)')
UV = acc(prim['attributes']['TEXCOORD_0']).astype(float)
print(f'      {len(I):,} triangles, {len(P):,} points, {size // 1024:,} KB')
if len(I) > 15000: fixes.append(f'{len(I):,} triangles: aim for under 10,000, never over 15,000')
elif len(I) > 10000: looks.append(f'{len(I):,} triangles: under 10,000 is better')
if len(P) >= 65536: fixes.append('65,536 points or more')

# ---- Where it is
lo, hi = P.min(0), P.max(0)
print('      from', np.round(lo, 3).tolist(), 'to', np.round(hi, 3).tolist())
reach = {'hair': (0.8, 1.85), 'top': (0.7, 1.4), 'legs': (0, 1.05), 'shoes': (-0.08, 0.6), 'extras': (-0.1, 2.2)}[slot]
if lo[1] < reach[0] or hi[1] > reach[1]:
    fixes.append(f'height {lo[1]:.2f} to {hi[1]:.2f}: a piece for {slot} should lie within {reach[0]} to {reach[1]}. Wrong size, place or up axis?')
if slot in ('top', 'legs', 'shoes') and abs(lo[0] + hi[0]) / 2 > 0.03: looks.append('not centred left to right on the body')
if body and slot != 'extras':
    bg, bb, _ = load(body)
    ba = reader(bg, bb)
    B = ba(bg['meshes'][0]['primitives'][0]['attributes']['POSITION']).astype(float)
    some = P[:: max(1, len(P) // 1500)]
    d = np.sqrt(((some[:, None] - B[None, ::3]) ** 2).sum(-1).min(1))
    print(f'      half of it is within {np.median(d) * 100:.1f} cm of the body')
    if np.median(d) > (0.12 if slot == 'hair' else 0.05): fixes.append('it isn’t on the body: make it on dancer.fitting.glb, in the same size and place')

# ---- Its paint, as the app sorts it (game/paint.js)
try:
    tex = g['materials'][prim['material']]['pbrMetallicRoughness']['baseColorTexture']['index']
    v = g['bufferViews'][g['images'][g['textures'][tex]['source']]['bufferView']]
except (KeyError, IndexError):
    sys.exit('FIX   no colour picture inside the file')
im = Image.open(io.BytesIO(blob[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])).convert('RGB')
print(f'      picture {im.width} x {im.height}')
if min(im.size) < 1024: looks.append('the picture is small: 1024 or 2048 square is best')
px = np.asarray(im).astype(float)
mid = UV[I].mean(1) % 1
C = px[(mid[:, 1] * im.height).astype(int) % im.height, (mid[:, 0] * im.width).astype(int) % im.width]
A = np.linalg.norm(np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]), axis=1)
A = A / A.sum()
least, most = C.min(1), C.max(1)
spread = most - least
colourful = (most > 64) & (spread > most * 0.35)
name = lambda use: '#' + ''.join(f'{int(round(x)):02x}' for x in np.average(C[use], axis=0, weights=A[use]))
hue = np.array([colorsys.rgb_to_hsv(*(c / 255))[0] for c in C])

def hues(use):  # the clearly different hues in some paint, biggest first
    h = np.bincount((hue[use] * 24).astype(int) % 24, A[use], 24)
    found = []
    while h.max() > 0.02 and len(found) < 5:
        k = int(h.argmax())
        near = [(k + i) % 24 for i in (-2, -1, 0, 1, 2)]
        found.append((h[near].sum(), k / 24))
        h[near] = 0
    return found

if slot == 'hair':
    pale = ((least > 70) & (spread < 25)) | ((least > 130) & (spread < 70))
    part = (least > 60) & ~pale & (least > most * 0.5)
    print(f'      paint: hair {name(~pale & ~part)}, scalp {A[pale].sum():.0%}, thin hair over scalp {A[part].sum():.0%}')
    if A[pale].sum() > 0.005: print('      scalp showing: list it with "paint": {"skin": true}')
    hair = ~pale & ~part
    m = np.average(C[hair], axis=0, weights=A[hair])
    if m.min() > m.max() * 0.6: looks.append('the hair is nearly grey, so it can’t be told from scalp: paint it a strong brown')
    if m.max() > 150: looks.append('the hair is painted light: mid to dark brown takes every colour best')
else:
    white = (least > 110) & (spread < 60)
    cloth = ~colourful & ~white
    groups = [(cloth, 'black or grey cloth'), (white, 'white parts')]
    for use, what in groups:
        if A[use].sum() > 0.005: print(f'      paint: {what} {A[use].sum():.0%} {name(use)}')
    found = hues(colourful) if colourful.any() else []
    for share, h in found:
        near = colourful & (np.abs((hue - h + 0.5) % 1 - 0.5) < 0.11)
        print(f'      paint: a colour {share:.0%} {name(near)}')
    if A[cloth].sum() > 0.05 and len(found) > 1 or len(found) > 2:
        looks.append('more colours than the app can tell apart: at most a main colour, one accent and white')

for s in fixes: print('FIX  ', s)
for s in looks: print('LOOK ', s)
if not fixes: print('OK    nothing that must be fixed' + (', but look at the notes above' if looks else ''))
sys.exit(1 if fixes else 0)
