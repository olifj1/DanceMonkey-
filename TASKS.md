# Tasks

The only task list. Finished items move to `CHANGELOG.md`. The overall order is in `docs/PLAN.md` → Build order.

## Needs iPhone testing
- **0.1.0 first look** (if not done yet):
  1. Add to Home Screen from Safari and open from the icon: start page with Play and Make.
  2. **Play:** she dances; drag to turn, pinch to zoom; pause, ½× ¾× 1× and Mirror work; portrait and landscape.
  3. **Make → Avatar:** tap her head, the Head page opens. *Hand (left)* → Width changes both hands; with *Both
     sides* off only the left. Colour and hide changes survive closing and reopening. Both reset buttons work.
  4. Airplane mode: the app still opens and dances.
- **0.2.0 camera tracking:**
  1. With internet on, open **Make → Capture** and tap **Start camera**. Allow the camera. The first time, the
     status says it's loading the tracker (a few seconds), then *Step into view…*.
  2. Prop the phone up, step back until your whole body is in the preview. The pink skeleton follows you and
     the avatar copies you. Check: raising your **right** arm raises the arm on the **same side of the screen**
     with *Copy like a mirror* on, and the other side with it off.
  3. Try: arms up / out / across, bending knees, turning side-on, nodding and turning your head, crouching,
     walking out of shot (she should go back to standing still). Note anything upside down, back to front or very jittery.
  4. Switch **Back** camera, **Accurate** tracker and each **Smoothing** level: the camera restarts, tracking continues.
  5. **Record** with the 3 s count-in: big 3-2-1 over the scene, then *Recording 0:00* counting. Dance ~15 s,
     **Stop and save**: *Take 1* appears in the list.
  6. Tap the take's name to rename it. Tap **▶**: it switches to Play and the avatar repeats your dance;
     speed and Mirror work; the picker in the play bar lists the take and the Test dance.
  7. Close the app fully and reopen: the take is still there and plays. **Delete** removes it.
  8. Leaving the Capture tab, switching to Play, or leaving the app turns the camera off (the green camera dot goes).
  9. With Airplane mode on, after the tracker has loaded once with internet: Start camera still works.
  10. Rough feel: how smooth is Fast vs Accurate on your phone? Is the delay acceptable for copying live?

- **0.3.0 stage, lighting and new avatar:**
  1. **Play:** the new slim, neutral avatar dances on a curved stage (cyclorama) lit by two spotlights, with two
     shadows on the floor. Turn the camera all the way round: no corners or edges anywhere behind the avatar.
  2. If you'd edited the old avatar: it's replaced by the new look. Make → Avatar → bottom of the list →
     *Swap with the previous avatar* brings the old one back; doing it again swaps back.
  3. **Make → Lighting:** the camera pulls back and up so both lamps are in view (landscape). Tap a lamp: it glows and
     its page opens. Change colour, brightness, beam width, soft edge: the pools of light on the floor change.
  4. Move the lamp (left / right, height, back / front) and where it points: the other lamp mirrors it. Untick
     *Both sides*: only this lamp changes. Shadows on / off works. Turn a light off from the list.
  5. Fill light brightness / colour and Backdrop colour change the whole stage. *Reset all lighting* works.
     Close and reopen: your lighting is kept, and Make reopens on the Lighting tab.
  6. **Capture → Start camera:** the scene goes full screen, the camera view floats top right with its status,
     the panel slides away and a bar shows *Camera off*, *Record*, *Settings*. *Settings* brings the panel back
     over the scene; tap it again to hide. Record / stop from the bar works. *Camera off* brings the panel back.
  7. Smoothness: does it still run smoothly with the shadows (play, and while the camera is tracking)?

- **0.4.0 mocap import:**
  1. Unzip your CMU pack in the Files app. In Make → Capture, scroll to Takes → **Import a mocap file (BVH)…**,
     pick `60/60_01.bvh`. After a moment: *Imported “60_01” (0:18)*, and it appears in the list marked *mocap*.
  2. Tap **▶**: Play dances the salsa. Speed and Mirror work. The dancer moves around the stage as recorded.
  3. Import its partner, `61/61_01.bvh`, and compare: they're the two halves of the same dance.
  4. Try a few more (different subjects when you download them). Note any that fail and the message shown.
  5. Close and reopen: imported takes are kept.

