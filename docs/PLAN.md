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
- **A neutral, simple default avatar** (slim, short hair, top and trousers); players change it in the Wardrobe.
- **A cyclorama stage with two front spotlights and real shadows**, all editable.
- **Standard bone names**, so a .glb or other motion data could still be mapped on later if wanted.
- **One data model:** a routine is a song plus moves placed on a beat timeline. Learn, Create and the Routine
  editor all use it.
- **Camera tracking runs on the device** (MediaPipe pose / hand models, Apache 2.0, free). No video leaves the phone.
- **Built-in routines are made with the same capture and clean-up tools players have**, to show players they
  can make dances as good as the provided ones. One phone camera is weaker than a studio (jitter, guessed
  depth, sliding feet, spins); the clean-up tools close the gap, and recording from a filmed video with the
  most accurate model gives the best results.

## Content and editors
| Content | What it holds | Editor |
|---|---|---|
| Avatar | Parts (shape, bone, size, position, colour), outfits, hair | **Avatar** (built: 0.1.0). The same screen later becomes the player's Wardrobe |
| Rig | Joint positions of the biped | Rig editor (3D joints with a transform pad) |
| Moves | A clip of poses, a whole number of beats long; name, icon, difficulty | **Moves**: record with the camera, pose by hand on keyframes, trim to the beat, clean up jitter, preview slow / mirrored |
| Songs | Audio, BPM, first-beat offset, sections | **Songs**: tap along to set the beat, mark verses and choruses |
| Routines | Song + moves on a beat timeline, blends, practice sections | **Routines**: the shared timeline, with extra author options |
| Lighting | Spotlights, fill light, backdrop colour | **Lighting** (built: 0.3.0) |
| Stages | Stage shape, props, camera angles for Play | **Stage**: placed in the scene with a transform pad |
| Rewards | Stars, unlocks (outfits, stages) | A small rules page, later |

## Body-as-controller games (direction agreed 8 Dec 2026)
Content for full routines is the slow part, so games that need little content come alongside: the avatar seen
from behind copies the player, and things come towards them to catch, dodge, duck, punch or pass through
(hole in the wall). Catch the stars (0.5.0) is the first. These prove the tracking is fun while dance content
is gathered (short moves from CMU / Mixamo / one session with a dancer, assembled into routines on the beat).

## Player modes
- **Learn / dance along:** the avatar dances, she follows. Loop a section, speed ½× / ¾× / 1×, mirror,
  turn the camera, step-by-step "5, 6, 7, 8" countdown for each move.
- **Create:** her own routine from her favourite moves on a simple timeline (big tiles that snap to the beat).
- **Puppet / record:** the camera tracks her and the avatar copies her; recordings become routines or moves.
- **Wardrobe:** change the avatar.
- **Gestures:** hover a hand over a big on-screen button to press it, for when she's standing back from the phone.

## Build order
1. **App shell, engine start and Avatar editor.** *(0.1.0, done)* Start page, PWA, storage rules, toon
   WebGL renderer, shape generators, biped skeleton, orbit camera, geometric avatar, test dance with speed and
   mirror, Make dock with the Avatar editor.
2. **Camera tracking.** Part 1 *(0.2.0, done)*: live copying in a Capture tab, recording takes, dancing
   takes in Play. Then *(0.3.0)* the stage, lighting and new avatar look: cyclorama, two spotlights with
   shadows, Lighting tab, full-screen capture view, slim neutral avatar.
   Then *(0.4.0)* **BVH mocap import** through the same retargeting, so professional mocap (CMU, free for
   commercial use) can be compared with and used alongside camera takes.
   Then *(0.5.0)* **moving around and jumping** from the camera picture, the camera following the dancer, and the
   first body-controller game, **Catch the stars** (seen from behind, touch stars with your hands).
   Then *(0.6.0)* **face tracking** and a second game, **Copy the face** (pull the face shown; the avatar copies your
   expressions), with Games tabs.
   Then *(0.7.0)* **record a video and process it afterwards**, and import videos (Heavy model, every frame, gaps
   filled, smoothing both ways).
   **Next:** multiple camera angles, then clean-up tools.
   **Was part 2:** import a video from Photos and process it frame by frame with the Accurate / heavy model;
   clean-up tools (smoothing strength on saved takes, foot locking, trimming, finding the beat).
   Tracking comes before the editors below because it decides how both players and the built-in routines are
   made: the same tools for both.
3. **Rig editor and pose editor.** Move joints in 3D; pose bones with a rotate pad; keyframes on beats.
4. **Moves and Songs.** Move clips as data, music clock (Web Audio) driving the dance, Song editor.
5. **Routines and Learn mode.** The shared beat timeline, section looping, countdown, blends between moves.
6. **Create mode, Wardrobe and puppet mode** for the player, plus gesture buttons.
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
