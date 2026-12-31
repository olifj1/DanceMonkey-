# DanceBreak — plan

> **What happens next is in `TASKS.md`** (the stages agreed 29 Dec 2026). They come before the orders and steps below, which are kept for the thinking behind them.

## The idea
A cheap dance game for a phone or tablet, no console. A child learns real routines from a 3D avatar, can loop
just the tricky bit, slow it down and mirror it, and can make her own routines by putting moves on a timeline.
Later the camera can watch her: to drive the avatar like a puppet, to record new moves, and to control the app
with simple gestures.

## Agreed decisions
- **Framework like SideScroll:** offline PWA, plain HTML/JS/CSS, no build step, GitHub Pages, editors inside the app.
- **Our own WebGL engine**, not three.js or another engine.
- **Dances are made on the phone**, on our own 3D biped rig. **Characters and clothes may be made elsewhere** and
  imported as `.glb` files (changed 24 Dec 2026; before, avatars could only be built from simple shapes in the app).
  The shape avatar stays as a choice. The look is stylised, not realistic.
- **A neutral, simple default avatar** (slim, short hair, top and trousers); players change it in the Wardrobe.
- **A cyclorama stage with two front spotlights and real shadows**, all editable.
- **Standard bone names**, so `.glb` characters and other motion data map onto the rig.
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
| Characters | A body (simple shapes or an imported model), its joints, and its wardrobe of clothes and hair | **Avatar** (built for shapes: 0.1.0). Import and wardrobe: steps J–M below |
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
(hole in the wall). *Catch the stars* (0.5.0) was the first; it was taken out for the simpler *Puppet* in 0.46.0, and *Copy the face* waits for dancers with proper faces. These prove the tracking is fun while dance content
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
   Then *(0.15.0–0.22.0)* projects, clip recording and two-phone capture (steps A–H below).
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
7. **Polish:** stages, rewards, swinging hair.

**What comes next** is *Plan of works: layers, characters and wardrobe* (steps I–Q) just below. It takes over from items
5–7 here for Learn mode, the Wardrobe, smooth bending, Project Backup (0.40.0) and publishing built-in content (0.48.0).

## Plan of works: layers, characters and wardrobe (24 Dec 2026)
Goal: anyone can open the app and be dancing in two taps, with a dancer worth looking at, and find the deeper tools
only when they want them. Nine steps, each its own PR and usable on its own.

### The layers
One place that opens up as you go deeper, not separate modes. The scene and the dancer are the same throughout.

| Layer | Who it's for | What they see |
|---|---|---|
| **1. Dance** | Everyone; a seven-year-old without help | A list of song cards. Tap one: it plays, fully staged, with four controls |
| **2. Remix** | Someone who wants to change a dance | *Edit* brings up the timeline: move, swap, add and remove blocks |
| **3. Create** | Someone making their own | Recording from *Add move*; ready-made looks for lights, scenery and cameras, with full controls one level down |
| **4. Share** | Friends first, perhaps a community later | Send a routine or character as a file; open one you're sent |

Rules that keep it simple:
- Nothing from a deeper layer shows until it's asked for. The way in is one button; the way out is always Back.
- Unfinished screens are not shown. No more *Soon* tabs.
- Every setting has a good ready-made choice before it has sliders.
- A built-in routine or character is never changed: editing makes your own copy.
- **The test for layer 1:** a seven-year-old starts a dance, slows it down and starts another, without help.

