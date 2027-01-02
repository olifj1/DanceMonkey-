# Tasks

The only task list. Finished items move to `CHANGELOG.md`. The reasons behind the bigger ones are in `docs/PLAN.md`.
The owner's rule (29 Dec 2026): changes are focused and purposeful now. Work down the stages; don't pick something up because it is on a list.

## The stages (agreed 29 Dec 2026)
Stage 1, names and tidying, is done in 0.50.0.

### Stage 2: Capture and moves (next)
1. *Capture from the Routines page: done in 0.51.0.*
2. *Clip to move, and saved moves in the Library, Add move, backups and publishing: done in 0.53.0.*
3. **Pictures on moves,** instead of only names.

Then look at, with real moves to work with: **big buttons for a chosen block** (longer, shorter, flip, swap, delete) in place of its page of settings, and **a hand shape for a move**
(fist, point, open, peace), since filming can't see fingers.

### Travel across the floor (agreed 30 Dec 2026, comes before the rest of stage 2)
The whole plan, with the choices people get: `docs/PLAN.md` → *Travel across the floor*.
1. *Travel lines: done in 0.59.0. Carry on from here: done in 0.60.0. The line and its dots in Make a move: done in 0.61.0. A move's path changed on the floor, with feet planted: done in 0.62.0. The same in a routine: done in 0.63.0. Rotation and speed, with an arrow on the floor: done in 0.64.0.*
2. **Several dancers,** each with a path of their own.

### Stage 3: a livelier dancer
- **Idle** beside *Stand* and *T-pose* on the Dancer screen: breathing, shifting weight, a wave, a peace sign, now and then a move. (A pout needs a face that moves: see *Not now*.)

### Stage 4: the stage
1. **Shadows that soften with distance** (variable penumbra): sharp at the feet, softer further off. The floor first; check the speed on the phone.
2. **Scenery:** one whole room as a trial (speed, room for the camera, shadows), then large objects, then dressing. It belongs to the routine; a tab in the Library.

