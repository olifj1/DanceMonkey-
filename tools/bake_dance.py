#!/usr/bin/env python3
"""Builds what was published into the app.

  python3 -I tools/bake_dance.py FILE.json [...]

Each file comes from the app's dev menu, Publish changes (game/publish.js). What it has goes in the place of what has
the same id, or at the end:
  dances                  content/dances.json, their clips content/clips/ (clips no dance uses any more are deleted)
  moves                   content/moves.json
  lights, cameras, looks  content/shared.js
  fits                    wardrobe/library.json
  beats                   music/library.json
Nothing is written if anything is wrong. The last line printed is a title for the pull request.
Run by .github/workflows/publish.yml; tools/test_publish.js checks it. --root DIR: another copy of the app.
"""
import argparse
import base64
import json
import re
import sys
from pathlib import Path

LEVELS = ('easy', 'medium', 'hard')
FIELDS = ('id', 'name', 'songId', 'difficulty', 'look', 'lighting', 'picture', 'dancer', 'lights', 'cams', 'cam', 'travel', 'joins', 'blocks')
TRAVEL = (None, 'carry', 'turn', 'own')
CLIP = re.compile(r'pub-[0-9a-f]{16}')
MOST = 20_000_000  # bytes of a file


class Wrong(Exception):
    pass


def need(ok, why):
    if not ok:
        raise Wrong(why)


def number(v, low, high):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and low <= v <= high


def check_hands(v, what):
    # Hands worked out from the arms (game/hands.js).
    need(isinstance(v, dict) and all(number(v.get(k), 0, 3) for k in ('wrist', 'curl', 'point')), f'{what}: its hands are wrong')
    return {k: v[k] for k in ('wrist', 'curl', 'point')}


def check_feet(v, what):
    # Feet that are down held still (game/feet.js).
    need(isinstance(v, dict) and all(number(v.get(k), 0, 1) for k in ('hold', 'still', 'flat')), f'{what}: its feet are wrong')
    return {k: v[k] for k in ('hold', 'still', 'flat')}


def check_clip(c):
    need(isinstance(c, dict) and CLIP.fullmatch(str(c.get('id'))), 'a clip without a proper id')
    bones = c.get('bones')
    need(isinstance(bones, list) and 0 < len(bones) < 100 and all(isinstance(b, str) for b in bones), f"clip {c['id']}: no bones")
    try:
        size = {k: len(base64.b64decode(c[k], validate=True)) for k in ('times', 'root', 'rot')}
    except (KeyError, TypeError, ValueError):
        raise Wrong(f"clip {c['id']}: its movement can't be read") from None
    n = size['times'] // 4
    need(n > 0 and size == {'times': n * 4, 'root': n * 6, 'rot': n * len(bones) * 8}, f"clip {c['id']}: part of its movement is missing")
    return {k: c[k] for k in ('id', 'name', 'bones', 'head', 'duration', 'times', 'root', 'rot') if k in c}\
        | ({'hands': check_hands(c['hands'], f"clip {c['id']}")} if c.get('hands') is not None else {})\
        | ({'feet': check_feet(c['feet'], f"clip {c['id']}")} if c.get('feet') is not None else {})


def check_name(v, what):
    need(isinstance(v, str) and 0 < len(v.strip()) <= 60, f'{what} has no name')


def check_id(v, what):
    need(isinstance(v, str) and re.fullmatch(r'[\w-]{1,80}', v), f"{what}'s id is wrong")


COLOUR = re.compile(r'#[0-9a-fA-F]{6}')


def check_colour(v, what):
    need(v is None or (isinstance(v, str) and COLOUR.fullmatch(v)), f'{what} has a wrong colour')


def point(v):
    return isinstance(v, list) and len(v) == 3 and all(number(x, -100, 100) for x in v)


def check_lighting(v, what):
    need(isinstance(v, dict) and number(v.get('ambient'), 0, 5) and isinstance(v.get('lights'), list) and len(v['lights']) <= 8, f"{what}: its lights can't be read")
    for k in ('ambientColour', 'backdrop', 'ring'):
        check_colour(v.get(k), what)
    for lamp in v['lights']:
        need(isinstance(lamp, dict) and point(lamp.get('pos')) and point(lamp.get('aim')) and all(number(lamp.get(k), 0, 100) for k in ('brightness', 'beam', 'softness')), f'{what}: a lamp in it is wrong')
        check_colour(lamp.get('colour'), what)


