# Test A: the replay. Rules fixed before any result was seen (2026-12-22)

**Question:** can the 52-turn `medieval-fantasy` story fit ground that already exists?

1. **Ground.** Two authors from different vendors each draw 1500 x 1500 m around the inn. They
   see only the world bible and turn 1. Nothing later, and no hint of it.
2. **Replay, in order.** At each of the 11 arrivals after the start, a placer sees the story up to
   that turn and the ground, but no later turn.
3. **Seen ground is frozen.** Outdoors, everything within 100 m of where the player has been.
4. **The placer may** use something already there, claim an unclaimed opening, or use unseen
   ground. Code checks the geometry; one retry, then the place counts as a failure.
5. **A judge from the other vendor** marks each arrival:
   - `AS WRITTEN`: the original narration is true of this ground, allowing new detail.
   - `ADAPTED`: what happens still happens, and the place does the same job, but its look, name
     or direction had to change. This is what offering choices before writing would give.
   - `BROKEN`: something seen would have to change, or the event cannot happen there.
6. **Pass:** in **both** worlds, at least 10 of 12 places are not `BROKEN` (the start counts as
   one). `AS WRITTEN` is reported separately; it is the harder, more honest number for prose
   written without choices.
