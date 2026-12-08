# Dance Monkey — working notes for Claude sessions

Read this first, then `TASKS.md` and `docs/PLAN.md`. Keep all three current in the same change as the code.

## What this is
A dance game for children, built as an offline web app (PWA) installed on an iPhone's Home Screen, with
its own editors for making the game ("Make" mode). Plain HTML/JS/CSS, **no build step**, our own WebGL
engine, hosted on GitHub Pages from `main`. It will later be wrapped for the app stores. It follows the
framework of the owner's other game, SideScroll (`olifj1/SideScroll`), with lessons from it applied from
the start (see `docs/PLAN.md` → Lessons from SideScroll).

Current version: **0.1.0** (see `CHANGELOG.md`).

## How the owner works
- Works entirely on an **iPhone**: reviews and merges pull requests on the phone, then tests the installed app.
- Session workflow: branch from `origin/main`, commit, push, open a PR with `gh api`. Tell the owner in plain
  words what changed and exactly what to test on the phone. End commits and PR descriptions with the
  attribution lines the system gives you.
- In the same change as the code: update `CHANGELOG.md` (under *Unreleased*), `TASKS.md` (remove finished
  items, add iPhone test steps) and this file.
- Give honest evaluations when asked, plans before big changes, short plain explanations. Ask only when a
  decision is genuinely the owner's. Messages often contain autocorrect typos; read for meaning.

## Rules
1. **Phone-first.** Touch, small screens, portrait and landscape. No package manager, bundler or
   desktop-only tool unless the owner agrees. iPhone's number pad has no minus key: number fields need a ± button.
2. **Generic and data-driven.** Nothing hard-coded to one song, move or avatar. Content is data that editors make.
3. **Edit in the scene.** Editors open in the Make dock beside the live scene, not in separate pages.
4. **Protect saved data.** Work lives in localStorage (later IndexedDB too) on the phone. Never require
   clearing data. Change a stored format with a step in `saved-data-migrations.js`. Every new storage key needs
   a line in `storage-catalogue.json` and an entry in `docs/EXPORT_COVERAGE.md`.
5. **Service worker.** Don't change `CACHE` in `sw.js`: a new name throws away every cached file on every device.
   Code is network-first; images and audio are cache-first by exact URL, so changed media needs a new name or `?v=`.
   New scripts go in `CORE_SHELL`.
6. **Bump `?v=`** on the script and style tags in `play.html` / `index.html` for files you change.
7. **Per-frame code** may only write to the page when a value actually changes.
8. **UK English** in all text (colour, centre). Nothing in code is named after a character; only display names.
9. **Keep files small.** One system per file in `engine/`, `game/` or `editors/`. If a file passes ~1,500 lines,
   split it (SideScroll's main file reached 26k lines; don't repeat that).

## Layout
| Path | What |
|---|---|
| `index.html` | Start page: Play and Make |
| `play.html` | The scene. `?mode=play` (dance) or `?mode=make` (editors). Switch with the top-right button |
| `engine/math.js` | `DM.Math`: v3, quaternions [x,y,z,w], column-major mat4 |
| `engine/shapes.js` | `DM.Shapes`: lathe, capsule (two radii), ellipsoid, flare (open cone), rounded box, disc |
| `engine/renderer.js` | `DM.Renderer`: one toon-shaded WebGL program; `upload`, `begin`, `draw(gpu, model, colour, opts)` |
| `engine/rig.js` | `DM.Rig`: biped skeleton, `worldMatrices(skel, pose)`, `mirrorPose`, `blendPoses` |
| `engine/camera.js` | `DM.OrbitCamera`: drag to orbit, pinch to zoom, tap → `onTap`, `ray()` for picking |
| `game/storage.js` | `DM.Storage`: read (through migrations), write, debounced saves |
| `game/avatar-data.js` | `DM.AvatarData`: default parts, load/save (`dancemonkey.avatar.v1`) |
| `game/avatar.js` | `DM.Avatar`: builds a mesh per part, draws it on its bone, tap picking |
| `game/test-poses.js` | `DM.TestPoses`: stand, T-pose and a procedural test dance (until real moves exist) |
| `game/main.js` | `DM.App`: scene state, modes, play bar, frame loop; events via `App.on(fn)` |
| `editors/editor-shell.js` | `DM.Editors`: the Make dock and its tabs; `register({id, label, render})` |
| `editors/avatar-editor.js` | Avatar editor |
| `saved-data-migrations.js` | `DM.Migrations.upgrade(key, value)` |
| `storage-catalogue.json` | Every storage key and its scope |
| `tools/smoke_test.py` | Headless check of every page |

Scripts are plain globals under `window.DM`, loaded in order by `play.html` (engine → game → editors).

## Engine conventions
- Metres. Y up. The character faces +Z, so its **left is +X**. Bone names: `hips`, `spine`, `chest`, `neck`,
  `head`, `upperArm.L`, `lowerArm.L`, `hand.L`, `upperLeg.L`, `lowerLeg.L`, `foot.L` and the `.R` copies.
- The rest pose is a T-pose and each bone's rest orientation is the world axes, so bone space = world space
  moved to the bone's head. A pose is `{ root: [x,y,z], rot: { bone: quat } }`; missing bones stay at rest.
- `mirrorPose` swaps `.L`/`.R` and reflects across X = 0 (quat → [x, −y, −z, w]).
- Avatar parts are rigid shapes fixed to one bone (`kind` limb / blob / box / flare, see the header of
  `game/avatar-data.js`). Left/right parts have `pair`; the editor changes both unless *Both sides* is off,
  mirroring the X position.
- The renderer uses Uint16 indices: keep any one mesh under 65,536 vertices.
- Tap picking uses each part's bounding sphere, preferring smaller parts.

## Testing
- `python3 tools/smoke_test.py [folder]` serves the repo, blocks service workers, opens every page (landscape
  and portrait), fails on page errors, console errors or 404s, checks tap-to-select and that a paired edit is
  saved, and saves screenshots (default `.screenshots/`, git-ignored). Look at the screenshots.
- Headless Chromium is **not** iPhone acceptance. Always list the phone checks for the owner and add them to
  `TASKS.md` → Needs iPhone testing.

## Gotchas
- An absolutely positioned `<canvas>` with `height: auto` uses its own pixel size, not the space between
  `top` and `bottom`: always give `#stage` an explicit width and height.
- `input type=color` opens iPhone's full-screen picker. SideScroll's inline colour picker should be ported (TASKS).
- The app name matches a well-known song; fine for development, worth rechecking before the app stores.
