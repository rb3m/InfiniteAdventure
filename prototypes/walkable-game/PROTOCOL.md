# Test G: the factions

Written 2026-12-22, before the game was built.

**Question.** Does a story appear when nobody writes one?

**It passes if** the Commander plays about 30 turns and wants to go on. Nothing else can pass it.

## What is being tried
- One forest region from test E, on a flat map. Moving costs no model call; words do.
- Four factions, each with one goal, a target that really exists, and an enemy. Code picks and rolls
  their moves by the clock, whether or not the player is near. Nothing is planned ahead.
- News reaches the player as something seen, heard, told, or somebody coming to find them. If several
  turns bring none, code sends the latest.
- The game master is told only what has happened and what those present would know. It never decides
  what a faction does.
- Portraits are painted the first time somebody is met.

## Ready to hand over when
1. 300 worlds of simulated play without a model break none of these promises: everybody is somewhere
   that exists; every event happened at a real place; nothing hidden, unheard or unmet is sent to the
   page; saving and undoing give back exactly the same game; the same seed and choices give the same story.
2. Faults planted on purpose are caught by those checks.
3. One 30-turn sitting with a model as the player has been read in full by me, and its faults reported.
4. Another company's model has reviewed the code, and its serious findings are fixed.

## Known limits
Flat map, not 3D. One region recipe. English only. Its own save files: the live game is not touched.
