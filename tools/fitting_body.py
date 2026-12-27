#!/usr/bin/env python3
"""The dancer's body as a plain model to make clothes on: python3 tools/fitting_body.py characters/dancer.glb characters/dancer.fitting.glb

The same shape, size, place and A-pose the clothes are made in, with no bones (a viewer shows the rigged
file in a T-pose). Not loaded by the app. Run it again if the dancer's own file changes. Needs only Python.
"""
import json, struct, sys

raw = open(sys.argv[1], 'rb').read()
n = struct.unpack('<I', raw[12:16])[0]
g, blob = json.loads(raw[20:20 + n]), raw[28 + n:]
prim = g['meshes'][0]['primitives'][0]
prim['attributes'] = {k: prim['attributes'][k] for k in ('POSITION', 'NORMAL', 'TEXCOORD_0')}
accessors, views, out = [], [], b''

def keep(view, stride=False):
    global out
    v = g['bufferViews'][view]
    o = v.get('byteOffset', 0)
    new = {'buffer': 0, 'byteOffset': len(out), 'byteLength': v['byteLength']}
    if 'byteStride' in v: new['byteStride'] = v['byteStride']
    views.append(new)
    part = blob[o:o + v['byteLength']]
    out += part + b'\0' * (-len(part) % 4)
    return len(views) - 1

def accessor(i):
    a = dict(g['accessors'][i])
    a['bufferView'] = keep(a['bufferView'])
    accessors.append(a)
    return len(accessors) - 1

prim['attributes'] = {k: accessor(i) for k, i in prim['attributes'].items()}
prim['indices'] = accessor(prim['indices'])
g['images'] = [{**im, 'bufferView': keep(im['bufferView'])} for im in g['images']]
doc = {'asset': {'version': '2.0', 'generator': 'tools/fitting_body.py'}, 'scene': 0, 'scenes': [{'nodes': [0]}],
       'nodes': [{'name': 'body', 'mesh': 0}], 'meshes': [{'primitives': [prim]}], 'accessors': accessors, 'bufferViews': views,
       'buffers': [{'byteLength': len(out)}], **{k: g[k] for k in ('materials', 'textures', 'samplers', 'images') if k in g}}
j = json.dumps(doc, separators=(',', ':')).encode()
j += b' ' * (-len(j) % 4)
with open(sys.argv[2], 'wb') as f:
    f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(out)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(out), b'BIN\0') + out)
print(sys.argv[2], (28 + len(j) + len(out)) // 1024, 'KB')