- **0.5.0 moving around and Catch the stars:**
  1. Make → Capture → Start camera. Step left and right: the avatar steps the same way (on the same side of the
     screen with *Copy like a mirror* on). Walk towards and away from the phone: it does too. The camera follows.
  2. **Jump:** the avatar leaves the floor (status shows *Jump!*). Crouch: it crouches but doesn't jump.
     Walk away and back: no false jumps. Tell me roughly how high the phone was.
  3. *Moving around* 2× / 3× lets you roam further; *Stay on the spot* keeps it in the middle (jumps still work);
     *Centre me here* re-centres. Record a take while moving: playing it back moves too.
  4. Start page → **Games** → Catch the stars → Start. Count-in, then stars fly at you. Touch them with either
     hand: a ping and the score goes up; misses break the combo. You see the avatar from behind, lit, moving as you
     do (your left on the screen's left). 60 s, then your score and best. Play again / Home.
  5. Try reaching high (or jumping) for the high stars. Is the reach distance fair? Too easy / too hard? Speed OK?
  6. Re-add the app to the Home Screen to see the new neutral icon.

- **0.6.0 Copy the face:**
  1. Start page → Games → tap **😜 Copy the face**. The avatar's face fills the view; it now has a mouth and eyebrows.
  2. Start (internet the first time: the face tracker downloads once). Hold the phone or prop it close. The avatar
     copies you like a mirror: blink, wink, open your mouth, smile, pucker, raise and lower your eyebrows, turn your head.
  3. **Check the sides:** wink your right eye — the avatar's eye on the *same side of the screen* should close.
     Turn your head to your right — the avatar should turn to the same side of the screen. Tell me if either is backwards.
  4. Pull each face shown; the bars fill as you get closer and the big bar fills while you hold it. Which faces are too
     hard or too easy? (Try *Easier*.) Skip works; a face is skipped after 10 s. 60 s → score and best.
  5. Tabs hide during a round and come back after. Switch back to Catch the stars: it still works as before.
  6. Make → Avatar: the new Mouth and Eyebrow parts can be coloured, sized and moved like any other part.

- **0.7.0 video, then process:**
  1. Make → Capture → Start camera. Under Record choose **Video, then process**. Record a short dance (10–20 s) and stop.
  2. The camera turns off and a bar shows *Processing… %*. Note how long it takes for how many seconds of dance.
     (First time needs internet: the Heavy model downloads once.)
  3. Watch the take (marked *video*) with ▶ and compare it with a *Live* take of the same moves: smoother? more
     accurate? feet and arms? This is the big question — is it good enough to work with?
  4. *Stop processing* part-way: the video stays in the list as *not processed*; *Process* finishes it later.
  5. **Import a video (Photos or Files)…**: pick a dance video from Photos; it processes the same way. Try one filmed
     sideways (landscape) too.
  6. *Process again* re-runs a video take; *Delete video, keep the dance* frees space and the take still plays.
  7. Close and reopen the app: videos and takes are all still there.

- **0.8.0 music:**
  1. Open **Play**: the music starts (or *Tap ▶ to start the music* — tap ▶). The test dance should be on the beat.
     Pause / play, ½× and ¾× (music slower, same pitch), *No music* in the song picker stops it.
  2. Close and reopen: your song choice is kept. Airplane mode: the built-in song still plays.
  3. **Make → Songs:** *Seize The Day* shows 120 BPM. Open it, ▶ Play: does the first dot light on the strong beat?
     Try *Click on every beat*: are the clicks on the beat all the way through? If not, try the nudges or *Tap here on a '1'*.
  4. **Tap along** on a song and *Use it*. **Add a song from Files…**: pick an mp3 / m4a you own (from Files; Music
     app songs can't be picked). Is the BPM it finds right? Rename and delete it.
  5. **Capture:** choose a song under *Music while recording*, record live: the music starts with the recording and
     stops with it. ▶ the take: the dance and the music line up as you danced them. Do the same with *Video, then process*.
  6. Does the music play through the phone speaker with the silent switch on? (iPhone may mute web audio then.)

- Steps for versions before 0.10.0 describe the old light layout: the same things now live in the deck under the
  dancer (and its pop-up sheets), as below.
- **0.10.0 new look, and the routines timeline (0.9.0):**
  1. **Everywhere:** dark theme, the dancer always in the same space at the top (portrait) or left (landscape), and the
     same-sized deck under / beside it with tabs along its bottom. Each tab has its own colour: the tab icon, the line at
     the top of the deck and the ring on the stage floor all change. Does the dancer get enough room? Is the deck big enough?
  2. **Home:** three cards (Play, Games, Make) with icons. Home and the Play / Make switch float over the scene.
  3. **Play → Dance:** ▶ / ❚❚, the name and bar, ½× ¾× 1×, mirror. The list: routines, takes, the test dance; tap to
     dance one. **Play → Music:** tap a song or *No music*.
  4. **Make → Avatar:** tap a part (on her or in the list): its sheet slides up over the deck (never over her) with ✕
     to close. Tap another part: same sheet, new part. *Stand / T-pose / Dance* in the bar; ⋯ has reset and swap.
  5. **Make → Capture:** the takes list; tap a take for its sheet (dance it, rename, process again, delete). ⚙ opens the
     camera settings sheet. *Start camera*: the deck shows the camera view; Record / Stop and save in the bar.
  6. **Make → Songs:** + Add; tap a song for its beat sheet (play, dots, click, tempo, tap along, first beat).
  7. **Make → Routines:** ▶ plays the music, the playhead moves, the strip scrolls along, the avatar dances each block.
     Drag along the bar numbers / waveform to scrub; drag the empty track to scroll; pinch or − / + to zoom.
     *Add move* → tap moves to see them danced → *Add … at bar N*. Tap a block: its sheet (length, mirror, earlier /
     later, duplicate, delete, swap move). With the sheet closed, drag a block along, or drag its white handle to make it
     longer. The routine's name (bottom left) → choose, *New*, *New demo*, music, rename, delete.
  8. **Make → Lighting:** the spotlights list with on / off switches; tap one (or tap a lamp in the scene) for its
     sheet; *Fill light* and *Backdrop* have their own.
  9. **Games:** the start card is in the deck, the score and time float over the scene, the camera view shows in the
     deck during a round; tabs lock while playing.
  10. Sliders, switches and chips are easy to use with a finger? Anything too small, cramped or hard to read?

## Next
- **Moves from takes:** a *Moves* tab to cut moves out of takes on the beat (in / out on the beat grid, preview
  looping); they appear in the moves sheet next to the test moves.
- **Fonts:** the app uses the phone's own font (SF Pro / SF Pro Rounded on iPhone). For the app stores and other
  devices, vendor a font (e.g. Inter, OFL) into the repo.
- **Timeline extras:** sections (Intro / Chorus…) and looping a section to practise; drag a move from the sheet straight
  onto the track; undo; copy a few bars.
- **Multiple camera angles:** two or three phones (or a phone + an older phone/iPad) film at once; import their videos
  into one take; line them up by the music's sound; work out where each camera stood from the dancer's own body;
  combine each joint from the view that sees it best. Fixes depth, turns and hidden limbs.
- **More body-controller games:** walls with a cut-out shape to match (hole in the wall), things to dodge (step
  or duck), lanes to step between, objects to punch or kick, feet hits.
- **Camera follows the dancer** (optional in Play) for takes that travel, so they stay in frame.
- **Clean-up tools for takes:** re-smooth from the raw landmarks, foot locking (feet planted while on the floor),
  trim start and end, sideways travel from the image position, hand twist from the palm.
- **Vendor the tracker files** into the repo (`vendor/mediapipe/…`) so nothing comes from outside hosts
  (needed for the app stores). The owner uploads them, or a session with network access fetches them.
- **Rig editor:** move joints in 3D with a transform pad; saved rig with migration; avatar follows the edited rig.
- **Pose editor:** select a bone (tap), rotate it with a pad; fix frames in a take; keyframes on beats.
- **Editor help:** ⓘ texts in one dictionary, as in SideScroll.
- **Inline colour picker:** port SideScroll's `colour-picker.js` so iPhone's full-screen picker isn't used.
- **Add / remove avatar parts:** new parts from a shape list, duplicate, delete (with mirrored pairs).
- **Lighting extras:** more than two lights, coloured backdrop washes, a "Shadow softness" setting, saved lighting looks.

## Later
- Song sections (Intro / Verse / Chorus) and a waveform view; Learn mode.
- Puppet mode and gesture buttons for players in Play.
- Project Backup (all `dancemonkey.` keys and the IndexedDB takes) and built-in content publishing.
- Soft skin blending at joints; spring physics for ponytails and skirts.
- Stages, rewards, Wardrobe for the player.
