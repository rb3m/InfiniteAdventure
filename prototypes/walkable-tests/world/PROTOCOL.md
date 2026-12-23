# Test E: the world. Rules fixed before the generator was written (2026-12-22)

**Question:** can code build a whole region that always makes sense, insides included, from one
recipe and a seed?

**The region:** 19 hexes of 500 m (about 2.2 km across). A forest with a creek, paths and a town, plus
whatever other kinds of ground the recipe has. A model writes the recipe and nothing else.

## The promises

Every one must hold in every region. One broken promise breaks that seed.

1. **Ways through.** Every door, stair, hatch, gate and tunnel joins two places that exist, and is in the
   list of both. A door sits in the wall its rooms share; a stair fits inside the room at each end.
2. **Indoors.** Every room can be walked to from the front door, past the furniture.
3. **Locks.** Every locked door has a key that can be reached without going through that door.
4. **Outdoors.** Every outside door, gate, hatch, place and way out of the region can be walked to from
   the start, past every wall, thicket, rock and stream.
5. **The creek** runs unbroken from its spring to the region's edge, never rises, never crosses itself,
   and the ground beside it is never lower than its water.
6. **Roads and paths** join up at both ends. Wherever one meets the creek there is a crossing, and no
   crossing runs along the water.
7. **Room to be there.** Rooms fit in their building and do not overlap. Buildings do not overlap each
   other, a road or the creek. Cellars and tunnels do not overlap.
8. **Any order.** Built forwards, backwards, in a random order, and with insides asked for before anything
   else, the region is identical.

**Not empty, either.** A region also fails if its creek crosses fewer than 3 hexes, its town has fewer
than 15 buildings, there are fewer than 5 places outside town, or it has fewer than 5 cellars, 5
upper floors, 5 hidden things or 5 locked doors, or no bridge.

## How it is judged

- **The checker shares no code with the generator** beyond the finished world it is handed. It walks a
  1 m grid outdoors and a 0.25 m grid indoors.
- **The checker is tested first:** at least one fault of every promised kind is planted in a good
  world, and each must be caught.
- An agent from another vendor reviews the checker for ways a broken world could pass.
- Building uses seeds 1 to 999. **The deciding run is seeds 10,001 to 11,000**, not looked at until then.
- **Pass, part 1:** no broken promise in 1,000 seeds.
- **Pass, part 2:** the Commander looks at five regions (seeds 10,001 to 10,005, not hand-picked) and
  says they are different enough and worth exploring.
- If part 1 fails, the generator is fixed and the test is run again on 1,000 new seeds. Every deciding
  run is reported, not only the last.

**Not covered:** 3D, stories, people, day-by-day changes, buildings on steep ground, saving to disk.

## Addendum, written before any deciding seed was built

- **The review found eight holes in the checker**, each with a broken world that passed. One was also a
  real fault in the generator: some stairs could only be entered and left at the same end. All eight are
  closed, and each example is now one of the planted faults.
- **The bar did not move.** The checks only became stricter, with two exceptions for faults of the
  checker itself: a straight road over 200 m is not a gap, and the first 1.5 m of a track, at its own
  doorstep, is judged by the door's test instead.
- **Two things were added to the recipe by hand**, because the form agy filled in had no place for
  them: which places belong near water, and that a curtain cannot be locked.
- The code used for the deciding run is fixed by `frozen.txt`, written before it.

## Second addendum, after the first deciding run

**Run 1 (seeds 10,001 to 11,000) failed: 1 of 1,000 broken.** In seed 10,525 the brook ran along the
creek for its last 15 m and touched it before their join. The generator now makes a brook come in at an
angle. The checker did not change. As the rules say, run 2 uses 1,000 new seeds: **11,001 to 12,000**.
The five regions for the Commander are still seeds 10,001 to 10,005.

## Third addendum, after the second deciding run

**Run 2 (seeds 11,001 to 12,000) failed: 2 of 1,000 broken.** In 11,126 a footbridge crossed the water at
too shallow an angle. 11,656 had two cellars instead of five. The generator now refuses a crossing under
30 degrees and gives a town cellars until it has six; doors are locked a little more often, because the
fewest seen (6) was close to the least allowed (5). The checker did not change; the runner gained a quick
mode that is never used for a deciding run.

Faults this rare need a wider net while building, so all 2,999 seeds already used were swept before
going on. Run 3 uses **seeds 12,001 to 13,000**.

## Fourth addendum, after the third deciding run

**Run 3 (seeds 12,001 to 13,000) failed: 1 of 1,000 broken, and 2 false alarms.** In 12,418 the ground
beside the creek was lower than its water. In 12,287 and 12,823 the checker was wrong: it measured past a
building's corners as if they were square, and called a road 3.3 m away too close when its edge is at
2.5 m. **This correction loosens the checker**, so a house with one corner 20 cm into a road was added to
the planted faults.

The generator now measures every building, yard, clearing and track exactly before accepting it, where
before it trusted a 2 m grid; and a bank always stands above its own water. Before run 4, thousands more
seeds were swept. Run 4 uses **seeds 13,001 to 14,000**.

**What the sweep before run 4 found** (6,999 seeds): one real fault, a hut too small for all its doors and
stairs (21,439), and one false alarm, a bridge whose water bends exactly under the deck (22,458). The
generator now tries a building's inside before accepting it. The checker counts that bend as a crossing.
A bridge that stops at the bank was added to the planted faults.
