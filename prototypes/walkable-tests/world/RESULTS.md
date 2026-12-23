# Test E result: passed (2026-12-22), on the fourth run

Rules, and every change to them, are in `PROTOCOL.md`. Each run used 1,000 new seeds and code frozen
beforehand.

| Deciding run | Seeds | Broken | What was wrong |
| --- | --- | --- | --- |
| 1 | 10,001–11,000 | **1** | A brook ran along the creek before joining it |
| 2 | 11,001–12,000 | **2** | A footbridge at too shallow an angle; a region with only 2 cellars |
| 3 | 12,001–13,000 | **1** (and 2 false alarms) | A creek bank lower than its water |
| **4** | **13,001–14,000** | **0** | |

**Part 1 is passed:** in run 4 no promise was broken, and each region came out the same built four ways.
**Part 2 is passed.** The Commander looked at the maps on 2026-12-22: they "look good, feel organic and that makes you want to explore", with "enough variety in the terrain and buildings layout".

## What run 4 covered

| In 1,000 regions | Total | Typical region |
| --- | --- | --- |
| Rooms | 149,499 | 149 |
| Doors, stairs, gates, hatches and other ways through | 262,001 | 261 |
| Secret tunnels | 2,802 | 3 |
| Buildings in town | | 26 |
| Buildings and open places outside town | | 62 |

- A region takes about 0.35 s on the M4; one hex about 13 ms. **The M1 has not been timed.**
- Node, the desktop app's browser and macOS's JavaScriptCore build identical regions (8 seeds in Node and
  JavaScriptCore; 1 in the browser).
- It cost one agy call: 37,204 tokens, 115 s.

## How far to trust it

- **The checker had to be fixed as well.** Codex found eight ways a broken world could pass; all are
  closed. Later, two checks were loosened because they raised false alarms. Codex has not reviewed
  those two changes.
- The final checker catches every planted fault: 54 kinds, 152 of 152 on its last three regions.
- **Zero in 1,000 does not mean never.** The true rate could still be as high as about 3 in 1,000. The last
  6,000 seeds swept before run 4 were also clean, which suggests it is much lower.
- Passing took four runs because each found something new and very rare. The lasting fix was not a patch:
  the generator now measures a building, and tries its inside, before accepting it.

## What it does not show

- **Whether they stay interesting** over a long campaign, or with a story in them.
- **Things that are sound but silly.** Only looking found a locked curtain, and an inn whose front door
  opened into the scullery. There are probably more.
- Anything about the story, people, 3D, steep ground, or a second kind of region.

Two notes were added to agy's recipe by hand, because the form had no place for them: what belongs near
water, and that curtains do not lock. The next recipe form should ask.
