# DanceBreak — working notes for Claude sessions

Read this first, then `TASKS.md` and `docs/PLAN.md`. Keep all three current in the same change as the code.

## What this is
A dance game for children, built as an offline web app (PWA) installed on an iPhone's Home Screen, with
its own editors for making the game ("Make" mode). Plain HTML/JS/CSS, **no build step**, our own WebGL
engine, hosted on GitHub Pages from `main`. It was called Dance Monkey: the repo, the web address and the saved keys (`dancemonkey.…`) keep that name, because changing them would cut installed apps off from their data. Never show it. It will later be wrapped for the app stores. It follows the
framework of the owner's other game, SideScroll (`olifj1/SideScroll`), with lessons from it applied from
the start (see `docs/PLAN.md` → Lessons from SideScroll).

Current version: **0.77.0** (see `CHANGELOG.md`).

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
3. **Edit in the scene.** Every screen is the scene plus the deck (see *Interface*); details open in the sheet, never
   in separate pages or over the dancer.
4. **Protect saved data.** Work lives in localStorage (later IndexedDB too) on the phone. Never require
   clearing data. Change a stored format with a step in `saved-data-migrations.js`. Every new storage key needs
   a line in `storage-catalogue.json` and an entry in `docs/EXPORT_COVERAGE.md`.
5. **Service worker.** Don't change `CACHE` in `sw.js`: a new name throws away every cached file on every device.
   Pages and code without `?v=` are network-first (the copy after 1.5 s); **code with `?v=` comes from the copy at once** and is refreshed behind it, so a changed file without a
   new `?v=` shows up one opening late. Images and audio are cache-first by exact URL, so changed media needs a new name or `?v=`.
   New scripts go in `CORE_SHELL`.
6. **Bump `?v=`** on the script and style tags in `play.html` / `index.html` for files you change.
7. **Per-frame code** may only write to the page when a value actually changes.
8. **UK English** in all text (colour, centre). Nothing in code is named after a character; only display names.
   Nothing people read says she / her or he / his: other dancers will come. Say *the dancer*, or leave it out.
9. **Nothing by accident** (the owner, 31 Dec 2026): scrolling, turning the view or finding the way about never presses, slides or changes a thing. What slides is tapped first (`DM.UI.arm`, or chosen, as blocks and dots are), sliders use `DM.UI.slide`,
   taps count when the finger comes up (`click`, `tapPad`), and leaving something unsaved asks (`unsaved` in the sheet, `DM.Sheet.leave`). Never act on `pointerdown`. **And everything that can be changed can be undone** (`DM.Undo`).
10. **Simple first** (the owner, 1 Jan 2027: simple and intuitive, with depth for whoever looks for it, easy to find, well named, and the same everywhere). For every screen, old and new:
   - In view: only what most people need. Several settings with one purpose get **one switch** that sets them all well (*Loop*).
   - The rest is folded away under its name, “… options”, or plainly what it is in *Make a move* (`DM.UI.fold`), next to what it belongs to.
   - **Lines that fold are all one thing** (`DM.UI.fold`, the owner, 1 Jan 2027): name, its switch or value (`control`), “i”, arrow, each in its own place even when another is missing. Never build such a line by hand.
   - **Explanations are never on the page**: they go in `editors/help.js` and show behind an “i” (`DM.UI.about`, `about:` of a sheet). On the page only what is so just now, warnings, and what to do when a list is empty.
11. **Keep files small.** One system per file in `engine/`, `game/` or `editors/`. If a file passes ~1,500 lines,
   split it (SideScroll's main file reached 26k lines; don't repeat that).

