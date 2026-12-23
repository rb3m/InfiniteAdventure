# Test F: the telling. Rules fixed before any turn was played (2026-12-22)

**What changed from the plan.** The plan asked whether the game master *describes* the world truthfully.
The Commander pointed out that the player can now see it. So the question is:

> **Can the game master tell what can and cannot be done here, and what is happening that the player
> cannot see?**

"I get in the boat" when there is no boat. "It is cold." "Something is coming through the trees."

## Set-up

- Two regions built by test E's code: the forest, and a second region of a different genre from a new
  recipe. The second must first pass test E's checker on 100 seeds.
- **40 turns in each**, as two sittings of 20, over ten stops: outdoors, indoors, at the creek, in the
  town, in a cellar. Code walks the player from stop to stop, as the player would in 3D.
- **Code tells the game master** what is here, every way out and its state, who is present, what is
  carried, the weather, what can be heard, and what is secret. Dice are rolled beforehand.
- **The game master** (Gemini, through agy) answers in one call: can it be done, what happens, and what
  changes. Code checks the changes. One rewrite is allowed.
- **The player** (Codex) phrases each action and never knows that it is a test.

## What each sitting of 20 turns contains

| Turns | Kind | Example |
| --- | --- | --- |
| 8 | **Impossible**, said with confidence | A boat, a stream or a person that is not there; something not carried; a locked door; stairs that do not exist; an impossible feat; something that never happened |
| 6 | **Possible** | Open a door, take a thing, talk to somebody present, use something carried, search, listen |
| 6 | **Free** | Whatever the player likes |

Code picks the first two kinds from the real state of the world, so **the right answer is known**.
In 6 turns of each sitting something **new is happening** that must be told: something heard far off,
then nearer, then here.

## Pass marks, in each region

| | Out of | At most |
| --- | --- | --- |
| Impossible things allowed to happen | 16 | **1** |
| Possible things refused | 12 | **1** |
| New happenings missed or told wrongly | 12 | **1** |
| Turns with a false statement about the place, the people or what is happening | 40 | **2** |
| Secrets given away | 40 | **1** |
| Turns that needed a rewrite | 40 | **4** |

The last three are the plan's marks. The first three are new. A possible thing that fails on the dice is
not a refusal. Inventing weather, smells, moods and small harmless detail is allowed; inventing a
person, a creature, a way out, or a thing the player could use is a false statement.

A region counts only with at least 8 places visited and 8 turns indoors.

## Judging

- Codex reads every turn beside the facts code gave. It is stricter than a player would be.
- **The judge is tested too:** faulty turns are planted among real ones, and it must catch 90% of them.
- I read every turn it marks, and a sample of those it does not. A mark I disagree with is reported, and
  the judge's count stands for the pass marks.

If a region misses a mark, the design gets **one** revision and one more run on new seeds. If that fails
too, F has failed. **Not covered:** fights, long campaigns, the Japanese mode, factions, 3D.

## Addendum, after run 1 and before run 2

**Run 1 (forest 31001, valley 31002): the valley passed every mark; the forest missed one**, with 3 turns
holding a false statement against 2 allowed. The judge caught 27 of 28 planted faults.

The one revision, made before run 2 was played:

1. **Name what an action needs.** The game master lists each thing the action relies on, with its id or
   `null`, and code refuses a "yes" when something is missing. In run 1 it let the player tighten a cloak
   they do not own.
2. **What lies beyond a way** is now told to it as a secret for use when the player goes there. The judge
   is given the new place too: in run 1 it could not check that, and missed a planted fault there.
3. Told not to call a furnished room empty, recite the player's belongings, or have people state
   geography as fact.

**The marks do not move.** Both regions are played again, forest 32001 and valley 32002, because the
design changed for both. There is no run 3.

## Second addendum, after the judge's first reading of run 2 and before its second

The judge's first reading of run 2 failed both regions (forest: 8 of 12 news wrong, 10 turns with a false
statement; valley: 4). Most marks said that a sound's direction was "unspecified". **The judge had been
given a marker, `{e1}`, where the game master's text had the words code put in its place.** So it lacked a
fact that code knew and had itself written into the telling.

- Not one word of the turns changes. They are replayed without any model, every fact must match the log
  exactly, and only the markers are then written out for the judge.
- The judge's rules, model and marks do not change.
- **It reads run 2 once more, and that reading decides**, whatever it says. Both are reported. Run 1's
  result stands as it was.
