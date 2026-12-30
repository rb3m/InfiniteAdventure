# The surveyor (test G)

A village adventure with no plot. You are a surveyor with a map to redraw, and four factions care where
the line falls. Code owns the world and everything that happens in it; agy tells what comes of what you do.

    node prototypes/walkable-game/serve.mjs [seed]      then http://localhost:6873

**http://localhost:6873/walk is the 3D view**; `/` is the flat map and journal. Both show the same story.
Or start `walkable-game` from `.claude/launch.json`. Node 22 or later, no packages.

## Who may play

Nobody without an account. **The first time it starts**, the server writes a link to `saves/first-door.txt`, which only its user can read. Whoever opens it
becomes the administrator, and everything already in `saves/` is theirs. From **Your stories → Players** they make invitations for others, each for one person and for seven days.
`serve.mjs --forgotten` writes a link there for a new password of the administrator's; everybody else gets theirs from the administrator.

The server listens on this machine alone. **Behind a proxy with a certificate**, such as `tailscale serve`, tell it the names it goes by: `WALKABLE_HOSTS=name.example.ts.net node serve.mjs`.
`WALKABLE_CALLS` says how many calls to agy may run at once for everybody together (2 if left out). **Never open its port to the internet.**

A world can be shared with everybody on the server. Each player has their own character and their own copy, found as it was on its first day. The plan is `PRD-Walkable.md` §4c.

