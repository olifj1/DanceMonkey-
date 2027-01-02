# Changelog

## Unreleased
- **For model makers:** a guide (`docs/MAKING_CHARACTERS.md`), a plain body to make clothes on and a checker. Nothing changes in the app.

## 0.77.0 — 2 January 2027
- **Travel lines:** the footprints button has three ways now: *near* (the move you're on, the one before and the one after), *all*, and off. It starts on *near*.
- Fixed: travel lines lying over each other no longer flicker or make patterns. The move you're on is on top, then the ones nearest to it.
- **The transition between two moves can be changed.** In *Join*, tap the picture and drag either end of the white curve, a quarter of a beat at a time: longer or shorter, and begun before the new move's first beat or after it. *Usual* puts it back. Turning moves keep turning smoothly through a long one.

## 0.76.0 — 2 January 2027
- **Join has a window, like *Make a move*:** the move before on top, this one below, the curve along which one turns into the other, and the playhead, which can be dragged. Between them, bars show when the left and the right foot stand still in each move: where they meet, the feet match.
- A looped move starts on another beat by dragging it along under the one before (tap it first), with the two arrows, or by choosing the beat as before.
- **Choosing a beat no longer starts it playing.** The picture changes, and the dancer shows how the move begins. Play is in the window, with a button to watch it slower.

## 0.75.0 — 2 January 2027
- **A move's page in a routine is now like *Make a move*:** one line for each thing, folded away: *Settings* (length, earlier, later, duplicate, delete), *Join*, *Mirror*, *Position* (was *Where it starts*), *Path* and *Add/Swap*. Blocks of lights and cameras have the same.
- **Join** belongs to one move: how it comes out of the move before. A looped move can start on any of its beats, each showing how far the feet would slide; tap one to see it. Nothing before it changes. The *Joins* page for the whole routine is gone; what was set there is kept, on each move.
- Fixed: a move started on another beat could fling the dancer round where it began and where it ended. It now faces the way it always starts.
- **Empty spaces:** tap one on the timeline to choose it, and what you add fills it.
- **Dragging:** a block goes over the others into the next empty space it fits in. Hold it at the edge and the timeline moves along. *Earlier* and *Later* do the same.

## 0.74.0 — 1 January 2027
- **Lights and cameras from the very start.** A block at the beginning of a routine reaches back to the start of the song, and is on from the first sound instead of fading in from the routine's own lights.
- **Usual lights** and **Usual camera**: what a routine has wherever there is no block. On the routine's page (tap its name), and under *Add lights* and *Add camera*. While you choose, the stage shows them, also where there is a block.

## 0.73.0 — 1 January 2027
- **Joins**, a new page for a routine (tap its name, or a move in it): where one move goes over into the next. Three switches to try, all off to begin with:
  - *Line up the feet*: the next move starts where its standing foot lands on the spot the dancer is standing on.
  - *Hold the standing foot*: it stays still while one move turns into the other.
  - *Match the feet*: a looped move starts on whichever of its beats suits the feet best.
- Every join shows how far the feet slide there, measured as it is now. Tap one to see it over and over, and to choose the beat its move begins on.

## 0.72.1 — 1 January 2027
- **The dancer is the same size, in the same place, on every screen.** The view is fitted to the dancer, hair and shoes included, with the same share of the picture free above and below: watching, changing, Library and Capture, in portrait and landscape.
- Fixed: the view could be wrong after turning the phone, or after going between watching and changing a routine.
- The cameras *Front*, *Side*, *Slowly in* and *All round* use the same framing.

## 0.72.0 — 1 January 2027
- **Feet that stay put.** *Feet*, a new line under *Hands* on a clip's page and in *Make a move*: it finds where a foot is standing and keeps it on that spot, flat on the floor, and the leg bends to reach it. It can still turn there, as in a spin. Switch it off and the filmed feet are back.
- Behind its arrow: *What's held* (from only clear steps to slow slides too), *How firmly* and *Flat on the floor*.
- **Every routine:** the dancer's feet now go exactly where the dance puts them. The dancer's hips are narrower than the skeleton dances are made on, so feet that stood still swung about 2 cm as the hips turned.
- Fixed: opening a routine to edit it shows the first move's path dots straight away again.

## 0.71.1 — 1 January 2027
- **Songs play from their very start.** The bit before the first beat is heard when a routine opens, after *Back to the start*, and when it's danced again; and you can drag back to it while watching.
- A light or camera placed at the very beginning is already on before the first beat.
- **Landscape:** the view is a little closer, so the dancer is bigger.

## 0.71.0 — 1 January 2027 (Hands)
- **Hands**, a new line on a clip's page and in *Make a move*: for clips where one hand is stuck up and the other down (many salsa ones). One switch makes the palm carry on the way the forearm goes, with the fingers naturally curled, pointing more as the arm stretches.
- Each part is behind its arrow: *Wrists* (as filmed, halfway, straight), *Fingers* (soft, natural, curled) and *Point when the arm stretches* (off, a little, fully).
- Nothing is lost: switch it off and the hands are as filmed. A move made from a clip starts with the clip's hands, and moves you already have can be given it with *Edit*.

## 0.70.0 — 1 January 2027 (the move editor, clean and the same throughout)
- **The clip and what plays it are one block at the top:** start, play, end, how fast you watch, and *Save*.
- **Under it, one line each, all laid out the same:** *Settings* (length, speed, start frame, matching the beat), *Loop*, *Centre* and *Path*. The switch, the “i” and the arrow are always in the same places.
- *Start in the middle* is now called **Centre**.
- The folded lines everywhere else in the app look the same too.

## 0.69.0 — 1 January 2027 (the dancer moves as you do)
- **The dancer follows the stick figure over your camera view.** Before, it was made only from the tracker's rough guess in 3D. Now the picture leads: on a real filmed song the hands went from 24° to 4° off, forearms from 11° to 3°, legs from about 6° to 2°.
- **Feet:** which way a foot points is found from where its heel and toes are on the floor, so pivots and raised heels show. A foot that is down stays put, and the body goes over it (they slid at 11 cm a second; now 2–3).
- **No made-up jumps:** a jump takes both feet and the hips.
- **Live is quicker:** less than a frame behind.
- **In time:** where a clip begins in its song is measured all through filming, not once. *Clip options → Timing with the music* moves one earlier or later, or matches the beat.
- **Getting ready:** start the camera, or press Record, and walk back to your place. Big words say what to do (*Step back*, *Stand still*, *Ready*), and the dancer waits in the middle and starts from there. *Camera settings → Wait until I’m in place* turns it off.
- **Compare the dancer with you** (Camera settings → Tracking options): the dancer's bones in green over yours in pink.
- **Older clips:** *Follow my moves better* works their video out again. It stays the same clip, in routines too (before, a clip processed again fell out of them).
- **Working out a video** keeps the screen on, waits if you leave the app, and says how long is left. If it fails there is a proper card with *Try again*.
- **When it's done** you can rename, watch, use or delete the clip there, in the Library too. Two clips no longer get the same number.
- Messages in Capture, Clips and Songs aren't squashed into the corner any more (from 0.67.0).

## 0.68.0 — 1 January 2027 (*Make a move*, tidier)
- **One line each:** *Length*, *Speed*, *Loop* and *Start in the middle*. The small down arrow on a line opens its options. The first three are at the top, above the clip.
- **Playing bar** at the foot of the sheet, always in reach: go to the start, play / pause, go to the end, how fast you watch (1×, ¾×, ½×, ¼×; it doesn’t change the move) and *Save*.
- *Speed* and *Length* are now ‹ and › buttons. The fixed speeds (½× to 2×) are in *Speed options*.

## 0.67.0 — 1 January 2027 (simple first, the rest when you look for it)
- **Loop:** one switch in *Make a move* that turns on everything a clean loop needs: the end blends into the start, the dancer turns back the best way and finishes where they began. It stays so when you slide the clip. *Loop options* has each of them by itself.
- **New moves start with Loop off:** danced once, just as filmed. Moves made before keep what they had.
- **Explanations are behind an “i”**, in a card that looks the same everywhere. They are gone from the pages themselves.
- **More to choose is folded away by name**, and stays open once opened: *Speed*, *Start* and *Path options* for a move; *Path options* for a move in a routine; *Clip* and *Tracking options* in Capture's settings; *Beat options* for a song; *Light* and *Position options* for lights; *Position options* for clothes; *Clip options* for a clip.

## 0.66.0 — 1 January 2027 (moves that go round smoothly)
- **No more flick or snap where a move goes round.** The end used to be mixed with another bit of the clip, and an arm, a leg or the whole dancer could turn over the wrong way. Now the real ending stays and comes round to the start little by little.
- **Feet** that are on the floor stay there through the blend and across the join. Knees never bend backwards.
- **The blend shows on the clip:** the light part at the end, with a line for how far it has got.
- **Turn round to the start:** *Best way*, *Left* or *Right*, when a move ends facing another way than it starts. It says how far the dancer is seen to turn. A move that stops in the middle of a spin finishes it, where it used to whip round.
- **New moves blend over 2 beats** (it was 1).
- **Moves made before** keep their old loop until they are opened with *Edit* and saved again.

## 0.65.0 — 31 December 2026 (undo, and nothing by accident)
- **Undo and Redo** wherever something is changed: routines (moves, lights, cameras, music, their paths and their dancer), *Make a move*, the dancer, saved lights and cameras, and a song's beat. Up to 80 steps, until the app is closed.
- **Nothing slides by accident:** the clip in *Make a move*, and the *Rotation* and *Speed* tracks, are tapped first; only then can they be dragged. Scrolling over them just scrolls. The playhead can always be dragged.
- **Dots on the floor:** tap one, then drag it. Turning the view never moves one.
- **Sliders** move only when a finger goes sideways on them, from where they were. Touching or scrolling past one changes nothing.
- **Leaving *Make a move*** with changes that aren't saved asks first.
- **Fixed:** turning the loop off just after it started could stop the music.

## 0.64.1 — 31 December 2026 (take hold of the playhead)
- **The playhead can be dragged** in *Make a move*: by its white handle, its line or the numbers above the clip. The dancer goes with it. Dragging the clip itself still slides it.
- **It stays where you leave it:** pausing no longer jumps back to the start, and Play goes on from there. Sliding the clip, or the *Start frame* arrows, shows the start.
- The same handle on the *Rotation* and *Speed* tracks, also in a routine.
- **Going round:** *Repeats* now has *Blend the end into the start* under it: from half a beat to 4 beats (it was always one). *Join the end to the start*, under *Path*, brings the dancer back to where the move began.
- **Music in *Make a move*:** if the phone stops the exact loop, the ordinary player carries on instead of going silent. *Dev → Sound log* says what happened.
- **Tap along** only counts a tap, not a finger scrolling past. The same for a song's.
- **Songs in the Library** are for listening: the dancer no longer starts dancing.

## 0.64.0 — 30 December 2026 (turning, and speed along the path)
- ***Rotation* and *Speed* tracks,** in the same place as the clip in *Make a move*: a flat line is as filmed. Tap it for a point, drag it up or down, and pull its handles to ease in and out. *Flat again* undoes it.
- **An arrow on the floor** at the dot you tapped: drag it round to turn the dancer there. It's the same as a point on the Rotation track.
- **Speed is about the travel:** up is faster along the path, down slower. The end is still reached on the last beat, and the dancing stays on the beat. The small dots on the line show it: further apart is faster.
- **The same in a routine,** just for that routine, in a move's page. The small dots are on the line of the move being looked at there too.

## 0.63.0 — 30 December 2026 (send the dancer round the stage)
- **Change where the moves of a routine go, on the dance floor:** while changing a routine and paused, the move at the playhead (or the one you tapped) shows its dots. Drag them.
- **A dot you place stays there,** whatever you do to the moves before it. Everything you haven't placed goes along: move the end of one move and the next ones carry on from there.
- **The start of a move is the end of the one before,** so dragging either moves both. *Put this dot back* lets one go.
- It's only for this routine: the move in the Library stays as it is. In the move's page: *Turn with the path*, *Keep the feet on the floor* and *Back to how the move goes*.
- It works for moves that carry on from each other. Published, copied and backed up with the routine.

## 0.62.0 — 30 December 2026 (change where a move goes)
- **Drag a move's path on the dance floor:** in *Make a move*, the line has big dots. Drag one and the path bends, with the old path faint behind. The dancer stands where that dot is. Dots you haven't moved go along evenly.
- **Handles** on the dot you tapped bend the line through it. Tap the line for another dot; *Remove this dot* takes one away.
- **The feet stay on the floor:** a foot that's down stays where it is and the leg reaches for it. A very big change still slides them. It can be turned off.
- ***Turn with the path*:** the dancer turns to go on facing the way they're going.
- ***Back to as filmed*:** the travel as it was filmed is always kept.

## 0.61.0 — 30 December 2026 (see where a move goes while making it)
- **Make a move shows the move's line on the floor,** with a dot where it starts and one every half beat along it: the further apart, the faster.
- **The dancer goes all the way along it,** then starts again from the beginning. Before, a repeating move slid back to its start in its last beat, which isn't what it does in a routine any more.
- The plan for paths that can be changed (on the floor, with rotation and speed tracks) is in `docs/PLAN.md`.

## 0.60.0 — 30 December 2026 (moves carry on from each other)
- **Moves carry on:** each move starts where the last one ended, and each repeat where the one before ended, so there is no slide back. On in new routines. In a routine you already have, tap its name and turn on *Moves carry on from each other*; until then it plays just as before.
- **For each block, *Where it starts*:** *Carry on*, *Carry on, turned too* (it also faces the way the last one ended) or *Its own place* (as before).
- **Moves know how far they travel.** Ones you made before find it in the clip they came from, if that's still here; the ones that weren't joined to their clip are joined to it as well.
- The travel lines follow, and the dashes now show the pulls that are left: to a block that keeps its own place.

## 0.59.0 — 30 December 2026 (travel lines)
- **While changing a routine, the floor shows where each move goes:** a line in the block's colour with a dot where it starts. The move you're on is bright, the others faint.
- **White dashes** show where the dancer is pulled from the end of one move to the start of the next. **Red** is past the ring.
- The footprints button turns them off and on.
- The plan for travel (carrying on from move to move, marks on the floor, several dancers) is in `docs/PLAN.md`.

## 0.58.0 — 30 December 2026 (a grid on the floor)
- **The floor has a mark in the middle and a faint grid out to the ring**, in the ring's colour, so it's plain where the dancer is and how far a move goes. The same everywhere.

## 0.57.0 — 30 December 2026 (every move can be edited)
- ***Edit* is in view:** in the Library, tap one of your moves and *Edit* is at the top.
- **Older moves too:** a move made before 0.56.0, or whose clip has been deleted, opens in the same view with what's in the move itself. Play it to music, choose where it starts, put it in the middle facing the front, shorten it or change its speed.

## 0.56.0 — 30 December 2026 (moves can be edited)
- **Edit a move:** a move remembers the clip it was made from and how it was set. In the Library, tap the move, then its name, then *Edit*: *Make a move* opens as you left it.
- **Saving asks:** change this move (it changes in every routine that uses it) or save a new one.
- The move is still a thing of its own: changing or deleting the clip doesn't touch it. With the clip gone it can't be edited. Moves made before this version can't be either: they didn't keep where they came from.

## 0.55.0 — 30 December 2026 (choose where a move starts)
- **Make a move has a *Start frame*:** pause, and the dancer holds the frame the move starts on. Drag the clip, or go a frame at a time.
- **Put in the middle, facing front:** one button moves and turns the whole move so it starts in the middle of the stage, facing the audience, however the clip was filmed. From there it moves exactly as it was filmed. The clip isn't changed.
- **Moves travel as they were filmed.** A repeating one that ends somewhere else comes back to its start during its last beat; before, that was spread over all of it, which slid the feet.
- ***Moving around the stage*** (*A little*, *On the spot*) is gone. A clip it was used on has a button to put it back.

## 0.54.0 — 30 December 2026 (mocap at its real speed, and in the middle)
- **Salsa clips at double speed:** the files for subjects 60 and 61 of the CMU library say 120 frames a second, but were captured at 60. They are now imported at their real speed.
- **Any other mocap clip that's too fast:** on its page choose ½ or ¾ speed, then *Always play this clip at ½ speed*. It changes wherever the clip is used, and can be put back.
- **Make a move has a *Speed of the dancer*:** ½× is slower and 2× is faster, with *Slower* and *Faster* for small changes. (Before, ½× halved the clip's tempo, which made the dancer faster.)
- **Moving around the stage:** *A little* or *On the spot* keeps a wandering clip in the middle, with the sway of the dancing left in. In *Make a move* (mocap starts at *A little*) and on every clip's page.

## 0.53.0 — 29 December 2026 (make your own moves)
- **Make a move** from any clip, filmed or mocap: in the clip's page, and on the clip just filmed. The strip shows how much the body moves, under the beats: drag to slide the clip, pinch to stretch it, and
  choose how long it is. The dancer does it round and round to the song while you change it.
- **Its tempo:** known if it was filmed to a song, guessed from the movement if not. Tap along to set it, or change it by hand.
- **It repeats smoothly:** the end leads into the start. Or turn *Repeats* off for an ending. Mocap clips are turned to face the front.
- **Each move is its own copy.** Changing or deleting the clip doesn't touch it.
- **My moves** are in the Library and in *Add move*, first. Hold one to rename or delete it. They are in backups and in *Publish changes*.

## 0.52.0 — 29 December 2026 (clean looping)
- **Looping a part of a routine is exact:** the music goes round with no gap and no stray bit of the next beat. It's played from memory while it loops, instead of asking the player to jump back.
- **Slower too:** at practice speeds the part is prepared so it loops just as cleanly, with the pitch kept. After changing speed the exact loop takes over within a moment.
- **The dancer** moves smoothly from the end of the loop into its start, instead of jumping there.

## 0.51.0 — 29 December 2026 (Capture from the Routines page)
- **Capture** is on the Routines page: *Dancer, Capture, Routine, Library*. Film without opening a routine, with or without a song; it stops when the song ends, or when you do. Then watch the clip, *Make a routine* with it, retake it or keep it.
- **The *Routine* button** (it was *New Routine*) asks: *New*, or *Copy of…* with a list of every routine and its picture.
- **Count in** can be 10 seconds in Capture, to give you time to step back.
- New clips are called *Clip 1*, not *Take 1*.

## 0.50.0 — 29 December 2026 (routines, presets, lights you can edit)
- **DanceBreak** is the name everywhere now. (The saved data and the web address keep their old names, so nothing is lost.)
- **Routine** is the word everywhere: the *Routines* page, *New Routine*, *My routines*, *Edit this routine*, *Copy this routine*. In edit, the screens are *Routine*, *Capture*, *Library* and *Dancer*.
- **Presets** is what used to be *Came with the app*, for routines, lights, cameras and looks.
- **Routine cards** have a thin outline on a darker background.
- **Looks** are one row of pictures that slides sideways, the same on the *Dancer* screen and while watching.
- **Lights have an *Edit* button** in the Library, presets too: change the preset itself, with a way back to the original, or make new lights from it. Inside a routine, changes can be saved into a preset as well.
- ***Shapes*** is gone as a dancer. A phone that had it chosen gets the usual dancer.

## 0.49.0 — 28 December 2026 (press Play, and quicker taps)
- **A dance waits for Play.** Opening one no longer starts it.
- **Countdown button** (while watching): 3, 5 or 10 seconds, or off. It counts before every Play and is remembered.
- **Back to the start:** a double arrow next to Play.
- **Buttons say what they did:** countdown, repeat, speed and mirror show it in words for a moment.
- **Start screen:** the buttons light up as soon as they're tapped and are bigger, and the next page opens from the copy on the phone instead of fetching about 90 files first. *Dev* says *Opening…* while it loads.
- The clock and bar number are now only shown while changing a dance.

## 0.48.0 — 28 December 2026 (publish changes)
- **Publish changes** takes the place of *Publish a dance*: it finds what is new or changed on your phone, you tick what should go, and it all goes in one file and one pull request.
- **What can go:** dances, saved lights, cameras and looks, how the app's clothes fit, and the beat of the app's songs. Published lights, cameras and looks are there for everyone, in the Library and on the *Dancer* screen.
- **You can keep changing yours:** on your phone a published light, camera or look is still yours to change and publish again, or to put back as it is in the app.
- **The dev menu stays on the start screen:** it opens over it, comes back after each tool, and closing it leaves you there.

## 0.47.0 — 28 December 2026 (publishing a dance)
- **Publish a dance:** in the dev menu. Choose a dance and its level, save its file, put the file on GitHub, merge the pull request that comes back, and the dance is in the app for everyone. The same way as SideScroll.
- **Everything goes with it:** moves, clips (only the movement), music, saved lights and cameras, and its dancer. Songs and clothes added on the phone can't go this way.
- A dance of yours that has been published moves to *Came with the app* on your phone, and publishing it again changes the same one.

## 0.46.0 — 28 December 2026 (puppet, and a tidier start screen)
- **Puppet:** the dancer copies you live, like a mirror. Press *Start*, step back until the camera sees all of you, and move. It takes the place of *Catch the stars*, which is gone.
- **Start screen:** *Puppet* and *Dev* under START. *My dancer* has gone (it's *Customise dancer* on *Pick a dance*), and the dev menu has a proper button instead of hiding behind the version number.
- ***Copy the face*** is put away until the dancers have faces that move.

## 0.45.0 — 28 December 2026 (simpler watching, fuller editing)
- **Watching a dance** is simpler: a low panel with the dance's name, the playing controls and the moves, and more room for the dancer. *Who dances* is back: choose a saved look
  without stopping the dance.
- **Editing** has the same name and playing controls in the same places, now with speed and mirror, and more room for the moves, lights and cameras tracks.
- **Edit asks first** for a dance that came with the app: change it, or make a new dance from it.
- **Lights are in the Library,** beside moves, clips, songs and cameras; no button of their own.
- **Pick a dance** has headings again, *Came with the app* and *My dances*, and its own bottom bar: *Customise dancer*, *New dance*, *Library*.

## 0.44.0 — 28 December 2026 (a dancer for each dance)
- **Each dance can have its own dancer.** Change hair, clothes or skin on the *Dancer* screen inside a dance, or choose a saved look there, and only that dance changes. Dances you
  haven't changed have your usual dancer.
- **Follows saved looks:** a dance that wears a saved look changes when you change that look.
- **⋯ on the Dancer screen:** *Make this my usual dancer*, or *Back to my usual dancer*.
- **Pick a dance** shows each dance with its own dancer, and comes up faster when nothing has changed.

## 0.43.0 — 28 December 2026 (one layout)
- **One screen for a dance:** watching and changing it are now the same screen, with the same bar in the same place. The pencil switches between them, without stopping the
  music. The separate player, with its own big buttons, is gone.
- **The buttons stay put:** the same five places along the bottom of every screen, the dance list too.
- **Nothing over the dancer** but the back and full-screen buttons. Camera (tap for Dance cam) and the pencil are in the bar. Tapping a screen's own button again goes back to its usual view.
- **Pick a dance:** every dance is the same card, with level and length and a ⋯. Opening a built-in dance without changing it leaves nothing behind.
- **Dev menu:** tap the version number on the start screen. Backup lives there now, with space used and looking for a new version.
- **One look:** the same dark violet, buttons and lettering everywhere.

## 0.42.0 — 27 December 2026 (saved cameras)
- **Cameras on the timeline:** a third track. *Add camera* has eight ready-made ones (close up, feet, side, from below, from above, slowly in, all round …), or move the
  picture with your fingers and choose *Use the view I see now*. A saved camera can follow the dancer, stay put, move in or circle.
- **Dance cam plays them**, in the studio and on the dance screen, fitted above the controls. Between blocks it looks from the front. Moving the view is still *Free cam*.
- **Library → Cameras:** look through each one, save new ones, rename, change, copy and delete them. They are in the backup too.

## 0.41.0 — 27 December 2026 (lights along the song)
- **Lights on the timeline:** a thin track under the moves. Tap it, then *Add lights* puts saved lights in from the playhead on. Drag, stretch and tap them like moves. Each can
  start with a cut, a quick blend or a slow one; between blocks the dance has its own lights. They play in the studio and on the dance screen.
- A tap on the moves goes back to changing those. Only the track being changed is full height.

## 0.40.0 — 27 December 2026 (backup)
- **Backup**, at the end of the dance list: everything you have made in one file (dances, looks, saved lights, clips, songs, 3D pieces; filmed videos if you like), saved with the
  phone's own *Save to Files*.
- **Put a backup back**, on this phone or another. *Add to what's here* never changes or loses anything: something that is on both but different comes back beside it as
  *(backup)*. *Replace it all* makes the phone the same as the backup.

## 0.39.0 — 27 December 2026 (choose who dances)
- **Dance screen:** a button at the top left names the look that is dancing. Tap it for pictures of your saved looks, and tap one to change dancer, without stopping the
  dance. A look that isn't saved keeps its place in the row. (It shows once you have saved a look in *Customise dancer*.)

## 0.38.0 — 27 December 2026 (saved lights, one card per dance)
- **Saved lights:** the Lights screen shows every light as a picture of the dancer in it. Change the lamps, then *Save as new*. A dance follows the light it uses: change
  that light and every dance using it changes, except dances with changes of their own.
- **Library → Lights:** see, make, change, rename, copy and delete them, and choose what new dances start with. The old single lighting is in the list as *My old lighting*.
- **Customise dancer:** ⋯ → *Lights here* chooses which light the dancer stands in.
- **Floor ring:** its colour is part of the lights.
- **One card per dance:** a built-in dance you have changed takes the original's place in the list (*my version*). ⋯ → *Back to the original* undoes it.

## 0.37.3 — 27 December 2026 (hairline, looks)
- **Hairline:** no more ledge across the top of the forehead with the braided ponytail. Hair is settled onto the head; the face and ears keep their own shape, with every hairstyle.
- **Looks:** what used to be *Outfits*. A saved look now keeps the skin colour as well. One saved before this takes the first skin colour you choose while it's on.
- **Eyes:** no dotted ring round them on darker skin.

## 0.37.2 — 27 December 2026 (thin hair)
- **Braided ponytail:** partings and thin, wispy hair now show the skin colour through, instead of being the brightest part when the hair is coloured.
- **Eyebrows:** no more dotted edge in bright colours.

## 0.37.1 — 27 December 2026 (tidier dressing screen)
- The *All of her* button is gone. *Outfits* shows the whole dancer; a part (Hair, Top …) is close up.
- The dancer always fits: below the clock, with feet in view, whatever the hair and shoes.
- The app no longer calls the dancer she or her, ready for other dancers.

## 0.37.0 — 27 December 2026 (outfits, more colours)
- **Outfits:** a new first tab in *Customise dancer*. Save everything she has on (hair, clothes, shoes, extras and their colours) with a name and a picture, then go
  through outfits with the arrows or tap a picture. Tap the name, or hold a picture, to rename or delete. What she had on before is kept as *Not saved yet*.
- **Colours:** every colour of a piece has its own button (Jacket, Stripes, Sleeves …), always in view. The white parts can be coloured too: sleeves, the flash's edge, soles.

## 0.36.0 — 27 December 2026 (clothes with arrows, softer light)
- **Clothes:** big left and right arrows (or a swipe) go through what she can wear, one after another. The colours of what she has on are right under them. Tap
  its name for size and place.
- **All of her:** a button over the scene shows the whole dancer while you change her, or goes back to close up.
- **Softer light on her:** no more hard line down her face, jaw and arms. Shadows still fall across her, with softer edges.

## 0.35.0 — 27 December 2026 (simpler: names, new dances, words)
- **Rename where the name is:** `⋯` or press and hold a dance on the list (rename, change, copy, delete); tap its name at the top while it's open; hold its name
  in the studio.
- **New dance** asks for its name, and its music if there's a choice, and can start with some moves already in it.
- **Friendly cards** replace the phone's plain pop-ups everywhere.
- **Simpler words:** it's always a *dance* and a *clip* now. The studio's screens are *Dance*, *Film*, *Library*, *Dancer* and *Lights*.
- The studio's list of dances is gone: the dance list does that.

## 0.34.0 — 27 December 2026 (the new dance screen, two cameras)
- **Dance screen:** the song's waveform and the dance's named blocks flow past a playhead in the middle. Drag to move through the song (it plays on when
  you let go), tap a block to go to it, pinch to zoom. Slower, play, repeat and mirror stay.
- **Dance cam and Free cam**, on the dance screen and in the studio. Dance cam faces her and keeps with her. Move the view and it's Free cam; tap the button
  to go back.

## 0.33.2 — 27 December 2026 (the grey strip, properly)
- **The grey strip** along the bottom, which also cut off the dance list's buttons, should be gone on every screen: the page now asks for the whole screen, which
  is what the iPhone needs.
- **No scroll bars** anywhere.

## 0.33.1 — 27 December 2026 (start screen fits, new icon)
- **Start screen:** fills the screen to the bottom, and the artwork goes on above the logo, so it's clear of the clock.
- **New app icon** from the start artwork: the dancer without the name, since the name may change.

## 0.33.0 — 27 December 2026 (a bottom bar, the Library from the list, a camera that looks where you're working)
- **The dance list** has a bar along the bottom that's always there: *Customise dancer*, *New dance* and *Library*. The list keeps its place when you come back.
- **The Library opens from the list** too, with a new *Moves* tab: tap a move and she dances it. A clip there can start a new dance (*Make a dance with it*).
- **Try moves while dressing her:** *Moves* shows every move and your own clips; she keeps dancing while you change her clothes.
- **The camera goes to the part you pick** (hair, skin, top, legs, shoes). Move it from there as you like; picking another part goes to that one.
- **Two fingers slide the view**, everywhere she's shown, as well as pinching to zoom. You can also zoom in much closer.
- The dance list and the player reached down over the empty strip along the bottom of some iPhones (wrong: put right in 0.33.2).

## 0.32.1 — 27 December 2026 (a calmer ponytail)
- **The ponytail is less sensitive:** small bounces no longer build up into flicks, and it settles about twice as fast. Spins and big head turns still flick it.

## 0.32.0 — 27 December 2026 (hands, arms and heads that move properly)
- **She has fingers:** two joints in each finger and thumb. Her hands rest naturally curled, and the built-in moves use them: a pointing finger, fists,
  open star hands. Mocap files with full finger data move her fingers too.
- **Palms turn** in imported mocap files (.bvh). Clips imported before need importing again.
- **Her arms stay out of her body** (chest, waist, hips, thighs and head, with some room for thick clothes), in every dance. Saved dances don't change:
  it's worked out as she's drawn.
- **Camera capture's head:** uses the whole face, takes out a steady lean, never goes further than a neck can, and keeps still when the face
  is lost or out of the picture. Clips filmed before have a *Fix the head* button.

## 0.31.0 — 27 December 2026 (her ponytail swings)
- **The braided ponytail moves:** it trails behind as she turns, swings through and settles, and hangs down when she tips her head. It keeps
  out of her face, shoulders and back. It works in every dance, clip and game; nothing in saved dances changes.
- The owner's notes on lighting, cameras, the player and motion capture are in `docs/PLAN.md` as steps R to V.

## 0.30.0 — 26 December 2026 (four new things to wear)
- **Varsity jacket** and **Flash tee** (*Top*), **Cargo trousers** (*Legs*) and a **Braided ponytail** (*Hair*), all built in and all
  recolourable. The jacket hangs open over her own vest, which keeps its own colour. She wears one top at a time.
- **Tops move properly:** sleeves go with her arms and the body with her ribs, hems and cuffs stay with their own cloth, and trousers
  tuck in under a top.
- The skin showing between braids follows her skin colour.
- Space buns have no more fine cracks along their seams.

## 0.29.0 — 26 December 2026 (a new base, hair to swap, trainers)
- **The dancer is now a hairless base**, made for dressing: a cleaner face and body in the same size and pose, with the same stiff head.
  Dances, clothes and colours already chosen carry over.
- **Hair is something she wears.** *Hair* has *Space buns* (what she wears unless you choose otherwise) and *No hair*. Hair and hair-tie
  colours work as before, and her brows follow. *Hair ties* only shows for hair that has them.
- **High-tops**, built in: *My dancer* → Shoes. The dark parts and the coloured parts can each be recoloured; the soles and laces stay
  white. Trouser cuffs go inside them.
- **Colours are smoother** on strongly coloured trims, and her lips suit every skin colour.
- *Tuck her own hair in* is gone: new hair now sits on a real head.

## 0.28.1 — 26 December 2026
- **Her face no longer warps as she moves.** Her head, with her hair and earrings, now follows the head bone and nothing else; before,
  the chest was pulling on her chin and cheeks. Her neck bends by itself, so her head also turns and nods as far as the dance says.

## 0.28.0 — 26 December 2026 (the first real clothes)
- **Dance trousers**, built in: *My dancer* → Legs. Dark with purple piping; the cloth and the trim each take any colour.
  They sit on her hips, with turned-in edges at the waistband and cuffs.
- **Pieces line themselves up:** a top or trousers cut from a figure standing a little in front or behind is moved onto her.
- **Better hiding of what's underneath:** her body is pulled in just as far as it stood out of the clothes, only where they cover
  her. Under long trousers her leggings take the trousers' colour, so nothing light shows between folds.
- **Any piece with a picture can be recoloured**, dark ones too, and gets a *Trim* colour if it has coloured stripes or piping.
- Built-in pieces keep the player's colours and fit, and can't be renamed or deleted.

## 0.27.0 — 26 December 2026 (Capture and Library)
- **Capture is only for filming:** choose *Live* or *Video*, link a second phone, record. It holds just the clip you've made:
  *Watch*, *Add to routine*, *Retake* or *Keep*. It's saved the moment you stop; *Retake* replaces it once the new one is saved.
- **Library:** every clip, filmed or imported, this dance's first, and all your songs, under *Clips* and *Songs*. One *Import*
  button takes videos and mocap files. Songs no longer has its own button, so there are still five.
- **Add to routine** on any clip: one recorded to the dance's song goes where it was danced (asking first if moves are there),
  others go after the last move.
- **Deleting a clip** says which dances it's in and takes it out of them, instead of leaving an empty block.

## 0.26.0 — 26 December 2026 (plan steps L and M, first part: dressing the dancer)
- **Her own place:** *My dancer* on the start screen, and *Dancer* on the dance list, go straight to dressing her, without opening
  a dance. The studio's Avatar tab is the same screen.
- **Colours** for her hair (and eyebrows), hair ties, skin, top and leggings: ready-made ones or any colour. The first circle puts
  back how she came. Her strands, folds and freckles stay.
- **Try 3D pieces:** *Add a 3D piece* under Hair, Top, Legs, Shoes or Extras opens a `.glb` from the phone and puts it on her. It
  needs no rigging: it bends with her body. Colour it, move it, size it, loosen it, take it off or delete it.
- A piece made over her model lands where it was made; one in another place or size is brought to her as a guess.
- New hair tucks her own hair in under it (this can be turned off). Thick soles lift her off the floor.
- **She looks the same everywhere:** every dance, the studio, the games with her in, and the pictures on the dance cards.
- Who dances (*Dancer* or *Shapes*) moved under the … button.

## 0.25.0 — 26 December 2026
- **The studio shows the same stage as the player:** the dance's own lighting, floor ring and camera angle, so you edit what
  you'll see. It fills the space above the timeline a little better too.
- **Lighting belongs to each dance.** Changes made in Lighting show when that dance is played, on its card and in the studio, and
  leave your other dances alone. An edited copy keeps the look of the dance it came from.
- **Lighting → Look:** Neon, Sunset, Ocean or Violet in one tap. Lighting you'd saved before is there as *My old lighting*.
- Dances of your own without a look now start in neon, not the old shared lighting.
- The Avatar screen keeps the dance's stage too, except with *Shapes*, where white light helps with choosing colours.

## 0.24.0 — 26 December 2026 (plan steps J and K, first part: the native dancer)
- **A real dancer:** a modelled girl with space buns takes the place of the block figure everywhere: the song list, the
  player, the studio, recording and Catch the stars. She bends smoothly, with twists shared along her arms.
- **Every dance works on her**, old and new. She's longer in the leg than the block figure, so her height and steps are
  suited to her as she's drawn; saved dances aren't changed.
- **Shadows on herself:** an arm now shades the body behind it, the chin the neck, a lifted knee the hip. Shadows are about
  twice as fine, aimed at the dancer, with smoother edges. The block figure gets them too.
- **Avatar → who dances:** *Dancer* or *Shapes* (your own block avatar, exactly as you left it).
- *Copy the face* still uses the block figure, because the new dancer's face is painted on and can't move yet.
- The neon look is a little bluer, and the dancer keeps some of her own colour in strong light, so skin doesn't turn green.

## 0.23.0 — 25 December 2026 (plan step I: the Dance layer)
- **START opens a song list:** a big card for each built-in dance (song, artist, difficulty, length and a picture of your
  dancer), then *My dances*, then *Make a new dance*.
- **A simple player:** the dancer fills the screen after a count of four. The name of the move she's doing shows large, with
  the next one beside it, and every move of the dance is a **named block**: tap one to go to it. Slower (three speeds),
  play / pause, **Repeat** (keeps to one move until you turn it off) and Mirror. The phone stays awake while it plays.
- **Edit** opens the dance in the studio. A built-in dance becomes your own copy (one per dance, *… (mine)* in *My dances*);
  the original never changes.
- **Two built-in dances** to *Seize The Day*, easy and medium, made from the test moves until real ones are recorded.
- **The studio, tidied:** five buttons that all fit (Routine, Avatar, Capture, Songs, Lighting) in place of the sliding row and
  long button. The *Soon* screens are gone until they work. The button at the top left goes back to the dances.
- **Neon lighting:** the stage starts in magenta and cyan, like the start screen. Lighting you've already saved is kept;
  *Reset all lighting* brings in the neon. Built-in dances have their own look. The Avatar screen uses plain white light so
  colours are seen as they are.
- **Plan:** steps I–Q added to `docs/PLAN.md`: the Dance, Remix, Create and Share layers, importing characters (including
  SideScroll's), smooth bending, the wardrobe and dressing screen, backup, real content, looks and sharing. Characters may
  now be made outside the app and imported. No change to the app itself.

## 0.22.0 — 14 December 2026 (plan step H: better retargeting)
- **Twist:** upper arms and thighs now turn about their own length to match the way the elbow and knee bend (an arm
  bent up in front, a knee turned out), and hands turn to match the knuckles. Before, limbs only pointed the right
  way and could look wrung. Used live too.
- **Lost limbs hold:** when the tracker loses an arm or leg for a moment, it keeps its last pose for about two thirds
  of a second and then eases back to standing, instead of snapping straight down. Used live too.
- **Feet stay put:** in takes made after filming (one video or two), a foot that's planted no longer shuffles about
  with the tracker's jitter; slides, steps and travel are kept.

## 0.21.0 — 14 December 2026 (plan step G: both views into one dance)
- **The whole two-phone workflow is automatic now:** record on the director; the camera phone records too and sends
  its video; the two are lined up by sound; then both videos are tracked and **put together into one dance**, with no
  taps in between. (If the second video hasn't come after 3 minutes, the director's video is processed on its own.)
- **What putting them together does:** every body point is placed in 3D from where both cameras see it, so depth,
  turns and side-on moves are much truer than from one camera; the dancer's **real travel and jumps** come from the 3D
  hips and feet (no more guessing distance from body size). Where the second phone's tracker mixed up left and right,
  the labelling that agrees with the first phone is used. A hand or foot only one phone can see is still placed, from
  that phone.
- The cameras come from the calibration sheet if you found it (step F), otherwise from the dancer's own body.
- A second-camera video in the list offers *Put both views together* (or *Process this view only*). Takes made this
  way are marked *2 cameras*.

## 0.20.0 — 14 December 2026 (plan step F: where the cameras are)
- **A calibration sheet to print** (*Two phones* → *Print the sheet*, an A4 page): a QR code in a thick black frame,
  with a 10 cm line to check it printed at actual size.
- **Find the sheet:** hold it up at chest height where the dancer will be, facing between the two phones, and tap
  *Find the sheet* on the director. Both phones look for it (a few seconds) and work out exactly where they are
  (to a few centimetres and about a degree) and, when they see it at a slant, their lens's zoom. The director says
  how far apart the phones are and at what angle. Every two-phone recording after that keeps this, for putting the two
  views together (step G).
- **Without the sheet,** the dancer's own body seen by both phones will be used to work out where they are (less
  exact; tested on made-up bodies, to under a degree and a few centimetres).
- Our QR reader now also says exactly where the code is in the picture.

## 0.19.0 — 14 December 2026 (plan step E: lining the videos up by sound)
- **The two phones' videos are lined up by their sound**, automatically, once both are on the director: both
  microphones hear the music, so the moment they match is found to about 5 ms (the clocks alone are only right to a
  tenth of a second or so, because each phone's recorder starts a little late). The director says *Both videos are
  lined up by their sound*; the second camera's row says *lined up by sound*.
- If the sound doesn't match clearly (no music, very noisy), the clocks' line-up is kept, and it says so.

## 0.18.0 — 14 December 2026 (plan step D: recording on both phones)
- **Both phones record together.** Once linked, the camera phone shows its back camera (with sound) and waits; the
  screen stays on. When the director records (with two phones linked, recording is always video, with sound), the
  camera phone starts too, and stops when the director stops.
- **The camera phone's video comes over by itself**, with progress on both phones (*Getting the second camera's
  video… 40%*). Lost pieces are asked for again; if the link drops and the phones link again, it carries on where
  it stopped. The camera phone keeps its own copy too.
- The second camera's video is saved on the director next to the first, marked *Second camera*; the director's own
  take says *filmed by 2 phones*. Both carry the same pair id and their start times on the director's clock (the
  phones' clocks are compared when they link: a rough line-up; the sound does the exact one next, step E).
- Putting the two views together into one dance is step G; until then each video processes on its own as before.

## 0.17.0 — 14 December 2026 (plan step C: pairing two phones)
- **Two phones.** Capture → settings → *Two phones* links a second phone as a camera, directly over Wi-Fi (no server,
  no account):
  - the **director** phone shows a QR code; the **camera** phone scans it (in the app, or with the iPhone Camera app,
    which opens the app's link) and shows its own code; the director scans that, and they're linked.
  - The sheet then says *Linked* with how long messages take there and back; *Unlink* ends it. Codes can also be
    copied and pasted (Messages, AirDrop) if scanning won't work.
  - This step only links the phones; recording on both comes next (step D).
- **Our own QR maker and reader** (`engine/qr.js`, `engine/qr-read.js`), written for the app (no outside files):
  any size of code, error correction, reads codes that are turned, tilted, small, blurred or unevenly lit.
- The pairing codes are short: only what a direct link needs is sent, and rebuilt on the other phone.

## 0.16.0 — 14 December 2026 (plan step B: recording to the song)
- **Free and Clip recording.** With the camera on, Capture's bar has *Free* / *Clip*, and a line under it says where
  you'll record (‹ › move it).
  - *Free* starts the project's song a bar before the Routine's playhead bar, counts that bar in on the music
    (4, 3, 2, 1) and records until you stop.
  - *Clip* records just a range of bars: the Routine's loop if it's on, or 2 / 4 / 8 / 16 bars from the playhead
    (Capture settings → *Clip length*). It counts in a bar on the music, records exactly that range and stops by
    itself.
- **Clips go into the routine** (settings → *Put clips in the routine*, on by default): the take becomes a blue block
  over those bars, cutting back any moves there. Record the same bars again and the newest take is used; the earlier
  ones are kept in the block's sheet (*Its takes*) to swap back. *Watch it* opens the Routine looping that part.
- Routines can hold **take blocks** (`moveId: 'take:<id>'`, `takeFrom`, `bpm`, `alts`), which blend in and out of the
  moves around them like any other block. Video clips are put in once they're processed.
- Without a song (or *Music while recording: none*), recording works as before with the seconds count-in.

## 0.15.0 — 14 December 2026 (plan step A: projects)
- **Projects.** A project is a routine and its song (and the takes recorded for it). One project is *active* and every
  screen follows it. The routine's name (under the timeline) opens the project sheet: its song, practice speed and
  mirror, rename, **duplicate**, delete, and **your projects** (new, new demo, open).
- **Capture records to the project's song** (*Music while recording*: the project's song or none), so the music plays
  when you record. New takes, imported videos and mocap are tagged with the project; the takes list shows this
  project's takes first, then the others.
- **Songs** shows the project's song at the top; the others have **Use** to make them the project's song.
- The takes list and take sheets moved to `editors/capture-takes.js` (Capture's file was getting long).

## 0.14.1 — 14 December 2026
- **Fixed: the second video always failed** ("nobody could be seen"). The tracker is kept between videos, and it
  refuses any frame whose time isn't later than the last one it saw; each video started again at 0. Times now keep
  rising across videos (`DM.Tracker.nextStamp`). If the tracker does refuse most frames, the message now says so.
- **Fixed: the body drawn over the camera view was out of line** in landscape (worse towards the sides). The picture is
  letterboxed inside its box; the points are now placed on the picture, not the box.

## 0.14.0 — 13 December 2026
- **New start screen** from the owner's *Dance Break* artwork (`art/start-dance-break.jpg`, cropped above its painted
  button): the artwork fills the screen, with a glowing neon **START** button (cyan to magenta, gently pulsing) that
  opens the studio on the Routine, and a small **Games** button under it. In landscape the artwork sits on the left
  and the buttons on the right.

## 0.13.0 — 12 December 2026
- **The middle view keeps the timeline:** the Routine's bar and timeline (with the move blocks) in a low strip along
  the bottom, without the tabs, so you can see which move is playing. It replaces the bar with just a scrubber.
- **Shorter blocks and a lower deck** everywhere, so the dancer gets more room.
- **The Routine's bar:** ▶ / ❚❚, **previous move** and **next move** (jump to the start of the move playing, the one
  before, or the next), the time and bar, **loop** and snapping. The zoom buttons are gone (pinch to zoom).
- **Loop a part:** the loop button starts with the move under the playhead (or two bars from there). Its range shows
  over the bar numbers and waveform. Drag its ends, or its middle, along the bar numbers. They snap to whole bars, or to
  beats with *Beats* snapping. Playback goes round the range until the loop is turned off.

## 0.12.0 — 12 December 2026
- **Three views**, cycled by the button at the top right of the scene: the deck (normal) → the **mini player**
  (just play / pause, a scrubber and the time along the bottom, so the dancer gets nearly the whole screen) →
  **full screen** (just the dancer) → back to the deck. The mini player plays the Routine (it opens it if another
  screen was showing). Replaces the full-screen on / off button.

## 0.11.0 — 12 December 2026
More dancer, clearer navigation, one studio.
- **One studio, no Play / Make split.** Home has *Dance studio* and *Games*. The studio opens on the **Routine**, the
  show, as a long button along the bottom. Above it is a sideways-scrolling **carousel of every screen**: Avatar,
  Capture, Moves, Songs, Lighting, Staging, Scenery, Dancers. Screens not built yet are there too, marked *Soon*, with
  a card saying what they'll do. Each tab has its own colour.
- **More room for the dancer:** a smaller deck, and a **full-screen** button over the scene (top right) that hides
  everything but the dancer; the same button brings the controls back.
- **Details slide in from the right** over the deck, and the screen they came from slides left, leaving a strip to tap
  to go back. ✕ or a swipe to the right also goes back. The dancer is never covered.
- **Timeline:**
  - Dragging anywhere on the track, over blocks too, slides along the routine; pinch still zooms. Dragging the bar
    numbers or waveform moves the playhead.
  - A first tap **chooses** a block (outline, a ⋯ button and a length handle) without opening anything. Then drag it to
    move it, drag the handle to make it longer, or tap it again (or *Edit* under the timeline) to open its details.
    *Done* lets go.
  - Practice speed and Mirror are in the routine's options.
- **Takes play where they are:** ▶ on a take (or tapping it) opens its details with play / pause, a scrubber, speed and
  mirror, with its music if it was recorded to some. You stay in Capture.
- **Lighter, clearer colours:** lighter greys, stronger borders between things, brighter secondary text, a darker band
  for the navigation.

## 0.10.0 — 12 December 2026
A new look for the whole app: dark, simpler and the same on every screen.
- **One layout everywhere.** The dancer always has the same space (the top in portrait, the left in landscape). The
  **deck** has the same size on every screen (along the bottom in portrait, down the right in landscape): a bar of
  the screen's main controls, its content, and tabs along the bottom. Play, Make and Games all work this way.
- **Sheets instead of long panels.** Details open in a sheet that slides over the deck (never over the dancer), always
  the same size, closed with ✕: a body part, a lamp, a song's beat, a take, a timeline block, camera settings, the
  moves to add, the routine's options.
- **Dark theme**, the phone's own fonts (SF Pro and SF Pro Rounded on iPhone), and **line icons** from Lucide
  (`editors/icons.js`, offline; ISC licence in `docs/LICENCES.md`). Shared pieces in `editors/ui-kit.js`: buttons, list
  rows, segmented controls, switches, sliders that fill with colour, chips, tiles.
- **One accent colour per screen**: the tab, the line at the top of the deck, the sliders and switches, and a thin
  glowing **ring on the stage floor** take that screen's colour (Dance pink, Music orange, Avatar violet, Capture
  coral, Songs mint, Routines blue, Lighting amber, the games yellow and cyan).
- **Home** has three cards with icons. Home and a *Play / Make* switch float over the scene.
- **Play:** Dance (▶ / ❚❚, the bar or time, speed, mirror, and a list of routines, takes and the test dance) and Music
  (a list of songs). Replaces the drop-down pickers.
- **Make:** tabs Avatar, Capture, Songs, Routines, Lighting (the *Moves* and *Stage* "coming soon" tabs are gone; they
  stay in the plan). Avatar parts are a grid of chips. Capture shows the camera view in the deck while it runs
  (no more full-screen capture layout). Routines: the timeline fills the deck, with *Add move* (tap moves to see them
  danced, then add at the playhead) and the routine's name under it; blocks open their own sheet.
- **Games:** start and end cards in the deck, score and time over the scene, the camera view in the deck.
- New default stage for fresh installs or *Reset all lighting*: a dark grey backdrop (your saved lighting is untouched).

## 0.9.0 — 11 December 2026
The Routines tab: a timeline for laying moves along a song, and 14 test moves to try it with.
- **Make → Routines:** a timeline strip opens under the scene with ▶ / ❚❚, back to the start, the time and the bar,
  zoom, and *Bars / Beats* snapping. It shows bar numbers, the song's **waveform**, a **track of move blocks** and a
  pink playhead that follows the music.
  - Drag the bar numbers or waveform to **scrub** (the avatar and the music follow). Drag the empty track to scroll,
    pinch to zoom.
  - Tap a move in the tray (the avatar shows it), then tap the track to **put it there**. Blocks snap to bars (or
    beats). Later blocks are pushed along to make room.
  - Tap a block to choose it, then drag it to move it, or drag its dark handle to change its length. Its page has
    length (½, 1, 2 or 4 bars), *Mirror*, nudges, *Duplicate*, *Delete*, and tapping another move swaps it in.
  - A block longer than its move repeats it (dashed lines). Changes between blocks blend over half a beat, and the
    dancer bounces on the spot in gaps.
  - Routines: choose, *New*, *New demo* (a random mix that fills the song), *Rename*, *Delete*, and the music it goes with.
- **14 test moves** (until real moves are cut from takes): Bounce and wave, Gentle sway, Step touch and clap, Disco
  point, Arm rolls, Star jumps, The twist, Robot, Spin, Clap up high, Knee lifts, March, Arm wave and Star pose.
- A **Demo routine** for *Seize The Day* is made the first time, so there's something to play with.
- **Play** lists routines (▦) in the dance picker and dances them to their song.
- Tests: `node tools/test_moves.js` (poses valid, feet on the floor, every move loops cleanly, nothing jumps, smooth
  joins in a routine, editing rules); the smoke test opens the Routines tab, scrubs, plays, places, edits, drags and
  saves a block, and dances a routine in Play.

## 0.8.0 — 11 December 2026
Music: songs in Play and while recording, importing songs, and finding the beat.
- **Play has music.** A song picker in the play bar (*No music* or a song); the chosen song plays with the dance and
  is remembered. The test dance follows the song's beat; a take recorded to a song stays in step with it. ½× and ¾×
  slow the music down without changing its pitch. If the phone wants a tap first, *Tap ▶ to start the music* shows.
- **Built-in song:** *Seize The Day* by Andrey Rossi (Pixabay licence: free to use, including commercially, no credit
  needed; credited anyway in the Songs tab).
- **Make → Songs tab:** every song with its BPM and length, a ▶ preview, and **Add a song from Files…** (the beat is
  found when it's added). A song's page plays it with the test dance and four beat dots, a *Click on every beat*
  check, tempo nudges (±1, ±0.1, ½×, 2×), *Tap along* to set the tempo by tapping, first-beat nudges and *Tap here on
  a '1'*, *Find the beat again*, and rename / delete (imported songs) or reset (built-in).
- **Beat finding** (`game/beat.js`): bass-weighted onset strength, tempo from autocorrelation (60–200 BPM, preferring
  around 120), refined over the whole song, then the first beat. Finds 120 BPM for the built-in song.
- **Capture:** *Music while recording* (None or a song) plays the song from the start when recording starts, for
  live and video takes; the take remembers the song and where in it the take began, and is marked ♪ in the list.
- Takes, videos and songs now share one database file (`game/db.js`, version 3, adds a `songs` store; nothing
  existing changes).
- The service worker answers range requests from its cache, which iPhone needs to play and seek music offline.
- Tests: `node tools/test_beat.js`; the smoke test plays music in Play, seeks it and checks the dance follows, keeps a
  take in step with its song, edits and resets a tempo, and imports a 100 BPM test file.

## 0.7.0 — 11 December 2026
Record a video and process it afterwards, for more accurate takes; import videos.
- **Capture → Record as → Video, then process:** records the camera as a video while the avatar still copies you
  live. When you stop, the camera turns off and every frame is tracked with the most accurate (Heavy) model, short
  losses (an arm out of view for a moment) are filled in, and smoothing runs both forwards and backwards so it
  doesn't lag. A progress bar shows how far it's got; it can be stopped.
- **Import a video (Photos or Files)…** processes any video the same way — for example a dance a teacher filmed.
- The video is **saved before processing**, so nothing filmed is lost: if processing is stopped or can't run (no
  internet the first time), the video is listed as *not processed* with *Process* and *Delete*. Takes made from a
  video can be processed again (with the current smoothing and moving-around settings), or their video deleted to
  free space while keeping the dance.
- In a test with made-up jittery tracker readings, processing afterwards came out about twice as close to the real
  dance as live (3.5° average limb error against 7.7°).
- Takes database is now version 2 (adds a `videos` store; existing takes untouched).
- Tests: `node tools/test_video_process.js`; the smoke test walks a real video frame by frame and checks the
  import, keep-the-video and delete-the-video paths.

## 0.6.0 — 9 December 2026
Face tracking and the Copy the face game.
- **Games now has tabs:** ⭐ Catch the stars and 😜 **Copy the face**. The tabs hide during a round.
- **Copy the face:** the avatar faces you like a mirror and copies your face — blinks and winks, mouth open,
  smile, kiss, eyebrows up and down, and head turns. A face to pull is shown (Big smile, Surprised, Wink, Kiss,
  Cross face, Eyes shut, Roar like a lion, Eyebrows up, Turn your head, Look up); hold it until the bar fills.
  Bars show how close each part of your face is, with a mark where it counts. 10 points a face (+5 if quick),
  60-second rounds, Skip, a face is skipped after 10 seconds, best score kept, *Easier* / *Normal*.
- **Face tracking** with Google's MediaPipe Face Landmarker (free, on the device, from the same download as the
  body tracker): 52 expression readings and the head's turn.
