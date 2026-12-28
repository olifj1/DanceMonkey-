#!/usr/bin/env python3
"""Builds published dances into the app.

  python3 -I tools/bake_dance.py FILE.json [...]

Each file comes from the app's dev menu, Publish a dance (game/publish.js). A dance goes into
content/dances.json, in the place of the one with the same id or at the end; its clips go into
content/clips/, and clips no dance uses any more are deleted. Nothing is written if anything is wrong.
Run by .github/workflows/publish.yml; tools/test_publish.js checks it. --root DIR: another copy of the app.
"""
import argparse
import base64
import json
import re
import sys
from pathlib import Path

LEVELS = ('easy', 'medium', 'hard')
FIELDS = ('id', 'name', 'songId', 'difficulty', 'look', 'lighting', 'picture', 'dancer', 'lights', 'cams', 'blocks')
CLIP = re.compile(r'pub-[0-9a-f]{16}')
MOST = 20_000_000  # bytes of a file


class Wrong(Exception):
    pass


def need(ok, why):
    if not ok:
        raise Wrong(why)


def number(v, low, high):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and low <= v <= high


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
    return {k: c[k] for k in ('id', 'name', 'bones', 'head', 'duration', 'times', 'root', 'rot') if k in c}


def read(path, songs):
    need(path.stat().st_size <= MOST, 'the file is too big')
    try:
        f = json.loads(path.read_text(encoding='utf-8'))
    except ValueError:
        raise Wrong('not a file the app made') from None
    need(isinstance(f, dict) and f.get('format') == 'dancemonkey.publish', 'not a file from Publish a dance')
    need(f.get('version') == 1, 'made by a newer version of the app: update this tool')
    d = f.get('dance')
    need(isinstance(d, dict), 'no dance in it')
    need(re.fullmatch(r'dance\.[\w.-]{1,80}', str(d.get('id'))), "the dance's id is wrong")
    need(isinstance(d.get('name'), str) and 0 < len(d['name'].strip()) <= 60, 'the dance has no name')
    need(d.get('difficulty') in LEVELS, 'the level is wrong')
    need(d.get('songId') is None or d['songId'] in songs, "its song isn't built into the app (music/library.json)")
    blocks = d.get('blocks')
    need(isinstance(blocks, list) and blocks, 'the dance has no moves')
    clips = {c['id']: c for c in map(check_clip, f.get('clips') or [])}
    for b in blocks:
        need(isinstance(b, dict) and isinstance(b.get('moveId'), str) and number(b.get('beat'), 0, 1e5) and number(b.get('beats'), 0, 1e5), 'a move in it is wrong')
        if b['moveId'].startswith('take:'):
            need(b['moveId'][5:] in clips, 'one of its clips is missing')
    beat = f.get('beat')
    if beat:
        need(beat.get('songId') in songs and number(beat.get('bpm'), 30, 300) and number(beat.get('offset'), -10, 60), "the song's beat is wrong")
    return {k: d[k] for k in FIELDS if d.get(k) is not None}, clips, beat


def text(library):
    """One line a move, so a pull request shows what changed."""
    line = lambda v: json.dumps(v, ensure_ascii=False)
    out = []
    for d in library['dances']:
        rest = {k: v for k, v in d.items() if k != 'blocks'}
        moves = ',\n'.join('      ' + line(b) for b in d['blocks'])
        out.append(f'    {line(rest)[:-1]}, "blocks": [\n{moves}\n    ]}}')
    return '{\n  "about": ' + line(library['about']) + ',\n  "dances": [\n' + ',\n'.join(out) + '\n  ]\n}\n'


def used(library):
    return {b['moveId'][5:] for d in library['dances'] for b in d['blocks'] if b['moveId'].startswith('take:')}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('files', nargs='+', type=Path)
    ap.add_argument('--root', type=Path, default=Path(__file__).resolve().parent.parent)
    a = ap.parse_args()
    at, music, folder = a.root / 'content/dances.json', a.root / 'music/library.json', a.root / 'content/clips'
    library = json.loads(at.read_text(encoding='utf-8'))
    songs = json.loads(music.read_text(encoding='utf-8'))
    by_id = {s['id']: s for s in songs['songs']}
    clips, beats = {}, False
    for path in a.files:
        try:
            dance, its, beat = read(path, by_id)
        except Wrong as err:
            sys.exit(f'{path.name}: {err}. Nothing was changed.')
        i = next((i for i, d in enumerate(library['dances']) if d['id'] == dance['id']), None)
        if i is None:
            library['dances'].append(dance)
        else:
            old = library['dances'][i]
            # The card's picture stays while the move in it is still danced.
            if old.get('picture') and any(b['moveId'] == old['picture']['moveId'] for b in dance['blocks']):
                dance['picture'] = old['picture']
            library['dances'][i] = {k: dance[k] for k in FIELDS if k in dance}
        clips.update(its)
        print(f"{'New dance' if i is None else 'Changed'}: {dance['name']} ({dance['difficulty']}, {len(dance['blocks'])} moves, {len(its)} clips)")
        if beat:
            by_id[beat['songId']].update(bpm=beat['bpm'], offset=beat['offset'])
            beats = True
            print(f"The beat of {by_id[beat['songId']]['name']}: {beat['bpm']} BPM, first beat at {beat['offset']} s")
    want = used(library)
    at.write_text(text(library), encoding='utf-8')
    for cid, c in clips.items():
        if cid in want:
            folder.mkdir(exist_ok=True)
            (folder / f'{cid}.json').write_text(json.dumps(c, ensure_ascii=False) + '\n', encoding='utf-8')
    for old in folder.glob('pub-*.json') if folder.exists() else []:
        if old.stem not in want:
            old.unlink()
            print(f'Clip no longer used, deleted: {old.stem}')
    if beats:
        music.write_text(json.dumps(songs, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
