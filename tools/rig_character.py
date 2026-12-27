#!/usr/bin/env python3
"""Rig a character model for the app: python3 tools/rig_character.py SOURCE.glb JOINTS.json OUT.glb

SOURCE  one closed mesh in an A- or T-pose, facing +Z, feet on y = 0, with a colour
        texture (as model makers such as Meshy give it). Not kept in the repo: it's big.
JOINTS  where the joints are in the source: { "scale", "texture" (pixels), "tint" (below 1 leaves
        room for bright stage light on white clothes), "soft", "place" (scale and
        shift that put the source in the joints' own space, see tools/figures.py),  "mend" (boxes, |x| and y, where grey flecks
        in the paint become skin), "neck" (heights where it starts and
        where the jaw is, the jaw line's slope, the neck's radius), "joints":
        { bone: [x, y] or [x, y, z], "tip.head", "tip.hand.L", "tip.foot.L" … } }. The left
        side is mirrored for the right; without z a joint sits in the middle of the body there.
OUT     a small .glb: the mesh as it was, a skin on our 17 bones (engine/rig.js) plus
        four twist bones and, if the joints file has them, two bones a finger (game/character.js), and the colour texture as a JPEG.

Weights: every point starts on its nearest bone, then spreads over the surface by heat
diffusion, so bends are smooth; the head is stiff and only the neck bends ("neck" in the joints file). The skin's bind matrices turn the A-pose to our T-pose.
Needs numpy, scipy and Pillow (a maker's tool: the app never runs it).
"""
import io, json, struct, sys
import numpy as np
import scipy.sparse as sp
from scipy.ndimage import binary_dilation, distance_transform_edt
from scipy.sparse.linalg import splu
from PIL import Image, ImageDraw
from figures import paint_over, where_is

src, joints_file, out = sys.argv[1:4]
cfg = json.load(open(joints_file))
SCALE = cfg.get('scale', 1)
SOFT = cfg.get('soft', 1)  # above 1: joints bend over a longer stretch

raw = open(src, 'rb').read()
n = struct.unpack('<I', raw[12:16])[0]
g = json.loads(raw[20:20 + n])
blob = raw[28 + n:]

def view(i):
    v = g['bufferViews'][i]
    return blob[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]

def accessor(i):
    a = g['accessors'][i]
    k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    dt = np.dtype({5126: '<f4', 5123: '<u2', 5121: 'u1', 5125: '<u4'}[a['componentType']])
    stride = g['bufferViews'][a['bufferView']].get('byteStride') or dt.itemsize * k
    b = view(a['bufferView'])[a.get('byteOffset', 0):]
    return np.stack([np.frombuffer(b, dt, a['count'], 0)]).T if k == 1 else np.lib.stride_tricks.as_strided(
        np.frombuffer(b, 'u1'), (a['count'], dt.itemsize * k), (stride, 1)).copy().view(dt).reshape(a['count'], k)

prim = g['meshes'][0]['primitives'][0]
P = accessor(prim['attributes']['POSITION']).astype(float)
N = accessor(prim['attributes']['NORMAL']).astype(float)
UV = accessor(prim['attributes']['TEXCOORD_0']).astype(float)
I = accessor(prim['indices']).astype(int).reshape(-1, 3)
if 'place' in cfg:  # put a differently sized figure where the joints (and her clothes) are
    P = P * cfg['place']['scale'] + cfg['place']['shift']

# ---- Joints ----------------------------------------------------------------------
def middle(x, y):
    m = (abs(P[:, 0] - x) < (0.05 if x else 0.07)) & (abs(P[:, 1] - y) < 0.02)
    return (P[m, 2].min() + P[m, 2].max()) / 2

J = {k: np.array(v if len(v) == 3 else [v[0], v[1], middle(*v)], float) for k, v in cfg['joints'].items()}
J['tip.head'][2] = J['head'][2]
for k in list(J):
    if k.endswith('.L'):
        J[k[:-1] + 'R'] = J[k] * [-1, 1, 1]
BONES = ['hips', 'spine', 'chest', 'neck', 'head'] + [b + s for s in ('.L', '.R') for b in ('upperArm', 'lowerArm', 'hand')] \
    + [b + s for s in ('.L', '.R') for b in ('upperLeg', 'lowerLeg', 'foot')]