- **The avatar has a mouth and eyebrows** now (added to saved avatars too), and face parts can move: eyes blink
  and narrow in a smile, the mouth opens, widens and puckers, eyebrows lift, drop and tilt.
- Tests: `node tools/test_face.js` (head turns, expressions, mirroring, matching every target); the smoke test
  switches tabs and plays a face round with made-up readings.

## 0.5.0 — 8 December 2026
Move around the stage, jump, and the first game.
- **Moving around:** with the camera on, step sideways and the avatar steps sideways; walk towards or away
  and it does too; **jump** and it leaves the floor. (Before, the feet were always kept on the floor, so a jump
  looked like a crouch.) Works it out from where you are in the camera picture, scaled by your own body size.
  Capture → *Moving around*: stay on the spot, real size, 2× or 3× (to roam more of the stage than the room
  allows), and *Centre me here*. Recorded takes keep the movement.
- **The camera follows the dancer** as they move about, for live tracking and for takes that travel.
- **Games → Catch the stars** (new button on the start page): the camera sits behind the avatar so it moves
  exactly as you do (no mirror). Stars fly in; touch them with either hand. Combos, 60-second rounds,
  best score kept, little sounds made on the fly. Spotlights move behind the dancer during the game.
- New neutral app icon (re-add to the Home Screen to see it).
- Tests: `node tools/test_travel.js` (a pretend camera films someone stepping, walking and jumping, at three
  camera heights); the smoke test plays a round without the camera.

