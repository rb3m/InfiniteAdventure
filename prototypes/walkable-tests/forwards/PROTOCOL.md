# Test A2: forwards. Rules fixed before any result was seen (2026-12-22)

**Question:** does the design work as intended? Ground built by code from a recipe, choices offered
before the game master writes, code drawing every join.

1. **Two worlds, two kinds of ground:** the fen (`medieval-fantasy`) and the city (`demo`). Each
   recipe is written by a different vendor's model from the world bible and turn 1 only.
2. **Code builds 1500 x 1500 m** from the recipe and a seed. No model gives a coordinate.
3. **20 new turns each.** The game master (Gemini, through agy) and the player (Codex) are separate.
   The player sees only what a player would, does not know this is a test, and is told to be curious:
   about half its actions look for something nobody has mentioned.
4. **Each turn** the game master gets what is in sight, the ways on, and the unclaimed openings with
   the room beyond each. It declares new places by naming an opening or an unseen direction. Code
   draws them, or refuses with a reason. One rewrite is allowed; a second refusal counts as broken.
5. **"Seen" follows sight lines**, and is frozen.
6. **A judge (Codex) reads every turn** and lists every new place, *including any the game master
   described but did not declare*. A new place is **broken** if seen ground had to change or gain a
   feature, if what was told does not match what was drawn, or if it was never declared.
7. **Pass:** in **both** worlds, at least 10 of every 12 new places (83%) are not broken. A world
   with fewer than 8 new places does not count and must be played longer.
8. **Also reported, not part of the bar:** how often the player's wish was granted, redirected or
   refused; rewrites; time and tokens.

No dice, inventory or 3D. The player model may be more or less demanding than a person.

## Addendum, written while run 1 was still playing and before any verdict

Two faults were seen in the log of run 1:

- **A loophole in the builder.** An opening inside a room could lead to another room of any size, for
  ever. In the fen, a cellar, larder, cart shed and boathouse all grew inside one 10 x 8 m alehouse.
- **So the players hardly went outdoors**, where test A failed.

Run 1 is finished and judged as planned, but **it cannot pass the test by itself**, whatever it
scores. Run 2 decides. Its rules and bar are the same, with these changes:

1. Rooms must fit in what is left of their building. Cellars and passages have real positions
   underground and may not overlap. A back door may open on a yard only where nobody has seen.
2. The game starts outdoors, and the player is told not to linger inside: at most two turns in a row.
3. At least 5 of the new places in each world must be on the surface, or that world is played longer.

## Second addendum, after judging run 1 and before run 2

Run 1 scored 9 of 12 (75%) in the fen and 6 of 9 (67%) in the city, so it failed on its own terms too.
The design gets **one** revision, for the two causes found:

- **Fixtures invented in passing** (a ledge, a mooring post, a sluice-gate): a place's description
  must now include every fixed thing in it, with room for 45 words instead of 25.
- **Code chose where a passage came out**, and the story said otherwise: the game master now names
  the exact opening it comes out at.

There is no third run. If run 2 misses the bar in either world, test A2 has failed.

**Limit set while run 2 was playing, before any verdict:** a world short of 8 new places, or of 5 on
the surface, is played on to at most 40 turns. If it is still short, it has **not passed**: a world
where the story never finds anything new is not what the design is for.