def check_view(v, what):
    need(isinstance(v, dict) and point(v.get('target')) and all(number(v.get(k), -100, 100) for k in ('yaw', 'pitch', 'dist', 'fov')), f'{what}: its view is wrong')


def check_clothes(v, what, pieces):
    need(isinstance(v, dict) and isinstance(v.get('wear'), list) and isinstance(v.get('colours'), dict) and isinstance(v.get('paints'), dict), f"{what}: the clothes can't be read")
    need(all(p in pieces for p in [*v['wear'], *v['paints']]), f"{what}: something worn isn't in the app")
    for paint in [v['colours'], *v['paints'].values()]:
        need(isinstance(paint, dict), f"{what}: the clothes can't be read")
        for c in paint.values():
            check_colour(c, what)


def only(v, *keys):
    return {k: v[k] for k in keys if v.get(k) is not None}


def light(v, _):
    what = f"The light {v.get('name')}"
    check_id(v.get('id'), what), check_name(v.get('name'), 'a light'), check_lighting(v.get('lighting'), what)
    return only(v, 'id', 'name', 'lighting')


def camera(v, _):
    what = f"The camera {v.get('name')}"
    check_id(v.get('id'), what), check_name(v.get('name'), 'a camera'), check_view(v.get('view'), what)
    need(v.get('how') in ('follow', 'still', 'in', 'circle'), f"{what}: how it moves is wrong")
    return only(v, 'id', 'name', 'how', 'view')


def look(v, pieces):
    what = f"The look {v.get('name')}"
    check_id(v.get('id'), what), check_id(v.get('who'), what), check_name(v.get('name'), 'a look'), check_clothes(v, what, pieces)
    need(re.fullmatch(r'data:image/(jpeg|png);base64,[A-Za-z0-9+/=]{1,200000}', str(v.get('picture'))), f'{what} has no picture')
    return {**only(v, 'id', 'name', 'who', 'picture', 'wear', 'bald', 'paints'), 'colours': v['colours']}


SHARED = {'lights': light, 'cameras': camera, 'looks': look}
KIND = {'lights': 'light', 'cameras': 'camera', 'looks': 'look'}


MOVE = re.compile(r'move-[\w-]{1,60}')


def check_path(p, beats, what):
    # A path that was changed (game/path-shape.js): only the fields it has, all of them numbers.
    need(isinstance(p, dict), f"{what}: its path can't be read")
    out = {k: p[k] for k in ('along', 'feet') if isinstance(p.get(k), bool)}
    for k, field in (('points', 'd'), ('turns', 'v'), ('speeds', 'v')):
        rows = p.get(k)
        if rows is None:
            continue
        need(isinstance(rows, list) and len(rows) < 200, f"{what}: its path can't be read")
        out[k] = []
        for r in rows:
            need(isinstance(r, dict) and number(r.get('b'), 0, beats + 0.01), f'{what}: a point of its path is wrong')
            pair = lambda v: isinstance(v, list) and len(v) == 2 and all(number(x, -100, 100) for x in v)
            fine = pair if field == 'd' else (lambda v: number(v, -100, 100))
            need(fine(r.get(field)) and (r.get('s') is None or fine(r['s'])), f'{what}: a point of its path is wrong')
            out[k].append({**{n: r[n] for n in ('b', field, 's') if r.get(n) is not None}, **({'free': True} if r.get('free') is True else {})})
    return out


