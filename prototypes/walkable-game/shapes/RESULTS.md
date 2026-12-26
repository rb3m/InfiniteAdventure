# Test H: waiting for the Commander (2026-12-26)

- **One call was enough**, of the three allowed: Gemini Helium at low effort, 29 s and 5,966 tokens for all ten things.
- All ten recipes pass the checks. At first two or three were refused as too detailed; code now draws copies and round forms with fewer
  faces, and the recipes were not touched.
- Looking at the pictures, Claude knew all ten, but it also knew their names. Two looked weaker, and both times the tool was at fault: a dish sank like a gutter, and
  glass hid what was in it. Both were fixed in code. `first.json` is what the model wrote, and `chosen.json` is the same.
- **A slip:** when the one call was made, the prompt called a smooth lump by the everyday name of one of the ten, which rule 6 forbids. It was found by
  a test afterwards, and the wording is changed for the future. No second call was spent on it. Instead, that thing (number 7) is left out of the
  count: at least 8 of the other 9 must be named.
- **Still to come:** the Commander names them blind. Start `shapes` from `.claude/launch.json`, then open
  http://localhost:6877/walkable-game/shapes/index.html. Add `?sheet` to see them all with their names.

None of this is in the game yet.