## 0.4.0 — 8 December 2026
Import professional mocap.
- **Import a mocap file (BVH)** at the bottom of Capture → Takes: pick a .bvh from Files and it becomes a take,
  marked *mocap* in the list, that dances in Play with speed and Mirror like any other.
- Imported motion goes through the same retargeting as camera takes (joint positions → body points → our rig),
  so studio mocap and the player's own recordings are made, stored and played the same way. Limb directions
  match the mocap exactly; feet stay on the floor; the dancer travels across the stage as recorded (centred).
- Works with CMU's BVH files (tested on the salsa clips) and most other naming styles (Mixamo and similar).
- Test: `node tools/test_bvh.js [file.bvh]`, with a 4-second CMU salsa sample in `tools/fixtures/`.

## 0.3.0 — 8 December 2026
A proper stage, lighting with shadows, and a new look for the avatar.
- **New avatar:** slimmer, gender-neutral and simple — short hair, eyes, a plain top with short sleeves,
  trousers and trainers. Narrower shoulders and hips on the rig. An avatar edited before this change is kept
  safely, and *Swap with the previous avatar* (bottom of the Avatar list) brings it back (and swaps again).
- **Cyclorama:** the floor curves smoothly up into a round wall all the way round, so there's never a corner
  or edge behind the dancer, from any angle.
