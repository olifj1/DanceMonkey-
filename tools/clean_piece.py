#!/usr/bin/env python3
"""Makes a piece of clothing small enough to ship: python3 tools/clean_piece.py SOURCE.glb wardrobe/x.glb [size]

Keeps the shape, its texture positions and its colour picture (shrunk to `size`, default 1024, and
blacked out where this piece doesn't use it: pieces cut from a whole figure carry all of its paint).
Drops the other pictures (bumps, shine), which the game doesn't draw. The shape isn't moved: the app
lines it up (game/piece-fit.js). List it in wardrobe/library.json. Needs numpy, scipy and Pillow.
"""
import io, json, struct, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
SIZE = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
raw = open(sys.argv[1], 'rb').read()
n = struct.unpack('<I', raw[12:16])[0]
g = json.loads(raw[20:20 + n]); blob = raw[28 + n:]
assert len(g['meshes']) == 1 and len(g['meshes'][0]['primitives']) == 1, 'one mesh with one material, please'
node = next(x for x in g['nodes'] if 'mesh' in x)
assert not any(k in node for k in ('matrix', 'rotation', 'scale', 'translation')), 'apply the object’s transform first'
def view(i):
    v = g['bufferViews'][i]; o = v.get('byteOffset', 0)
    return blob[o:o + v['byteLength']]
def acc(i):
    a = g['accessors'][i]; k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
    return np.frombuffer(view(a['bufferView']), {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']], a['count'] * k, a.get('byteOffset', 0)).reshape(-1, k)
prim = g['meshes'][0]['primitives'][0]
P, N, UV = (acc(prim['attributes'][k]) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0'))
I = acc(prim['indices']).astype('<u2').reshape(-1, 3)
assert len(P) < 65536
tex = g['materials'][prim['material']]['pbrMetallicRoughness']['baseColorTexture']['index']
im = Image.open(io.BytesIO(view(g['images'][g['textures'][tex]['source']]['bufferView']))).convert('RGB').resize((SIZE, SIZE), Image.LANCZOS)
used = Image.new('L', (SIZE, SIZE)); d = ImageDraw.Draw(used)
for t in I:
    d.polygon([tuple(p) for p in UV[t] * SIZE], fill=255)
im = Image.composite(im, Image.new('RGB', im.size, (0, 0, 0)), used.filter(ImageFilter.MaxFilter(13)))
jpg = io.BytesIO(); im.save(jpg, 'JPEG', quality=88)
parts = [P.astype('<f4').tobytes(), N.astype('<f4').tobytes(), UV.astype('<f4').tobytes(), I.tobytes(), jpg.getvalue()]
views, out = [], b''
for p in parts:
    views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(p)})
    out += p + b'\0' * (-len(p) % 4)
doc = {'asset': {'version': '2.0', 'generator': 'tools/clean_piece.py'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0}],
       'meshes': [{'primitives': [{'attributes': {'POSITION': 0, 'NORMAL': 1, 'TEXCOORD_0': 2}, 'indices': 3, 'material': 0}]}],
       'materials': [{'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}}}],
       'textures': [{'source': 0}], 'images': [{'bufferView': 4, 'mimeType': 'image/jpeg'}], 'buffers': [{'byteLength': len(out)}], 'bufferViews': views,
       'accessors': [{'bufferView': 0, 'componentType': 5126, 'count': len(P), 'type': 'VEC3', 'min': P.min(0).tolist(), 'max': P.max(0).tolist()},
                     {'bufferView': 1, 'componentType': 5126, 'count': len(P), 'type': 'VEC3'}, {'bufferView': 2, 'componentType': 5126, 'count': len(P), 'type': 'VEC2'},
                     {'bufferView': 3, 'componentType': 5123, 'count': I.size, 'type': 'SCALAR'}]}
h = json.dumps(doc, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
open(sys.argv[2], 'wb').write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(h) + len(out), len(h), 0x4E4F534A) + h + struct.pack('<II', len(out), 0x004E4942) + out)
print(sys.argv[2], len(I), 'triangles', round((28 + len(h) + len(out)) / 1000), 'KB')