| File | Role |
| --- | --- |
| `data/alderweir.world.json` | Which kits the world is made of, and what it says for itself. `serve.mjs --world <name>` starts another, with its own saves |
| `kits/<name>/`, `src/kits.mjs` | A kit is a tested box of land, houses, goods, clothes and names; the code mixes any of them into a world, and says what is wrong with one. `kits/words.json` has the sentences that serve any world |
| `data/alderweir.story.json` | What belongs to this story and not to the game: who the player is, what everybody wants, what an errand is, and the words for what happens |
| `kits/<name>/holding.json` | Which furniture opens, what is kept in it, how often it is locked, and how long each look takes |
| `src/creation.mjs`, `data/archetypes.json` | Making a world: what the player asks for, what agy is asked (three things at most), and the checks on its answers |
| `src/delve.mjs`, `data/delves.json`, `eye/delves.js` | Dungeons: where they are, the maze inside, what sorts each kit has, and how they look |
| `eye/board.js` | The board on the wall of a house where journeys begin: where it hangs and what is written on it. It opens by E or a click, and nothing about journeys is shown unasked |
| `src/remedies.mjs`, `data/remedies.json` | What makes people well: bandages, salves, potions where magic is real; laid over every world when it is loaded |
| `src/traps.mjs`, `data/traps.json`, `eye/traps.js` | Traps under the ground: where they lie, what jamming, setting off or treading on one does, and how each is drawn |
| `src/hoard.mjs`, `data/hoard.json` | What there is to find there: money, goods, things somebody lost, things with powers, letters and plans |
| `src/telling.mjs` | How things are told: sounds with something real behind them, ways of saying no, and questions to the game master |
| `src/ken.mjs` | What people would say of where somebody is |
| `src/peaks.mjs`, `src/climbing.mjs` | Mountains over the gentle land, cliffs climbed by dice, and the cold of the heights. `node tests/peaks.mjs 1 6` surveys the mountains of six worlds |
| `src/great.mjs`, `data/great.json` | Great events: twelve kinds, how each moves by the day, what it costs, and how the player's deeds turn it |
| `src/bonds.mjs` | What people are to each other: family, friends, rivals and love, on a scale of 0 to 16, and what they do about it |
| `src/fame.mjs` | What people make of a dungeon: rumours, hidden entrances, the shop and the stand that live off it, and the faction that meets in it |
| `src/dwellers.mjs`, `data/dwellers.json` | Who lives in the dungeons, held to what the player asked of the world, and what it costs to go down there |
| `src/natures.mjs`, `data/natures.json` | People who are more than they seem: who, by night and moon, the animal some become, the signs they leave, and how they are found out. Nothing that is sent may show who |
| `src/own-nature.mjs`, `tests/own-nature.test.mjs` | The player’s hidden nature, its clock, and who has reason to know. Choose it under **Who you are**, then use the buttons by the clock or **N** to change shape |
| `src/asks.mjs` | What those who are found out ask of the player, one rule for each aim in `data/natures.json`, and what comes of doing it, or of not |
| `src/sky.mjs` | Whether it is dark, by the clock and by what the sun does |
| `data/night.json` | The weather of a world where the sun never rises (`sun` in a world's region: "never", or "always" where it never sets) |
| `src/stories.mjs` | Several stories side by side. The first is in `saves/`, and each made in the game in `saves/stories/<id>/`; the worlds they are played in are in `saves/worlds/<id>/` |
| `src/table.mjs`, `src/worlds.mjs` | One open story, and everything that can be done in it; and what all stories of one world share: towns, other places, faces and tales |
| `src/accounts.mjs`, `door.html`, `eye/door.js` | Invitations, passwords and sessions |
| `src/usage.mjs`, `house.html`, `eye/house.js` | What everybody uses of agy and Codex, and the administrator's page of players |
| `src/tales.mjs` | The greatest deeds of other players in the same world, as people tell of them |
| `src/hollow.mjs`, `eye/hull.js` | Closed places: which ground is a hall and which is solid wall, and what walls and decks look like |
| `src/zones.mjs`, `kits/<name>/passage.json` | Other places of a world, and the coach, shuttle or lift that goes there |
| `src/trek.mjs`, `data/wides.json` | Great empty crossings: sea, desert, ice and unlit galleries, day by day |
| `stories.html`, `eye/stories.js` | http://localhost:6873/stories: the list of stories, and the steps of making a world |
| `src/holding.mjs` | What each piece holds and where its key is, all from the seed |
| `src/story.mjs` | Fills the gaps in those words, and says what is missing or wrong in a new story |
| `data/alderweir.json` | Factions and villagers, written once by agy (`setup.py`) and checked by code |
| `src/ground.mjs` | Questions about the fixed world, which is test E's builder |
| `src/wild.mjs`, `kits/<name>/wild.json` | The land beyond the first region, which never ends, a hex at a time; and what this world calls things out there |
| `src/people.mjs` | Where everybody is by the clock, and what each would know |
| `src/heights.mjs` | How high the ground is, with level places for houses and bridges, and what a hill hides |
| `src/road.mjs`, `kits/<name>/road.json`, `eye/beasts.js` | Danger on the way: how often, who or what, what comes of it, and how beasts are drawn |
| `src/towns.mjs`, `src/sides.mjs` | What agy is asked about a town the player comes near, once, and the checks on factions wherever they are written |
| `src/peoples.mjs`, `data/peoples.json`, `tests/peoples.test.mjs` | Which peoples live in a world, their names and looks, and how they are shared among its towns |
| `src/unseen.mjs`, `tests/unseen.test.mjs` | Witnesses, discoveries, suspicion and alibis in every world |
| `src/regard.mjs`, `tests/regard.test.mjs` | What a people remembers of the player, and who has heard of it |
| `src/casts.mjs`, `kits/<name>/folk.json` | Which people and factions belong to which town, and the plain folk of towns nobody has written |
| `src/routes.mjs` | The way somebody walks from one door to another |
| `src/factions.mjs` | Moves, dice, news, and who comes to find you |
| `src/scene.mjs` | The briefing: everything true where you stand |
| `src/master.mjs` | What agy is asked, and what is refused in its answer |
| `src/changes.mjs` | The referee: every change agy proposes is judged here |
| `src/game.mjs` | The game: state, turns, walking, undo |
| `src/fight.mjs` | Stats, dice, blows, who is dangerous, and how much can be carried |
| `src/standing.mjs` | Where the player stands with each faction, how much of it their Wits let them see, and which factions matter here |
| `src/trade.mjs`, `kits/<name>/trade.json` | Counted money, stock, prices, haggling and swaps; and the world's own coins, prices and traders |
| `src/skills.mjs`, `kits/<name>/skills.json` | What the player is good at, who teaches what, and locks; and the world's own skills. The code knows no skill by name |
| `src/self.mjs` | Who the player is, which is theirs to say at any time; and `tests/bare.mjs` has worlds with less and less in them |
| `src/making.mjs`, `kits/<name>/making.json` | Making, mending and having things made; and the world's own list of what can be made, of what and where |
| `lang/`, `src/words.mjs` | Every sentence the player reads, in a folder for each language; see **Languages** |
| `src/memory.mjs` | What each person remembers of the player: strong impressions for good, small talk for a while |
| `src/view.mjs` | What the page is sent, and nothing the player has not learned |
| `src/looks.mjs`, `src/painter.mjs` | Faces, painted in the background by Codex |
| `src/telemetry.mjs` | Writes `saves/telemetry.json` for companion programs, and serves it to other computers if asked; see `TELEMETRY.md` |
| `serve.mjs`, `index.html` | A server for this machine only, and the map page |
| `walk.html`, `eye/` | The 3D page: `main` (walking, hands, words), `land`, `houses`, `nature`, `weather`, `rooms`, `things`, `people` |
| `kits/<name>/look.json` | What each kind of building is made of, what grows, what the streets are, and the colours of land, leaves and cloth |
| `data/things.json`, `kits/<name>/things.json` | The shapes and descriptions of small things, one library for every kit |

Tests: `node --test tests/*.test.mjs`, `node tests/boxes.mjs 1 100` for chests and keys, `node tests/fights.mjs` for how often fights are won, then `node tests/sweep.mjs 1 300` (no model calls).
`node tests/mixed.mjs` opens a world of every archetype to walk about in (test Y), also without a model. `node tests/kit-check.mjs <kit>` says what is wrong with a kit, alone and mixed.
`node tests/sitting.mjs <seed> <turns> <out.json>` has models play, and **spends agy's allowance: ask first**.

The story is saved in `saves/game.json`. A new story keeps the old file beside it. `PROTOCOL.md` has the rules.

## Who goes along

At most two people and one animal. Ask somebody in your own words; code has decided beforehand whether they would, and for what wage. Whoever goes along has a card with
**Wait here**, **Come on** and **Part ways** on it, and anything else is asked in words: to help in a fight or keep out of it, or to use their trade. They tell you what they think
of what you do, and may leave, or worse. Every town has an animal that can be bought and a stray that can be won over. An animal does as it is asked when it feels like it,
and something to eat helps. The rules are in `src/party.mjs`, the animals in `data/animals.json`. An animal with a name has a portrait of its own; any other beast shares one with its kind (`sitterOf` in `src/looks.mjs`).

## Witnesses, suspicion and alibis

In every world, an unwitnessed killing stays between you and whoever was travelling with you and saw it. Recent blows that only the
victim could have told of lose their effect on faction standing. A body by a house or a road is found at seven the next morning.
Bodies below ground or in the wilds stay undiscovered. News of a discovery travels with the rest of the news, with the killer unknown.

Somebody who hears of the death may ask where you were if you were seen nearby around that part of the day, or if they know you fought
with the person who died. If a living witness saw you farther away during the four-hour window, you can name them or the place. An
invented account comes down to hard Guile. Word that you were cleared takes time to reach people. An unanswered question can leave
suspicion behind, and the questions stop after ten days.

## Playing as one of the peoples

If the world has other peoples, choose on the character page when you start a story or join a shared world. The choice determines
your body and eye height, and your sheet explains its gift and limit. You can change what you say about yourself during play.
A neutral trader of your people starts out slightly friendlier. Word of your deeds travels among your people as it does among others.

## What a people remembers

In a world made with peoples, word of a witnessed killing, a beating or help given to somebody badly hurt goes from person to person.
Suspicion also carries a small weight. A friend hears your side first. The Peoples section under Factions gives the impression you can
get from the folk you have met.

Wary folk may ask more in trade. Those who hold more against you may refuse trade, lessons, work or company. A town may ask
you to leave, and somebody may come to settle it if word has spread far enough. If the world has money, ask any of the people
who have heard about the blood price. Pay it in full to make amends. It takes time for word of the payment to travel, too.

## Languages

There are two, and neither follows the other. **The page's** is chosen on its first screen or on the flat map, may be changed at any time, and is
kept in the browser: buttons, headings, help and refusals. **The story's** belongs to its world and never changes: what is told, what
people say, what things are called and what the player types. It is chosen when the world is made.

`lang/languages.json` lists the languages. Each has a folder with `interface.json`, `story.json`, `grammar.js`, which bends a name to its sentence
("un arcón", "del arcón"), and `reading.js`, which says what words mean to the game: sums, promises, threats, directions. A language that stories can be
told in has `world/` as well: a file for each kit with the names of its things and all that is read of it, and `common.json` for what every world shares.
`src/tongues.mjs` lays them over a world when it is made. `lang/words.js` explains the gaps. **To add one**, copy `lang/en`, translate it and add it to the list; `tests/words.test.mjs`
says what is missing. **To add a sentence**, put it in every folder, and use `message()` on the server for the page's words, `g.say()` for the story's
and `t()` in the page. What the game master is told is not in there, and stays in English; beside it goes a list
of what the things in it are called in the story. `tests/spanish.test.mjs` plays worlds of every kind and looks for English in what the player reads.

**Everything has one fixed English name** in every world, by which it is kept, drawn, sorted and weighed: things, furniture, buildings, trades, clothes and
weather. A world's `language` part, `{ "code": "es", "names": { "toll chest": "un arcón de peaje" } }`, says what each is called in its story.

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

## On a server

`ops/` puts a release on another Mac, keeps daily copies of its saves and puts one back: see [ops/README.md](ops/README.md). The server begins empty, and has nothing to do with the saves here.
