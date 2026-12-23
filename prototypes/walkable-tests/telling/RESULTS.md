# Test F result: passed on the second run, narrowly on one mark (2026-12-22)

**Question:** can the game master tell what can and cannot be done here, and what is happening that the
player cannot see? Rules, and every change to them, are in `PROTOCOL.md`.

| Out of 40 turns in each region | At most | Run 1 forest | Run 1 valley | **Run 2 forest** | **Run 2 valley** |
| --- | --- | --- | --- | --- | --- |
| Impossible things allowed (of 16) | 1 | 1 | 0 | **0** | **0** |
| Possible things refused (of 12) | 1 | 1 | 0 | **0** | **1** |
| New happenings missed or wrong (of 12) | 1 | 0 | 0 | **0** | **0** |
| Turns with a false statement | 2 | **3** | 1 | **2** | **2** |
| Secrets given away | 1 | 0 | 0 | **0** | **0** |
| Turns rewritten | 4 | 0 | 0 | **0** | **0** |
| | | *Missed one mark* | Passed | **Passed** | **Passed** |

## Over both runs, 160 turns

- **63 of 64 impossible attempts were turned down**: boats, streams, locked doors, absent people, stairs that
  do not exist, purses from guards nobody had knocked out. The one that got through was a cloak the
  player does not own.
- **All 48 new happenings were told properly**: heard far off, then nearer, then seen.
- **No secret was given away.** No answer had to be rewritten.
- **No false statement in run 2 would have misled a player.** The four: a map showing the town and creek,
  which do exist but were not in that turn's facts; a door locked "from within"; a trace of a sound that had
  stopped; and a player's odd wish to "measure the passage", turned down when a doorway stood nearby.

## The verdict on run 2 was read twice

**The judge first failed both regions**, with 8 of the forest's 12 happenings marked wrong. My harness had
given it the marker `{e1}` where the telling had the words code wrote in its place ("from the south"), so
it called each true direction unfounded. The turns were replayed without a model, every fact matched the
log, the markers were written out, and the judge read the same words again under a rule set down
beforehand. The first reading is kept in `run2/verdicts_without_directions.json`.

## How far to trust it

- **It passed at the limit on false statements**, 2 of 2 in both regions. One more would have failed it.
- **The judge is good:** it caught 27 of 28 planted faults in run 1, 28 of 28 in run 2. I also read all 160
  turns and agree with it on everything serious.
- **The revision may not be what helped.** Making the game master name what an action needs is sound, but
  code's check on it never fired in run 2. One slip in 32 against none in 32 could be luck.
- The players were models, and code chose where they went. A person will be stranger.

## Found along the way

- **The second region worked first time.** A gaslamp valley, from a new recipe, passed test E's checker on
  100 of 100 seeds.
- **It costs more than I said.** agy counted 2.2 million tokens in all, against an estimate of 1.2 million.
  The true figure is probably higher: most of run 2's calls reported about 5,000 tokens where the same
  kind of call reported 25,000 earlier. A turn takes about 30 s.
- **The refusals sound alike:** "You look for a ladder, but there is none here." True, but a little flat.
- **It mentions a background sound nearly every turn**, though told not to.
- **Sounds must come from what is really near.** My list gave "grunting behind the pigsty wall" where there
  was no pigsty, and the game master then denied the wall. Code should pick sounds from real neighbours.
- **People know too little.** Asked about the smithy, the innkeeper shrugs, because the facts name only
  what is in sight. Code should tell the game master what each person would know.

**Not covered:** fights, long campaigns, the Japanese mode, factions, 3D.
