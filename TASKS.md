# Tasks

The only task list. Finished items move to `CHANGELOG.md`. The overall order is in `docs/PLAN.md` → Build order.

## Needs iPhone testing
- **0.1.0 first look** (after merging and Pages redeploys, ~1 minute):
  1. Open the site in Safari, Share → Add to Home Screen, open it from the icon. The start page shows the dancing girl icon, Play and Make.
  2. **Play:** the avatar dances on a lilac floor. Drag to turn round her; pinch to zoom. Pause / play, ½× ¾× 1× and Mirror all work. Try portrait and landscape.
  3. **Make:** the dock opens (left in landscape, bottom in portrait). Tap the avatar's head: it highlights and the Head page opens.
  4. Choose *Hand (left)* in the list, drag *Width*: both hands change. Untick *Both sides*, drag again: only the left hand changes.
  5. Change a colour (iPhone's own colour screen opens; fine for now), hide the skirt, then close the app fully and reopen: the changes are still there.
  6. *Reset this part* and *Reset the whole avatar* put things back.
  7. Turn on Airplane mode and reopen the app: it still opens and dances.

## Next
- **Rig editor:** move joints in 3D with a transform pad; saved rig with migration; avatar follows the edited rig.
- **Pose editor:** select a bone (tap), rotate it with a pad; save poses; keyframes on beats → first Move clip.
- **Editor help:** ⓘ texts in one dictionary, as in SideScroll.
- **Inline colour picker:** port SideScroll's `colour-picker.js` so iPhone's full-screen picker isn't used.
- **Add / remove parts:** new parts from a shape list, duplicate, delete (with mirrored pairs).

## Later
- Music clock with Web Audio; Song editor (tap BPM, offset, sections).
- Routine timeline (shared by the Routine editor and Create mode); Learn mode with section loop and countdown.
- Project Backup (all `dancemonkey.` keys) and built-in content publishing.
- Camera: MediaPipe pose tracking, puppet mode, recording, gesture buttons.
- Soft skin blending at joints; spring physics for ponytails and skirts.
- Stages, rewards, Wardrobe for the player.
