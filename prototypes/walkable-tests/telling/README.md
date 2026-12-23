# Test F: the telling

Can the game master tell what can be done, and what is happening? Rules: `PROTOCOL.md`. Result: `RESULTS.md`.

| File | What it does |
| --- | --- |
| `setup.py` | agy's one-off calls: a recipe for a region, and its people, sounds and small things |
| `scene.mjs` | The truth where the player stands, and the only place where changes are allowed or refused |
| `probes.mjs` | Things to try whose right answer is known |
| `play.mjs`, `sit.sh` | The game loop; four sittings of 20 turns at once |
| `judge.py` | The judge; `--plant` tests it with planted faults |
| `dry.mjs`, `check_region.mjs` | Checks that need no model |
| `run1/`, `run2/` | The turns. `run2b/` is run 2 again with directions written out for the judge |

`frozen.txt` lists the code as it was for run 2. `play.mjs` and `judge.py` changed after it only to replay
the log and to read the directions from it.