- **Two spotlights** in front and above, one left and one right, aimed at the dancer, with **real shadows**
  (one from each light). Lamps hang on poles. A soft fill light keeps the shadows from going black.
- **Lighting tab** in Make: tap a lamp (the camera pulls back so both are in view) or pick it from the list.
  On / off, shadows on / off, colour, brightness, beam width, soft edge, where it hangs and where it points.
  Left and right change together, mirrored, unless *Both sides* is off. Fill light brightness and colour,
  backdrop colour, and Reset. Saved on the device.
- **Capture:** while the camera runs the scene goes full screen; the camera view floats in the top corner
  with its status, the panel tucks away, and a bar holds *Camera off*, *Record* and *Settings* (brings the panel back).
- Fixed: Make mode now reopens the tab you were last on.

## 0.2.0 — 8 December 2026
Camera tracking: the avatar copies a dancer, and dances can be recorded.
- **Capture** tab in Make: start the front or back camera and the avatar copies whoever is in view, live,
  with the tracked skeleton drawn over a small preview. Uses Google's MediaPipe Pose Landmarker on the
  device (no video leaves the phone); its files download the first time and are then kept for offline use.
- Body points become bone rotations on our rig (hips, spine, chest, neck, head, arms, hands, legs, feet),
  keeping the avatar's own proportions. Limbs out of view rest; feet stay on the floor.
