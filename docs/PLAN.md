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
   **Next:** see *Plan of works* below — projects, clip recording, two-phone capture with a calibration sheet.
   **Was part 2:** import a video from Photos and process it frame by frame with the Accurate / heavy model;
   clean-up tools (smoothing strength on saved takes, foot locking, trimming, finding the beat).
   Tracking comes before the editors below because it decides how both players and the built-in routines are
   made: the same tools for both.
3. **Rig editor and pose editor.** Move joints in 3D; pose bones with a rotate pad; keyframes on beats.
4. **Moves and Songs.** *(0.8.0, songs done)* Music in Play and while recording, a built-in song, imported songs,
   beat finding (BPM and first beat), Songs tab with beat check, tap along and nudges; takes remember their song.
   Then *(0.9.0)* the **Routines tab and timeline** (build steps 2 and 3 below, using 14 test moves made in code).
   **Next:** cutting moves from takes (step 1), then sections and practice looping.
5. **Routines and Learn mode.** The shared beat timeline, section looping, countdown, blends between moves.
6. **Create mode, Wardrobe and puppet mode** for the player, plus gesture buttons.
7. **Polish:** stages, rewards, Project Backup, publishing built-in content, soft skin blending at elbows and
   knees, swinging hair.

## Plan of works: projects, clip recording and two-phone capture (agreed 14 Dec 2026)
Goal: make data the owner can trust, easily — record a song bit by bit, from two phones at once, with the result
landing in the routine straight away. Eight PRs, in this order (each one usable on its own).

