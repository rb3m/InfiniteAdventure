# The surveyor (test G)

A village adventure with no plot. You are a surveyor with a map to redraw, and four factions care where
the line falls. Code owns the world and everything that happens in it; agy tells what comes of what you do.

    node prototypes/walkable-game/serve.mjs [seed]      then http://localhost:6873

**http://localhost:6873/walk is the 3D view**; `/` is the flat map and journal. Both show the same story.
Or start `walkable-game` from `.claude/launch.json`. Node 22 or later, no packages.

| File | Role |
| --- | --- |
| `data/alderweir.world.json` | The world's parts, and which file each is in. `serve.mjs --world <name>` starts another, with its own saves |
| `data/alderweir.story.json` | What belongs to this story and not to the game: who the player is, what everybody wants, what an errand is, and the words for what happens |
| `data/holding.json` | Which furniture opens, what is kept in it, how often it is locked, and how long each look takes |
| `src/holding.mjs` | What each piece holds and where its key is, all from the seed |
| `src/story.mjs` | Fills the gaps in those words, and says what is missing or wrong in a new story |
| `data/alderweir.json` | Factions and villagers, written once by agy (`setup.py`) and checked by code |
| `src/ground.mjs` | Questions about the fixed world, which is test E's builder |
| `src/people.mjs` | Where everybody is by the clock, and what each would know |
| `src/heights.mjs` | How high the ground is, with level places for houses and bridges, and what a hill hides |
| `src/routes.mjs` | The way somebody walks from one door to another |
| `src/factions.mjs` | Moves, dice, news, and who comes to find you |
| `src/scene.mjs` | The briefing: everything true where you stand |
| `src/master.mjs` | What agy is asked, and what is refused in its answer |
| `src/changes.mjs` | The referee: every change agy proposes is judged here |
| `src/game.mjs` | The game: state, turns, walking, undo |
| `src/fight.mjs` | Stats, dice, blows, who is dangerous, and how much can be carried |
| `src/standing.mjs` | Where the player stands with each faction, how much of it their Wits let them see, and which factions matter here |
| `src/trade.mjs`, `data/alderweir.trade.json` | Counted money, stock, prices, haggling and swaps; and the world's own coins, prices and traders |
| `src/skills.mjs`, `data/alderweir.skills.json` | What the player is good at, who teaches what, and locks; and the world's own skills. The code knows no skill by name |
| `src/memory.mjs` | What each person remembers of the player: strong impressions for good, small talk for a while |
| `src/view.mjs` | What the page is sent, and nothing the player has not learned |
| `src/looks.mjs`, `src/painter.mjs` | Faces, painted in the background by Codex |
| `src/telemetry.mjs` | Writes `saves/telemetry.json` for companion programs, and serves it to other computers if asked; see `TELEMETRY.md` |
| `serve.mjs`, `index.html` | A server for this machine only, and the map page |
| `walk.html`, `eye/` | The 3D page: `main` (walking, hands, words), `land`, `houses`, `nature`, `weather`, `rooms`, `things`, `people` |
| `data/look.json` | What each kind of building is made of, and the colours of land, leaves and cloth |

Tests: `node --test tests/*.test.mjs`, `node tests/boxes.mjs 1 100` for chests and keys, `node tests/fights.mjs` for how often fights are won, then `node tests/sweep.mjs 1 300` (no model calls).
`node tests/sitting.mjs <seed> <turns> <out.json>` has models play, and **spends agy's allowance: ask first**.

The story is saved in `saves/game.json`. A new story keeps the old file beside it. `PROTOCOL.md` has the rules.

## When agy is called

Only when you say or do something in words, or listen to somebody who has come to find you. It is always
Gemini Helium at low effort, at most twice a turn. Walking, doors, picking things up, opening chests, searching, waiting, footsteps,
noises and marks on doors are all code.

agy is called in `auto` mode, in its sandbox, with every rule in `../agy-settings.json` a refusal: no commands, no files, no
web pages, no MCP servers. It only has to write, and what is refused never stops to ask. `--dangerously-skip-permissions`
is not used, because it also lets commands out of the sandbox. Web search has no rule of its own in agy, so it is not refused.

## The 3D view

- The compass shows true directions, indoors too. On the map, the arrow is the way the player was looking when it opened.
- In a window 1920 pixels wide or more, the journal stays open on the right. The mouse wheel scrolls it, even while
  the mouse is held by the view.
- **Buying and selling (B)**, near somebody at their own place of work, from 7 to 22. The asking price costs no model call; **Haggle** starts a sentence for
  you to finish, which is a turn. The same key opens the **strongbox** of whoever keeps money safe, and the **lessons** somebody there would give. A world without a `trade` file plays as before, with its purse as a single thing.
- **Locks (E)** can be picked by a player with the skill and the tools: ten minutes, no model call, one try a day for each lock.
- **Factions (G)** come by place: first those of the town, then those with longer arms, then the rest folded under Elsewhere. A world says
  where with `here`, `places` (which place lies in which) and a faction's `where`; left out, a faction is everywhere.
- The server owns what is true. The page sends the path walked, a pace at a time, and every step is
  checked. If the two disagree, the page goes back to where the server has the player.
- Nothing is drawn that the game master does not know of, apart from grass, smoke, rain and the chimneys,
  wheels and signs that belong to a kind of building. A room has only its listed furniture.
- Marks left by factions are built from the words that record them (`marks` in `eye/houses.js`).
- Textures come from `../mallard-walk/src/materials.js`, computed on the graphics card. No image or model files.
