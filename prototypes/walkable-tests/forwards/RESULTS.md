# Test A2 result: failed (2026-12-22)

The rules, and two addenda written before the verdicts they affect, are in `PROTOCOL.md`.
Run 1 could not count (a builder loophole let rooms grow inside rooms) and missed the bar anyway:
75% in the fen, 67% in the city. **Run 2 decided.**

| Run 2, 40 turns each | Fen | City | Needed |
| --- | --- | --- | --- |
| New places judged good | 11 of 11 | **7 of 11 (64%)** | 83% in both |
| New places on the surface | **0** | **0** | 5 in each |
| **Result** | **Not passed** | **Not passed** | |

The judge counted parts of one passage separately, so the fen's 11 are 8 places as drawn.

## What went wrong

1. **Loose ends inside new rooms.** All four broken places in the city are a staircase, a landing or
   a door mentioned in a room's description that leads nowhere. Three came from a single hall.
2. **Nothing new was ever added outdoors.** The story went into buildings and cellars only. Few openings had
   hidden ground behind them (3 of 13 at the fen's start, 5 of 10 in the city), and the game master never
   once used "somewhere out of sight".
3. **Wrong directions, often.** 43 false statements about seen ground in 80 turns, about one every
   other turn. Most are small ("south-east" for "south"), but a player who can see would notice some.

## What went right

- **All 15 places the game master declared and code drew were judged good**, with no seen ground
  changed. In test A, four of eleven arrivals were broken in each world.
- Code joined everything correctly, including tunnels that came out where the story said.
- New places appeared about once every five turns, close to the real 52-turn campaign.
- The builder makes 1.5 x 1.5 km in about 0.2 s, the same every time. A resumed game rebuilt exactly.
- One recipe each covered a whole fen and a whole city.

## What must not be claimed

- That this passed. The bar was set beforehand and was missed.
- That the outdoors works. It was not exercised in 80 turns, so it is still unknown.

## Limits

Both runs used 1.8 million agy tokens; a turn took about 41 s. One builder, one seed, one game master, one judge; no dice or 3D. The player was a small model that
poked at doors more than a person might.

## The question this raises

Perhaps "new places outdoors" was the wrong thing to ask for. When the ground is built first, the
outdoors is **already there**: the story should send you across it, not add to it. That idea came
after the result, so it needs its own test and cannot rescue this one.
