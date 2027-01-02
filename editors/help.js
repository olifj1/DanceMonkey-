// Every explanation in the app, in one place and one shape. They are never on a page: an “i” button shows them, in a card.
//   DM.UI.about(node, 'loop')       gives a switch, a choice, a heading … its “i”
//   DM.Help.loop = { title, text, list: [[what, what it does], …], tip }     text: one or two short sentences; the rest is optional
// What belongs on the page itself: what is so just now (“Used in 2 routines”), a warning, and what to do when a list is empty.
(function () {
  const DM = (window.DM = window.DM || {});
  DM.Help = {
    // ---- Make a move
    'make-move': { title: 'Make a move', text: 'Choose a part of the clip and keep it as a move. The dancer does it over and over while you change it.', list: [['Clip', 'Tap it, then drag to slide it under the beats. Pinch to stretch it.'], ['White handle', 'Drag it to move through the move.'], ['Small strip', 'The whole clip. Tap it to go somewhere else in it.'], ['Line on the floor', 'Where the move goes. There is a dot every half beat: the further apart, the faster.']] },
    'make-move-alone': { title: 'Edit the move', text: 'The clip this move came from isn’t here, so you have just what’s in the move.', list: [['Move', 'Tap it, then drag to choose where it starts.'], ['White handle', 'Drag it to move through the move.'], ['Line on the floor', 'Where the move goes. There is a dot every half beat: the further apart, the faster.']] },
    hands: { title: 'Hands', text: 'Works the hands out from the arms. For clips where a hand is stuck up or down.', list: [['On', 'The palm carries on the way the forearm goes, and the fingers curl, pointing more as the arm stretches.'], ['Off', 'Just as they were filmed.']], tip: 'Nothing is lost: switch it off to have the filmed hands back.' },
    'hands-wrist': { title: 'Wrists', text: 'How much of the filmed bend at the wrist is taken out. The turn of the palm stays as it was.' },
    'hands-curl': { title: 'Fingers', text: 'How curled the fingers are when the arm is bent.' },
    'hands-point': { title: 'Point when the arm stretches', text: 'The fingers straighten as the elbow does, so a stretched arm ends in a long line.' },
    feet: { title: 'Feet', text: 'Stops the feet swimming about. Finds where a foot is standing and keeps it on that spot.', list: [['On', 'A foot that’s down stays put and flat, and the leg bends to reach it. It can still turn there, as in a spin.'], ['Off', 'Just as they were filmed.']], tip: 'Nothing is lost: switch it off to have the filmed feet back.' },
    'feet-still': { title: 'What’s held', text: 'How slow a foot must be to count as standing.', list: [['Left', 'Only feet that are clearly still.'], ['Right', 'Slow slides are held too. Too far, and slides that belong in the dance stop.']] },
    'feet-hold': { title: 'How firmly', text: 'Quite still keeps the foot on its spot. Halfway leaves half of the filmed movement in.' },
    'feet-flat': { title: 'Flat on the floor', text: 'Lays a standing foot flat. Up on the toes it stays up.' },
    loop: { title: 'Loop', text: 'The dancer can do the move again and again with no jump.', list: [['On', 'The end comes round smoothly to the start: how the dancer stands, which way they face and where they are.'], ['Off', 'Danced once, just as it was filmed. In a longer block the last pose is held.']], tip: 'Turning it on sets everything for you. The arrow has the details.' },
    blend: { title: 'Blend', text: 'How long the end takes to come round to the start. It’s the light part at the end of the clip.', list: [['Shorter', 'More of the move is as it was filmed.'], ['Longer', 'Gentler.']] },
    way: { title: 'Turn back', text: 'The move ends facing another way than it starts, so the dancer turns as it blends.', list: [['Best way', 'Changes the dancing least.'], ['Left / Right', 'The way you see the dancer turn.']] },
    join: { title: 'Finish where it starts', text: 'Bends the path so the dancer ends on the spot where they began.', list: [['On', 'The dancer stays in one place, however often it’s done.'], ['Off', 'The dancer travels on each time round.']] },
    centre: { title: 'Centre', text: 'Moves and turns the whole move so it starts in the middle of the stage, facing the front. The dancing stays the same.' },
    frame: { title: 'Start frame', text: 'Where in the clip the move begins. The arrows move it one frame at a time.' },
    settings: { title: 'Settings', text: 'How long the move is, how fast, where in the clip it starts, and how it sits on the beat.' },
    length: { title: 'Length', text: 'How much of the clip is in the move. A bar is four beats.' },
    speed: { title: 'Speed', text: 'How fast the dancer does the move. 1× is the speed of the clip.', tip: 'If the steps miss the beat, try Match the beat below.' },
    'speed-alone': { title: 'Speed', text: 'How fast the dancer does the move. 1× is as fast as it is now.' },
    beat: { title: 'Match the beat', text: 'Tap along with the steps in the clip, and the move is set to the beat of the song.' },
    lock: { title: 'Slide by whole beats', text: 'The clip moves a beat at a time when you drag it, so the steps stay on the beat.' },
    path: { title: 'Path', text: 'Where the move goes across the floor.', list: [['Change it', 'Tap a big dot on the floor, then drag it.'], ['Another dot', 'With a dot chosen, tap the line.'], ['Turn the dancer', 'Drag the arrow beside the chosen dot.']] },
    along: { title: 'Turn with the path', text: 'The dancer turns to follow the path where you have bent it.' },
    feet: { title: 'Keep the feet on the floor', text: 'A foot that is down stays where it is when the path is changed, so it doesn’t slide.' },
    turns: { title: 'Rotation', text: 'Turns the dancer more or less as they go. A flat line is as it was filmed.', list: [['Add a point', 'Tap the track, then tap the line.'], ['Up', 'Turns to the left.'], ['Down', 'Turns to the right.']], tip: 'The arrow on the floor does the same.' },
    speeds: { title: 'Speed along the path', text: 'Where the dancer covers ground faster or slower. The dancing stays on the beat, and it still ends on the last one.', list: [['Add a point', 'Tap the track, then tap the line.'], ['Up', 'Faster.'], ['Down', 'Slower.']] },

    // ---- A routine
    block: { title: 'A move in your routine', text: 'Close this page to change it on the timeline.', list: [['Move it', 'Drag the block.'], ['Make it longer', 'Drag its white handle.']] },
    flip: { title: 'Mirror', text: 'Swaps left and right, as if you saw the dancing in a mirror.' },
    position: { title: 'Position', text: 'Where the dancer is when this move begins.', list: [['Carry on', 'Where the last move ended.'], ['Carry on, turned too', 'The same, and facing the way it ended.'], ['Its own place', 'Where the move was made.']] },
    'block-path': { title: 'Path', text: 'Where this move goes, just in this routine.', list: [['Change it', 'Tap a big dot on the floor, then drag it. It stays there, and the rest goes along.'], ['Turn the dancer', 'Drag the arrow beside the chosen dot.']] },
    'usual-lights': { title: 'Usual lights', text: 'The lights this routine has wherever there are none along the song.', tip: 'To change them for a part of the song, add lights on the timeline.' },
    'usual-cams': { title: 'Usual camera', text: 'How this routine is seen wherever there is no camera along the song.', tip: 'To change it for a part of the song, add a camera on the timeline.' },
    join: { title: 'Join', text: 'How this move comes out of the one before, which is on top. The white curve is where one turns into the other.', list: [['L and R', 'When each foot stands still: the move before, and under it this one.'], ['Slides', 'How far the standing foot slides here.'], ['The lower move', 'Tap the picture, then drag it along to start on another beat, or use the arrows.'], ['The marker', 'Drag it to see any moment.']], tip: 'Work from the start of the routine: a change only reaches this join and the next.' },
    'join-blend': { title: 'Transition', text: 'How long one move takes to turn into the other. Tap the picture, then drag either end of the white curve.', list: [['Before', 'The new move is already there on its first beat.'], ['After', 'The old move is finished first.'], ['Longer', 'Softer, but both moves lose some of their shape.']], tip: 'Usual is half a beat after.' },
    'join-begin': { title: 'Starts on beat', text: 'A looped move can start on any of its beats. Under each is how far the feet would slide.', tip: 'Press play to see it. The steps stay on the music.' },
    'join-still': { title: 'Keep the feet still', text: 'Puts this move where its standing foot lands on the spot, and holds that foot while the other one steps.', tip: 'Find the best beat first. This tidies up what is left.' },
    carry: { title: 'Moves carry on', text: 'Each move starts where the last one ended, instead of going back to its own place.' },
    fade: { title: 'How it starts', text: 'How it changes from what was there before.', list: [['Cut', 'At once.'], ['Quick blend', 'Over one beat.'], ['Slow blend', 'Over a bar.']] },
    'add-lights': { title: 'Lights in your routine', text: 'Choose lights to come on at the playhead.', tip: 'Between blocks you see the routine’s own lights.' },
    'add-cams': { title: 'Cameras in your routine', text: 'Choose a camera to look through from the playhead. Or move the picture above with your fingers and use the view you see.', tip: 'Between blocks the camera looks from the front.' },

    // ---- Capture
    record: { title: 'Live or Video', text: 'Two ways to record your dancing.', list: [['Live', 'Records the dancer as it copies you. Ready at once.'], ['Video', 'Films you, then tracks every frame. More accurate, and takes a minute or two.']], tip: 'With two phones linked, both film a video.' },
    'get-ready': { title: 'Wait until I’m in place', text: 'Gives you time to walk back from the phone. The dancer waits in the middle until all of you is in view and you stand still for a moment.', list: [['Start camera', 'The dancer then copies you from the middle.'], ['Record', 'The count begins once you’re in place.']] },
    compare: { title: 'Compare the dancer with you', text: 'Draws the dancer’s bones over you in the camera view.', list: [['Pink', 'What the camera sees of you.'], ['Green', 'What the dancer does. Where it covers the pink, the dancer is doing just what you do.']] },
    again: { title: 'Follow my moves better', text: 'This clip was made before the dancer learnt to follow your hands, feet and turns properly. Its video is worked out again, which takes a few minutes.', tip: 'It stays the same clip, and changes in your routines too.' },
    timing: { title: 'Timing with the music', text: 'If the dancing is a touch early or late, move it against the song. It changes in your routines too.', list: [['Match the beat', 'Finds where you go down on the beat, and lines that up.']] },
    'capture-settings': { title: 'Good recordings', text: 'Prop the phone up, step back until your whole body is in view, and use good light.' },
    clip: { title: 'Clip length', text: 'Clip records just that part of the song, then stops by itself. It counts in for a bar on the music first.' },
    'put-in': { title: 'Put clips in my routine', text: 'What you record goes into your routine at that place. Record again to try again: the newest is used, and the others are kept.' },
    tracker: { title: 'Tracker', text: 'How carefully the camera follows you.', list: [['Fast', 'For older phones.'], ['Accurate', 'Better, and more work for the phone.']] },
    smoothing: { title: 'Smoothing', text: 'Takes the shake out of what the camera sees.', list: [['Low', 'Quickest, can shake a little.'], ['High', 'Calmest, a little behind you.']] },
    roam: { title: 'Moving around', text: 'How far the dancer goes when you move.', list: [['On the spot', 'Stays in the middle.'], ['Real size', 'As far as you do.'], ['2× and 3×', 'Further, for a small room.']] },
    mirror: { title: 'Copy like a mirror', text: 'When you lift the arm on your left, the dancer lifts the one you see on the left.' },
    pair: { title: 'Two phones', text: 'Film from two sides at once for a truer clip. One phone runs the studio (the director), the other is a camera.', tip: 'Both need to be on the same Wi-Fi.' },
    sheet: { title: 'The printed sheet', text: 'Shows exactly where the two cameras are. Without it the dancer’s body is used, which is less exact.', list: [['Print it', 'At actual size.'], ['Hold it up', 'At chest height where the dancer will be, facing between the phones.'], ['Keep close', 'Each phone within about 3 metres.']] },

    // ---- Library
    moves: { title: 'Moves', text: 'Tap a move to watch it. Your own can be edited too.', list: [['Make one', 'Open a clip in Clips, then Make a move.']] },
    clips: { title: 'Clips', text: 'Dancing that was filmed or brought in. Make moves from them, or put them in a routine.', list: [['Video', 'Someone dancing, tracked frame by frame.'], ['Mocap', 'A .bvh file of recorded movement.']], tip: 'Tap + to import one.' },
    songs: { title: 'Songs', text: 'Tap a song to check its beat. Tap + to add one from Files.', tip: 'Only add music you’re allowed to use. Music from Pixabay is free to use in apps.' },
    'song-beat': { title: 'The beat', text: 'The app finds the beat of a song by itself. Play it with the click on: if they don’t match, fix it here.', list: [['Tempo', 'Beats a minute. Nudge it, or tap along.'], ['First beat', 'Where the first bar starts.'], ['Find the beat again', 'Lets the app have another go.']] },
    lights: { title: 'Lights', text: 'Tap a picture to see the lights on the stage.', list: [['Edit', 'Change them. Every routine that uses them changes too.'], ['Hold a picture', 'More to do with it.']] },
    'my-lights': { title: 'Lights in this routine', text: 'Tap a picture to use those lights.', list: [['Light options', 'Change them just for this routine.'], ['Save as new', 'Keeps your changes as new lights.']] },
    fill: { title: 'Fill light', text: 'A soft light from everywhere, so nothing is quite dark.' },
    'both-sides': { title: 'Both sides', text: 'What you change on this lamp changes on the one across from it too.' },
    'new-lights': { title: 'New routines start with this', text: 'The lights a new routine has until you choose others.' },
    cameras: { title: 'Cameras', text: 'Move the picture with your fingers, then save the view you see.', list: [['One finger', 'Turns round the dancer.'], ['Two fingers', 'Zoom and slide.']] },
    'cam-how': { title: 'How it moves', text: 'What the camera does while the dancer moves about.', list: [['Follows', 'Keeps with the dancer.'], ['Stays put', 'Stands still on the stage.'], ['Moves in', 'Comes slowly closer.'], ['Circles', 'Goes round the dancer.']] },

    // ---- Dancer
    piece: { title: 'Add a 3D piece', text: 'A .glb file from Files, made to fit the dancer.' },
    fit: { title: 'Position', text: 'Moves the piece on the dancer a little at a time.' },
    'own-dancer': { title: 'The dancer in this routine', text: 'A routine has your usual dancer until you change something. Then it has its own, and your other routines stay as they are.' },

    // ---- A clip
    process: { title: 'Process a video', text: 'Tracks every frame carefully and turns the video into a clip. It takes a minute or two.' },
    both: { title: 'Both views', text: 'Puts the two phones’ videos together for a truer clip. It takes about twice as long.' },
    head: { title: 'Fix the head', text: 'This clip was made before heads were tracked properly. This works out just the head again.' },
    video: { title: 'Its video', text: 'The video this clip was made from is kept, so it can be processed again with today’s settings.' },
  };
})();