- Settings: Front / Back camera, Fast / Accurate tracker, Low / Medium / High smoothing, Copy like a mirror.
- **Record** with a 0 / 3 / 5 second count-in; takes are saved on the device with the raw tracking data,
  so they can be re-worked with better clean-up later. Rename, delete, or ▶ to dance a take.
- **Play:** a picker chooses the Test dance or any take; speed and mirror work on takes too.
- Tests: `node tools/test_retarget.js` (poses the rig, fakes the landmarks, checks they come back the same)
  and the smoke test now covers the Capture tab and playing a take.

## 0.1.0 — 8 December 2026
First version: the app shell, the start of the 3D engine and the Avatar editor.
- Start page with **Play** and **Make**; installs to the Home Screen and works offline.
- Own WebGL engine: soft toon shading, shape generators (capsule with two radii, ellipsoid, rounded box,
  open cone, lathe), a 3D biped skeleton with standard bone names, and an orbit camera (drag, pinch, tap).
- A geometric avatar of 31 parts (body, face, hair, clothes), each fixed to a bone.
- **Play:** a test dance on the beat with pause, ½× / ¾× / 1× speed and Mirror.
- **Make:** an editor dock (left in landscape, bottom in portrait) with tabs. **Avatar** editor: tap a part on
  the avatar or pick it from the list, then change colour, size and position, show or hide it; left and right
  change together unless *Both sides* is off; reset a part or the whole avatar. Saved on the device
  (`dancemonkey.avatar.v1`). Moves, Songs, Routines and Stage tabs say what they will do.
- Storage catalogue, saved-data migrations and a headless smoke test (`tools/smoke_test.py`).