def check_move(m):
    need(isinstance(m, dict) and MOVE.fullmatch(str(m.get('id'))), 'a move without a proper id')
    check_name(m.get('name'), 'a move')
    what = f"The move {m['name']}"
    check_colour(m.get('colour'), what)
    bones, frames = m.get('bones'), m.get('frames')
    need(isinstance(bones, list) and 0 < len(bones) < 100 and all(isinstance(b, str) for b in bones), f'{what} has no bones')
    need(isinstance(frames, int) and 1 < frames < 20000 and number(m.get('beats'), 1, 256) and isinstance(m.get('hold'), bool), f"{what} can't be read")
    try:
        size = {k: len(base64.b64decode(m[k], validate=True)) for k in ('root', 'rot')}
    except (KeyError, TypeError, ValueError):
        raise Wrong(f"{what}: its movement can't be read") from None
    need(size == {'root': frames * 6, 'rot': frames * len(bones) * 8}, f'{what}: part of its movement is missing')
    step = m.get('step')
    need(step is None or (isinstance(step, list) and len(step) == 2 and all(number(v, -100, 100) for v in step) and number(m.get('turn', 0), -30, 30)), f'{what}: its travel is wrong')
    need(m.get('blend') is None or number(m['blend'], 0.1, 64), f'{what}: its blend is wrong')
    if m.get('path') is not None:
        m = {**m, 'path': check_path(m['path'], m['beats'], what)}
    if m.get('hands') is not None:
        m = {**m, 'hands': check_hands(m['hands'], what)}
    if m.get('feet') is not None:
        m = {**m, 'feet': check_feet(m['feet'], what)}
    return only(m, 'id', 'name', 'beats', 'hold', 'colour', 'source', 'bones', 'frames', *(('step', 'turn') if step else ()), *(('blend',) if m.get('blend') else ()), 'path', 'hands', 'feet', 'root', 'rot')


def check_block_path(p, what):
    # A block's own way over the floor (game/block-path.js): dots as parts of the block, and places on the stage.
    need(isinstance(p, dict), f"{what}: a path in it can't be read")
    out = {k: p[k] for k in ('along', 'feet') if isinstance(p.get(k), bool)}
    pair = lambda v: isinstance(v, list) and len(v) == 2 and all(number(x, -100, 100) for x in v)
    one = lambda v: number(v, -100, 100)
    for k, field, fine in (('points', 'at', pair), ('turns', 'v', one), ('speeds', 'v', one)):
        rows = p.get(k)
        if rows is None:
            continue
        need(isinstance(rows, list) and len(rows) < 200, f"{what}: a path in it can't be read")
        for r in rows:
            need(isinstance(r, dict) and number(r.get('k'), 0, 1) and fine(r.get(field)) and (r.get('s') is None or fine(r['s'])), f'{what}: a point of a path in it is wrong')
        out[k] = [{n: r[n] for n in ('k', field, 's') if r.get(n) is not None} for r in rows]
    return out


def check_dance(d, clips, songs, pieces, here, moves):
    need(isinstance(d, dict), "a dance can't be read")
    check_name(d.get('name'), 'a dance')
    what = d['name']
    need(re.fullmatch(r'dance\.[\w.-]{1,80}', str(d.get('id'))), f"{what}: the dance's id is wrong")
    need(d.get('difficulty') in LEVELS, f'{what}: the level is wrong')
    need(d.get('songId') is None or d['songId'] in songs, f"{what}: its song isn't built into the app (music/library.json)")
    blocks = d.get('blocks')
    need(isinstance(blocks, list) and blocks, f'{what}: the dance has no moves')
    need(d.get('travel') in TRAVEL and all(isinstance(b, dict) and b.get('travel') in TRAVEL for b in blocks), f'{what}: its travel is wrong')
    if d.get('joins') is not None:
        # How its moves go over into each other (game/joins.js).
        j = d['joins']
        need(isinstance(j, dict) and all(isinstance(j.get(k, False), bool) for k in ('line', 'hold', 'match')), f'{what}: its joins are wrong')
        d['joins'] = {k: True for k in ('line', 'hold', 'match') if j.get(k)}
    for b in blocks:
        if isinstance(b, dict) and b.get('blend') is not None:
            need(isinstance(b['blend'], list) and len(b['blend']) == 2 and all(number(v, 0, 4) for v in b['blend']), f'{what}: how a move in it blends is wrong')
        need(isinstance(b, dict) and number(b.get('begin', 0), 0, 1e3) and all(isinstance(b.get(k, False), bool) for k in ('line', 'hold')), f'{what}: how a move in it begins is wrong')
        need(isinstance(b, dict) and isinstance(b.get('moveId'), str) and number(b.get('beat'), 0, 1e5) and number(b.get('beats'), 0, 1e5), f'{what}: a move in it is wrong')
        if b.get('path') is not None:
            b['path'] = check_block_path(b['path'], what)
        if b['moveId'].startswith('take:'):
            need(b['moveId'][5:] in clips or b['moveId'][5:] in here, f'{what}: one of its clips is missing')
        if b['moveId'].startswith('move-'):
            need(b['moveId'] in moves, f'{what}: one of its moves is missing')
    if d.get('lighting') is not None:
        check_lighting(d['lighting'], what)
    if d.get('dancer') is not None:
        check_clothes(d['dancer'], what, pieces)
    for track in ('lights', 'cams'):
        for b in d.get(track) or []:
            need(isinstance(b, dict) and number(b.get('beat'), 0, 1e5) and number(b.get('beats'), 0, 1e5), f'{what}: its {track} are wrong')
            if b.get('lighting') is not None:
                check_lighting(b['lighting'], what)
            if b.get('shot') is not None:
                need(isinstance(b['shot'], dict), f'{what}: a camera in it is wrong')
                check_view(b['shot'].get('view'), what)
    if d.get('cam') is not None:
        c = d['cam']
        need(isinstance(c, dict) and (isinstance(c.get('id'), str) or isinstance(c.get('shot'), dict)), f'{what}: its usual camera is wrong')
        if c.get('shot') is not None:
            check_view(c['shot'].get('view'), what)
        d['cam'] = {k: c[k] for k in ('id', 'name', 'shot') if k in c}
    return {k: d[k] for k in FIELDS if d.get(k) is not None}


