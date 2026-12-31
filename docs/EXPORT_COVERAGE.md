# Saved data and backups

Every storage key, and whether a backup (`game/backup.js`, from the end of the dance list) carries it. A new key marked **yes** goes into
`KEYS` or `STORES` there; `tools/test_backup.js` compares the two lists.

| Key | Store | Scope | In a backup? | Notes |
|---|---|---|---|---|
| `dancemonkey.avatar.v1` | localStorage | content | yes | The avatar's parts. Missing parts are filled from the defaults on load. |
| `dancemonkey.avatar.previous.v1` | localStorage | content | yes | The avatar from before a redesign of the default look (or the one swapped out). |
| `dancemonkey.lighting.v1` | localStorage | content | yes | The lighting from before 0.25.0 (read only). Each dance's own lighting is in `dancemonkey.routines.v1`. |
| `dancemonkey.deck.v1` | sessionStorage | transient | no | The screen last open in each mode. |
| `dancemonkey.sound.v1` | sessionStorage | transient | no | What happened to the sound lately, for *Dev → Sound log*. |
| `dancemonkey.capture.settings.v1` | localStorage | local | no | Camera choices on this device (Capture tab and games). |
| `dancemonkey.games.best.v1` | localStorage | progress | yes | Best game scores `{ catch, face }`. |
| `dancemonkey.games.settings.v1` | localStorage | local | no | Game choices on this device (Copy the face: Easier / Normal). |
| IndexedDB `dancemonkey` → `takes` | IndexedDB | content | yes | Recorded takes (typed arrays: times, poses, raw landmarks). About 1 MB a minute. |
| IndexedDB `dancemonkey` → `videos` | IndexedDB | content | optional (large) | Filmed / imported videos for (re)processing, ~20 MB a minute. A backup should offer to include them. |
| IndexedDB `dancemonkey` → `takeInfo` | IndexedDB | content | yes (rebuildable from `takes`) | Small listing info for each take. |
| IndexedDB `dancemonkey` → `songs` | IndexedDB | content | yes (imported songs can be large, ~1 MB a minute) | Imported songs with their beat, and beat edits to built-in songs. |
| `dancemonkey.routines.v1` | localStorage | content | yes | Routines (blocks of moves on beats) and which one is open. |
| `dancemonkey.dancer.v1` | localStorage | content | yes | Who dances: a built-in character or the shape avatar. |
| `dancemonkey.look.v1` | localStorage | content | yes | The dancer's colours, which pieces she wears, and her saved outfits (each with a small picture, about 10 KB). |
| IndexedDB `dancemonkey` → `pieces` | IndexedDB | content | yes (models can be a few MB each) | Clothes, hair, shoes and extras added from the phone. |
| IndexedDB `dancemonkey` → `moves` | IndexedDB | content | yes (about 5 KB a second) | The player's own moves, made from clips. Each holds its own copy of the movement. |
| `dancemonkey.play.v1` | localStorage | local | no | Song chosen in Play. |
| `dancemonkey.lights.v1` | localStorage | content | yes | Saved lights, which one new dances start with, and the one used while customising the dancer. |
| `dancemonkey.backup.v1` | localStorage | local | no | When the last backup was saved. |
| `dancemonkey.play.v1` | localStorage | local | no | The countdown before a dance plays, and whether travel lines show. |
| `dancemonkey.cameras.v1` | localStorage | content | yes | Saved cameras. |
