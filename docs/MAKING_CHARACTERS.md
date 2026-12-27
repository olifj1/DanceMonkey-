# Making dancers, hair and clothes

For anyone making models for the game, people or agents. It says what to make, how to paint it so the app can
recolour it, and what to hand over. Everything here was learnt from models that went wrong.

**The short version**

1. Make every piece on `characters/dancer.fitting.glb`: same size, same place, same pose.
2. Paint each piece in at most three clearly different colours: a main colour, one accent, white.
3. Hair is a strong mid-to-dark brown. Any scalp showing through is pale grey.
4. No painted-in light, no logos, no transparency.
5. Run `python3 tools/check_piece.py PIECE.glb SLOT` and put right every `FIX` before handing over.

## How the app uses a model

- **One body, many pieces.** The base dancer has no hair and wears a plain white vest and leggings. Hair, tops, legs, shoes and extras are
  separate models put on top. Players mix them freely, so a piece must look right with every other piece.
- **The app does the bones.** Hand pieces over without a skeleton. The app reads which part of the body each bit of cloth lies on, and moves it with that.
- **The app changes the colours.** It sorts the paint by colour, then swaps each group for what the player picks. It keeps the light and dark of the paint, not its hues.
- **Only the colour picture is used.** Bump, shine and metal pictures are thrown away. So is transparency.
- **It runs on a phone**, with a whole outfit on at once and shadows. Every triangle counts.

## Size, place and pose

- `.glb`, Y up, facing +Z, feet on y = 0, centred on x = 0. The dancer's left hand is on the +X side.
- **A-pose:** arms down and out at about 45°, legs slightly apart, hands open. `characters/dancer.glb` opens in a T-pose in most viewers because of its bones, so
  **don't make clothes on that one**. Use `dancer.fitting.glb`, which has no bones.
- Some heights in the model: ankle 0.12, knee 0.49, waist 0.95, shoulder 1.17, base of the neck 1.23, top of the head 1.57.
- Apply every move, turn and scale. The points themselves must be in place.
- One mesh, one material, one picture, inside the file. No Draco or meshopt compression.

| | Triangles | Picture | File |
|---|---|---|---|
| A piece | 4,000 to 9,000; never over 15,000 | 1024 square | under 450 KB |
| A whole dancer | about 15,000 | 2048 square | under 1 MB |

A detailed source model is fine: say so, and we can make it smaller. But fine detail that matters (laces, braids, stitching) lasts better in the paint than in the shape.

## Paint

This decides how good a piece looks in other colours.

- **Three groups at most:** a main colour, one accent, and white. The player gets a button for each. A fourth colour gets mixed into one of the others.
- **Make the groups clearly different.** Dark grey cloth with purple stripes works. Navy with dark blue stripes doesn't.

  | Group | How the app knows it |
  |---|---|
  | Grey or black cloth | hardly any colour: the strongest and weakest of red, green and blue are within a third of each other |
  | A colour | the opposite: clearly red, purple, teal … |
  | White parts | red, green and blue all above 110 (of 255) and within 60 of each other: white and cream |

- When the main colour is itself a colour (a purple jacket), pick an accent at least 40° away on the colour wheel (teal, not violet).
- **Flat, even colour.** Soft folds and stitching are good: they stay when the colour changes. Strong shadows, highlights and coloured light aren't: the stage lights are real, and
  painted ones become blotches in a bright colour.
- **Mid-tones recolour best.** Near-black hides its folds; near-white has nowhere brighter to go.
- **Clean edges between groups.** One or two mixed pixels at most. A wide fade between two colours turns into a dirty line.
- **Fill past the edge of each island** in the picture with that island's own colour, 8 pixels or more. Grey or white there shows up as pale lines along seams.
- **Big, few islands.** Hundreds of slivers waste the picture and show their seams. Put seams under arms, inside legs and at the back.
- **No logos, brand names or known designs.** Model makers copy them without being asked (one pair of trainers came with a real logo). Look closely at shoes, chests and pockets.

## Hair

- One piece, sitting on the bare head of the fitting body. The app settles it onto the skin, moving it out by up to 2 cm where it sits too deep, but it can't pull
  in hair that floats. So make it touch the head all round its edge: no gaps at the temples, behind the ears or at the nape.
- **The hairline is a clean edge lying on the skin**, one layer thin. Leave the ears free: hair goes round them, not over or through them.
- **Don't cover the face.** Keep clear of the eyes and brows, from the side too.
- **Colour:** a strong mid-to-dark brown (about `#4c2a1c`), even from root to tip, with the strands painted lighter and darker. Never grey, black or blonde: the app tells hair from scalp by
  how brown it is, and brown takes every other colour well.
- **Hair ties, beads and clips:** one strong colour far from brown. Ours are purple (`#7a2fd0`).
- **Scalp showing through (partings, braids, wispy hairlines, fades):** paint it plain pale grey (about `#bebebe`), not a skin colour. The app puts the dancer's own skin colour there.
  - Thin hair is hair and scalp **mixed**: brown fading to grey, by how much scalp you'd see. The app blends in exactly that much skin.
  - Don't paint thin hair as *light brown*. Light brown is read as shiny hair, and becomes the brightest part when the hair is pink.
  - Don't use transparency for it.
  - Keep grey out of everything that isn't scalp, highlights too.