def read(path, songs, pieces, here, moves):
    need(path.stat().st_size <= MOST, 'the file is too big')
    try:
        f = json.loads(path.read_text(encoding='utf-8'))
    except ValueError:
        raise Wrong('not a file the app made') from None
    need(isinstance(f, dict) and f.get('format') == 'dancemonkey.publish', 'not a file from Publish changes')
    need(f.get('version') in (1, 2), 'made by a newer version of the app: update this tool')
    if f['version'] == 1:  # 0.47.0: one dance
        f = {**f, 'dances': [f.get('dance')], 'beats': [f['beat']] if f.get('beat') else []}
    lists = {k: f.get(k) or [] for k in ('dances', 'clips', 'moves', 'fits', 'beats', *SHARED)}
    need(all(isinstance(v, list) and all(isinstance(x, dict) for x in v) for v in lists.values()), "it can't be read")
    clips = {c['id']: c for c in map(check_clip, lists['clips'])}
    new = [check_move(m) for m in lists['moves']]
    known = {*moves, *(m['id'] for m in new)}
    out = {'clips': clips, 'moves': new, 'dances': [check_dance(d, clips, songs, pieces, here, known) for d in lists['dances']]}
    for k, check in SHARED.items():
        out[k] = [check(v, pieces) for v in lists[k]]
    for v in lists['fits']:
        fit = v.get('fit')
        need(v.get('id') in pieces and isinstance(fit, dict) and all(k in ('size', 'x', 'y', 'z', 'loose') and number(n, -5, 5) for k, n in fit.items()), 'how a piece of clothing fits is wrong')
    for v in lists['beats']:
        need(v.get('songId') in songs and number(v.get('bpm'), 30, 300) and number(v.get('offset'), -10, 60), "a song's beat is wrong")
    return {**out, 'fits': lists['fits'], 'beats': lists['beats']}


line = lambda v: json.dumps(v, ensure_ascii=False)


def text(library):
    """One line a move, so a pull request shows what changed."""
    out = []
    for d in library['dances']:
        rest = {k: v for k, v in d.items() if k != 'blocks'}
        moves = ',\n'.join('      ' + line(b) for b in d['blocks'])
        out.append(f'    {line(rest)[:-1]}, "blocks": [\n{moves}\n    ]}}')
    return '{\n  "about": ' + line(library['about']) + ',\n  "dances": [\n' + ',\n'.join(out) + '\n  ]\n}\n'


OPENS = 'DM.Shared = '


def shared_text(before, shared):
    lists = [f'  "{k}": [' + ''.join(f'\n    {line(v)},' for v in shared[k])[:-1] + ('\n  ]' if shared[k] else ']') for k in SHARED]
    return before[:before.index(OPENS) + len(OPENS)] + '{\n' + ',\n'.join(lists) + '\n};\n'


def moves_text(library):
    return '{\n  "about": ' + line(library['about']) + ',\n  "moves": [' + ','.join(f'\n    {line(m)}' for m in library['moves']) + ('\n  ]' if library['moves'] else ']') + '\n}\n'


def used(library):
    return {b['moveId'][5:] for d in library['dances'] for b in d['blocks'] if b['moveId'].startswith('take:')}


