# Test E: the world

Code builds a whole region (19 hexes, creek, roads, a town, every room and door) from one recipe and a
seed. Rules: `PROTOCOL.md`. Result: `RESULTS.md`. **To look at the maps, open `maps.html`.**

| File | What it does |
| --- | --- |
| `make_recipe.py`, `recipe.json` | agy's one call, and what it wrote |
| `src/sketch.js` | The region first: ground kinds, the whole creek, every road and path |
| `src/hex.js` | One hex: buildings, yards, tracks, tunnels, trees. Reads only the sketch |
| `src/inside.js` | One building: rooms, doors, stairs, furniture, locks, hidden things |
| `src/world.js` | Builds on demand: `new World(recipe, seed)`, `.hex(id)`, `.inside(id)`, `.has(id, "c")` |
| `check.mjs` | The checker. Shares no code with `src/` |
| `plant.mjs` | Proves the checker by breaking good regions |
| `run.mjs` | Runs many seeds: `node run.mjs 1 100 out.json` |
| `viewer.html`, `bundle.mjs` | The map page; `node bundle.mjs` folds everything into `maps.html` |

Only `+ - * /` and square roots are used in `src/`, so every browser builds the same region.
