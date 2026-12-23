# Test A result: failed (2026-12-22)

The rule, fixed beforehand in `PROTOCOL.md`: at least 10 of 12 places in **both** worlds.
Test B was conditional on this one, so it was not run.

| | Codex's world | agy's world |
| --- | --- | --- |
| Start (given) | 1 | 1 |
| As written | 3 | 2 |
| Adapted | 4 | 5 |
| **Broken** | **4** | **4** |
| **Survived** | **8 of 12** | **8 of 12** |

## Why eight broke

| Cause | Places |
| --- | --- |
| **The story needed something new on ground already seen** | Codex: Parish Culvert (14), Ditch-Mouth (16), Navigation Cut (18). agy: Willow Ditch (7), Ditch-Mouth (16) |
| **The model drew it badly on ground that was free** | Codex: Marsh Cut (33), routed through a moored raft. agy: Low Weir (23), falls against the current; Alder Mere (38), 67 m short of the channel that feeds it |

This split was made after the verdicts, from the coordinates. Alder Mere is the least clear: its
first drawing was refused for touching seen ground. Even without all three drawing faults, Codex's
world would reach 9 and still fail.

## What it shows

- **The trouble is close to the player and early.** All five true conflicts fall in turns 7 to 18,
  in one chase by boat. Four of the last five places survived in Codex's world, and three of five
  in agy's; none of the failures there came from seen ground.
- **Openings work when there is one.** agy's map happened to have a flooded culvert by the inn, and
  the story used it. Codex's had nothing like it near the water, and three places fell in a row.
- **A model should not draw joins.** It leaves gaps, blocks channels and reverses rivers. It should
  say "this channel feeds that lake"; code should draw it.
- **Freezing a 100 m circle is crude.** It ignores walls, hedges, reeds and banks. Real sight lines
  would freeze less.

## Limits

- One campaign, two worlds, one judge. The judge saw text and coordinates, not pictures.
- **Harsher than the real design:** the story was already written, so it could not be steered. The
  design offers choices before writing. That is a reason to test the design itself, not to excuse
  this result.
- Placing took 29 calls, 1.16 million tokens, and 72 s a call on average: far too slow for play.
- The free Gemini tier refused `gemini-4-neon`, so agy was used. This matters for test C.

## Proposed next: test A2, playing it forwards

Revised 2026-12-22 after the Commander's review; the plan is `PRD-Walkable.md` §4 and §10.

Play about 20 new turns in each of two worlds, with the design as intended:

1. The ground is built by **code from recipes**, not drawn by a model.
2. The game master is told the ways on, and the unclaimed openings, **before** it writes.
3. It names what connects to what; code draws every join.
4. Openings are guaranteed within reach, and "seen" follows sight lines.

Same bar: nothing seen may change in at least 10 of every 12 new places, in both worlds.