- **A tail that swings:** it must join the head only at the tie, and hang free of the shoulders and back. If it touches anywhere else, that part drags the head with it.
  One tail for each hairstyle for now; two bunches wouldn't both swing.
- Long loose hair lying on the shoulders will cut through them in a dance. Up, tied back or above the shoulders is best.

## Clothes

- Give the cloth a little room: 5 to 15 mm off the body, more where it's loose. The app pulls the skin in underneath, so nothing needs to be cut out of the body.
- **Only the garment:** no skin, hands, neck or feet left inside it.
- **Openings** (hem, cuffs, neck, waist) turn in 1 to 2 cm, so you never look at a paper-thin edge. Make the edge smooth and level, not ragged.
- **Tops:** say if it's open (you can see the vest) or closed (it hides the vest). Sleeves end evenly. Armpits need the most triangles; a flat back needs few.
- **Trousers:** the waistband goes under tops and the cuffs go inside high shoes, so keep both slim. Leave a clear gap between the legs.
- **Skirts and long coats** follow the legs. There is no cloth movement yet, so keep them short or stiff.
- **Shoes:** both feet in one file. The sole can go below y = 0: the app lifts the dancer by that much.
- **Extras** (glasses, hats, bags, wings) don't bend, so make each one belong to one part of the body. Hats must work with the hair: say which styles fit under it.
- Straps, cords and drawstrings: put them in the paint, or model them lying flat. Loose ends poke through everything.

## A whole new dancer

Decide this first: **the clothes fit one body.** A dancer with the same proportions as the fitting body can wear everything we have. Another shape needs its own clothes, or work in the app
to refit them. Ask before starting.

- One closed mesh in the A-pose, left and right the same. Hands open, fingers apart, thumb clear of the palm. A gap at the armpits and between the legs.
- **No hair**, and nothing painted where hair would be. Hair comes as a piece.
- A plain **white** vest and leggings, fitted close. Skin even in tone; blushes and freckles are fine and are kept.
- **Eyebrows** dark brown and painted on, clearly darker than the skin. They take the hair colour.
- Eyes, teeth and earrings keep their own colours. The mouth is closed.
- The head doesn't bend: from the jaw up it moves as one. All the bending is in the neck, so give the neck a few rows of triangles.
- Extra rows of triangles at elbows, knees, shoulders, hips and knuckles.
- No skeleton is needed. We place the joints ourselves (`characters/dancer.joints.json` shows which), and `tools/rig_character.py` does the rest.

## The best way so far to get clothes from a model maker (Meshy and others)

Don't ask for a jacket on its own: it comes back in the wrong size and place. Instead:

1. Start from the base dancer in plain **grey skin** with **white** vest and leggings, in the A-pose.
2. Change **one item only**, in full colour. Everything else stays grey and white. White or grey clothes can't be told from the body, so give them a colour; cream is fine for parts of a top.
3. Hand over the whole figure. `tools/extract_piece.py` cuts the item off and puts it in place.

Words that work in the request:

> The same character in the same A-pose, plain matte grey skin, plain white vest and leggings, bald. The character wears only [the item]. Flat, even colours: [main colour] with [accent colour]
> and white. No logos, no text, no painted shadows, no highlights, no transparent parts. Clean, smooth edges.

(Leave *bald* out for hair, and add: *strong dark brown hair, bare pale grey scalp in the partings*.)

## Before handing over

Run the checker. It says how the app will sort the paint, so you can see at once if something is in the wrong group:

```
python3 tools/check_piece.py my-jacket.glb top
```

Slots: `hair`, `top`, `legs`, `shoes`, `extras`. It needs numpy and Pillow, and finds `dancer.fitting.glb` next to itself or in `characters/`.

Then look, because it can't:

- From the front, both sides, the back and above, on the fitting body: any skin showing through, or gaps?
- Close up: ragged edges, pale seams, blotches, logos?
- Turn the picture pink, then pale yellow: does it still look good? Those two show every mistake.

Hand over: the `.glb` (and the detailed source if there is one), and a note with

- its name, and its slot
- what each colour is called on its button (`Jacket`, `Stripes`, `Sleeves`)
- tops: open or closed; hair: does scalp show, and does a tail swing
- where it came from and its licence. Only things we may use commercially can ship.

## Putting it in the app (the app's own agent)

1. A whole figure: `tools/extract_piece.py SLOT FIGURE.glb characters/dancer.glb OUT.glb` (the slot is `scalp` for hair with skin showing between).
2. `tools/clean_piece.py OUT.glb wardrobe/name.glb` makes it small. Then run the checker on the result.
3. Add it to `wardrobe/library.json`: `slot`, `placed`, `closed`, `swing`, `paint` (`trim`, `keepWhite`, `skin`) and `names`. The `_note` there explains each. A changed file needs a new `?v=`
   there and in `sw.js`.
4. Look at it in pink and pale yellow, on light and dark skin, in every move, with other pieces.
5. Run `node tools/test_pieces.js` and `ONLY=dressing python3 tools/smoke_test.py`. Add the source and licence to `docs/LICENCES.md`.
6. If the dancer's own file changes, make the fitting body again: `python3 tools/fitting_body.py characters/dancer.glb characters/dancer.fitting.glb`.

Found something new that goes wrong? Add it here.
