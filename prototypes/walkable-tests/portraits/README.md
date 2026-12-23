# Test B: the portraits

One record of a person's looks, two pictures of them: a 3D figure and a painted portrait.

- `PROTOCOL.md` the rules, written first, with two addenda. `RESULTS.md` what happened.
- `cast.mjs` code picks everybody's looks from a seed, and writes the painting instructions.
- `paint.py <run>` paints them with Codex, with all API keys removed. `judge.py <run>` has agy judge them.
- `figures.js`, `index.html` the 3D figures, and the page to look at them.

To look: start `portraits` from `.claude/launch.json`, or `python3 -m http.server 6872 --bind 127.0.0.1 --directory prototypes`,
then open http://localhost:6872/walkable-tests/portraits/index.html. `run1/` and `run2/` hold every picture.
`cast.mjs` now writes run 2's cast; run 1's is kept as `run1/cast.mjs.txt`.