## Layout
| Path | What |
|---|---|
| `index.html` | Start screen: the artwork (`art/start-dance-break-tall.jpg`), a neon START (the song list) and two small buttons, *Puppet* and *Dev* |
| `play.html` | The scene. `?mode=dance` (the dance list), `?mode=make` (a dance: watching and changing it), `?mode=play` (the studio, opened on the Routine) `?mode=dancer` (dressing her), `?mode=library` (the Library on its own), `?mode=capture` (Capture on its own) or `?mode=game` (the puppet game) |
| `engine/math.js` | `DM.Math`: v3, quaternions [x,y,z,w], column-major mat4 |
| `engine/shapes.js` | `DM.Shapes`: lathe, capsule (two radii), ellipsoid, flare (open cone), rounded box, disc |
| `engine/glb.js` | `DM.GLB`: reads a `.glb` (`parse`: meshes, skin, nodes, images), `picture` |
| `engine/renderer.js` | `DM.Renderer`: soft toon shading, fill light + 2 spotlights with shadow maps, skinned and textured meshes; `setLighting`, `renderShadows`, `begin`, `draw` |
| `engine/rig.js` | `DM.Rig`: biped skeleton, `worldMatrices(skel, pose)`, `mirrorPose`, `blendPoses` |
| `engine/qr.js` | `DM.QR`: QR codes made (`encode`, `draw`) plus shared tables, function patterns, Reed–Solomon |
| `engine/qr-read.js` | `DM.QRRead`: reading a QR code from a picture (`gray`, `decode`) or a grid (`decodeGrid`) |
| `engine/camera.js` | `DM.OrbitCamera`: drag to orbit, pinch to zoom, two fingers to slide (`pan`, `follow`), tap → `onTap`, `ray()` for picking, `glideTo` framings |
| `game/storage.js` | `DM.Storage`: read (through migrations), write, debounced saves |
| `game/avatar-data.js` | `DM.AvatarData`: default parts, load/save (`dancemonkey.avatar.v1`) |
| `game/avatar.js` | `DM.Avatar`: builds a mesh per part, draws it on its bone, shadow `casters`, tap picking |
| `game/character.js` | `DM.Character`: a skinned model that dances (`load`, `fit(pose)`, `update`, `draw`, `casters`) |
| `game/paint.js` | `DM.Paint`: recolours a character's texture by zone (hair, ties, skin, top, legs) from its zones picture |
| `game/piece-fit.js` | `DM.PieceFit`: a piece put on a body: `place`, `shape`, `weights`, `under` (her own shape under it), `join` / `split` |
| `game/fingers.js` | `DM.Fingers`: finger bones (`thumb1.L` … `pinky2.R`), hand `SHAPES`, `set(rot, side, shape)`, the relaxed hand |
| `game/hands.js` | `DM.Hands`: hands worked out from the arms (`fix(pose, hands)`), for clips whose own are poor |
| `game/feet.js` | `DM.Feet`: feet that stay put where they stand (`plan`, `clip`, `move`), for clips whose feet swim |
| `game/arm-room.js` | `DM.ArmRoom`: keeps her arms out of her body when she's drawn (`measure`, `clear`) |
| `game/head-track.js` | `DM.HeadTrack`: the head from a camera's face points (`fit`, `level`, `Tracker`) |
| `game/swing.js` | `DM.Swing`: hair that swings: finds a piece's tail (`tail`), a chain of 5 links with its own bones (`step`, `bones`) |
| `game/wardrobe.js` | `DM.Wardrobe`: her look (colours, what she wears) and the pieces (`SLOTS`, `dress`, `setColour`, `importFile`, `wear`, `refit`, `update`, `remove`) and outfits (`outfits`, `putOn`, `keepOutfit`, `updateOutfit`, `removeOutfit`); event `wardrobe` |
| `game/dance-dancer.js` | `DM.DanceDancer`: the usual dancer and dances with their own (`show`, `sign`, `own`, `asUsual`, `makeUsual`); event `dance-dancer` |
| `game/dancers.js` | `DM.Dancers`: who dances — a character from `characters/library.json`; `body`, `ready`, `choose` (the shape avatar only stands in) |
| `game/lights.js` | `DM.Lights`: saved lights (`list`, `lighting`, `add`, `edit`, `change`, `settle`, `remove`, `uses`, `base`, `dressing`); event `lights` |
| `game/lighting-data.js` | `DM.LightingData`: `complete` a lighting object; `saved`: the one shared lighting from before 0.25.0 (read only) |
| `game/stage-setup.js` | `DM.StageSetup`: how a dance's stage is set (`of`, `choose`, `keep`, `choices`): its look, lighting and ring |
| `game/looks.js` | `DM.Looks`: ready-made lighting (`neon`, `sunset`, `ocean`, `violet`); `lighting(id)`, `plain()` |
| `game/shots.js` | `DM.Shots`: saved cameras (`list`, `add`, `remove`, `look`, `viewAt`, `into`); event `shots` |
| `game/cues.js` | `DM.Cues`: tracks beside the moves, blocks `{ id, beat, beats, fade }` (`TRACKS`, `at`, `place`, `tidy`), where a block fits (`spot`), and the lights at a beat (`lightsAt`, `mixLighting`) |
| `game/dances.js` | `DM.Dances`: built-in dances (`content/dances.json`); `list`, `mine(dance)` = the player's own copy, `prune` |
| `game/dance-ui.js` | `DM.DanceUI`: the dance list (`showList`, `openDance(dance, { edit })`, `newDance`) and the `scene-back` button |
| `editors/dev-menu.js` | `DM.Dev`: the dev menu (`add`, `open`) |
| `editors/publish-ui.js` | `DM.PublishUI`: *Publish changes* in the dev menu: tick, save the file, open GitHub |
| `content/shared.js` | `DM.Shared`: published lights, cameras and looks (written by `tools/bake_dance.py`, never by hand; no `?v=`) |
| `game/stage.js` | `DM.Stage`: the round cyclorama and the lamp fixtures; lamp picking |
| `game/test-poses.js` | `DM.TestPoses`: stand, T-pose and a procedural test dance (until real moves exist) |
| `game/retarget.js` | `DM.Retarget`: MediaPipe landmarks → rig pose (`Retargeter`), One Euro `Smoother`, `convert` (axes) |
| `game/tracker.js` | `DM.Tracker`: camera + MediaPipe Pose or Face Landmarker (`task: 'pose' | 'face'`, pinned version from CDN), `start` / `stop` / `explain` |
| `game/bvh.js` | `DM.BVH`: `parse` BVH text, `pose` (forward kinematics), `toTake` (via the camera retargeting) |
| `game/link.js` | `DM.Link`: two phones linked by WebRTC (`host`, `join`, `accept`, `send`, `sendBinary`, `on`, `state`, `role`, `rtt`), short pairing codes |
| `game/link-files.js` | `DM.LinkFiles`: files over the link (`send`, `onFile`, `onProgress`, `pending`), receiver-driven ranges, resume |
| `game/audio-align.js` | `DM.AudioAlign`: `envelope`, `lag` (two recordings slid against each other), `pair(pairId)` stores the line-up |
| `game/calibrate.js` | `DM.Calibrate`: where a camera is — from the printed sheet (`fromImage`, `search`, `SHEET`) or from the body seen by both (`fromBodies`); `project` |
| `game/foot-lock.js` | `DM.FootLock`: planted feet stay put in takes made after filming (`apply`, `contacts`) |
| `game/fusion.js` | `DM.Fusion`: two views into one dance — `cameras`, `fuse` (triangulation, left / right fixes, one-view points), `level`, `toTake`, `run(pairId)` |
| `game/duo.js` | `DM.Duo`: recording on both phones: clock `sync`, `start` / `stop` (director), the camera phone's recorder and preview |
| `game/qr-scan.js` | `DM.QRScan`: `start(video, onText)` reads QR codes from the back camera; `fromCanvas` |
| `game/travel.js` | `DM.Travel`: where the dancer is from the camera picture — sideways, towards / away, jumps |
| `game/picture-fit.js` | `DM.PictureFit`: the body led by the picture's points (`Fitter.solve`, `camera` for a whole video), feet found on the floor |
| `game/footing.js` | `DM.Footing`: where the dancer stands: feet that are down stay, the body goes over them |
| `game/timing.js` | `DM.Timing`: where a clip begins in its song (`reads`), how far off the beat it is (`beat`), moving it (`shift`) |
| `game/get-ready.js` | `DM.GetReady`: all in view and standing still yet? Capture waits for it after *Start camera* and *Record* (`getReady`, `settling`) |
| `game/live.js` | `DM.Live`: one live tracking session (tracker → smoothing → pose → travel), shared by Capture and games |
| `game/face.js` | `DM.Face`: face readings → avatar expression and head turn, mirroring, `TARGETS` and `match` for Copy the face |
| `game/games.js` | `DM.Games`: the Games tabs; `register({ id, activate, deactivate })`, `setBusy` |
| `game/puppet-game.js` | Puppet, the only game now: the dancer copies you live, like a mirror |
| `game/face-game.js` | **Not loaded** (waits for dancers with faces that move; the smoke test loads it itself). Copy the face: face tracking, targets, hold bar, readings bars, rounds |
| `game/video-process.js` | `DM.VideoProcess`: `track` a video frame by frame (Heavy model), `clean` (fill gaps, smooth both ways), `toTake` |
| `game/db.js` | `DM.DB`: the shared IndexedDB `dancemonkey` (version 5: `takes`, `takeInfo`, `videos`, `songs`, `pieces`, `moves`); `open`, `tx`, `req` |
| `game/beat.js` | `DM.Beat`: `analyse(samples, rate)` → `{ bpm, offset, confidence }`, `TapTempo`, `position(bpm, offset, time)` |
| `game/songs.js` | `DM.Songs`: built-in songs (`music/library.json`) plus imported ones; `list`, `get`, `url`, `importFile`, `update`, `resetBuiltIn`, `remove` |
| `game/music.js` | `DM.Music`: one `<audio>` player (`load`, `play`, `pause`, `seek`, `time`, `setRate`, `setLoop`), and a part repeated exactly (`setRange`, `looping`); event `blocked` |
| `game/loop-sound.js` | `DM.LoopSound`: a part of a song made ready to repeat: `cut` (to the sample, no click), `stretch` (slower, pitch kept) |
| `game/moves.js` | `DM.Moves`: the test moves (made in code), `pose(move, b)` (feet on the floor + `air`), `raw`, `grounded`, posing `helpers` |
| `game/clip-move.js` | `DM.ClipMove`: the sums of making a move from a clip (`plan`, `bake`, `pose`, `activity`, `guess`), and changing a clip's own speed (`redo`) |
| `game/my-moves.js` | `DM.MyMoves`: the player's own moves and the published ones (`ready`, `list`, `add`, `rename`, `remove`, `uses`, `json`); event `moves` |
| `game/zip.js` | `DM.Zip`: zip files made and read (`make`, `open`) |
| `game/backup.js` | `DM.Backup`: everything saved in one file (`make`, `read`, `restore`, `merge`); **a new storage key or store that holds work goes in `KEYS` / `STORES`** |
| `game/backup-ui.js` | `DM.BackupUI`: making a backup and putting one back (in the dev menu) and their cards |
| `game/publish.js` | `DM.Publish`: what is new or changed (`changes`), as one file to build into the app (`make`), and its clips read back (`clip`) |
| `game/project.js` | `DM.Project`: the active project (a routine + its song): `active`, `id`, `song`, `open`, `setSong`, `create`, `duplicate`, `remove`, `cursor` (the Routine's playhead and loop); event `project` |
| `game/routines.js` | `DM.Routines`: routines (`dancemonkey.routines.v1`), `sample(routine, beat)` with blends, `insert`, `tidy`, `dropTake`, `usesTake`, `demo`, `current` |
| `game/joins.js` | `DM.Joins`: how a block comes out of the one before: feet lined up, held, another beat to begin on (`fit`, `steady`), and how far they slide (`at`) |
| `game/takes.js` | `DM.Takes`: takes and videos in IndexedDB (`list`, `get`, `save`, `rename`, `remove`, `saveVideo`, `getVideo`, `listVideos`, `attachVideo`, `removeVideo`), `Recorder`, `sample(take, t)` |
| `game/cam.js` | `DM.Cam`: *Dance cam* / *Free cam* and their button (`isFree`, `dance`, `button`) |
| `game/travel-lines.js` | `DM.TravelLines`: where each block takes the dancer (`paths`), drawn on the floor while a routine is changed (`show`), and one move's while it's made (`move`) |
| `game/main.js` | `DM.App`: scene state, modes, playing (`togglePlay`, `setSpeed`, `setMirror`, `playSong`, `setHint`), frame loop; events via `App.on(fn)` |
| `editors/icons.js` | `DM.Icons`: Lucide line icons kept offline; `svg`, `el`, `fill` (`<i data-icon="play">` in HTML) |
| `editors/ui-kit.js` | `DM.UI`: shared pieces (`el`, `button`, `iconButton`, `row`, `section`, `slider`, `toggle`, `colourField`, `chips`, `seg`, `fold` (more options, folded away), `info` / `about` (an “i”), `empty`, `setText`, `show`, `time`) |
| `editors/help.js` | `DM.Help`: every explanation in the app, in one shape (title, a sentence or two, a list, a tip) |
| `editors/hands-line.js` | `DM.HandsLine`: the *Hands* line (`make(get, set)`), the same on a clip's page and in *Make a move* |
| `editors/feet-line.js` | `DM.FeetLine`: the *Feet* line, the same way |
| `editors/ask.js` | `DM.Ask`: small cards that ask: `name`, `sure`, `menu`, `card` |
| `game/dance-care.js` | `DM.DanceCare`: new (`start`: what the Routine button asks), rename, copy, delete the player's dances, the same everywhere |
| `editors/undo.js` | `DM.Undo`: undo and redo for whatever is being changed (`add` a scope: `when`, `get`, `set`), and their `buttons` |
| `editors/deck.js` | `DM.Deck` (screens per mode, their buttons, accent, full screen) and `DM.Sheet` (details sliding in from the right) |
| `editors/editor-shell.js` | `DM.Editors`: the studio's screens on the deck; `register({id, label, icon, accent, order, bar?, render, flush?, enter?, leave?})` |
| `editors/avatar-editor.js` | The Avatar screen, in the studio (`avatar`) and on its own (`dancer`, mode `dancer`) |
| `editors/move-picker.js` | `DM.MovePicker`: moves (and clips) to watch her do: `tiles`, `play`, `stop`, the *Try some moves* sheet |
| `game/path-shape.js` | `DM.PathShape`: a changed path's sums: points, curves, turning along, rotation and speed, planted feet (`loop`, `build`, `fresh`, `follow`) |
| `game/go-round.js` | `DM.GoRound`: a part of a clip that goes round without a jump: `close` (the end leans into the start, which way it turns), `plant` (feet that are down stay put, also across the join) |
| `game/block-path.js` | `DM.BlockPath`: a block's own path in a routine: stage dots ↔ the move's place (`shape`, `model`, `keep`, `letGo`) |
| `editors/routine-path.js` | `DM.RoutinePath`: those dots on the Routine screen, and *Path* in a block's sheet |
| `editors/curve-track.js` | `DM.CurveTrack`: a flat line with points and handles (`make`, `nudge`, `KINDS`): rotation (`turns`) and speed (`speeds`) |
| `editors/path-tool.js` | `DM.PathTool`: dots and handles dragged on the dance floor (`edit(source)`), for a move or a routine |
| `editors/move-maker.js` | `DM.MoveMaker`: the *Make a move* sheet (`open(take info)`) |
| `editors/light-cards.js` | `DM.LightCards`: lights as pictures (`grid`), their ⋯ menu, and saving one under a name |
| `editors/shot-cards.js` | `DM.ShotCards`: cameras as pictures, their menu, saving the view on the screen |
| `editors/dressing.js` | `DM.Dressing`: her colours and pieces, a slot at a time: arrows (or a swipe) go through what she can wear there, the colours of what's on are under them, a tap on its name opens its fit; `colours` gives each colour a button (`.pots`); the first tab, Looks (`outfits`), is also the full view; `looksRow` is the one row of saved looks, also under *Who dances* |
| `editors/clips.js` | `DM.Clips`: the list of clips (takes and unprocessed videos, this project's first), their sheets, `addToRoutine`, `remove` (also out of routines) |
| `editors/library-editor.js` | `DM.Library`: the Library screen, *Moves*, *Clips*, *Songs*, *Lights* and *Cameras*, and the one Import picker (`open(tab)`, `isOpen`) |
| `editors/pair-editor.js` | `DM.Pair`: the *Two phones* sheet (director / camera steps, QR codes, scanning, paste); `?pair=<code>` opens it as the camera |
| `editors/capture-editor.js` | Capture: camera, live copying, recording, the clip just made; also `DM.CaptureEditor.importFile` / `processVideo` / `processPair` / `progress` for the Library |
| `editors/lighting-editor.js` | `DM.LightingEditor`: the open dance's lights (`forDance`, the Library's Lights inside a dance) and the lamps (`lamps`) |
| `editors/timeline.js` | `DM.Timeline`: the canvas strip (bar numbers, waveform, blocks, playhead) and its touch handling |
| `editors/cue-sheets.js` | `DM.CueSheets`: what those tracks are called, how their blocks look, and their add / change sheets (`KINDS`: a new track goes here and in `Cues.TRACKS`) |
| `editors/routine-editor.js` | The Routine (the studio's main screen): transport, timeline, block / moves / routine sheets |
| `editors/join-line.js` | `DM.JoinLine`: the *Join* line on a move's page: its window and what plays it, the beats it can begin on, each measured |
| `editors/join-window.js` | `DM.JoinWindow`: that window: both moves' shapes, when each foot stands, the curve between them, the playhead |
| `editors/songs-editor.js` | `DM.SongsPanel`, the Library's Songs: song list, import, beat check (dots, clicks), tempo / first-beat nudges, tap along |
| `calibration-sheet.html` | The printable A4 calibration sheet (drawn from `DM.Calibrate.SHEET`) |
| `characters/` | Built-in dancers: `library.json`, the rigged `.glb`, and `*.joints.json` (how it was rigged). A changed `.glb` needs a new `?v=` in `library.json` and `sw.js` |
| `wardrobe/` | Built-in clothes: `library.json` and one small `.glb` each (`tools/clean_piece.py`). A changed file needs a new `?v=` there and in `sw.js` |
| `content/` | Built-in dances (`dances.json`: routines plus `difficulty`, `look`, `picture`) |
| `music/` | Built-in songs (`library.json` lists them with BPM and first beat) |
| `icon3-*.png` | The app icon (the start artwork's dancer, no name on it). A new icon needs new file names; an installed app keeps its old icon |
| `art/` | Artwork (the start screen; the top 150 rows were added so the logo clears the clock). Cache-first by URL: a changed picture needs a new `?v=` (in `style.css` and `sw.js`) |
| `saved-data-migrations.js` | `DM.Migrations.upgrade(key, value)` |
| `storage-catalogue.json` | Every storage key and its scope |
| `tools/rig_character.py` | Makes a dancer: big source model + joints → small rigged `.glb` (numpy, scipy, Pillow) |
| `tools/extract_piece.py` | Cuts trousers (`legs`), `shoes`, a `top`, `hair`, or `scalp` (hair with skin showing between braids) off a whole figure in grey with one item in colour, sized and placed by matching its body to the dancer's (figures come scaled to one height, so hair or soles change everything's size). `LOW HIGH` paints over logos. Then `clean_piece.py`; list with `placed: true` |
| `tools/figures.py` | Shared by the makers' tools: read / write a figure, `match` bodies, `where_is`, `paint_over` |
| `tools/clean_piece.py` | Makes a piece small enough to ship (one shrunk picture, only the paint it uses) |
| `tools/check_piece.py` | Checks a piece before it's added: size, place, and how the app will sort its paint. Its rules copy `sorter` in `game/paint.js`: change both |
| `tools/fitting_body.py` | Makes `characters/dancer.fitting.glb`, the boneless A-pose body clothes are made on (not loaded by the app) |
| `tools/paint_zones.py` | Makes `characters/x.zones.png`: which paint is hair, skin … |
| `tools/make_test_pieces.py`, `tools/test_pieces.js` | Made-up pieces (`tools/fixtures/pieces`) and the checks of paint and fitting |
| `tools/test_swing.js` | Swinging hair on the real dancer: swings, never stretches, settles, sane in every move |
| `tools/test_character.js` | The dancer's file, skeleton, feet on the floor in every move, arm twist |
| `tools/smoke_test.py` | Headless check of every page |
| `tools/test_help.js` | The explanations: each used, each “i” has one, all in the same shape, short |
| `tools/bake_dance.py`, `tools/test_publish.js` | Builds what was published into `content/`, `wardrobe/` and `music/`; the check of packing, building in and reading back |
| `publish/`, `.github/workflows/publish.yml` | A file put in the folder is built in and comes back as a pull request (`publish/README.md`) |
| `tools/test_retarget.js` | Round-trip test of the retargeting (no camera needed) |
| `tools/test_hands.js` | Hands on real mocap (or a file given): straight wrists, the palm's turn kept, pointing, nothing else touched |
| `tools/test_feet.js` | Held feet on real mocap (or a file given) and the real dancer: still while down, legs no quicker; slides, spins, jumps and loops |
| `tools/test_picture_fit.js` | A made-up camera with a real one's faults: a pivoting foot, the other still, knees, jumps, live and filmed; timing |
| `tools/test_video_process.js` | After-filming processing against live, on made-up noisy readings with losses |
| `tools/test_face.js` | Face maths test: head turns, expressions, mirroring, target matching |
| `tools/test_travel.js` | Travel test with a pretend pinhole camera at several heights |
| `tools/test_backup.js` | Zip files, records to files and back, a backup put together with what's on the phone, and that every key marked *yes* is in it |
| `tools/test_loop_sound.js` | A repeated part on made-up sound: length, no clicks going round, pitch and beats when slowed |
| `tools/test_beat.js` | Beat finding on made-up drum tracks (and optionally a real file), tap tempo, beat positions |
| `tools/test_clip_move.js` | Moves made from clips: the right part and speed, smooth going round, kept the same, in a routine, the tempo guess |
| `tools/test_travel_lines.js` | Travel lines: where blocks go, the pulls between them, what's past the ring |
| `tools/test_path_shape.js` | Changed paths on real mocap (or a file given): planted feet, no jumps, going round, turning, rotation, speed |
| `tools/test_loop.js` | Looped moves from real salsa (or a file given; `all` tries every quarter second): flicks, jumps and sliding feet against the clip as filmed, also in a routine |
| `tools/test_joins.js` | Joins on real mocap (or a file given): less sliding, no jumps, beats chosen by hand, all off is as it was |
| `tools/test_block_path.js` | Paths in a routine: placed dots stay, the rest goes along, joins, lengths, putting back |
| `tools/test_carry_on.js` | Moves carrying on from each other (real mocap): no jumps, travel as filmed, turns, flips, gaps, old routines the same; finding an older move's clip |
| `tools/test_cues.js` | Placing blocks on the lights and camera tracks, how lights blend, what each camera sees |
| `tools/test_moves.js` | Test moves and routines: valid poses, feet on the floor, clean loops, no jumps, smooth joins, editing |
| `tools/test_qr.js` | QR codes: grid round trips (all levels, sizes, masks), Reed–Solomon, made-up camera pictures |
| `tools/test_link.js` | Pairing codes: a description packed, unpacked and rebuilt (mDNS, IPv6, outside addresses) |
| `tools/test_audio_align.js` | Line-up by sound on made-up music: delays, levels, muffling, noise, sample rates; a metronome is ambiguous |
| `tools/test_calibrate.js` | Camera placement from the sheet seen by made-up cameras (1080p), and from a body seen by two cameras |
| `tools/test_fusion.js` | Two views into one dance: made-up readings from two cameras (lag, jitter, a lost wrist, left / right mix-ups); with the sheet's cameras and from the body; travel and a jump |
| `tools/test_foot_lock.js` | Planted feet: standing with jitter (the shuffle drops ~90%), a slide and slow travel kept, a jump not planted |
| `tools/test_bvh.js` | BVH import test on `tools/fixtures/cmu_60_01_start.bvh` (or a file given) |

Scripts are plain globals under `window.DM`, loaded in order by `play.html` (engine → game → editors).

## Engine conventions
- Metres. Y up. The character faces +Z, so its **left is +X**. Bone names: `hips`, `spine`, `chest`, `neck`,
  `head`, `upperArm.L`, `lowerArm.L`, `hand.L`, `upperLeg.L`, `lowerLeg.L`, `foot.L` and the `.R` copies.
- The rest pose is a T-pose and each bone's rest orientation is the world axes, so bone space = world space
  moved to the bone's head. A pose is `{ root: [x,y,z], rot: { bone: quat } }`; missing bones stay at rest.
- `mirrorPose` swaps `.L`/`.R` and reflects across X = 0 (quat → [x, −y, −z, w]).
- Avatar parts are rigid shapes fixed to one bone (`kind` limb / blob / box / flare, see the header of
  `game/avatar-data.js`). They can't be changed on screen any more (*Shapes* went in 0.50.0); a saved avatar is kept and still loads.
- The renderer uses Uint16 indices: keep any one mesh under 65,536 vertices.
- **Face parts** have `face: 'eye' | 'brow' | 'mouth'` and move with an expression (`faceMove` in
  `game/avatar.js`: scale, turn and lift around the part's own centre; the side comes from `at[0]`). New face parts
  were added to the defaults, so saved avatars get them on load (no `DESIGN` change).
- **Avatar redesigns:** `DESIGN` in `game/avatar-data.js` numbers the default look. Raising it moves a device's
  older saved avatar to `dancemonkey.avatar.previous.v1` (never deleted) and starts the new defaults. Only raise `DESIGN` for a real new look, and say so in the PR.

## Characters
- **What to ask for, how it must be painted and how to check it:** `docs/MAKING_CHARACTERS.md`, the guide for everyone who makes models. Add new lessons there.
- **Who dances:** `App.body()` = `DM.Dancers.body(...)`: a `DM.Character` or the shape `DM.Avatar`; both have `skel`, `fit(pose)`, `draw`,
  `casters`, `pick`. World matrices are always `worldMatrices(body.skel, body.fit(pose))`. While a character loads nothing is drawn;
  if it can't load, or a face has to move (pose `'face'`), the shape avatar stands in. Choice in `dancemonkey.dancer.v1`; event `dancer`.
- **`App.skel` is the standard skeleton** (`engine/rig.js`): recording, retargeting and moves always use it, so one dance works on
  everyone. `fit` keeps the turns, scales root x / z by leg length (`stride`), and sets the height so the lowest sole point is as far
  off the floor as the standard dancer's foot. It never changes the stored pose. A character's bones are in the standard order.
- **Fingers** aren't in the standard skeleton: a pose's `rot` may name them, or leave them out (then `Fingers.relaxed`, curling more as the wrist bends
  back). `Rig.REST` makes blends go by way of the relaxed hand. A move's `hands` is a shape or `(b, side) => [shape, amount]`. A take has them only
  if its file did (`Recorder` option `more`). `Character.update` works them out from the hand's matrix.
- **Hands from the arms** (0.71.0, the owner's rule): `hands` on a clip or a move (`{ wrist, curl, point }` or null) is done as it's danced, in `Takes.sample` and `ClipMove.pose`, never baked in, so it can always be switched off. *Make a move* works on the clip with its `hands` taken off and keeps its own. In CMU salsa (61_04) the recording itself
  has the left hand 43° up and the right 21° down: it isn't our import.
- **Held feet** (0.72.0): `feet` on a clip or a move (`{ hold, still, flat }` or null), worked out the same way and never baked in. `Feet.plan` looks at the whole clip (or three times round a loop) once: a stretch where a foot is low and slow on one
  spot is a plant, on the ball or the ankle, whichever moved least; a steady slide isn't. It gives each picture a correction per foot, reached by the leg (`PathShape.reach`), the body going down at most 5 cm. Kept in a `WeakMap`, so a changed clip must be a new object or have new `feet`.
  Order: feet as filmed → loop → held feet → path → hands. *Make a move* and a kept move must give the same.
- **Feet on the dancer:** `Character.fit` also puts each ankle where the standard skeleton's is (× `stride`), by bending the leg: with narrower hips a foot that is still on the skeleton swung about on the dancer.
- **Arms out of the body:** `fit(pose, dt)` first runs `ArmRoom.clear`: slices (ellipses, 2 cm apart) of hips, spine, chest, thighs and head, plus half the
  thickness of her clothes (`Wardrobe` gives each piece `main`). The whole arm swings from its shoulder. With `dt` (the frame loop) the correction eases
  over 60 ms. Never stored.
- **Skin:** up to 4 bones a point, `MAX_BONES` 44, sent as 3 rows each. The file's inverse bind matrices turn the model's A-pose to our
  T-pose. Four extra joints `twist.upperArm.*` (doesn't twist at the shoulder) and `twist.lowerArm.*` (twists with the hand) are
  worked out in `Character.update`, not stored in dances.
- **The head is stiff** (the owner's rule): from the jaw up, only the head bone; the neck alone blends (`neck` in the joints file, `rig_character.py`).
- **Making one:** `python3 tools/rig_character.py SOURCE.glb characters/x.joints.json characters/x.glb`. The source models aren't in the repo.
  The native dancer's joints are in the space of the first model (with hair, 1.65 m tall); `place` in her joints file puts the hairless base there.

- **A dancer for each dance** (`dance.dancer`, `game/dance-dancer.js`): a dance has the usual dancer until something is changed inside it; then it keeps a set of clothes of its own,
  following a saved look (`id`) while worn as saved. The wardrobe only knows what's worn *now*: `show(dance)` puts it on (quietly: `putOn(o, true)`), the usual one waits in
  `look.usual`. Anything that changes what's worn must end in `W.onChange` (`save()` does). Only clothes, hair and colours so far; when there are more characters, which one dances goes in
  `dance.dancer` too.
- **Look:** what's worn now, one per character. `Dancers.load` awaits `Wardrobe.dress` so she's never seen undressed. Recolouring
  repaints the whole texture on the CPU (`Paint.repaint`, a table per zone), only when a colour changes.
- **Pieces** are unskinned `.glb` files in the **source model's** space (A-pose, feet on y = 0), which is also the body mesh's own space, so
  they share her bones and bind matrices. `weights` blends the nearest body points allowed for the slot (`FOLLOWS`: a skirt never
  follows a hand), then smooths them over the cloth; hair and extras are rigid. `place` keeps a piece where it was made, but `seat` moves tops and legs onto her if their middles
  are over 1.5 cm out (not if the library says `placed`). `under` pulls skin in beneath clothes (7 mm, more where she stands out of them, only where covered). Hair is
  settled onto the head (`lay`: at least 2.5 mm off the skin, its edge almost on it), never the head onto the hair: her head gives way only well inside the hair's edge, and never at
  the ears (`thin`), or the hairline shows as a step. Fit changes: positions at once, weights 250 ms after the finger stops.
- **Tops** (slot `top`, one at a time): `weights` follows only skin facing the same way as the cloth, and `followRim` gives the last 3 cm
  before an opening the weights of the cloth it's sewn to (a turned-in hem faces the wrong way). `under` runs twice: trousers tuck under a top
  (and into shoes) first, then her body under everything. `closed: true` in the library = it hides her vest, which then takes its colour.
- **Swinging hair** (`swing: { tip, length }` in the library): the tail is what lies within `length` metres of `tip`, walking over the surface, so
  it must only join the head at the hair tie. Drawn with its own bones (her head + 5 links), so it uses none of the 24. `body.swing(mats, dt)` runs once a
  frame in `game/main.js`; `App.snapshot` passes `null` (hanging still). Never stored in a dance. It avoids her skull, shoulders and back, not her arms.
- **A piece's colours:** `Paint.piece` splits its picture into plain cloth and colourful trim (`item.colour`, `item.trim`). `paintHer` gives her
  leggings the colour of long trousers over them. Built-in pieces (`builtIn`, `file`) store only the player's changes.
- **Hair is a piece** (slot `hair`): the base has none. `wearing()` adds the library's `usual` hair unless another is worn or `look.bald`.
  Its colours are the look's `hair` and `ties`, never the piece's own. `paint` in the library tells cloth from trim (`trim` hue, `keepWhite`, `skin`: pale
  partings take her skin colour).
- **No real brands:** model makers copy logos (the trainers came with one). Wipe them before shipping.
- **Thin hair** (`skin: true`, `scalp` in `game/paint.js`): how much pale scalp shows in each spot of the paint is how much skin is blended in, so partings and wisps are
  skin, never the brightest hair. New hair of this kind: saturated hair on pale grey scalp. Brow edges (`mixed`) and the line round the eyes (`rims`) in the body's paint are blended the same way.
- **Colours of a piece:** cloth (`colour`), accent (`trim`) and white parts (`light`, only where `paint.keepWhite`); `names` in `wardrobe/library.json` says what each is
  called on its button. A new piece should be painted in at most these three, clearly apart.
- **Looks** (on screen; `outfits` in the code, because `look` is the whole saved state) are in the look (`outfits`): what's worn in every slot, extras too, plus all colours and the
  skin. Ones from before 0.37.3 have no `skin` in `colours`: they leave it alone, and take the first one chosen while they're on. On screen *look* means only this, never the lights. A piece's colours are the piece's own, so `putOn` writes
  them back to the pieces. `draft` keeps what she had on if it wasn't saved, so going through outfits never loses it. New slots need nothing here; new colours go in `dressed` / `sign`.
- **Framing while dressing** (`PARTS`, `fitted` in `game/main.js`): *Outfits*, *Extras* and *Hair* are fitted to the dancer's real height (`body.tall()`: hair and shoes on)
  between the back button's top edge (below the clock) and the deck. `dressed` (what's worn is now showing) refits, from the angle being looked from.
- A new character needs its own `zones` picture (`paint_zones.py` assumes no hair, dark brows, white clothes).

## Stage and lighting
- **Cyclorama** (`game/stage.js`, `CYC`): a lathe — floor radius 4.2 m, a 1.6 m curve, wall up to 8 m. The camera
  stays inside it (`maxDist` 5.2, pitch never below the floor).
- **The floor** (`game/stage.js`): the ring, a faint grid out to it (`GRID`, 35 cm squares) and a mark in the middle (`MARK`), all in the ring's colour, on every screen. The owner wants the grid *subtle*.
- **Lights** (`game/lighting-data.js`): fill light (`ambient` × `ambientColour`) plus up to two spotlights
  (`Renderer.MAX_LIGHTS`). Left / right are as the audience sees the stage (the dancer's right). Beam = degrees
  from the centre to the edge (the editor shows the full width); soft edge blends the outer part of the beam.
- **Shading:** on the stage a soft two-step toon response per light; on the dancer (`SKIN` shader) one wide, gentle fall-off (the owner found the two-step harsh on arms and
  jaw), and her own shadow fades out where she turns away from the light (`turned`) so it draws no second edge. Faded by the beam, then `compress` rolls bright light off
  instead of clipping. Shadow maps: 1024², distance from the light in metres (÷ `RANGE`) packed into RGBA (works on every phone).
  `renderShadows(casters, focus)` aims each map at a ball round the dancer (about 2 mm a texel); without a focus (a game's things
  spread about) it covers the beam. Faces towards the light go into the map, with 4–18 mm of slack and a 6 mm normal offset, so
  the dancer **shadows herself** (the owner asked for this: keep it). 16 smoothed samples on a character, spread `SOFT` (3) texels apart for a 2 cm soft edge, 9 elsewhere. Only the
  dancer and game things cast shadows; the cyclorama and lamps don't. Lamps don't receive shadows.
- **Skin in coloured light:** the skinned shader keeps 30% of the light uncoloured, so skin doesn't turn green.
- **Saved lights:** `dance.look` is the id of a light (built in or the player's own) and the dance **follows** it; `dance.lighting` is this dance's own changes. `App.showLight(id)` puts a
  light on the stage by itself and edits then change that light (the Library, after *Edit*). **Changing a preset** keeps the player's own version under the same id, which stands in for it everywhere; removing it brings the original back. Deleting one copies its lighting into the dances that used it. `lighting.ring` is the floor ring.
- Changing lighting: edit `App.lighting` (the open dance's), then `App.lightingChanged()` (re-applies and saves it with the dance). The Library's Lights glides
  the camera to the 'rig' framing (`App.frame`) and back to 'dancer' when left.

## Camera tracking
- **Tracker files** come from `cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@<VERSION>` and
  `storage.googleapis.com/mediapipe-models/…`; `sw.js` caches them cache-first (`isTrackerFile`), so keep the
  version pinned in `game/tracker.js`. Vendoring them into the repo is a task (needed for the app stores).
- **Axes:** MediaPipe world landmarks are metres from the mid-hip, x image-right, y down, z away from the
  camera; `convert` makes them (x, −y, −z). A person facing the camera then matches our rest pose (left = +X).
- **Retargeting** uses directions only: torso frames from the hip / shoulder lines and the body's up direction,
  head from the whole face (`game/head-track.js`: a face shape laid over up to 11 points; for cameras `{ head: { camera: true, level } }` takes out the usual
  pitch — learnt live, a median for videos — limits it to a neck's reach, and holds then eases upright when lost; `convert(world, image)` marks a face outside the picture unseen), every limb bone turned the smallest amount from its
  parent to point along its tracked segment, then **twisted** about its length: upper arms so the elbow's hinge (rest:
  bending forwards, side = dir × +Z) matches the arm's bend plane, thighs likewise for the knee (bending backwards,
  side = dir × −Z), trusted only from 15° of bend (fully at 35°); hands so their rest across-the-knuckles direction
  (index → little finger = −Z) matches. A limb bone not seen (visibility < 0.5) **holds** its last local rotation for
  `HOLD` (20) calls, then eases to the standing pose over `FADE` (15); one never seen rests standing. So make a new
  `Retargeter` per take or session. `groundOffset` keeps the lowest foot on the floor; `DM.Travel` then adds movement and jumps.
- **The picture leads** (0.69.0; checked on the owner's own filmed song): the tracker's 3D points are a rough guess (hands 24° and feet 13° off the stick figure; feet squashed towards the camera). `PictureFit.solve` puts each joint on its line of
  sight through the picture point; the guess and the bone's length only say how deep. Which way is up: the weight is over the feet, on average. The lower foot is on the floor, which fixes how near the body is (its size wobbles with each knee bend). A foot's heading is heel to toes on the floor.
  `Footing` then moves the root from feet that are down. Live and filmed use the same code (`DM.Live.handle`, `VideoProcess.toTake`); filmed has no lag, and evens depth more. Two phones (`fusion.js`) don't use it. Takes keep `picture` (the picture points), `aspect`, `fit: 2`. `DM.Travel` is only used for jumps now.
- **A clip processed again keeps its id**, name, song and place in routines.
- **Travel** (`game/travel.js`; its x and z are from before 0.69.0): picture positions are converted to metres with the shoulder–hip length (metres
  from the world landmarks ÷ picture length). Sideways = hip movement since the start (or *Centre me here*);
  towards / away = body size against the start size, assuming 2.5 m at the start; both × the *Moving around*
  amount, kept within 3.4 m. Jumps = the lower foot rising above its last half-second, where past positions are
  first shrunk towards the picture's horizon by the change in body size (so walking away isn't a jump). The
  horizon is a running straight-line fit of foot height against body size while the feet are down; until it's
  learnt, a bigger rise is needed. Uses raw (unsmoothed) body size for the jump maths.
- **Foot locking** (`game/foot-lock.js`, only `Fusion.toTake` now, and `contacts` for paths):
  a foot within 5 cm of the floor moving slower than 0.2 m/s (judged over ±5 frames, so jitter doesn't count) for at
  least 3 frames is planted; its frame-to-frame drift is taken off the root (x, z), and that correction fades with a
  0.5 s time constant so real travel survives. No averaging of the correction (that would let the jitter back).
- **Smoothing** is a One Euro filter per landmark coordinate (levels in `SMOOTHING`), applied before retargeting.
  Recordings keep the **raw** landmarks too, so takes can be retargeted again with better methods later.
- **Mirror:** recorded poses are the dancer's true left and right. "Copy like a mirror" (`state.liveMirror`) only
  changes what's shown live; Play's Mirror button mirrors any dance.
- The camera view is letterboxed (`object-fit: contain`): draw on the picture's rectangle inside the box (see
  `drawOverlay`), never on the box.
- While the camera runs, the Capture screen's deck shows the camera view (`.camera-view`) and its bar holds Record,
  settings and Camera off (`body.capturing` is set too).
- The camera runs only while the Capture tab is open in Make; leaving the tab, switching to Play or hiding the
  app stops it (`leave`, the `mode` event, `visibilitychange`).
- **Video takes** (`game/video-process.js`): `track` seeks a hidden in-page `<video>` (iPhone only decodes videos in the
  page) to every 1/30 s and runs the Heavy pose landmarker (`DM.Tracker.landmarker('pose', 'heavy')`, timestamps
  rising); a `detector` can be passed instead (tests). It waits while the page is hidden and asks a missed seek again. `clean` (two phones) fills per-point gaps up to 0.6 s with straight lines
  (visibility 0.6) and runs the One Euro smoother forwards then backwards at half strength (`HALF`). `toTake` then
  retargets and adds `DM.Travel` like live. Recording uses `MediaRecorder` on `DM.Tracker.stream()` (mp4 preferred,
  2.5 Mb/s); the camera is stopped before processing. The video is saved first (`saveVideo`), then linked to its take
  (`attachVideo`, which replaces an older take of the same video); a video with `takeId: null` is listed as not
  processed. Processing is one at a time (`busy`). **Timestamps:** a landmarker lives for the page and refuses
  timestamps that don't rise, across videos and live sessions: always go through `DM.Tracker.nextStamp(lm, ms)`
  (each video starts 1 s after the landmarker's `lastStamp`).
- **BVH import** (`game/bvh.js`): joint names matched loosely (`NAMES`, `SIDES`); file units scaled so its hip
  height matches our rig; joint positions become tracker-style body points (ears and nose placed from the head
  joint's turn; index and little finger either side of the hand, on its thumb's side, so palms turn; whole fingers via `bend` when the file has three joints each) and go through `Retargeter`, then root x/z travel is added, centred on the clip's average.
  Resampled to 30 fps. Takes keep `source: 'bvh'`, `sourceFile`, `sourceFps`. No smoothing (mocap is clean).
  The file picker has no `accept` filter because iPhone greys out .bvh files it doesn't recognise.
- **Wrong speeds:** some CMU files say 120 fps but were captured at 60. `REALLY_60` in `game/bvh.js` lists the subjects checked on the library's own pages (its frame rate column), matched by file name. Add others only once checked.
- **Mocap licences:** CMU (`mocap.cs.cmu.edu`) is free for research and commercial use. Bandai Namco's set
  (CC BY-NC-ND), Motorica and the Cyprus dance DB are non-commercial: fine to try, never ship. AIST++ needs its
  terms checked before shipping. Built-in content must only use data we may ship.
- **Games** (`?mode=game`): only *Puppet* now (one game: no navigation). It shows the dancer from the front, mirrored, and sets the middle of the stage (`DM.Live.recentre`) once the whole body has been in view for a second.
  A game that needs more: a game adds a scene layer with `App.addLayer({ update(dt, mats), casters(), draw(renderer, pulse) })`,
  frames the camera with `App.frame('behind')`, turns mirroring off, and swaps the lighting with `App.useLighting(fn)`
  (never saved; `useLighting(null)` restores). It starts the camera itself with `DM.Live` and only during a round.
  Hands are hit-tested at 60% along the hand bone.
- **Games tabs** (`game/games.js`): `App.state.game` / `App.setGame(id)` (event `game`, kept in the URL). A game's
  `activate` sets its framing, mirroring, pose and lighting; `deactivate` stops its camera and puts them back. Only
  one runs at a time, so the games share `#game-status`, `#game-pip` and `#game-video`.
- **Face tracking** (`game/face.js`): readings use Apple's names; `OWN_SIDE` says *Left* means the person's own left
  (flip it if winks show on the wrong eye on the phone). Head turn = the transform's rotation (camera space: x to the
  picture's right = the person's left, y up, z towards the camera), 90% copied, at most 55°; pseudo readings
  `headTurnLeft/Right`, `headTiltUp/Down` (25° = 1). `App.setFace({ expression, head })` + pose `'face'` (standing, the
  head turned, split 35% neck / 65% head); expressions are mirrored with `liveMirror`. Targets are data:
  alternatives of `[reading, min, max?]`; *Easier* multiplies minimums by 0.75. Face tracking works best within about
  1.5 m; it isn't run together with body tracking.
- **Camera follow:** each frame the camera's target eases towards the hips (x and z), except in the Lighting tab
  or while a framing glide runs.
- `DM.App` events: `select`, `pose`, `mode`, `dance`, `takes`, `songs`, `routines`, `project`, `light-select`, `playing`. `App.chooseSong(id | null)`. `App.chooseDance(id | 'test')` loads a take for Play.

## Music
- **Songs** (`game/songs.js`): built-in songs are files in `music/` listed in `music/library.json` (with `bpm`, `offset`
  = time of the first downbeat in seconds, credit and licence); beat edits to them are stored in the `songs` store as
  `{ id, builtIn: true, bpm, offset }` and laid over the library entry. Imported songs keep their file (blob) there.
  Only ship songs whose licence allows it (the built-in one is Pixabay: free commercial use).
- **Clock:** in Play, when a song is chosen the music's time drives everything: `state.beat` comes from
  `DM.Beat.position`, and a take recorded to that song plays at `music time − take.song.start` (looping seeks the music).
  Otherwise the test dance advances at the song's BPM. Speed changes `playbackRate` with `preservesPitch`.
- **Recording to music:** the first recorded frame stores `take.song = { id, start }` (song time then); video takes
  store the song time when the recorder started. Takes keep raw times, so a later BPM fix doesn't move them.
- **Beat finding:** bass-weighted onset flux, autocorrelation 60–200 BPM with a preference around 120, then a comb fit
  over the whole song (snapped to a whole BPM when as good) and the phase. Analysis runs on an `AudioContext` decode,
  mixed down to ~22 kHz mono. Halving / doubling is left to the ½× / 2× buttons.
- **Repeating a part** (`Music.setRange`, the owner: looping has to be clean): an `<audio>` element can't jump back on time, so while the Routine loops, the part is played by Web Audio from memory (`src`), and
  `Music.time()` comes from that clock. The routine's `loopMusic` tells it the range every frame; turning it on must be in a tap (`wake`). Until the part is ready, after a speed change, or where Web Audio
  isn't allowed, the element plays on and the Routine's `tick` seeks back as before. Never set `state.beat` back at the loop's end while `Music.looping()`. The song is kept decoded only while there is a range.
  If the phone takes the loop's sound away (`drop`), the element plays on and the range is gone back in by hand; `Music.log()` (Dev → Sound log) says what happened. The audio session is set before any sound, never at the handover.
  `intoLoop` (`game/main.js`) moves the dancer from the loop's end into its start.
- **Range requests:** iPhone asks for media in byte ranges; `sw.js` (`rangeResponse`) answers them from the cached
  file with a 206. The smoke test server supports ranges too.
- iPhone may block autoplay: `DM.Music.play` rejects and emits `blocked`; Play shows *Tap ▶ to start the music*.

## Projects
- A **project** is a routine (`game/routines.js`) plus its song; the active one is `DM.Routines.current()` (kept in
  `dancemonkey.routines.v1` → `current`). `DM.Project` changes it and emits `project`; the Routine, Capture and Songs
  screens listen. Takes and videos carry `projectId` (optional; older ones have none and list under *Other clips*).
- **Capture and Library:** Capture holds only the clip just made (`latest`); it is saved at once, and `replacing` is the take a retake
  removes after the new one is saved. Everything else is in the Library. In the app's words a take is a *clip*.
- **Capture on its own** (mode `capture`): no bars, so no Free / Clip. Music is `settings.ownSong` (or none), from its start after a count in seconds; `watchEnd` stops at the song's end. The clip has no
  `projectId`; *Make a routine* is `DM.Clips.newDance`.
- In a routine, Capture's *Music while recording* is `settings.music` = `'project'` (the project's song) or `'none'`.
- `DM.Project.cursor = { beat, loop }` is written by the Routine screen (playhead, loop range) for recording from there.
  `DM.Project.range({ mode, bars })` turns it into beats to record (`free`: from the playhead's bar, `to: null`; `clip`:
  the loop, or n bars) and `times(range, song)` into song seconds (`start`, `stop`, `countFrom` = a bar earlier).
- **Recording to the song** (Capture, `settings.recordMode` free / clip, `clipBars`, `putInRoutine`): the count-in is
  the bar before `start`, played on the music and shown on `#countdown`; a requestAnimationFrame watch starts the
  recorder at `start` and stops it at `stop` (or when the song ends). The first frame's song time is `take.song.start`;
  a clip take keeps `clip = { from, to }` in beats. `placeClip` puts it into the project with `DM.Routines.placeTake`
  (`takeFrom` = song time of `from` − `take.song.start`; may be slightly negative, the first pose holds). Video clips
  are placed after processing. `DM.CaptureEditor` (pretend / frame / state) is only for the smoke test.

## Two phones
- **Linking** (`game/link.js`): the Director's `host()` makes an offer with a negotiated data channel (id 0, so both sides
  make it), waits for addresses (`gatherMs`, STUN in `iceServers`), and `pack`s it: version, offer / answer, a session
  number, ICE ufrag and pwd, the sha-256 fingerprint and up to 6 UDP addresses (IPv4, IPv6 or mDNS names) → base64url.
  The other side `unpack`s and rebuilds a minimal description (`sdp`). The answer must carry the same session number.
  The Director's code is shown as a link (`url(code)`: `play.html?mode=make&pair=<code>`) so the iPhone Camera app opens
  it; the app removes `pair` from the address after reading it. Messages are JSON (`{ t: … }`; `ping` / `pong` are
  answered inside and give `rtt()`); `sendBinary` for files later. Event `link` on `DM.App` when the state changes.
- **QR** (`engine/qr.js`, `engine/qr-read.js`): our own (byte mode, versions 1–40). The reader binarises by local mean,
  finds finders (1:1:3:1:1, tolerance 0.5, checked down / across / diagonally), measures the module size along the
  code's axes, finds the bottom-right alignment square along those axes (widening search), maps with a homography and
  tries the nearest sizes; transposed for mirrored pictures. `DM.QRScan` shrinks frames to 480 px, every 150 ms.
- The Capture camera is stopped before scanning (`DM.CaptureEditor.stopCamera`).
- **Files** (`game/link-files.js`): `file-offer` → the receiver asks `file-want` with missing ranges → 16 KB binary chunks
  (header: transfer number, offset; paced by `bufferedAmount`) → `file-sent` → the receiver asks again or puts it
  together and says `file-done` (then the sender forgets it). On a new link the receiver asks for what's missing.
  `dropEvery` drops chunks on purpose (tests).
- **Recording on both** (`game/duo.js`): on linking the director runs `sync` (8 `clock` pings, the fastest wins:
  camera clock = director clock + `offset`). Capture, when `DM.Duo.linked()`, always records video, adds a microphone
  track (no echo cancelling, so the music is heard), and sends `rec-start` / `rec-stop` with a `pairId`. The camera
  phone (`cameraOn` on linking: back camera + sound, wake lock) records, answers `rec-started` with its clock, keeps a
  copy and sends the file. The director saves it with `pair: { id, view: 2, start, clock }`; its own video has
  `pair: { id, view: 1, start }` (`start` = director `performance.now()` when its recorder started). Event `duo`.
- **Line-up by sound** (`game/audio-align.js`): both videos decoded (`DM.Songs.decode`), onset curves at 200 a second
  (log loudness rises, normalised), correlated over ±0.75 s around the clocks' guess, refined with a parabola. Used
  when score > 0.15 and margin > 0.08 (how much better than any place 40 ms or more away; a steady beat gives small
  margins, hence the narrow window); else the clock. Stored on both videos as `pair.lineup = { lag, by, score, margin }`
  (`lag`: seconds the second camera started after the first; first-video time = second-video time + lag). Run when the
  second video arrives and when the director's own video is saved (whichever is last). `DM.Takes.updateVideo(id, patch)`.
- **Calibration** (`game/calibrate.js`): the sheet (`SHEET`: a 150 mm QR saying `DMCAL2:150:176:263` inside a black frame
  whose inside edge is 176 × 263 mm, 10 mm band, all centred on A4) is held up. The QR's four points give a rough
  homography; `findFrame` then looks across each side of the frame's inside edge (dark outside → light inside, ±12 mm,
  then ±4 mm from the first fit), fits lines and meets them at the corners. From that homography: focal length (only
  if the sheet is seen at more than 30°; otherwise `guessFocal` = 0.816 × the long side, a phone's main camera) and
  the camera's turn and place. World: the sheet's centre is the origin, y up (the page's top edge level), z out of the
  page; the floor comes from the feet later. Cameras use x right, y down, z forwards; `R` is world → camera. Readable
  to about 3 m at 1080p. Straight on, the turn is least sure (a few degrees). `search(video)` tries frames for some
  seconds; results also carry `fx` (focal ÷ width) since the director records at 640 × 480 (4:3; it looks for the sheet
  at 1920 wide, 4:3, so the view matches). `DM.Duo.findSheet(video)` runs both phones (`calib-find` / `calib-result`)
  and keeps `{ director, camera, distance, angle }`, saved into `pair.calib` of every two-phone recording.
  `fromBodies(frames)`: Horn's rotation between the two cameras' hip-centred world points (all frames at once), and the
  place from the hips' direction in the picture at the distance the shoulder–hip length says (median).
- **Both views into one dance** (`game/fusion.js`): `run(pairId)` tracks both saved videos (`track` now also returns
  `width` / `height`), then `cameras` (from `pair.calib`, focal = `fx` × the video's width, centred; or `fromBodies`, with
  camera A's axes as the world until `level` turns it upright using the body's up and facing), then `fuse`: for each of
  the first video's frames, the second video's frame at `t − lag`; per group (face, arms, legs) the second view's labels
  are swapped if that triangulates at least 30% better; each point seen by both (visibility ≥ 0.5) is triangulated
  (least squares, weighted) and kept if it reprojects within 5% of the picture width; a point only one view sees comes
  from that view's own 3D (its world points turned by the camera's `R`) placed on the triangulated hips. `level` puts
  the floor at the low tenth of the lowest foot point. `toTake` cleans like a video (`VideoProcess.clean` on absolute
  points), retargets hip-centred points, root x / z = the hips × (our leg length ÷ the dancer's), and adds jumps when
  the lowest foot is over 3 cm up. Source `'multi'`; `take.from` = where the take starts in the first video (added to
  `song.start`); `take.views = { by, lineup, swaps }`. Capture: a two-phone recording saves its video and waits
  (`waitForPair`, 3 min, then the video on its own); `DM.Duo.onReady(fn)` fires once both are lined up →
  `processPair`, which attaches the take to the first video and marks the second (`takeId`). `DM.Fusion.testDetectors`,
  `DM.Duo.fireReady` and `DM.CaptureEditor.saveOwnPair` exist for the smoke test.

## Moves and routines
- **Moves** (`game/moves.js`) are `{ id, name, beats, colour, hold?, make(b) }`; `make` returns `{ root: [x, 0, z], rot, air }`
  for b beats in. Arms are aimed by direction in chest space with `arm(rot, side, upper, lower)`, written as [out to that
  side, up, forwards] (mirrored for the right); legs by `leg(rot, side, lift, bend, out)` with the foot kept flat.
  `grounded` then puts the lowest foot on the floor (`DM.Retarget.groundOffset`) and adds `air`. Moves must loop (pose at
  0 = pose at `beats`) unless `hold` (an ending: a longer block holds the last pose). Opposite directions must be
  turned through with `turn`, not `mix` (mixing passes through zero). `tools/test_moves.js` checks all of this.
- **Moves made from clips** (the owner: a saved move is a new thing, not linked to its clip): `ClipMove.plan(take, { start, bpm, beats, repeats, centre })` dances straight from the clip while choosing; `bake` copies it (30 a
  second, Int16) into a record with the id `move-…`, kept in the IndexedDB store `moves` and, published, in `content/moves.json`. `DM.Moves.get` finds them; `DM.Moves.list()` is only the ones made in
  code (the demo routine is built from it: don't add to it). They are read a moment after the page opens (`MyMoves.ready`): `tidy` keeps their blocks meanwhile. Their poses are `absolute` (already on the floor).
  `centre` moves and turns all of it as one, so its first frame is in the middle facing the front. **Never hold back or even out the travel** (the owner, 0.55.0: it slides the feet).
  A repeating one's last beat (or quarter; `blend` beats if chosen, 0.64.1: it goes with `step` / `turn` everywhere `ClipMove.back` is used) leans into its start (`game/go-round.js`, 0.66.0): the real ending stays, and what is between it and the start is added little by little, so two parts of the clip are never mixed (that flipped when they were half a turn apart). `way` is which way the dancer is *seen* to turn while it blends (their own turning and the lean together), `null` for the best; new moves blend over 2 beats, records without `blend` over 1. Moves keep what they were baked with until they are saved again. `ClipMove.redo` changes a clip's own speed (blocks' `takeFrom` follow, `Routines.redoneTake`); `take.path` / `roam` are left from 0.54.0.
- **Editing a move** (0.56.0): its record keeps `from` (`ClipMove.source`: the clip's id and speed, start, bpm, length, centre, song …), only a note for `MoveMaker.open(clip, moveId)`; never published (`FIELDS` in `my-moves.js`). `MyMoves.replace` keeps the id, so routines follow. With no clip (gone, or made before 0.56.0) `open(null, moveId)` works on the move itself (`ClipMove.asTake`; `round`: it can begin anywhere in the loop). Anything new in *Make a move* must go in `HOW` (`clip-move.js`).
- **Loop** (0.67.0, `setLoop` in `move-maker.js`): one switch for `repeats`, `blend` 2, `way` null and `path.join` (finishes where it starts: `reshape` joins the path again whenever something under it changes). Off for a new move: danced once, as filmed.
- **Speed on screen is always the dancer's** (0.54.0, the owner found the clip's tempo confusing): bigger is faster, song's bpm ÷ the clip's `bpm`.
- **Its sheet** (0.70.0, the owner's layout): the clip and what plays it are one block at the top (`.maker-top`), then *Settings* (length, speed, start frame, the beat), *Loop*, *Centre*, *Path*, *Hands*, *Feet*, one line each. The 1× button (`m.watch`) is only how fast it's looked at.
- **Make a move** (`editors/move-maker.js`): the beats stay put and the clip moves under them: drag = `start`, pinch = `bpm`. `grid` is the time of a beat in the clip, known from its song or from tapping; `lock` slides by whole
  beats. Paused, the dancer stays where the playhead is (`showAt`); sliding the clip or stepping its start shows the start frame. The playhead is dragged by its handle, its line or the numbers (`scrub`; drawn by `CurveTrack.playhead`). It's danced where it really goes (`travelled`), then cuts back to its start. The dancer does `move-draft` round and round to the song through `Music.setRange`. The tempo is guessed from the movement if it isn't known.
- **Routines** (`game/routines.js`): `{ id, name, songId, blocks: [{ moveId, beat, beats, mirror }] }`, positions in beats
  from the song's first downbeat. Blocks are kept sorted and apart by `tidy`; `insert` pushes later blocks along. A block
  longer than its move repeats it. `sample` blends from what played before over `BLEND` (half a beat), idle bounce in gaps.
  **Take blocks** `{ moveId: 'take:<takeId>', beat, beats, takeFrom, bpm, alts? }` play a take from `takeFrom` seconds at
  `bpm` (past its end the last pose holds); `alts` are earlier takes of the same bars. Takes must be loaded first
  (`DM.Routines.loadTakes(routine)`, a cache kept while the page is open; Play and the Routine do it, and on `takes`).
  Takes are already on the floor, so `sample` grounds the move side and blends with `Rig.blendPoses` around them.
  `DM.Routines.info(block)` gives a block's name / colour / length for both kinds — use it, not `DM.Moves.get`.
  `placeTake(routine, take, from, to, { bpm, takeFrom })` cuts back or splits what's there; a take block on exactly
  that range is replaced (its take goes into `alts`); `swapTake(block, take)`.
- **Play:** `App.chooseDance('routine:<id>')` sets `state.routine` (the stored object, so edits show at once) and its
  song; `poseNow` samples it at `state.beat`, which the music drives.
- **Routine screen:** the deck's body (`flush`) is the timeline canvas (made once in JS,
  `#tl-canvas`) with, under it, the routine's name and *Add move* — or *Edit …* and *Done* while a block is chosen.
  Bar: play, previous / next move (`jump`), clock, loop (`loop = { on, from, to }` in beats, kept while the page is
  open; the music goes round by itself, see *Repeating a part*), snapping. Timeline touch: with the loop on, a drag on the bar numbers
  near / inside the range moves its ends / the whole range (snapped); drag on the ruler / waveform = playhead; drag on the track (blocks too) = slide the view; a tap
  chooses a block; on the chosen block a drag moves it, a drag on its right handle stretches it, a tap opens the `block`
  sheet. *Add move* opens the `moves` sheet (tap tiles to preview, then add at the playhead); the name opens the
  `routine` sheet (rename, copy, delete, music, practice speed and mirror); a hold on it renames. The screen runs the music itself (no loop) and its own animation frame loop, which
  writes labels only when they change and redraws the canvas only when its signature changes. Tray moves preview by
  swapping `state.routine` for a one-block routine. `DM.RoutineEditor` exposes the timeline for the smoke test.
- **Travel** (`docs/PLAN.md` → *Travel across the floor*): what the body does and where the dancer is are two things; the plan goes lines → carry on → paths that can be changed (a move's, then a routine's; rotation; speed) → several dancers. `TravelLines.paths` uses each
  block's own path (`Routines.placed`). The button: `near`, `all`, `off` (`travel` in `dancemonkey.play.v1`; true / false from before 0.77.0). Things lying flat on the floor over each other are drawn with `flat` (`Renderer.draw`): top ones first, each spot painted once (stencil), never by tiny differences in height.
- **Carrying on** (0.60.0): `routine.travel` / `block.travel` = `'carry'` | `'turn'` | `'own'` (missing: `'own'`, for routines from before; `Routines.create` sets `'carry'`). `Routines.places` works out where each block starts,
  kept until something changes (call `Routines.stale()` when a move or clip does). A made move's frames come back to its start in the last beat; `step` / `turn` say how far once through really goes, and
  `inPlace` adds that back (`ClipMove.back`). Previews (`beats: 1e9`) have no `travel`, so they stay put. `MyMoves.learn` gives older moves their `step`, from their clip or by finding it (`ClipMove.find`).
- **Joins** (0.75.0; the owner: one transition at a time, never a setting for the whole routine): on the block that begins there: `begin` (the beat a looped move begins on, `turnsRound`; whole beats, so steps stay on the music), `line` and `hold` (one switch, *Keep the feet still*). None of them: exactly as it was.
  Worked out in `Routines.places` and laid over the blend in `sample` (`holdAt`; `warm` works them out ahead, one a picture). A block begun on another beat ends on another one: so the join after it changes, never one before; `facesBack` turns it to face as at its own start, or moves that turn fling the dancer round (up to 180°).
  **How long it takes** (0.77.0): `block.blend` = `[beats before the join, beats after]` (missing: `[0, 0.5]`; `Routines.blendOf` limits it to half of either block). Before its start a looped move comes up to it; anything else waits in its first pose. Where it's set, how far apart the two moves face
  is followed all along (`Joins.apart`, `between`): plain slerp flips the dancer when two turning moves pass half a turn apart (169° in one picture on real salsa). Try changes here on a turning clip, not only the CMU walk.
  Its window shows each move **by itself** (before held feet and lining up), so what matches is the moves' own feet. Choosing a beat never plays (the owner, 2 Jan 2027: show it instead) and never redraws the page (`hooks.changed(false)`), or the finger would lose it.
  `Joins.at(routine, i, change)` measures: how far the *stillest* foot on the floor goes (salsa feet skim the floor as they step). `routine.joins` is from 0.73.0: `settle` shares it out to the blocks when the routine is opened. New per-routine fields go in `dances.js`, `publish.js` and `bake_dance.py`.
- **A block's page** (0.75.0, the owner): folds, one line for each thing, as in *Make a move*: *Settings*, *Join*, *Mirror*, *Position*, *Path*, *Add/Swap* (`DM.UI.addSwap`); cue blocks: *Settings*, *Blend*, *Add/Swap*. Anything new for a block is a line here.
- **Empty spaces and dragging** (`timeline.js`): a tap on an empty space chooses it (`gapAt`, in the Routine `room()`), and what is added fills it. A dragged block goes to the nearest place it fits whole (`Cues.spot`, also *Earlier* / *Later*), over the others; the list is sorted again as it moves. It never pushes or cuts others.
- **A changed path** (`move.path`, 0.62.0): the record keeps the frames as filmed; `PathShape.loop` bends them as they're danced, so nothing is lost. The path is a *difference* (`d`, metres) from the filmed one, so the sway stays.
  `free` points aren't held, they go along with the others. Feet: `FootLock.contacts` says when one is down; it stays where it is half way through that, and `reach` bends the leg. Fades out by the ends, so joins are as they were. While dots are placed the view keeps still (`state.holdView`).
- **Rotation and speed** (0.64.0): `turns` (radians, + is towards the audience's right) and `speeds` (−1 to 1, log scale) in the same path. Speed only shares out the travel (`when`), never the dancing. The floor's arrow edits `turns`. A repeating move's turn comes back in its last beat (`loops`), so there is no arrow there.
- **A path in a routine** (`block.path`, 0.63.0): dots that were placed are kept as places on the stage (`at`) at a part of the block (`k`, 0 to 1), so earlier moves and lengths can change under them. Dots nobody placed aren't stored.
  Only blocks that carry on (`BlockPath.can`). A block's start is the end of the one before (`k: 0` has an `at` only on the first). `Routines.places` gives each its `shaped`, worked out in the block's own place and kept while that's the same.
- **Cameras** (`routine.cams`, `game/shots.js`): a shot's `view` is measured from the dancer. `DM.Cam.drive` sets the camera every frame while Dance cam is on and the dance has some;
  `App.frontView` is the view for the gaps.
- **Tracks beside the moves** (`routine.lights`, `routine.cams`): blocks of saved lights and cameras. Placing one cuts back what it covers (moves push along instead); moving moves doesn't move lights, which
  belong to the music. `cueLights` in `game/main.js` puts them on the stage each frame, only when `key` changes, never on `App.lighting`. The timeline shows the track being
  changed at full height, the others thin, or only that one if there's no room (`rows`). A deleted light leaves a copy in its blocks.
- **From the very start** (the owner, 1 Jan 2027): a cue block at beat 0 covers what is before the first beat too, in full (no fade), and is drawn and tapped from there.
- **Usual lights and camera:** what a routine has where there is no block: `look` / `lighting`, and `routine.cam` (like a block: `{ id }` or `{ name, shot }`; missing: `App.frontView`). Chosen with `DM.CueSheets.usual`; meanwhile `state.usual` keeps that track's blocks off the stage.
- **Waveform:** `DM.Songs.peaks(song)` decodes once per song (kept while the page is open), 40 peaks a second.

## Publishing
- **Dev → Publish changes** makes one file (`game/publish.js`); put in `publish/` on GitHub, the workflow runs `tools/bake_dance.py` and opens a pull request. The app never
  holds a GitHub token. The uploaded file is data from outside: `bake_dance.py` checks all of it and copies only the fields it knows. A backup is private and must never go there.
- **Anything new that belongs to a dance** (a backdrop, say) needs a line in `pack`, in `FIELDS` (`bake_dance.py`), in `Dances.mine` and in `KEEP` (`game/dances.js`). A new kind of thing
  in the Library needs one in `changes`, `KINDS` (`publish-ui.js`) and `SHARED` (`bake_dance.py`).
- **A dance names** a saved light, camera or look only if everyone has it as it is, or it goes in the same file; otherwise the thing itself goes inside the dance.
- **The same id here and in the app:** the player's own light, camera or look stands in for the published one (`app: true`), so it can be changed and published again; deleting it brings the published one back.
- **Moves** a dance uses always go with it (unless the app has them as they are). Ones from mocap files are pointed out: check the licence.
- **Published clips** are `content/clips/pub-<hash>.json`, named by what's in them, so they never change; `DM.Takes.get('pub-…')` reads them. They aren't in the IndexedDB lists.
- A published dance has the id `dance.<routine id>`; `Dances.list` then marks the player's own routine as `from` it.
- **The dev menu** lives in `play.html` (it needs the whole app) but looks as if it were on the start screen: `html.dev` covers the page with the artwork, and closing goes to `index.html`.
  Its tools return a promise: the menu comes back when they are done.

## Interface
- **Modes:** the dance list (`dance`: see below), a dance or *the studio* (`state.mode === 'make'`, body class `studio`), her own place (`dancer`: classes
  `studio`, `App.alone()`, the default stage, no mini view; `state.from` says where the back button goes) and games (`game`). There is no Play mode:
  watching happens in the screens (the Routine, a take's sheet, a song's sheet); `?mode=play` opens the studio on the
  Routine. `syncMusic` (old Play path) does nothing in the studio.
- **Layout** (`style.css`): `#stage` and `.scene-ui` (Home, the full-screen button, the hint toast, the countdown, game
  HUDs) take the scene's space; `.deck` the rest — `--deck-h` along the bottom in portrait, `--deck-w` down the right in
  landscape. Never change the split per screen. The view button (`#theatre-toggle`, `DM.Deck.setView`) cycles
  `deck` → `mini` (`body.mini`: the deck becomes a low full-width strip, `--mini-deck-h`, of the Routine's bar and
  timeline — no tabs, no foot; it opens the Routine; opening a sheet goes back to `deck`) → `full` (`body.theatre`: just
  the scene) → `deck`; event `view`.
- **The owner's layout rules (28 Dec 2026). They come before any other idea about a screen:**
  1. **Consistent where it's the same thing.** A control that is on two screens looks the same and is in the same place on both: watching and changing a dance share the name
     row (`.name-row`) and the playing controls (`.play-row`), which the smoke test compares in pixels. What only one of them needs is only there. The sizes needn't match: watching has a
     low deck and no navigation, so the dancer gets the room; changing has a taller one for its tracks. (0.43.0 took this too far, with one row of five buttons everywhere: don't.)
  2. **Nothing over the scene but the back button (left) and the full-screen button (right).** Everything else goes in the deck. The dance's name is always in the deck.
  3. **The scene as big as it can be** while the deck's controls stay easy to use, biggest when only watching.
  4. **Clean and grown-up enough for adults, playful enough for children:** one palette (the tokens), one button style (`.btn`), the neon in the accents and the stage.
     No oversized buttons, no second style for one screen.
  5. **Tools for us are in the dev menu** (`editors/dev-menu.js`, `DM.Dev.add`; opened by *Dev* on the start screen), never on people's screens: backup, space, updates.
  6. **The Routines page:** the same card for every routine, in lists with a heading (`LISTS` in `game/dance-ui.js`): Presets, My routines; later downloaded ones, and filters. Its own
     bottom bar: Dancer, Capture, Routine, Library. *Routine* asks: new, or a copy of one from a list (`DM.DanceCare.start`).
  7. **Everything about a show belongs to the dance:** moves, music, dancer, lights, cameras; backdrops and clothes packs when they come.
  8. **The Library is the container** for what dances are made of (moves, clips, songs, lights, cameras …): new kinds are tabs in it, never buttons of their own.
  9. **Changing a preset asks first** (`DM.DanceCare.toChange` for routines, `editLight` in the Library for lights): change it, or make a new one from it. Not asked again once it has been changed.
- **Dance list** (`game/dance-ui.js`, `#dance-ui`, mode `dance`): sets `state.covered` (the scene isn't drawn) and draws each card with `App.snapshot`, in its own dancer's clothes (kept in `drawn` while nothing changed). Opening a built-in dance
  makes the player's version of it (`DM.Dances.mine`, a routine with `from`); `DM.Dances.prune` forgets it again if nothing was changed (`KEEP` says what counts: add new
  per-dance fields there). A version takes the original's place in the list; copies of it lose `from`.
- **Dance screen** (`editors/routine-editor.js`): watching and changing are one screen; *Edit* / *Done* (`editing`) swap what's under the shared controls and the deck's size
  (`body.watching`). `begin({ edit })` before opening says which. It opens stopped, at the very start of the song (`minBeat()`, a little before beat 0), which is also what *Back to the start* and the end go to. Play while watching counts down first (`countIn`; 0, 3, 5 or 10 seconds from `#tl-count`, kept in `dancemonkey.play.v1`). Buttons that switch something say so for a moment (`tell`). Watching shows the moves as named blocks (the owner's rule: never
  numbers) flowing past the playhead (`flow`: `DM.Timeline` with `follow`), and has *Who dances* (`openWho`: saved looks, without stopping); at the end it stops (`finish`).
  `DM.Music.prime()` runs inside the tap so iPhone allows the music after the count-in.
- **One stage per dance, the same everywhere** (the owner's rule: the studio and the player must match). `DM.StageSetup.of(dance)` gives
  its lighting and ring from `dance.look` (default `neon`) or `dance.lighting` (the player's own changes). The cards and the
  studio (`useSetup` in `game/main.js`, on `project` and entering the studio) all use it; never light a screen another way. The
  `dancer` framing is from the front; `fit` changes only the distance. Exception: games set their own
  lighting with `App.useLighting`, never saved.
- **Places of their own** (`App.alone()`: modes `dancer`, `library` and `capture`): opened from the buttons outside a dance, no dance open, the
  default stage. Each is the studio's screen registered a second time (`dancer`, `own-library`, `own-capture`). New clips there belong to no dance.
- **Dance cam / Free cam** (`game/cam.js`, the owner's rule): Dance cam faces her (`FRONT`, yaw 0) and keeps with her. A drag or
  pinch (`camera.onMove`) is Free cam; its button, or any `App.frame` but `fit` (event `frame`), is Dance cam again. The button is in the Dance screen's
  bar; on other screens their own button in the row, tapped again, goes back to the usual view (`again`).
- **The same view everywhere** (the owner, 1 Jan 2027): all of the dancer is always framed by `App.framed` (`game/main.js`): fitted to the real height, with `ABOVE` 19% and `BELOW` 13% of the picture free, whatever its shape; further away only where stretched arms wouldn't fit (`WIDE`: full screen in portrait).
  `sameShare` looks every frame whether the scene or the dancer's height changed and fits again. Ready-made cameras that show all of the dancer have `all: true` and use it too. Never write a distance for a whole-dancer view by hand. The smoke test's `same-view` measures it. Dressing (*Looks*, *Extras*) is fitted closer on purpose.
- **Camera:** `App.frame('hair' | 'skin' | 'top' | 'legs' | 'shoes')` looks at a part (`PARTS`). A framing forgets the slide (`camera.pan`); following her keeps it.
- **Deck** (`editors/deck.js`): a stack (`.deck-pane`: `bar` + body; the sheet) over the navigation (`.deck-nav`): a button per
  screen of the mode, by `order`, all in view. Only register screens that work (no *Soon* tabs). A screen has `bar` (one row
  of its main controls), `render`, optional `flush`, `enter` / `leave` (also on mode changes). The last screen per mode is
  kept in sessionStorage (`dancemonkey.deck.v1`); `DM.Deck.pick(mode, fn)` can choose the first one.
- **Sheet:** `DM.Sheet.open({ id, title, sub, icon | swatch, render, onClose })` for details. It slides in from the right
  over the deck (`.deck.detail`), leaving `--peek` of the screen showing (`#peek-back`: tap to go back); ✕, a swipe
  right on its header or body (not on sliders / chips), or changing screen closes it (runs `onClose`). It never covers
  the scene. Lists open sheets rather than new pages; keep long settings out of the deck body.
- **Undo** (`editors/undo.js`): five times a second it compares the scope being changed with how it was; a difference made since the player last touched something, with no finger down, is a step. So new things in a routine or in `PARTS` (`move-maker.js`) are undone
  without doing anything; a new *kind* of thing needs its own `DM.Undo.add` (first by `order`). `set` must also bring back the page that's open. Steps are never saved. Deleting whole things in the Library isn't covered: that asks first.
- **Tap pads** use `DM.UI.tapPad`: the time is taken as the finger comes down, and counts only if it wasn't a scroll.
- **Simple for children** (the owner's rule: it has to work for kids who won't look through menus). Name things where the name shows: a tap on it, `⋯` or a hold
  (`DM.UI.hold`). Never the browser's `prompt` / `confirm`: `DM.Ask`. Words on screen: a *routine* (never dance or project; the code and these notes often still say dance), a *clip* (never take), a *preset* (what comes with the app); the studio's
  screens are *Routine*, *Capture*, *Library*, *Dancer* (their ids stay `routines`, `capture`, `library`, `avatar`).
- **Look:** dark tokens at the top of `style.css`; `--accent` is set per screen (`accent` in `register`); in the games it also
  colours the stage's floor ring (`App.setAccent`), elsewhere the ring is the dance's. Colours: lighter greys with clear borders
  (`--surface` … `--surface-4`, `--line-2`), `--nav` for the navigation band. Fonts: the system font (`--font`,
  `--font-round` for headings). Icons: only from `editors/icons.js` (add more from Lucide, ISC). Build panels with
  `DM.UI` pieces so everything matches; no emoji or text symbols as icons.

## Testing
- `python3 tools/smoke_test.py [folder]` serves the repo, blocks service workers, opens every page (landscape
  and portrait), fails on page errors, console errors or 404s, checks that starting the camera offline gives a friendly message (tracker hosts are blocked in the test),
  that a saved take is listed and dances in Play, that the Lighting tab opens a lamp and saves a mirrored move,
  that an avatar saved before a redesign is kept, the capture screen, and that the
  CMU sample imports and dances, the puppet game (frames pushed by hand), Copy the face (loaded by the test) scoring three faces, and video processing (walks `tools/fixtures/test-clip.webm`
  frame by frame; offline import keeps the video; deleting a video keeps its dance), music in Play (seeking moves the
  beat, a take stays in step with its song, *No music* stops it) and the Library’s Songs (tempo edit saved and reset, a
  100 BPM test file imported), clips (placed, replaced, swapped, watched; a clip recorded with a pretend camera), the Routines tab (timeline shown, waveform, scrub, play, place / edit / drag / save a
  block) a routine dancing in Play, and two pages pairing (QR codes read back from their canvases, the link opens, messages both ways; mDNS hiding is off in the test browser), and two pages recording together (clock offset within 30 ms of the pages' real difference, the camera video sent with chunks dropped and asked for again, same size; both pages share one database, so the copies are told apart by `pair.clock`), and a line-up by sound of two real recordings of the song (checked against where each sits in the song), the printable sheet read back from a picture of it and both pages finding it, and both views put together (made-up trackers on the test clip twice: waits for the second, a `multi` take placed with the sheet, travel within a few cm). The `dancer` page checks the native dancer, her shadows on herself (a picture with and without) and that a phone with *Shapes* chosen gets the dancer. The `dressing` page checks colours and a piece from the dance list, the cards redrawn, and both kept. The `dance` pages check the song list, player, repeat, the end, *Edit* giving one copy, and the same stage in the player and the studio. `ONLY=name1,name2` runs just those pages. What is folded away is open in all of them but `simple`: give a new fold's id to `DM.UI.fold.open` there. It saves screenshots (default `.screenshots/`,
  git-ignored). Look at the screenshots.
- `node tools/test_pieces.js` after any change to `paint.js`, `piece-fit.js`, `glb.js` or the dancer's files. `node tools/test_swing.js` after any change to `swing.js` or a piece that swings. `node tools/test_character.js` after any change to characters, the rig or moves. `node tools/test_retarget.js`, `node tools/test_bvh.js`, `node tools/test_travel.js`, `node tools/test_face.js`, `node tools/test_video_process.js`, `node tools/test_picture_fit.js`, `node tools/test_hands.js`, `node tools/test_feet.js`, `node tools/test_beat.js`, `node tools/test_clip_move.js` (after `clip-move.js` or `my-moves.js`), `node tools/test_loop_sound.js` (after `loop-sound.js`), `node tools/test_travel_lines.js` and `node tools/test_carry_on.js` and `node tools/test_path_shape.js` and `node tools/test_block_path.js` and `node tools/test_joins.js` and `node tools/test_loop.js` (after `travel-lines.js`, `clip-move.js`, `go-round.js` or how blocks join) and `node tools/test_moves.js` (and `test_qr.js`, `test_link.js`, `test_audio_align.js`, `test_calibrate.js`, `test_fusion.js`, `test_foot_lock.js` for two phones and retargeting) after any change to tracking, faces, video processing, `game/bvh.js`, `game/travel.js` or the rig.
- The real tracker can't run headless here (no network, no person in front of the fake camera), so tracking
  quality is only ever checked on the phone.
- Headless Chromium is **not** iPhone acceptance. Always list the phone checks for the owner and add them to
  `TASKS.md` → Needs iPhone testing.

## Gotchas
- **iPhone's Home Screen app starts one status bar too short** (WebKit bugs 301108, 313800) and cuts off anything lower. Cured only by the page itself being
  screen height (`@media (display-mode: standalone)` in `style.css`): never by reaching past the bottom, and never give `html` / `body` `height: 100%` or
  `position: fixed` there. Can't be reproduced here: only the phone shows it.
- An absolutely positioned `<canvas>` with `height: auto` uses its own pixel size, not the space between
  `top` and `bottom`: always give `#stage` an explicit width and height.
- An element moved into the deck is detached when the deck re-renders: keep references (or park it, as `game/games.js`
  does) rather than looking it up with `getElementById` later.
- `input type=color` opens iPhone's full-screen picker. SideScroll's inline colour picker should be ported (TASKS).
- The name DanceBreak may change again before the app stores: on screen it is only in the page titles, `manifest.json`, the calibration sheet, the backup's file name and `editors/pair-editor.js` (and the start artwork).