def put(items, new):
    """In the place of the one with the same id, or at the end: True if it is new."""
    i = next((i for i, x in enumerate(items) if x['id'] == new['id']), None)
    if i is None:
        items.append(new)
        return True
    items[i] = new
    return False


def refit(source, piece, fit):
    """The file is laid out by hand, a line a piece: only that line changes."""
    lines = source.split('\n')
    for i, l in enumerate(lines):
        if f'"id": {line(piece)},' in l:
            lines[i] = re.sub(r', "fit": \{[^}]*\}', '', l)
            if fit:
                end = lines[i].rindex('}')
                lines[i] = f'{lines[i][:end].rstrip()}, "fit": {line(fit)} {lines[i][end:]}'
    return '\n'.join(lines)


def title(names):
    return 'Publish: ' + (', '.join(names) if len(names) < 4 else f"{', '.join(names[:3])} and {len(names) - 3} more")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('files', nargs='+', type=Path)
    ap.add_argument('--root', type=Path, default=Path(__file__).resolve().parent.parent)
    a = ap.parse_args()
    at = {k: a.root / p for k, p in {'dances': 'content/dances.json', 'moves': 'content/moves.json', 'shared': 'content/shared.js', 'music': 'music/library.json', 'clothes': 'wardrobe/library.json'}.items()}
    was = {k: p.read_text(encoding='utf-8') for k, p in at.items()}
    folder = a.root / 'content/clips'
    library, songs, clothes = json.loads(was['dances']), json.loads(was['music']), json.loads(was['clothes'])
    moves = json.loads(was['moves'])
    shared = json.loads(was['shared'][was['shared'].index(OPENS) + len(OPENS):].strip().rstrip(';'))
    by_id = {s['id']: s for s in songs['songs']}
    pieces = {p['id']: p for p in clothes['pieces']}
    here = {p.stem for p in folder.glob('pub-*.json')} if folder.exists() else set()
    clips, names, beats, clothes_text = {}, [], False, was['clothes']

    def said(kind, name, new, more=''):
        name = ' '.join(name.split())  # one line each
        names.append(name)
        print(f"{'New' if new else 'Changed'} {kind}: {name}{more}")

    for path in a.files:
        try:
            f = read(path, by_id, pieces, here, {m['id'] for m in moves['moves']})
        except Wrong as err:
            sys.exit(f'{path.name}: {err}. Nothing was changed.')
        for m in f['moves']:
            said('move', m['name'], put(moves['moves'], m))
        for d in f['dances']:
            old = next((x for x in library['dances'] if x['id'] == d['id']), {})
            # The card's picture stays while the move in it is still danced.
            if old.get('picture') and any(b['moveId'] == old['picture']['moveId'] for b in d['blocks']):
                d = {**d, 'picture': old['picture']}
            said('dance', d['name'], put(library['dances'], {k: d[k] for k in FIELDS if k in d}), f" ({d['difficulty']}, {len(d['blocks'])} moves)")
        clips.update(f['clips'])
        for k, kind in KIND.items():
            for v in f[k]:
                said(kind, v['name'], put(shared[k], v))
        for v in f['fits']:
            clothes_text = refit(clothes_text, v['id'], v['fit'])
            said('fit', pieces[v['id']]['name'], False)
        for v in f['beats']:
            by_id[v['songId']].update(bpm=v['bpm'], offset=v['offset'])
            beats = True
            said('beat', by_id[v['songId']]['name'], False, f" ({v['bpm']} BPM, first beat at {v['offset']} s)")
    json.loads(clothes_text)  # still a proper file

    want = used(library)
    at['dances'].write_text(text(library), encoding='utf-8')
    at['moves'].write_text(moves_text(moves), encoding='utf-8')
    at['shared'].write_text(shared_text(was['shared'], shared), encoding='utf-8')
    at['clothes'].write_text(clothes_text, encoding='utf-8')
    if beats:
        at['music'].write_text(json.dumps(songs, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    for cid, c in clips.items():
        if cid in want:
            folder.mkdir(exist_ok=True)
            (folder / f'{cid}.json').write_text(line(c) + '\n', encoding='utf-8')
    for old in folder.glob('pub-*.json') if folder.exists() else []:
        if old.stem not in want:
            old.unlink()
            print(f'Clip no longer used, deleted: {old.stem}')
    print(title(names))


if __name__ == '__main__':
    main()
