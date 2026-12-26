#!/usr/bin/env python3
"""Which paint is what on a character: python3 tools/paint_zones.py characters/x.glb characters/x.zones.png [preview.png]

Makes a small picture laid over the character's texture whose value says what each spot is, so
the app can recolour it (game/paint.js): (times 40) 0 leave alone (eyes, earrings), 1 hair
and brows, 2 hair ties, 3 skin, 4 top, 5 leggings. Told apart by the paint's colour and by where on the
body it is, so it suits a character painted like ours: no hair, dark brows, white clothes.
Needs numpy, scipy and Pillow (a maker's tool: the app never runs it).
"""
import io, json, struct, sys
import numpy as np
from scipy.ndimage import binary_closing, binary_fill_holes, distance_transform_edt, median_filter
from PIL import Image

SIZE = 1024
raw = open(sys.argv[1], 'rb').read()
n = struct.unpack('<I', raw[12:16])[0]
g = json.loads(raw[20:20 + n])
blob = raw[28 + n:]
def view(i):
    v = g['bufferViews'][i]
    return blob[v['byteOffset']:v['byteOffset'] + v['byteLength']]
def acc(i, dt, k):
    return np.frombuffer(view(g['accessors'][i]['bufferView']), dt).reshape(-1, k)
prim = g['meshes'][0]['primitives'][0]
P = acc(prim['attributes']['POSITION'], '<f4', 3)
UV = acc(prim['attributes']['TEXCOORD_0'], '<f4', 2) * SIZE
I = acc(prim['indices'], '<u2', 3).astype(int)
rgb = np.asarray(Image.open(io.BytesIO(view(g['images'][0]['bufferView']))).convert('RGB').resize((SIZE, SIZE), Image.LANCZOS)).astype(float) / 255

# Where on the body every spot of the picture is.
where = np.full((SIZE, SIZE, 3), np.nan)
for t in I:
    a, b, c = UV[t]
    x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1
    x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
    x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, SIZE), min(y1, SIZE)
    d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if abs(d) < 1e-9 or x1 <= x0 or y1 <= y0:
        continue
    yy, xx = np.mgrid[y0:y1, x0:x1] + 0.5
    v = ((xx - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (yy - a[1])) / d
    w = ((b[0] - a[0]) * (yy - a[1]) - (xx - a[0]) * (b[1] - a[1])) / d
    inside = (v >= -0.02) & (w >= -0.02) & (v + w <= 1.02)
    where[y0:y1, x0:x1][inside] = ((1 - v - w)[..., None] * P[t[0]] + v[..., None] * P[t[1]] + w[..., None] * P[t[2]])[inside]
empty = np.isnan(where[..., 0])
_, (iy, ix) = distance_transform_edt(empty, return_indices=True)
where = where[iy, ix]
X, Y, Z = where[..., 0], where[..., 1], where[..., 2]

R, G, B = rgb[..., 0], rgb[..., 1], rgb[..., 2]
light = rgb.max(-1)
sat = (light - rgb.min(-1)) / np.maximum(light, 1e-3)
head = Y > 1.24
white = (sat < 0.2) & (light > 0.45)
zone = np.full((SIZE, SIZE), 3, 'u1')
zone[white & ~head] = np.where(Y > 0.965, 4, 5)[white & ~head]
zone = median_filter(zone, 5)
# The painted face stays as it is: eyes with their lashes. Brows go with the hair, lips with
# the skin (they stay redder than it).
front = head & (Z > 0.03) & (abs(X) < 0.13)
zone[front & (Y > 1.424) & (Y < 1.47) & (light < 0.62)] = 1
eyes = front & (Y > 1.35) & (Y <= 1.424) & (abs(X) > 0.02)
eye = eyes & ((light < 0.72) | (sat < 0.3))
zone[eyes & binary_fill_holes(binary_closing(eye, iterations=6))] = 0  # the light browns of the iris too
zone[head & (sat < 0.2)] = 0  # earrings, the whites of her eyes
Image.fromarray(zone * 40, 'L').save(sys.argv[2], optimize=True)
print(sys.argv[2], {k: round(float((zone[~empty] == k).mean()), 3) for k in range(6)})
if len(sys.argv) > 3:
    show = np.array([[255, 255, 255], [255, 60, 60], [160, 40, 255], [255, 200, 120], [40, 200, 90], [40, 120, 255]], 'u1')[zone]
    Image.fromarray(np.hstack([show, (rgb * 255).astype('u1')])).save(sys.argv[3])