**A. Projects (the routine you're working on).** A project = a routine + its song (+ the takes and clips recorded for
it, tagged `projectId`). One project is *active* and everything follows it: the Routine screen shows it, Capture
plays its song when recording, the Songs tab shows its song at the top (tap another to change the project's song),
Play and the mini view play it. A **project library** sheet: new, open, rename, duplicate, delete (built on the
existing routines store; no new key beyond `projectId` on takes, migrated as "none").

**B. Recording to the song: free and clip modes** (done in 0.16.0). Capture's bar gets *Free* / *Clip*.
- *Free:* starts the song from the Routine's playhead (not always the top), count-in, record until Stop.
- *Clip:* a range in bars (the Routine's loop range, or chips: 2 / 4 / 8 bars from the playhead). Count-in of one bar
  on the music, records exactly that range, stops by itself, saves a **clip** (a take with `song.start` on the beat
  and its range), then — if *Put it in the routine* is on — places it as a block covering that range. Record again to
  try another take; the newest replaces the block (older ones are kept in the clip's list to swap back).
- Needs **take blocks** in routines: `moveId: 'take:<id>'` with `from` / `to` take seconds, sampled from the take and
  mapped onto beats (stretched if the tempo differs). Shown on the timeline with their own colour and a camera icon.

**C. Pairing two phones with QR codes** (done in 0.17.0: our own QR maker and reader rather than vendored ones;
copy / paste of codes as the fallback, no relay yet). The main phone (*Director*) shows a QR code; the second phone (*Camera*)
scans it with its camera and shows its own code back; the main phone scans that — then they're connected directly
over Wi-Fi (WebRTC data channel; no server, no account, works without internet on the same Wi-Fi). The two codes carry
each phone's connection details. Small libraries vendored into the repo: a QR maker and a QR reader (both permissive
licences). Status in both decks: "Camera 2 connected", signal, battery-friendly keep-alive; reconnects by scanning
again. *Fallback if two scans prove awkward:* a tiny free relay so one scan is enough (decide after testing).

**D. Synced recording and sending the video** (done in 0.18.0). The two clocks are matched over the link (several quick round trips;
typically within 10 ms). *Record* on the Director starts the count-in and the music on the Director and tells the
Camera phone the exact moment to start; both record video **with sound**; *Stop* (or the clip's end) stops both. The
Camera phone sends its video to the Director in pieces with a progress bar, picking up where it left off if the link
drops; it keeps its own copy until the Director confirms. The Camera phone's screen meanwhile shows its view with a
framing guide (whole body, sheet visible) so it can be placed well.

**E. Lining the two videos up** (done in 0.19.0). Fully automatic: the recorded **sound** from both phones is compared (the same music
heard by both mics) to find the offset to about a hundredth of a second, double-checked against the start times from
D. Shown as "Lined up (±0.01 s)".

**F. Where the cameras stand: the calibration sheet, with the body as a back-up** (done in 0.20.0: our own sheet — a QR code inside a black frame, held up rather than on the floor, which looks too thin from a phone a few metres away; no vendored marker library). An A4 sheet printed from the app
(a large square marker with a known size and an arrow for "front") lies on the floor where she'll dance. Each
recording starts with 2–3 seconds of the sheet in view before she steps on. From the marker's four corners each
phone works out exactly where it is, which way is up, which way the front is and the true scale — the same for both
phones, so the views line up in one shared floor space. A marker reader is vendored (permissive licence). **Without
the sheet** (forgotten, or covered), the positions are worked out from her body across many frames (the joints seen
by both cameras), with her height from the avatar settings for scale: works, but less sure; the sheet makes it
reliable and also gives the true floor for the feet.

**G. Combining the views into one dance** (done in 0.21.0). Both videos are tracked frame by frame (Heavy model; about twice as long
as one video). For every joint in every frame, its 3D position is worked out from both views (weighted by how sure
each view is); where only one camera sees it, that view's guess is used; left / right swaps are caught by checking
which pairing fits both views better; bone lengths are held steady; feet are planted while they're down; then gaps
are filled and smoothed both ways, and the result goes through the usual retargeting. The take is marked *2 cameras*
and keeps both videos so it can be processed again later.

**H. Better retargeting for every source** (done in 0.22.0). Twist for forearms, hands, shins and head (from the hand, foot and face
points); foot locking; less "snap to standing" when a limb is lost (hold, then ease). Improves single-camera,
two-camera and mocap takes alike.

**Testing.** Pairing, syncing and sending are tested headless with two pages talking to each other; calibration
and combining with made-up scenes (a known dance seen by two pretend cameras, with noise and missed frames; the
result must come back within a few centimetres). The real quality is judged on the phones: same dance, one camera vs
two vs DeepMotion.

**Risks.** iPhone-to-iPhone direct links over Wi-Fi in Safari (the relay fallback covers it); both phones recording
for long periods (heat, battery: keep clips short); processing time on the phone (a 30 s clip from two cameras ≈ 2–4
minutes); the sheet needs to be printed once.

## Routine timeline (proposed 11 Dec 2026)
One timeline, used by the Routine editor in Make and by the player's Create mode (simpler skin, same data).

**Data.** A *move* is a piece of a take: `{ id, name, takeId, in, out, beats, mirrorable, tags }`, where `in` /
`out` are take times snapped to that take's song beats (or set by hand for takes without music), and `beats` is its
length in beats (usually 4 or 8). A *routine* is `{ id, name, songId, blocks: [{ moveId, beat, beats?, mirror?,
speed? }], sections: [{ name, fromBeat, toBeat }] }`. Positions are in **beats, not seconds**, so a routine follows
when a song's BPM is corrected, and a move recorded at 100 BPM plays at 120 BPM by being stretched to its beats.

**Screen (phone).** The scene stays on top; under it a horizontal strip: bar numbers and the song's waveform,
then a lane of blocks (one colour per move, the move's name and a little stick figure), then a sections lane
(Intro / Verse / Chorus…). Pinch to zoom from a whole song to a few bars, drag to scroll, a playhead in the middle.
A *Moves* tray (chips, from the moves list) sits under it: tap a move then tap the timeline to drop it, or drag.

**Editing.** Blocks snap to beats (to bars by default, beats when zoomed in). Drag to move, drag an end to change
its length (stretches the move), tap for its page: mirror, speed (½× / 1× / 2× to fit), duplicate, delete. Empty
gaps hold the last pose then ease back to the standing groove. *Fill to the end* repeats the selection.

**Joins.** Between blocks the poses are blended over a short window (default half a beat, per block), using
`blendPoses`, with the root travel carried on so the dancer doesn't jump back to the centre; feet planted at the
join if both are down (foot locking, from the clean-up tools).

**Lanes later.** Body first. Then optional lanes that override only some bones: arms, face (expressions and
head), and a travel lane (where on the stage). Same block model, each block lists the bones it drives.

**Practice (Learn mode).** Sections and any selected range loop; ½× / ¾× keep the music's pitch; a count-in
of beats; mirror. The same clock already drives Play (music time → beat → pose).

**Built in 0.9.0:** routines as data (`game/routines.js`), the test moves (`game/moves.js`), playback in Play, and the
timeline strip in Make (`editors/timeline.js`, `editors/routine-editor.js`). Differences from the proposal: blocks
loop their move when longer (stretching is a later option), and placing is tap-a-move-then-tap-the-track.

**Build steps.** (1) Moves: trim a take to beats in a *Moves* tab (in / out on the beat grid, preview looping).
(2) Timeline data and playback in Play (no editor yet: a test routine). (3) The timeline strip editor in Make.
(4) Sections and practice looping. (5) Create mode for the player, with big blocks and a curated move set.

## Interface (agreed 12 Dec 2026, built in 0.10.0, reworked in 0.11.0)
One layout for every screen: the dancer keeps the same share of the screen (top in portrait, left in landscape), and the
deck takes the rest at the same size everywhere — a bar of the screen's main controls, its content, and the navigation:
a carousel of every screen (unbuilt ones marked *Soon*) and one long button for the Routine, the show. Details slide in
from the right over the deck, leaving a strip of the screen they came from (never over the dancer). A full-screen button
shows just the dancer. One studio (no Play / Make split, 12 Dec 2026); Games stay separate. Dark theme, system fonts,
Lucide line icons, one accent colour per screen that also tints a ring on the stage floor. Future screens (Moves, Staging,
Create mode) follow the same pattern: a bar, a content area (often a timeline), and sheets for details.

## Lessons from SideScroll, applied from the start
- Split code by system (`engine/`, `game/`, `editors/`); no giant main file.
- One logic/data model from day one (SideScroll needed seven stages to merge puzzles and story).
- Storage catalogue, migrations and backup rules from the first saved key.
- Editors in the scene, phone-first, with ⓘ help texts in one dictionary (to add with the second editor).

## Open questions
- Does the app need a different name before the app stores?
- Where should a Project Backup live (same approach as SideScroll's)? Needed before there is much content.
