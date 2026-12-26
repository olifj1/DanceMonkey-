#!/usr/bin/env python3
"""Makes simple pieces over the dancer to test the wardrobe with: python3 tools/make_test_pieces.py OUTDIR

skirt.glb (a flared skirt), bob.glb (hair), boots.glb (thick soles), loose-top.glb (a T-shirt off
her own shape) and faraway.glb (the skirt in centimetres, off to one side and on its side, as some
tools export). Not made to be pretty. Needs numpy.
"""
import json, os, struct, sys
import numpy as np
out = sys.argv[1]
os.makedirs(out, exist_ok=True)
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
raw = open(os.path.join(here, 'characters/dancer.glb'), 'rb').read()
n = struct.unpack('<I', raw[12:16])[0]
g = json.loads(raw[20:20 + n]); blob = raw[28 + n:]
def acc(i, dt, k):
    v = g['bufferViews'][g['accessors'][i]['bufferView']]
    return np.frombuffer(blob[v['byteOffset']:v['byteOffset'] + v['byteLength']], dt).reshape(-1, k)
prim = g['meshes'][0]['primitives'][0]
P, N = acc(prim['attributes']['POSITION'], '<f4', 3), acc(prim['attributes']['NORMAL'], '<f4', 3)
I = acc(prim['indices'], '<u2', 3).astype(int)
JO, WE = acc(prim['attributes']['JOINTS_0'], 'u1', 4), acc(prim['attributes']['WEIGHTS_0'], 'u1', 4)
bone = np.array([g['nodes'][j]['name'] for j in g['skins'][0]['joints']])[JO[np.arange(len(P)), WE.argmax(1)]]

def write(name, P, I, colour, node=None):
    P, I = np.asarray(P, '<f4'), np.asarray(I, '<u4')
    b = P.tobytes() + I.tobytes()
    doc = {'asset': {'version': '2.0'}, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0, 'name': name, **(node or {})}],
           'meshes': [{'primitives': [{'attributes': {'POSITION': 0}, 'indices': 1, 'material': 0}]}],
           'materials': [{'pbrMetallicRoughness': {'baseColorFactor': colour + [1]}}],
           'accessors': [{'bufferView': 0, 'componentType': 5126, 'count': len(P), 'type': 'VEC3', 'min': P.min(0).tolist(), 'max': P.max(0).tolist()},
                         {'bufferView': 1, 'componentType': 5125, 'count': I.size, 'type': 'SCALAR'}],
           'bufferViews': [{'buffer': 0, 'byteOffset': 0, 'byteLength': P.nbytes}, {'buffer': 0, 'byteOffset': P.nbytes, 'byteLength': I.nbytes}],
           'buffers': [{'byteLength': len(b)}]}
    h = json.dumps(doc).encode(); h += b' ' * (-len(h) % 4)
    open(os.path.join(out, name + '.glb'), 'wb').write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(h) + len(b), len(h), 0x4E4F534A) + h + struct.pack('<II', len(b), 0x004E4942) + b)
    print(name, len(I), 'triangles')

def rings(rows, around=64, wave=0):  # rows: (y, half width, half depth, middle z)
    a = np.linspace(0, 2 * np.pi, around, endpoint=False)
    pts = [[(rx + wave * k / len(rows) * np.cos(8 * t)) * np.sin(t), y, z + (rz + wave * k / len(rows) * np.cos(8 * t)) * np.cos(t)] for k, (y, rx, rz, z) in enumerate(rows) for t in a]
    tri = []
    for r in range(len(rows) - 1):
        for k in range(around):
            p, q = r * around + k, r * around + (k + 1) % around
            tri += [[p, p + around, q], [q, p + around, q + around]]
    return np.array(pts), np.array(tri)

waist = P[(abs(P[:, 1] - 0.95) < 0.01) & (abs(P[:, 0]) < 0.2)]
hip = P[(abs(P[:, 1] - 0.84) < 0.01) & (abs(P[:, 0]) < 0.25) & ~np.char.startswith(bone.astype(str), 'hand')]
half = lambda q: (np.abs(q[:, 0]).max() + 0.012, np.ptp(q[:, 2]) / 2 + 0.012, (q[:, 2].max() + q[:, 2].min()) / 2)
(wx, wz, wm), (hx, hz, hm) = half(waist), half(hip)
rows = [(0.955 - 0.02 * k, *(np.array([wx, wz, wm]) + (np.array([hx, hz, hm]) - [wx, wz, wm]) * min(1, k / 5.5))) for k in range(6)]
rows += [(0.84 - 0.02 * k, hx + 0.009 * k, hz + 0.011 * k, hm) for k in range(1, 13)]
SP, SI = rings(rows, wave=0.02)
write('skirt', SP, SI, [0.75, 0.05, 0.3])
c, s = np.cos(-np.pi / 4), np.sin(-np.pi / 4)
write('faraway', np.c_[SP[:, 0], SP[:, 2], -SP[:, 1]] * 100 + [300, 0, 0], SI, [0.05, 0.4, 0.75], {'rotation': [s, 0, 0, c]})

# Hair: a cap down to the jaw, open at the face.
a = np.linspace(-2.2, 2.2, 60); rows = []
top = 1.42
for k, v in enumerate(np.linspace(0.02, 1, 24)):
    e = min(v / 0.55, 1) * np.pi / 2
    y = top + 0.175 * np.cos(e) if v < 0.55 else top - (v - 0.55) / 0.45 * 0.18
    rows.append((y, 0.158 * np.sin(e), 0.172 * np.sin(e)))
HP = np.array([[rx * np.sin(np.pi + t), y, -0.02 + rz * np.cos(np.pi + t)] for y, rx, rz in rows for t in a])
HI = [[r * 60 + k, r * 60 + 60 + k, r * 60 + k + 1] for r in range(23) for k in range(59)] + [[r * 60 + k + 1, r * 60 + 60 + k, r * 60 + 61 + k] for r in range(23) for k in range(59)]
write('bob', HP, HI, [0.4, 0.05, 0.02])

def off_her(keep, d, drop=0):
    t = keep[I].all(1)
    used, J = np.unique(I[t], return_inverse=True)
    return P[used] + N[used] * d, J.reshape(-1, 3)
b = bone.astype(str)
arm = np.char.find(b, 'pperArm') >= 0
write('loose-top', *off_her((P[:, 1] > 0.9) & (P[:, 1] < 1.235) & ~np.char.startswith(b, 'hand') & ~np.char.startswith(b, 'head') & (np.abs(P[:, 0]) < 0.2), 0.016), [0.9, 0.55, 0.05])
BP, BI = off_her((P[:, 1] < 0.24) & (np.char.startswith(b, 'foot') | np.char.startswith(b, 'lowerLeg')), 0.014)
low = BP[:, 1] < 0.03
BP[low, 1] = np.minimum(BP[low, 1], 0.0) - 0.03
write('boots', BP, BI, [0.02, 0.02, 0.03])