END = {'hips': 'spine', 'spine': 'chest', 'chest': 'neck', 'neck': 'head', 'head': 'tip.head'}
PARENT = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck'}
for s in ('.L', '.R'):
    for a, b, c, top in (('upperArm', 'lowerArm', 'hand', 'chest'), ('upperLeg', 'lowerLeg', 'foot', 'hips')):
        END.update({a + s: b + s, b + s: c + s, c + s: 'tip.' + c + s})
        PARENT.update({a + s: top, b + s: a + s, c + s: b + s})
# Fingers: two bones each, if the joints file has them ("index1.L", "index2.L", "tip.index2.L" …).
FINGERS = [f + k + s for s in ('.L', '.R') for f in ('thumb', 'index', 'middle', 'ring', 'pinky') for k in '12' if f + k + s in J]
for b in FINGERS:
    END[b] = b.replace('1.', '2.') if '1.' in b else 'tip.' + b
    PARENT[b] = 'hand' + b[-2:] if '1.' in b else b.replace('2.', '1.')
SOLID = BONES + FINGERS
tip = lambda b: J[END[b]]

# ---- Weights ---------------------------------------------------------------------
U, inv = np.unique(np.round(P, 5), axis=0, return_inverse=True)  # points split by the texture's seams, joined up
inv = inv.ravel()
T = inv[I]
def away(a, b):
    t = np.clip((U - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(U - a - t[:, None] * (b - a), axis=1)
D = []
for b in SOLID:
    knuckles = [J[f] for f in FINGERS if b.startswith('hand') and f.endswith('1' + b[-2:])]
    d = np.min([away(J[b], k) for k in knuckles], 0) if knuckles else away(J[b], tip(b))  # a palm is as wide as its knuckles
    D.append(np.maximum(0.004, d - 0.05) if b in ('hips', 'spine', 'chest') else d)  # the torso is thick
D = np.array(D).T
D[:, [BONES.index('neck'), BONES.index('head')]] = 9  # these two are set by hand below
near, dist = D.argmin(1), D.min(1)
ii, jj, vv = [], [], []
for k in range(3):
    a, b, c = T[:, k], T[:, (k + 1) % 3], T[:, (k + 2) % 3]
    e1, e2 = U[a] - U[c], U[b] - U[c]
    cot = np.clip((e1 * e2).sum(1) / (np.linalg.norm(np.cross(e1, e2), axis=1) + 1e-12), 0.01, 20) / 2
    ii += [a, b]; jj += [b, a]; vv += [cot, cot]
A = sp.csr_matrix((np.concatenate(vv), (np.concatenate(ii), np.concatenate(jj))), (len(U),) * 2)
L = sp.diags(np.asarray(A.sum(1)).ravel()) - A
area = np.zeros(len(U))
tri = np.linalg.norm(np.cross(U[T[:, 1]] - U[T[:, 0]], U[T[:, 2]] - U[T[:, 0]]), axis=1) / 6
for k in range(3):
    np.add.at(area, T[:, k], tri)
H = area / np.maximum(dist, 0.008) ** 2 / SOFT
lu = splu((L + sp.diags(H)).tocsc())
W = np.stack([lu.solve(H * (near == k)) for k in range(len(SOLID))], 1).clip(0)

# The head is stiff: everything from the jaw up, with the hair and earrings, follows the head bone and
# nothing else, or the face warps. Only the neck bends: chest to neck, then neck to head below the jaw.
# The jaw line slopes (the chin hangs lower than the back of the skull), and what is out past the neck's
# own radius up there (chin, curls, earrings) is head too.
nk = cfg['neck']
ramp = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
lift_ = U[:, 1] + nk['slope'] * np.maximum(U[:, 2] - J['head'][2], -0.02)
headness = ramp(lift_, *nk['jaw'])
out_ = np.hypot(U[:, 0], U[:, 2] - J['neck'][2]) > nk['radius']
headness[out_ & (U[:, 1] > nk['base'][1] - 0.015)] = 1
headness[U[:, 1] < nk['base'][0]] = 0
neckness = np.maximum(ramp(U[:, 1], *nk['base']), headness)
W /= W.sum(1, keepdims=True)
W *= 1 - neckness[:, None]
W[:, BONES.index('neck')] = neckness - headness
W[:, BONES.index('head')] = headness

# Twist bones share an arm's weight along its length: the shoulder end of the upper arm
# doesn't twist with the elbow, the wrist end of the forearm twists with the hand.
TWIST = [f'twist.{b}{s}' for s in ('.L', '.R') for b in ('upperArm', 'lowerArm')]
NAMES = BONES + TWIST + FINGERS
W = np.concatenate([W[:, :len(BONES)], np.zeros((len(U), 4)), W[:, len(BONES):]], 1)
for t in TWIST:
    b = t[6:]
    ab = tip(b) - J[b]
    along = np.clip((U - J[b]) @ ab / (ab @ ab), 0, 1)
    share = 1 - along if 'upperArm' in b else along
    k = NAMES.index(b)
    W[:, NAMES.index(t)] = W[:, k] * share
    W[:, k] *= 1 - share
fourth = np.sort(W, 1)[:, -4][:, None]
W = np.where(W >= fourth, W, 0)
W /= W.sum(1, keepdims=True)
order = np.argsort(-W, 1)[:, :4]
w8 = np.round(np.take_along_axis(W, order, 1) * 255).astype(int)
w8[:, 0] += 255 - w8.sum(1)
JOINTS, WEIGHTS = order[inv].astype('u1'), w8[inv].astype('u1')

# ---- The rest pose (a T-pose with every bone on the world axes) ----------------------
def turn(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v = np.cross(a, b)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + a @ b)

align, rest = {}, {}
for b in SOLID:
    v = tip(b) - J[b]
    side = 1 if b.endswith('.L') else -1
    align[b] = align['hand' + b[-2:]] if b in FINGERS else turn(v, np.array([side, 0, 0.0])) if 'Arm' in b or 'hand' in b else turn(v, np.array([0, -1.0, 0])) if 'Leg' in b else np.eye(3)
    p = PARENT[b]
    rest[b] = np.array([0, J[b][1], 0]) if p is None else rest[p] + align[p] @ (J[b] - J[p])
# Standing on the floor: the legs are straighter now, so lift the body to suit.
sole = {}
for s in ('.L', '.R'):
    f = 'foot' + s
    on = (P[:, 1] < 0.03) & (P[:, 0] * (1 if s == '.L' else -1) > 0)
    sole[s] = P[on]
lift = J['foot.L'][1] - rest['foot.L'][1]
for b in SOLID:
    rest[b] = rest[b] + [0, lift, 0]

def bind(b):
    m = np.eye(4)
    m[:3, :3] = align[b] * SCALE
    m[:3, 3] = -align[b] @ J[b] * SCALE
    return m

# ---- The texture: colours spread past the edges of its pieces, so none show dark seams ------
size = cfg.get('texture', 2048)
im = Image.open(io.BytesIO(view(g['images'][g['textures'][g['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]['bufferView']))).convert('RGB').resize((size, size), Image.LANCZOS)
for box in cfg.get('mend', []):  # grey flecks where there should be skin
    a = np.asarray(im).astype(int); w = where_is(P, UV, I, size)
    bad = (np.ptp(a, 2) < 0.3 * a.max(2)) & (abs(w[..., 0]) > box['x'][0]) & (abs(w[..., 0]) < box['x'][1]) & (w[..., 1] > box['y'][0]) & (w[..., 1] < box['y'][1])
    bad = binary_dilation(bad, iterations=6)
    im = Image.fromarray(paint_over(np.asarray(im), bad, ~bad & (np.ptp(a, 2) > 0.35 * a.max(2)) & (a.max(2) > 150)))
mask = Image.new('1', (size, size))
draw = ImageDraw.Draw(mask)
for t in I:
    draw.polygon([tuple(p) for p in UV[t] * size], fill=1)
_, (iy, ix) = distance_transform_edt(~np.asarray(mask), return_indices=True)
buf = io.BytesIO()
Image.fromarray(np.asarray(im)[iy, ix]).save(buf, 'JPEG', quality=88, optimize=True)

# ---- Write -------------------------------------------------------------------------
chunks, views, accs = [], [], []
def add_view(b, target=None):
    views.append({'buffer': 0, 'byteOffset': sum(map(len, chunks)), 'byteLength': len(b), **({'target': target} if target else {})})
    chunks.append(b + b'\0' * (-len(b) % 4))
    return len(views) - 1
def add(arr, kind, ct, target=None, **more):
    accs.append({'bufferView': add_view(arr.tobytes(), target), 'componentType': ct, 'count': len(arr), 'type': kind, **more})
    return len(accs) - 1
pos = P.astype('<f4')
attributes = {
    'POSITION': add(pos, 'VEC3', 5126, 34962, min=pos.min(0).tolist(), max=pos.max(0).tolist()),
    'NORMAL': add(N.astype('<f4'), 'VEC3', 5126, 34962),
    'TEXCOORD_0': add(UV.astype('<f4'), 'VEC2', 5126, 34962),
    'JOINTS_0': add(JOINTS, 'VEC4', 5121, 34962),
    'WEIGHTS_0': add(WEIGHTS, 'VEC4', 5121, 34962, normalized=True),
}
idx = add(I.astype('<u2').reshape(-1, 1), 'SCALAR', 5123, 34963)
ibm = np.stack([bind(b if b in SOLID else b[6:]).T.ravel() for b in NAMES]).astype('<f4')
ibm_a = add(ibm, 'MAT4', 5126)
nodes = []
for b in NAMES:
    if b in SOLID:
        p = PARENT[b]
        nodes.append({'name': b, 'translation': ((rest[b] - (rest[p] if p else 0)) * SCALE).tolist()})
    else:
        nodes.append({'name': b, 'translation': [0, 0, 0]})
for i, b in enumerate(NAMES):
    p = PARENT[b] if b in SOLID else b[6:]
    if p:
        nodes[NAMES.index(p)].setdefault('children', []).append(i)
# What the app wants to know besides the skin: bone tips, and where the soles touch the floor.
tips = {b: ((rest[b] + align[b] @ (tip(b) - J[b])) * SCALE).round(5).tolist() for b in BONES}
soles = {'foot' + s: [((np.array([J['foot' + s][0], 0, z]) - J['foot' + s]) * SCALE).round(5).tolist() for z in (q[:, 2].min(), q[:, 2].max())] for s, q in sole.items()}
nodes.append({'name': 'body', 'mesh': 0, 'skin': 0})
doc = {
    'asset': {'version': '2.0', 'generator': 'tools/rig_character.py'}, 'scene': 0, 'scenes': [{'nodes': [0, len(nodes) - 1]}], 'nodes': nodes,
    'meshes': [{'name': 'body', 'primitives': [{'attributes': attributes, 'indices': idx, 'material': 0}]}],
    'materials': [{'name': 'body', 'pbrMetallicRoughness': {'baseColorFactor': [cfg.get('tint', 1)] * 3 + [1], 'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': 1}}],
    'textures': [{'source': 0, 'sampler': 0}], 'samplers': [{'magFilter': 9729, 'minFilter': 9987}],
    'images': [{'mimeType': 'image/jpeg', 'bufferView': add_view(buf.getvalue())}],
    'skins': [{'joints': list(range(len(NAMES))), 'skeleton': 0, 'inverseBindMatrices': ibm_a, 'extras': {'tips': tips, 'soles': soles}}],
    'accessors': accs, 'bufferViews': views,
}
body = b''.join(chunks)
doc['buffers'] = [{'byteLength': len(body)}]
head = json.dumps(doc, separators=(',', ':')).encode()
head += b' ' * (-len(head) % 4)
open(out, 'wb').write(struct.pack('<4sIIII', b'glTF', 2, 28 + len(head) + len(body), len(head), 0x4E4F534A) + head + struct.pack('<II', len(body), 0x004E4942) + body)
print(f'{out}: {(28 + len(head) + len(body)) // 1024} KB, {len(I)} triangles, {len(P)} points, hips at {rest["hips"][1] * SCALE:.3f} m, top at {P[:, 1].max() * SCALE:.3f} m')