### Stage 5: real content
1. **The two-phone test** (below), and fixes from it.
2. **A small web page for the second phone** (the owner, 30 Dec 2026; after the two-phone test has worked): the QR code opens a cut-down page in the phone's browser instead of the whole app, so only the
   main phone needs the app, which may be sold later. It only links, finds the calibration sheet, films when told to and sends the video; it's of no use without an app to link to. Now the link opens all of
   `play.html`. Mostly separating what exists (`link`, `link-files`, `duo`, `qr-scan`, `calibrate`, the camera's half of `pair-editor`): about 40 KB instead of 250 KB and the media. Needs: a version check when they link
   (a bought app may be older than the page), a try on Android, an ending that says where to get the app. There is still a scan each way; doing without the second needs a small online service (a running cost).
3. **Three to five real routines,** with songs we may ship.
4. **Song sections** (intro, chorus) and looping one to practise, once there are full-length routines.

## Not now
Thought about on 29 Dec 2026 and put aside. Ask the owner before starting any of these.
- **A face that moves:** blinking, smiling, pouting; brings back *Copy the face* (`game/face-game.js`). Needs a new head from the model maker.
- **Fingers from the camera:** probably only works close up; choosing a hand shape covers most of it.
- **Pose editor:** perhaps a small *fix this pose* if captured moves need it.
- **Separate tracks for arms, face and travel:** powerful, but complicates the timeline.
- **Hiding makers' tools** (T-pose, 3D pieces): when other people use the app.
- **Importing your own characters:** a big job (SideScroll had a whole character editor). Maybe one day.
- **Clip clean-up:** smoothing again from the raw readings.
- **Clothes** in style packs (street, ballet), swinging skirts and cords, backing dancers.
- **Lighting:** more than two lights, washes of colour on the backdrop.
- **Sharing:** a routine sent and opened as a file; then decide about a community. A list for downloaded routines, and filters.
- **Puppet:** music, choosing the dancer and lights, recording. More body games. Buttons pressed by waving. Rewards.
- **Editors:** our own colour picker (SideScroll's `colour-picker.js`), ⓘ help texts, copying a few bars.
- **Layering:** clips layered in a move and blended by hand (the owner, 1 Jan 2027: later). *Loop* may be thought about again then, as a routine shouldn't run out part way through a block.
- **For the app stores:** the final name, the tracker files in the repo (`vendor/mediapipe/…`), a font of our own (Inter, OFL).

Dropped: the rig editor, dragging moves from the sheet onto the track, adding and removing shape parts (Shapes is gone), a simpler Lights screen (the pictures already come first).

## Needs iPhone testing
Steps for versions before 0.32 that describe screens since changed were cleared out on 29 Dec 2026 (they are in the git history).
- **0.77.0 Travel lines and transitions:** in a routine with many moves, tap the footprints: *near* shows three moves' lines, *all* every one, then off. With *all*, look from above where lines cross: no flicker or stripes. In *Join*, tap the picture, drag the top end of the white curve to the right and play; drag the bottom end to the left
  (the new move is already there on its first beat); *Usual*; undo. Try it between two moves that turn. Are the ends easy to take hold of?
- **0.76.0 The join's window:** in a routine with two looped moves side by side, tap the second twice, then *Join*. Both moves show one above the other. Drag the white marker: the dancer follows. Tap the picture, then drag the lower move: it snaps to the next beat and
  the slide figure changes. The arrows do the same. Nothing plays until you tap play; while it plays, changing the beat doesn't stop it. Tap 1× to watch it slower; closing the page puts the speed back. Is it smooth, and are the bars for the feet big enough to read? In landscape too.
- **0.75.0 A move's page, joins, empty spaces:**
  1. The routine where the dancer jumped between moves: is the jump gone?
  2. Tap a move twice → *Join*: tap the beat with the smallest number. Does it look right, and are the joins before it as they were?
  3. *Keep the feet still* on a join that still slides: better?
  4. Tap an empty space, add a move. Drag a block over others into a space, also one further along than you can see.
  5. Is anything on the page in the wrong place, or named wrongly?
- **0.74.0 Lights and cameras from the start:**
  1. *Seize The Day* with the *HighKey* block: does the block reach the start of the song, and is it on before you press play?
  2. Tap the routine's name → *Usual lights*, *Usual camera*: choose others. Are they there wherever there's no block?
- **0.72.1 The same view everywhere:**
  1. Go from a routine to the Library and Capture, then turn the phone on each: is the dancer as big, and in the same place?
  2. A routine with arms up and jumps, in landscape: is anything cut off?
- **0.72.0 Feet:**
  1. Library → Clips → the salsa clip → *Feet* on. Do the feet stay put? Do any stick where they should slide, or snap from spot to spot?
  2. The arrow: try *What's held* at both ends. Which place is best for salsa? For a clip you filmed?
  3. *Make a move* from it: is *Feet* on already, and does the loop look clean?
  4. Any routine: does the dancer stand naturally (the feet are about 2 cm wider apart)?
- **0.71.1:** (open the app twice after merging)
  1. Open a routine and press play: does the song begin at its very start? And after *Back to the start*, and when it has finished?
  2. While watching, drag back to before the first beat.
  3. Landscape: is the dancer big enough now? Do raised arms and jumps stay in view?
- **0.71.0 Hands:** (open the app twice after merging)
  1. Library → Clips → a salsa clip → *Hands* on. Do the hands look right? Is *Straight* too stiff, and *Halfway* better?
  2. Behind the arrow: *Fingers* and *Point when the arm stretches*. Is *Fully* too much?
  3. A salsa move you already have: *Edit*, *Hands* on, *Save*. Has it changed in its routine?
- **0.70.0 the move editor:** (open the app twice after merging)
  1. Is everything you use most in view when it opens: the clip, play, *Save*?
  2. *Settings*, *Loop*, *Centre*, *Path*: do they read as one clean list? Does a tap on a name or its arrow open it?
  3. Watch at ½× and ¼×: do the music and the dancer slow together, and loop cleanly?
- **0.69.0 the dancer moves as you do:** (open the app twice after merging)
  1. Library → Clips → Clip 5 → *Follow my moves better*. Lock the phone part of the way: does it carry on when you're back? Does the routine have the new one?
  6. Mirrored to the TV: start the camera and walk back. Can you read the words from there, and is the dancer in the middle when you start? Is *Stand still* too fussy, or too quick?
  2. Camera settings → Tracking options → *Compare the dancer with you*. Pivot a foot, turn your hands, lift a knee: does green stay on pink, and the dancer do the same?
  3. Front and back camera, phone low and phone high: is the dancer upright, with feet flat?
  4. Film a song. Is it in time? If not: *Timing with the music → Match the beat*.
  5. Is live still smooth on the phone with *Accurate*?
- **Tracking, next:** hands by the hand tracker (fingers, and turns of the wrist); the video beside the dancer in a clip's page; the picture-led body for two phones (`fusion.js` still has its own way).
- **0.67.0 simple first:** (open the app twice after merging)
  1. *Make a move*: turn *Loop* on. Does the move go round cleanly? Slide the clip: does it stay so? Turn it off: back to as filmed?
  2. Tap the “i” by *Loop*: does only the card open, without the switch changing? Are the “i”s easy to hit?
  3. Open *Loop options*, then *Speed*, *Start* and *Path options*. Is everything you used before easy to find?
  4. The same in a routine (tap a move twice), Capture's settings, a song, lights and clothes. Anything folded away that you want in view, or the other way round?
  5. A name you can't place? Say which.
- **0.66.0 moves that go round:** (open the app twice after merging)
  1. Open the move that flicked with *Edit*, tap *Save*, then *Change*. Is the flick gone? Moves made before need this once.
  2. In *Make a move*: the light part at the end of the clip is the blend. Does it grow and shrink with *Loop options* → *Blend*?
  3. A move that ends facing another way: *Loop options* has *Turn back*. Try *Left* and *Right*: does the dancer turn the way it says, as you see it?
  4. *Loop* on, and *Turn with the path*: any sliding feet left?
  5. Dragging the clip under the beats: as smooth as before, or does it stutter?
- **0.65.0 undo, and nothing by accident:** (open the app twice after merging)
  1. *Make a move*: scroll the page with a finger on the clip. Nothing should change. Tap the clip, then drag it. Is it clear when it's awake?
  2. *Undo* a few times, then *Redo*. Is it quick to find?
  3. Delete a move in a routine, make one longer, change a light and a colour, then undo it all.
  4. Tap a dot on the floor, then drag it. Turn the view with a finger that starts on another dot.
  5. Lights: scroll with a finger on a slider, then slide it. Does it feel right?
  6. Close *Make a move* with something changed: it should ask.
  7. Is there anything left that changes by accident?
- **0.64.1 the playhead in Make a move:** (open the app twice after merging)
  1. *Edit* a move and drag the white handle above the clip, playing and paused. Is it easy to take hold of? Does the dancer keep up?
  2. Drag the clip beside it: does it still slide?
  3. Pause half way, then play. Does it go on from there, with the music?
  4. The same on *Rotation* and *Speed*, and in a move's page in a routine.
  5. Does the music keep playing in *Make a move*, round and round, with the silent switch on and off? If it stops: Back to the start screen → *Dev* → *Sound log*, and send a picture of it. (It couldn't be made to fail in a test browser.)
  6. *Loop* on: try *Loop options* → *Blend* at ½ beat and 4 beats.
  7. Scroll with a finger on *Tap along*: nothing should start. Then tap along: is the tempo still right?
  8. Library → *Songs*: play, stop, and go to *Cameras*. The dancer stays standing and the music stops.
- **0.64.0 rotation and speed:** (open the app twice after merging)
  1. *Edit* a move, tap *Rotation*, tap the line and drag the point up. Is *Left* the way you'd expect? Pull a handle: is it easy to take hold of?
  2. Pause, tap a dot on the floor and drag its arrow round. Is it easier than the track?
  3. *Speed*: a point up, then play. Can you see it, and in the small dots on the line?
  4. In a routine: tap a move twice → *Path*. The same there, only for that routine.
  5. How do the feet look while turning?
- **0.63.0 paths in a routine:** (open the app twice after merging)
  1. *Edit* a routine whose moves carry on, pause on a move and look from above. Drag its last dot across the stage. Do the next moves follow on from there?
  2. Place the end of another move, then change an earlier one. Does the one you placed stay put?
  3. Bend one through its middle dots. *Put this dot back*. Is it clear which move the dots belong to?
  4. Play it all. Where do the feet slide, if they do?
  5. Tap a move twice → *Path*: *Turn with the path*, *Back to how the move goes*.
- **0.62.0 changing a move's path:** (open the app twice after merging)
  1. *Edit* a salsa move, pause, look down from above, and drag the last dot. Is it easy to take hold of? Does the path follow well?
  2. Play it. How do the feet look with a small change? With a big one? Try *Keep the feet on the floor* off, to compare.
  3. Tap a middle dot and pull its handles. Is it clear what they do?
  4. *Turn with the path*: better or worse on a bent path?
  5. *Save* → *Change*. Is it right in a routine that uses it? *Back to as filmed* puts it back.
- **0.61.0 the line in Make a move:** (open the app twice after merging)
  1. *Edit* a salsa move. Is the line where the dancer goes? Drag the clip: does the line follow smoothly?
  2. Are the dots clear, further apart where the dancer is faster?
  3. The dancer now goes to the end of the line, then starts again from the dot. Is that jump clear, or annoying?
- **0.60.0 moves carry on:** (open the app twice after merging; wait a few seconds the first time, while older moves find their clips)
  1. Open the routine with the salsa moves, tap its name, turn on *Moves carry on from each other*. Do the lines spread out from move to move? Are the slides gone?
  2. Tap a block twice → *Where it starts*: try *Carry on, turned too* and *Its own place*.
  3. A move repeated in a long block: does it go on from where it was each time?
  4. Flip every other one: does the dancer stay inside the ring?
  5. A routine left as it was plays as before.
- **0.59.0 travel lines:** (open the app twice after merging)
  1. *Edit* a routine with moves that travel. Can you see which line belongs to which move? Tap a block: its line goes bright.
  2. Are the white dashes where you saw the big slides?
  3. The footprints button turns the lines off and on. Are they gone when only watching?
  4. Is it still smooth with a long routine?
- **0.58.0 a grid on the floor:** is it faint enough while watching a routine, and clear enough in *Make a move*? Do the thin lines flicker when the camera moves?
- **0.57.0 editing older moves:** (open the app twice after merging)
  1. *Library* → *Moves* → tap one you made before → *Edit*. Slide it to choose where it starts, then *Put in the middle, facing front*, *Save* → *Change*.
  2. Is it right in a routine that uses it?
- **0.56.0 editing a move:** (open the app twice after merging)
  1. Make a new move from a clip and add it to a routine. *Library* → *Moves* → tap it → *Edit*. Is it all as you left it?
  2. Change the start, *Save* → *Change*. Has it changed in the routine?
  3. *Edit* again → *Save* → *Save as a new move*: are both there?
- **0.55.0 where a move starts:** (open the app twice after merging)
  1. 61_04 → *Make a move* → pause. Drag the clip, and use the arrows, until the start looks right. *Put in the middle, facing front*. Is it really facing the front?
  2. *Save as a move*, add it to a routine: does it start there every time?
  3. A move that travels, with *Loop* on: is coming back in the last beat all right, or should it do something else?
- **0.54.0 mocap speed:** (open the app twice after merging)
  1. *Library* → *Clips* → import 61_04 again: it should last about 31 seconds and look right at full speed. Or, on the clip you have: *½ speed* → *Always play this clip at ½ speed*.
  2. *Make a move*: is *Speed of the dancer* clear now? Is *Slower* / *Faster* a good size of step?
  3. A clip already in a routine: change its speed, then play the routine. It should begin at the same pose, slower.
- **0.53.0 make a move:** (open the app twice after merging; **make a backup first**: this adds a new place to keep things)
  1. *Library* → *Clips* → a clip filmed to a song → *Make a move*. Is it on the beat at once? Drag the strip: it slides by whole beats.
  2. A mocap clip: does the guessed speed look right? Pinch to stretch. Try *Tap along*: is it easy to tap in time?
  3. Does the end lead into the start smoothly? Do the feet slide much?
  4. *Save as a move*, then *Add it to my routine*. Play the routine: does it join well with the moves around it?
  5. *Capture* → film something → the scissors → *Make a move*.
  6. Delete the clip: the move is still there and still dances. Close and open the app: still there.
  7. Hold a move in *My moves*: rename, delete.
- **0.52.0 clean looping:** (open the app twice after merging)
  1. Loop one move, then four bars. Does the music go round cleanly, every time? Is the dancer still on the beat after a minute?
  2. The same at a slower speed. **How does the slowed music sound?** (It's our own slowing down while looping, the phone's when not.)
  3. With the phone's silent switch on: does looped music still play, as it does when not looping?
  4. Drag the loop's ends while it plays; pause and play; turn the loop off while playing: does it carry on?
  5. With Bluetooth headphones: is the dancer in time?
  6. Lock the phone or take a call while looping, then come back and press play.
- **0.51.0 Capture from the Routines page:** (open the app twice after merging)
  1. *Capture* → *Start camera* → *Record*, with no music. Count, dance, *Stop and save*. *Watch* it, then *Make a routine*.
  2. *Music* → a song. *Record*: **does the music start by itself after the count?** Try the 10 second count too (the settings button). Does the clip play back in time with the song?
  3. The same with *Video*: leave Capture while it's being processed, then come back.
  4. *Routine* → *New*, and *Routine* → *Copy of…*: is the list clear with several routines? Does the keyboard come up for the name?
  5. Four buttons along the bottom: easy to hit, upright and sideways?
- **0.50.0 names, Presets, looks, lights:** (open the app twice after merging)
  1. Everything says *routine*: the Routines page, *My routines*, *Edit this routine*, *Copy this routine*. Anything still called a dance that shouldn't be? In edit: *Routine, Capture, Library, Dancer*.
  2. The cards: do the outline and the darker background pick them out enough, or too much?
  3. *Dancer* → *Looks*: slide the row. Smooth, and does it stay where it was when you tap one? The ⋯ button under it renames and deletes. The same row in the person button while watching.
  4. *Library* → *Lights* → *Neon* → *Edit* → *Edit these lights*: change a lamp, *Done*. Do your routines in Neon change? Then the *Neon* button → *Back to the original*.
  5. Inside a routine, change a lamp: *Change “…”* is there for presets too.
  6. The name under the icon stays *Dance Monkey* on a phone that has the app already. **Don't remove the app to change it** until a backup has been tested.
- **0.49.0 press Play, and quicker taps:** (open the app twice after merging: the first opening still uses the old way of loading)
  1. Start screen: do START, *Puppet* and *Dev* light up at the first tap, every time, and open quickly? Also on mobile data, and in flight mode.
  2. Open a routine: does it wait? Play counts 3; the countdown button goes 5, 10, off. Does the music start after a 10 second count?
  3. The double arrow goes to the start, playing or not.
  4. Tap repeat, speed and mirror: is what they say easy to read?
- **0.48.0 publish changes:**
  1. Once: on GitHub, Settings → Actions → General → Workflow permissions: *Read and write permissions* and *Allow GitHub Actions to create and approve pull requests*. (SideScroll has the same.)
  2. *Dev* opens over the start screen; *Close* leaves you there.
  3. *Publish changes*: is everything you made in the list, and nothing you didn't? Tick some, *Make the file*, *Save it* → *Save to Files*, *Open GitHub*, choose the file, *Commit changes*.
  4. Does a pull request called *Publish: …* come a minute later? Merge it and open the app again: is it all there, and gone from the *Publish changes* list?
  5. Change a published light, publish again: is only that light in the list?
- **0.46.0 puppet and the start screen:**
  1. Start screen → *Puppet* → *Start*, stand the phone up and step back. Does the dancer copy you, on the side you expect (like a mirror)? Upright and sideways.
  2. Is it quick enough to feel like you're moving the dancer? How far back do you have to stand?
  3. Walk out of view and come back somewhere else: does the dancer start from the middle again?
  4. Does the phone stay awake, and does *Stop* (and leaving) turn the camera off?
  5. *Dev* on the start screen opens the dev menu.
- **0.45.0 simpler watching, fuller editing:**
  1. Open a routine: is watching simple enough, and the dancer big enough? Upright and sideways.
  2. The person button: choose another look while it plays.
  3. *Edit* on a preset routine: try both answers. Afterwards, is the new one under *My routines*?
  4. In edit: are the playing controls where you expect them? Can you tap the lights and cameras tracks?
  5. *Library* → *Lights* inside a routine: change them, then watch.
- **0.44.0 a routiner for each dance:**
  1. Open a routine, *Dancer*, choose a look or change clothes. Back to the list: does only that card change?
  2. Outside a routine, *Dancer* changes the usual one: do the other routines follow?
  3. ⋯ on the Dancer screen: *Make this my usual dancer*, *Back to my usual dancer*.
  4. Is the list still quick to come up with several different dancers?
- **0.42.0 cameras:**
  1. *Routine* screen: tap the lowest strip, *Add camera*, *Close up*. Move the playhead on, *Add camera*, move the picture with your fingers, *Use the view I see now*.
  2. Play it there and on the dance screen: do the cuts land on the beat, and is the dancer clear of the controls?
  3. *Library* → *Cameras*: *All round* and *Slowly in*: smooth?
  4. Three tracks at once: still easy to use upright and sideways?
- **0.41.0 lights along the song:**
  1. *Routine* screen: tap the thin strip under the moves, *Add lights*, pick one. Move the playhead, add another. Play it: do the lights change on the beat?
  2. Tap a block twice: *Cut*, *Quick blend*, *Slow blend*. Is the difference clear?
  3. Are the thin tracks easy to hit with a finger, upright and sideways?
  4. Does it still run smoothly while lights are blending?
- **0.40.0 backup (please do this one soon):**
  1. *Dev* on the start screen → *Make a backup* → *Save it* → *Save to Files*. Does the share sheet open, and is the file in Files?
  2. *Put a backup back*, choose that file, *Add to what's here*: it should say nothing needed adding.
  3. With filmed videos switched on: does it cope with their size?
  4. Only when 1 and 2 work: it is safe to delete and add the app again (for the new icon), then put the backup back.
- **0.38.0 saved lights:**
  1. *Lights*: tap the pictures, change a lamp, *Save as new*. Use it in a second dance. Then *Library* → *Lights*, change it there: do both routines change?
  2. *Dancer* → ⋯ → *Lights here*.
  3. Routines: a changed built-in dance shows once, as *my version*. ⋯ → *Back to the original*.
  4. Do the pictures come up quickly, without a flicker on the stage?
- **0.37.3 hairline:** the forehead from the side and front with the ponytail and the buns: smooth? Ears whole? Eyes clean on dark skin? And while dancing?
- **0.37.3 looks:** choose each look you saved earlier and pick its skin once; after that, do they swap skin and clothes together, matching their pictures?
- **0.37.2 thin hair:** *Hair* → Braided ponytail in pink, blonde and silver, on light and dark skin: do the partings and hairline look like skin? Eyebrow edges clean?
- **0.37.1 framing:** *Dancer* → *Looks*: is the whole dancer in view, clear of the clock, with buns and high-tops, upright and sideways? And *Hair*?
- **0.37.0 outfits and colours:**
  1. *Dancer* → *Looks*: save two outfits, then go through them with the arrows and by tapping the pictures. Quick enough?
  2. Change something she has on, go back to *Looks*: *Save as new* or *Change “…”*.
  3. Colour the jacket's stripes and sleeves, the tee's flash and the shoes' white parts. Any patches that don't take the colour?
- **0.36.0 clothes and light:**
  1. *Dancer*: arrows and swipes through hair, tops, trousers and shoes. Quick enough? Colours under each.
  2. *Looks* shows the whole dancer, any part is close up. Tap *Looks* again after turning the view: back to the full view?
  3. The light on her face, jaw and arms, in each look and in a routine: soft enough, or too soft now? Is it as smooth as before?
- **0.35.0 names and new routines:**
  1. Routines page: `⋯` on one of your routines, then the same with a press and hold. Rename: does the keyboard come up at once with the old name selected?
  2. Open a routine and tap its name at the top. In the studio, hold its name.
  3. *Routine* → *New*: type a name, *Make it*. With *Start with some moves* on and off.
  4. Give it to a seven-year-old: what do they get stuck on?
- **0.34.0 dance screen and cameras:**
  1. Open a routine: waveform and named blocks flow past the middle. In time with the music? Smooth?
  2. Drag the strip back and forward, let go: it plays on from there. Tap a block. *Repeat* one.
  3. Turn, pinch and slide the view: the button says *Free cam*. Tap it: back to *Dance cam*, facing her. The same in the studio's Routine.
  4. A dance that travels across the floor: does Dance cam keep up?
  5. Sideways too: she's clear of the controls.
- **0.33.2 the grey strip:** close the app fully and open it again (twice, so the new version is in). Start screen, Routines page, a routine, the studio: does each reach
  the very bottom, all buttons whole? It may grow into place in the first second. If a strip is still there: does it go when the phone is turned sideways
  and back?
- **0.33.0 bottom bar, Library, camera:**
  1. **Routines page:** is the bar right at the bottom, with no grey strip under it, and nothing cut off by the home indicator? Scroll: it stays.
  2. **Player:** open a routine. Does she fill the screen to the very bottom, controls all in view?
  3. **Library** from the bar: *Moves* (tap a few), *Clips* → a clip → *Make a routine with it*, *Songs*. Back goes to the list.
  4. **Dancer:** pick each part and watch the camera. Slide with two fingers, pinch in close, turn. Pick another part.
  5. *Moves* there: try some, slide back, change clothes while she routines.
- **0.32.1 calmer ponytail:** *Bounce and wave* (hardly moves), *Star jumps* and *Spin* (still flicks). Calm enough, or too stiff now?
- **0.32.0 hands, arms and heads:**
  1. **Library:** import the salsa clip (`61_01.bvh`) again and play it. Do the palms turn, and do the arms stay out of her body in the jacket and the tee?
  2. The built-in routines: pointing in *Disco point*, fists in *Arm rolls* and *March*, open hands in *Star jumps*.
  3. **Capture:** film a short clip with your whole body and head in view. Look up, down and to each side. Does her head follow without folding back?
  4. Film one with your head out of the picture: her head should stay upright.
  5. An older filmed clip: open it in the Library and press *Fix the head*.
  6. Does everything still draw (the hands need more from the graphics chip), and is it as smooth as before?

### Two phones, and recording (stage 5 waits for this)
- **0.22.0 better retargeting** (one phone is enough):
  1. Live copying: bend an elbow up in front of you and turn the upper arm in and out; turn a knee out. The avatar's
     arms and legs should turn with you, not stay flat. Turn a hand palm up / palm down.
  2. Put an arm behind your back for a second: it should stay where it was, then drift down, not snap.
  3. Video take: stand still for a few seconds, then step side to side. The feet should stay put while planted.
- **0.21.0 the full two-phone workflow** (the big one; phones linked, sheet found, a project with a song):
  1. Director: Capture → Start camera → Record, dance for 20–30 s, Stop. Don't touch anything else.
  2. Watch: *Waiting for the second camera's video…* → it arrives → *lined up by their sound* → *Tracking the first
     video… / the second video… / Putting the two views together* → *Both views put together into “…” (placed with
     the sheet)*. Tell me roughly how long each part took.
  3. Tap the take: compare it with a one-phone take of the same moves. Check especially: turning round, side-on moves,
     walking towards / away from the director phone, and a jump.
  4. Do one more without finding the sheet first (Unlink and link again): it should say *placed from the dancer*.
  5. In Clip mode: the combined take should land in the routine at the right bars.
- **0.20.0 calibration sheet** (two phones linked):
  1. Director: *Two phones* → *Print the sheet* → print at actual size. Check the line measures 10 cm.
  2. Put the phones where you'd film (each 2–3 m from the middle, up to about 90° apart). Hold the sheet up flat at
     chest height in the middle, facing between them. Director: *Find the sheet* (the director's own camera shows in
     the sheet). Within a few seconds it should say *Found: the phones are … m apart, looking …° apart*. Tell me if
     those numbers look right (measure roughly).
  3. If it says a phone couldn't see it: move that phone closer (under 3 m) or turn the sheet more towards it.
- **0.19.0 line-up by sound:** record a two-phone take with the music on. After the second video arrives, the
  director says *Both videos are lined up by their sound (… ms from the clocks' guess)*. Tell me the number. Try once
  with *Music while recording: none* (it should say it used the clocks).
- **0.18.0 recording on both phones** (linked as in 0.17.0, a project with a song):
  1. On the camera phone, the *Two phones* sheet shows its camera picture and *Ready*. Stand it to the side of the
     dancer. The screen should stay on.
  2. On the director: Capture → Start camera → Record (the music plays). The camera phone says *Recording…*.
  3. Stop. The director says *Getting the second camera's video…* with a percentage, then that it arrived; the camera
     phone says *Sent*. In the takes list: the take (*filmed by 2 phones*) and *Second camera · not processed*.
  4. Tap the second camera's video: it plays, with sound. Tell me how long the sending took for a 30-second take.
  5. Try turning the camera phone's Wi-Fi off and on during sending, then link again: it should carry on.
- **0.17.0 two phones** (both phones on the same Wi-Fi, the app updated on both):
  1. Phone A: Capture → settings → *Two phones* → *Use another phone as a camera*: a QR code appears.
  2. Phone B: open the iPhone Camera app and point it at the code: tap the link; Safari opens the app and shows
     its own code (*Now let the director phone scan this*). Also try it from inside the app on B: Capture → settings →
     *Two phones* → *Be the camera for another phone*, allow the camera, point at A's code.
  3. Phone A: *Scan its answer*, allow the camera, point at B's code. Both sheets say *Linked* with a time in ms
     (expect under 50 ms on home Wi-Fi). *Check again* updates it. *Unlink* on A.
  4. Tell me: how easy were the scans (distance, light), and did it link first time? If it says the phones couldn't
     reach each other, try both on the same Wi-Fi band, and tell me the Wi-Fi (home / hotspot).
- **0.16.0 recording to the song** (with a project that has a song):
  1. Routine: put the playhead on bar 3, tap the loop button so bars 3–4 are looped. Capture → Start camera → *Clip*:
     the line says *Clip: bars 3–4*. Tap Record: the song starts a bar early with 4, 3, 2, 1 on the beats, records the
     two bars and stops by itself. *Put in the routine at bars 3–4* → *Watch it* loops it in the Routine, in time.
  2. Record the same bars again: the block now uses the new take; its sheet's *Its takes* lists both; tap the older
     one to swap back.
  3. ‹ › on the Clip line moves the range; *Free* records from the playhead bar until Stop.
  4. Settings → *Record as video* + *Clip*: after processing, the clip is put into the routine the same way.
  5. Joins between moves and a clip look smooth; a clip in the middle of a long move leaves both ends.