### I. The Dance layer (done in 0.23.0)
*As built: the player shows every move as a named block, not numbered parts (the owner's choice), and Repeat keeps to one move.
The neon look came forward from step P. Two built-in dances, easy and medium, to the one song we have.*
- **START opens the song list** (it opened the studio before). Big cards: song, artist, length, difficulty and a picture
  of the dancer. Built-in routines first, then *My routines*, then a *New routine* card that goes to the studio.
- **The player:** the dancer fills the screen after a count-in. Controls: play / pause, slow (1× / ¾× / ½×), mirror, and
  repeat a move. Every move shows as a named block; tap one to go to it. Turning the camera by dragging
  still works. *Edit* opens the same routine in the studio (a copy, if built in).
- **The studio, tidied:** the Routine stays the main button; the carousel shows Songs, Capture, Avatar and Lighting. Moves,
  Staging, Scenery and Dancers are hidden until each one works. The studio's Back goes to the list.
- **Data:** built-in routines become files in the repo listed like the songs are (`music/library.json`), read-only in the app.
  The card's difficulty, look and picture are new optional fields on a routine (a migration step if the format changes).
- *First:* a picture of the list and the player for the owner to approve, before the code.

### J. Importing characters (part done in 0.24.0)
*Done: reading `.glb`, textures, each character's own joints and proportions, the native dancer (rigged from a Meshy model with
`tools/rig_character.py`). Still to do: importing your own on the phone, SideScroll characters, vertex colours.*
- **Read `.glb` files** using the reader from SideScroll (`models3d.js`, the owner's own code): shapes, colours, textures
  and forgiving bone names (`thigh` = `upperLeg`, and so on). Files too large or compressed are refused with a plain message.
- **Renderer additions:** textures, vertex colours, two-sided drawing. Lighting and shadows work as now.
- **Each character has its own joints.** They come from the model (each part's origin is its joint, or its skeleton if it has
  one). Dances are rotations, so any proportions can dance them.
- **Dances stay stored for the standard skeleton.** The height of the hips is adjusted for the character's leg length when
  drawn, then the feet are checked against the floor. One take works on every character, and no saved take changes.
- **SideScroll characters come across.** Their bodies are already 3D, and began as DanceBreak's; only SideScroll's
  animation is side-on. The importer turns their hanging arms to our T-pose and maps their one-piece torso onto our
  `spine` and `chest`. Left and right follow the names in the file (each character's own left and right); SideScroll's
  engine swap isn't used. The moving ponytail becomes still hair on the head for now.
- **Before importing**, a sheet lists every object and the bone it goes on; any can be changed or left out.
- **Storage:** new `models` and `characters` stores in the `dancemonkey` database. The shape avatar becomes the first
  character, unchanged; nothing saved is lost.

### K. Smooth bending (done in 0.24.0)
*Also: shadows on the dancer herself. Still to do: tapping a smooth character, mixing in rigid hair and shoes (with L).*
- **Skinned bodies:** up to 4 bones per point, on the 17 bones we have, in the main drawing and the shadows. Rigid characters
  keep working; one character can mix both (a smooth body with rigid hair and shoes).
- The hand's turn is spread along the forearm when drawn, so the wrist doesn't pinch.
- Tap-to-select still works, using the moving joints.

### L. The wardrobe (part done in 0.26.0: colours, pieces added from the phone, fitting without rigging; 0.28.0: first built-in piece; 0.29.0: hairless base, hair as a piece, shoes; 0.30.0: tops with sleeves, a second hair and trousers)
- **Rules from SideScroll's `wardrobe.js`**, kept as pure code with its tests: rows (Hair, Hat, Glasses, Scarf, Top, Coat,
  Bottoms, Shoes), items, colours, what an item hides, what it goes over, and the starting outfit.
- Each piece of clothing is its own `.glb`, made over the body in the same scene, so it lines up by itself. Clothes can be
  smooth or rigid.
- **Stand-in clothes** made from simple shapes prove it all before any real clothes exist.
- Authoring is in the Avatar screen's sheets: import into a row, name, colours, what it hides, starting outfit.

### M. The dressing screen (part done in 0.26.0: her own place from the start screen and the dance list)
- Reached from the song list and the Avatar screen. The camera moves in; a picture for each row from head to feet, big arrows
  either side of the dancer, colour dots, a dice for a surprise outfit, and a tick to finish. Pictures, not words.
- The outfit is saved separately from the character, and only for the rows the player has touched.

### N. Backup and export
- **Project Backup:** everything made on the phone (routines, takes, characters, clothes, songs, settings) saved to one file
  in Files, and restored from it. Videos are optional, because they're large.
- **Export a routine** with its takes. This is also how a dance the owner records becomes a built-in one in the repo.
- It comes before the real content so that good recordings are never only on one phone.

### O. Real content
- **The dancer:** a finished character and a first set of clothes, made to the avatar rig brief.
- **Three to five full routines**, recorded with the capture tools, each with a song we're allowed to ship.
- **Test moves** stay in the studio but no longer appear as a dance on the list.
- *Needs first:* the two-phone workflow (A–H) tested on real phones, and any fixes from that.

### P. Looks (begun in 0.25.0: each dance has its own look and lighting, chosen in Lighting)
- **Ready-made lighting looks**, starting with a neon magenta and cyan one that matches the start screen.
- **A few stages**, and **camera shots** that change on the beat. A routine remembers its look, stage and shots.
- Choosing is a row of pictures. The Lighting screen's sliders stay one level down. Staging and Scenery return to the
  carousel here, working. Backing dancers come later.

### Q. Sharing with friends
- **Send** a routine or character as a file (Messages, AirDrop, Files), and **open** one. It arrives as a copy.
- The file holds the dance, never the video. Imported songs aren't included: the other person is asked for their own copy.
- **Then decide about a community.** Public sharing needs accounts, a server, moderation, reporting and blocking, and extra
  care because children use the app. That's a separate plan, with proper advice on the rules, once sharing by file has shown
  people want it.

### The owner's notes (26 Dec 2026): steps R to V
*Order agreed 27 Dec 2026, each its own PR.*

**R. Motion capture: hands and arms. Done in 0.32.0**, with the camera capture's head (`game/head-track.js`). Checked on the CMU sample in the repo, not on the owner's own clips.
- *Hands:* our side. The file's palms roll by 60 to 80°; ours by 0°. `BVH.toTake` gives the index and little finger the same point, so the
  roll is lost (bending at the wrist survives). Fix: place them either side of the hand using the hand joint's own turn. Clips already
  imported kept the same two points, so they must be imported again.
- *Arms in the body:* mostly our side. Only the directions of the arms are copied, and her build differs from the performer's (shoulder width ÷
  arm length: 0.93 in the file's skeleton, 0.53 on her). On the sample her forearms or wrists go into her body in most frames looked at, up to 6 cm. Fix: after a dance is fitted to
  her (`Character.fit`), swing an arm out just enough to clear her chest, waist and hips (and a thick top), smoothly, never changing the stored
  dance. Deliberate touches (hands on hips, claps) must still look like touching.

**S. The player and cameras. Done in 0.34.0** (`game/cam.js`, `DM.Timeline` with `follow`): waveform and named blocks flowing past a playhead in the middle;
*Dance cam* / *Free cam* on one button, in the player and the studio.

**Library from the list (on trial since 0.33.0).** The owner wants to see whether it stays. The idea behind it: dances, dancers, moves and clips each have
a place, so later each can be shared and other people's downloaded. Sharing by file comes first (step Q); children's safety (no open sharing between
strangers without checks) is part of that decision.

*Agreed 27 Dec 2026:* no settings page. The Library gets *Lights* and *Cameras* next to Moves, Clips and Songs: saved once under a name, used anywhere.

**Simpler for children** (the owner, 27 Dec 2026: it must work for kids who won't look through menus). Names, new dances and words: done in 0.35.0. Proposed
next, not agreed yet:
- *Dance:* a chosen block gets big buttons of its own (longer, shorter, flip, swap, delete) in place of a page of settings. An Undo button.
- *Moves and lights as pictures*, not names. (Clothes: arrows, done in 0.36.0.)
- *Film:* one big button; tracker, smoothing and the rest behind *More*.
- *Lights:* choose a look first; lamps and sliders behind *Fine tune*.
- *Maker tools* (3D pieces, mocap, two phones, T-pose, fit sliders, lamp positions) hidden until switched on, once, in one place.

**T. Saved lights, and one card per dance. Done in 0.38.0.**
- Edited on the Lighting screen as now, then *Save* under a name; rename, update, delete. Ready-made looks are in the same list. One is the **base** every
  dance starts with.
- A dance **follows** a saved light: changing the light changes every dance that uses it (agreed). *Make a copy* for one dance to be different.
- *Customise dancer* can use any saved light.
- One card per dance: the player's version takes the original's place; *Back to the original* instead of *Delete*. The file in the app is never changed.

**N. Backup and export. Done in 0.40.0.** It comes straight after T, before hours go into light shows (and before anyone removes the app to get the new icon).

**U1. Lights on the timeline. Done in 0.41.0.** A thin *Lights* track under the moves: named blocks placed, dragged and stretched like moves; a blend or a straight cut between
neighbours; gaps use the dance's own light. Only the track being edited is full height. Two spotlights for now: shows are changes of colour, brightness,
beam and direction. More lamps would cost speed: measure on the phone first.

**U2. Cameras, saved and on the timeline. Done in 0.42.0.** Frame a shot by hand and save it: still, following her, moving in slowly, or circling her. Shots get their own track;
Dance cam plays them, and gaps use the front view.

**V. Fingers. Done in 0.32.0** (`game/fingers.js`): two bones a finger, ready-made shapes, and real finger data from files that have it. CMU's
files don't: their finger joint moves by a few degrees at most. Still open: choosing a hand shape for a block, and fingers from the camera (the
tracker's hand model needs hands large in the picture, so probably only close up).

### Order and testing
- I comes first: it's the biggest improvement for the least risk. J to M follow in order. N can move earlier if useful.
- The two-phone test can happen at any time and doesn't hold up I to N.
- **Tested here:** dances on characters with different proportions (feet on the floor, no sinking), a SideScroll-style file with
  arms down, wardrobe rules, backup and restore giving back exactly the same data, and pictures of every screen.
- **Only on the phone:** speed with a detailed character and shadows, memory with several outfits, and whether a child can use it.

### Risks
- **Speed:** a detailed character is drawn up to three times a frame (twice for shadows). Aim for about 20,000 triangles
  dressed, and textures up to 1024 px.
- **Bending:** shoulders and hips are where smooth bodies pinch, and we have no shoulder-blade bones. Test the body with
  star jumps and knee kicks before making many clothes for it.
- **Clothes showing skin through:** handled by hiding the skin underneath, so bodies must be split into named regions.
- **Content:** songs we can ship and good recordings will take longer than the code.

### Decisions to make (the default is used unless the owner says otherwise)
- **The dancer's style:** default, a stylised teenager like the figure on the start screen.
- **Body shape:** default, players change hair, clothes and colours, not body shape. Different bodies are different characters.
- **Swinging hair:** done in 0.31.0 (`game/swing.js`).
- **The avatar's part sliders:** default, kept for the shape avatar, moved one level down.

### Layout, agreed 28 Dec 2026
The owner's rules are in `CLAUDE.md` → Interface. Done in 0.43.0 and put right in 0.45.0: one screen for watching (simple, low deck) and changing (all of it), lists on *Pick a dance*, lights in the Library, the dev menu. A dancer for
each dance: done in 0.44.0. Later: backdrops, clothes packs by style (street, ballet) and songs to match, each chosen per dance.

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

## Travel across the floor (agreed 30 Dec 2026)
Moves that travel, moves danced on the spot and routines that go somewhere have to work together, and later several dancers round each other. The owner: travel must
stay possible, and people should have all the options. The idea: **what the body does and where the dancer is are two things.** Before this, every move began from its own fixed place, so the
dancer was pulled there in half a beat at each join.

How others do it: iClone and Unity's Timeline both line a clip up with the end of the one before it (iClone: position only, or position and direction). Formation planners (StageGo, Choreographic,
ArrangeUs) have places and paths along the music, but no moves. We join the two.

1. **Travel lines** (0.59.0). Each block's path in its colour, a dot where it starts, the pulls between moves as dashes, red past the ring. Only while changing a routine.
   Next for them: the same in *Make a move*; a view from above.
2. **Carry on from here** (0.60.0). Each move, and each time round a repeating one, begins where the last ended. Choices for a block:
   - *Carry on* (usual): the position carries on; the move still begins facing the front.
   - *Carry on, turned too*: the direction as well, for a turn that leads into the next move.
   - *Its own place*: as before.
   The body still blends over half a beat. The return stays in a move's last beat, and the move also keeps how far one time round really goes (`step`, `turn`): adding that back gives the travel as filmed, so moves already made and routines
   that don't carry on are untouched. Older moves find their clip and learn it from there (`MyMoves` → `learn`). Routines from before keep the old way until it's changed, so nothing already made moves.
3. **A path that can be changed** (discussed 30 Dec 2026; replaces the floor marks, which are just points with a beat). All of it in the scene on the dance floor and on tracks, in one slot; never a screen of its own.
   The path comes first; rotation and speed are fine tuning (the owner).
   - **Path:** points on the line, dragged on the floor, with Bézier handles to bend it.
   - **Rotation:** a track with a flat line (as filmed); points up and down turn the dancer left or right, with handles to ease. A point can be tapped on the floor too, and its arrow turned: the same points.
   - **Speed:** the same kind of track: up is faster, down slower. Seen on the line as dots, one each half beat: further apart is faster. The end is still reached on the last beat, so the rest gives way
     (kept in balance by itself). Only the travel changes speed; the dancing stays on the beat.
   - **One slot, one track at a time:** buttons change what's in it (*Clip*, *Speed*, *Rotation*).
   - The travel as filmed is always kept underneath (*back to as filmed*), and so is the sway of the dancing: the line is without it.
   - **Feet** decide how far this can go. A bent path, another speed or a turn slides them. Foot planting: a foot that is down stays where it is and the leg reaches for it. Good for small and
     middling changes, not for huge ones. *Turn with the path* helps too: a bent walk with the dancer turning along it keeps its steps.
   Steps:
   a. **The line and its dots in *Make a move*** (0.61.0).
   b. **The path of a move changed on the floor,** *turn with the path*, and a first foot planting, tried on the salsa clips (0.62.0: on two clips, an end 0.5 m away slides planted feet 4–6 cm, against 3 cm as filmed and 18–23 cm unplanted).
   c. **The same in a routine,** over the moves' own paths and only for that routine: drag the dots where moves join, bend what's between (0.63.0: done on the floor, no track needed; a dot that was placed stays there, the rest goes along).
   d. **Rotation and speed** (0.64.0). Left and right are as the audience sees them.
   Flipping a travelling move still brings it back without any sliding: suggest it when a line leaves the ring.
4. **Several dancers.** Each has its own moves (or shares them) and a path of their own; a formation is where everyone is at one beat. Lines show paths that cross at the same time.

## Interface (agreed 12 Dec 2026, built in 0.10.0, reworked in 0.11.0)
One layout for every screen: the dancer keeps the same share of the screen (top in portrait, left in landscape), and the
deck takes the rest at the same size everywhere — a bar of the screen's main controls, its content, and the navigation:
a button for each screen, all in view (0.23.0; before, a carousel and a long button). Details slide in
from the right over the deck, leaving a strip of the screen they came from (never over the dancer). (Since 0.23.0 only
screens that work are shown, and a song list comes before the studio.) A full-screen button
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
