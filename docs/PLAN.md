# Dance Monkey — plan

## The idea
A cheap dance game for a phone or tablet, no console. A child learns real routines from a 3D avatar, can loop
just the tricky bit, slow it down and mirror it, and can make her own routines by putting moves on a timeline.
Later the camera can watch her: to drive the avatar like a puppet, to record new moves, and to control the app
with simple gestures.

## Agreed decisions
- **Framework like SideScroll:** offline PWA, plain HTML/JS/CSS, no build step, GitHub Pages, editors inside the app.
- **Our own WebGL engine**, not three.js or another engine.
- **Everything made on the phone.** No external 3D tools: our own 3D biped rig, and avatars built from simple
  shapes (capsules, ellipsoids, rounded boxes, cones, lathe profiles) with colour pickers. A stylised,
  geometric look, not sculpted detail.
- **Standard bone names**, so a .glb or other motion data could still be mapped on later if wanted.
- **One data model:** a routine is a song plus moves placed on a beat timeline. Learn, Create and the Routine
  editor all use it.
- **Camera tracking runs on the device** (MediaPipe pose / hand models, Apache 2.0, free). No video leaves the phone.

## Content and editors
| Content | What it holds | Editor |
|---|---|---|
| Avatar | Parts (shape, bone, size, position, colour), outfits, hair | **Avatar** (built: 0.1.0). The same screen later becomes the player's Wardrobe |
| Rig | Joint positions of the biped | Rig editor (3D joints with a transform pad) |
| Moves | A clip of poses, a whole number of beats long; name, icon, difficulty | **Moves**: record with the camera, pose by hand on keyframes, trim to the beat, clean up jitter, preview slow / mirrored |
| Songs | Audio, BPM, first-beat offset, sections | **Songs**: tap along to set the beat, mark verses and choruses |
| Routines | Song + moves on a beat timeline, blends, practice sections | **Routines**: the shared timeline, with extra author options |
| Stages | Floor, backdrop, lights, camera angles | **Stage**: placed in the scene with a transform pad |
| Rewards | Stars, unlocks (outfits, stages) | A small rules page, later |

## Player modes
- **Learn / dance along:** the avatar dances, she follows. Loop a section, speed ½× / ¾× / 1×, mirror,
  turn the camera, step-by-step "5, 6, 7, 8" countdown for each move.
- **Create:** her own routine from her favourite moves on a simple timeline (big tiles that snap to the beat).
- **Puppet / record:** the camera tracks her and the avatar copies her; recordings become routines or moves.
- **Wardrobe:** change the avatar.
- **Gestures:** hover a hand over a big on-screen button to press it, for when she's standing back from the phone.

## Build order
1. **App shell, engine start and Avatar editor.** *(0.1.0, this PR)* Start page, PWA, storage rules, toon
   WebGL renderer, shape generators, biped skeleton, orbit camera, geometric avatar, test dance with speed and
   mirror, Make dock with the Avatar editor.
2. **Rig editor and pose editor.** Move joints in 3D; pose bones with a rotate pad; keyframes on beats.
3. **Moves and Songs.** Move clips as data, music clock (Web Audio) driving the dance, Song editor.
4. **Routines and Learn mode.** The shared beat timeline, section looping, countdown, blends between moves.
5. **Create mode and Wardrobe** for the player.
6. **Camera:** pose tracking → puppet mode → recording moves → gestures.
7. **Polish:** stages, rewards, Project Backup, publishing built-in content, soft skin blending at elbows and
   knees, swinging hair.

## Lessons from SideScroll, applied from the start
- Split code by system (`engine/`, `game/`, `editors/`); no giant main file.
- One logic/data model from day one (SideScroll needed seven stages to merge puzzles and story).
- Storage catalogue, migrations and backup rules from the first saved key.
- Editors in the scene, phone-first, with ⓘ help texts in one dictionary (to add with the second editor).

## Open questions
- Does the app need a different name before the app stores?
- Where should a Project Backup live (same approach as SideScroll's)? Needed before there is much content.
