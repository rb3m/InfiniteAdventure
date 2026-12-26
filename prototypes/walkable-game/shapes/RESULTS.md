# Test H: passed by the Commander's ruling, one short of its own rule (2026-12-26)

- **One call was enough**, of the three allowed: Gemini Helium at low effort, 29 s and 5,966 tokens for all ten things.
- All ten recipes pass the checks. At first two or three were refused as too detailed; code now draws copies and round forms with fewer
  faces, and the recipes were not touched.
- Looking at the pictures, Claude knew all ten, but it also knew their names. Two looked weaker, and both times the tool was at fault: a dish sank like a gutter, and
  glass hid what was in it. Both were fixed in code. `first.json` is what the model wrote, and `chosen.json` is the same.
- **A slip:** when the one call was made, the prompt called a smooth lump by the everyday name of one of the ten, which rule 6 forbids. It was found by
  a test afterwards, and the wording is changed for the future. No second call was spent on it. Instead, that thing (number 7) is left out of the
  count: at least 8 of the other 9 must be named.
- **The Commander named 8 of the 10.** Without number 7, which had the hint, that is **7 of 9, one short of the 8 the rule asks for.** They passed it all
  the same: *"The objects don't need to be perfect... if you told me that the image is of a lump of charcoal I would believe it, unlike the black sphere before."*
  The two missed were the charcoal ("flint") and the salt cellar ("dough"); the phial was "a liquid container (beer or honey?)".
- **What that changes:** a shape has to be believable once it is named, and the game has to name it.

## In the game (2026-12-26)
- **All 40 small things in Alderweir** have a shape and a description, from three calls in all (about 72,000 tokens, most of it for the descriptions).
  They are in `data/things.json`, made by `write.mjs` and `gather.mjs`. Anything without an entry is drawn plainly, as before.
- **A name** shows from 6 m, and **F** reads the description at once, with no call. So does "You carry". The game master is given the same words, so that it says nothing against them.
- A description may tell what the senses tell, and never an owner, a clue or a story. Code checks that.
- Descriptions written apart from their shape did not always fit it: three of the first ten were put right by Claude. A shape and its description should be asked for together.
- Code now puts right the commonest slip, a piece moved into place twice, and draws more plainly whatever is too detailed.
