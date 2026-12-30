# Plan: peoples and hidden natures

What is to be built is in [PRD-Walkable.md](../PRD-Walkable.md) §8b. This file says how, in what order, and how each part is proved.
Written on 2026-12-29 against `44130b5`. **All five parts are built,** and so is what those found out ask of the player (§8b, `src/asks.mjs`), which came of a first trial with the real game master on 2026-12-29: 18 calls, about 15 s each, none refused and no secret told. All paths are under `prototypes/walkable-game/`.

## Rules for every part

- **With both dials at 0, a world is the same to the last name.** New dice come from streams of their own (`random(seed, "peoples", id)`), never from one there is already: one more throw in `plainFolk` would rename every town.
- **Worlds already made never change.** They have no `peoples` part, and its absence means humans only. New state is filled in where older saves are (`game.mjs`, the `??=` lines), and everything lives in `S`, so that undo covers it.
- **Both languages from the start**: `lang/en`, `lang/es`, and `lang/es/world/common.json` for the names of peoples.
- **No agy in development.** Tests use the stand-in game master. Trying a real world is a handful of calls, and is asked for first.
- **No people and no nature is named in the code**, only in data.
- Each part ends playable, on its own commit, with all tests green. home-server gets a release only on the Commander's word.

## What is there to build on

| Need | There already | Missing |
| --- | --- | --- |
| Bodies | `figureOf` (`src/looks.mjs`) gives a record, `build` (`eye/people.js`) draws it from simple shapes, with skin, build and height | Ears, tusks, height and colours by people |
| Asking agy for a new sort of being, and checking it | `belowPrompt`, `belowFrom` (`src/dwellers.mjs`), in the call that writes the world | The same for peoples |
| Who lives in a town | `plainFolk`, `plainFirst` (`src/casts.mjs`) from `kits/*/folk.json` | A people for each person, and names by people |
| Families | `newBonds` (`src/bonds.mjs`) | Blood relations only within one people |
| Word that travels | `knowsOf` (`src/people.mjs`): half an hour, then slower than walking, none beyond 40 km | A record of wrongs that does not wear off with the news |
| Secrets that are kept | `src/masks.mjs`, and the SECRET list in `src/scene.mjs` | A third thing to hide: a nature |
| Secret night business, with witnesses | `serve` (`src/factions.mjs`) | Aims of natures |
| Animal bodies | `eye/beasts.js`, `SHAPES` (`src/dwellers.mjs`) | A person who is sometimes one |
| A moon | Only drawn, by the hour | A phase |

**Two things in the code stand in the way:**

1. **Every deed is loud.** `doneBy` (`src/changes.mjs`) records each one as loud, so a killing nobody saw is known all the same. The memory needs a witness, or a body that is found.
2. **What somebody feels is read directly in many places**, among them trade, lessons, companions and the briefing. A people's memory has to count in all of them, so they must ask one function first.

## The parts

### 13a. Peoples in the world (built 2026-12-29)

`node tests/worlds-print.mjs` compares worlds between two versions of the code, `node tests/peoples-worlds.mjs` holds worlds full of peoples to every promise, and `tests/peoples.html`, served from the root of the repository, shows them all side by side.

| | |
| --- | --- |
| **Build** | `data/peoples.json` (four ready-made, in both languages: body, names, courtesy, offence, gift, limit). New `src/peoples.mjs`: checks on the data, the share in each town, who is of which people. `person.people`, left out for humans |
| **Change** | `creation.mjs` (the dial, wishes that name a people, the prompt, reading the answer, names of the first people), `casts.mjs`, `bonds.mjs` (kin), `road.mjs` and `dwellers.mjs` (some of those met are of a people), `looks.mjs` and `eye/people.js` (body, portrait words), `scene.mjs` (briefing, `strangerWords`), `towns.mjs` (the prompt says who is what), `eye/stories.js` (the dial), `tongues.mjs` |
| **Tests** | Test AF's half by code. Both dials at 0: 200 worlds compared with those made at `44130b5`, whole. Every body: feet on the ground, head below a door's lintel, hats that fit over ears |
| **The Commander sees** | A page with each people side by side, before anything else is built on them; then three towns |

### 13b. The memory of a people (built 2026-12-29)

It grew while it was built: a killing that nobody saw is unknown in every world, and brings suspicion, questions and alibis instead (`src/unseen.mjs`; PRD §8b). The memory itself is in `src/regard.mjs`.

| | |
| --- | --- |
| **First, on its own** | One function, `feelFor(g, name)`, in place of the direct reads, with no change in play: the existing tests prove it |
| **Build** | `S.wrongs`: people, weight, place, time, who saw it. `src/regard.mjs`: when a body is found, who has heard, how much it weighs for them, and the steps from wary to hunted. It is worked out when asked and not stored for each person |
| **Change** | `changes.mjs` (killing, beating, saving), `fight.mjs` (who began it), `trade.mjs`, `skills.mjs`, `party.mjs`, `scene.mjs` (what they know and why they are cool), `game.mjs` (turned away; somebody who comes), `standing.mjs` and the factions page (how a people sees the player, as far as they can tell), blood price |
| **Tests** | Test AG's half by code. The hard ones: nobody acts before word could reach them; a robber beaten off costs nothing; a friend's own feeling outweighs their people's; undo takes a wrong back; saves from before load |
| **The Commander sees** | A stand-in world with a few deeds already done, at each step |

### 13c. The player as one of them (built 2026-12-29)

| | |
| --- | --- |
| **Build** | The choice at step 7 of creation, kept with the player and not with `self`, which can be changed by saying so. The four gifts and limits |
| **Change** | `creation.mjs`, `eye/stories.js`, `scene.mjs` (how the player looks to others), `fight.mjs` (`armful`), `making.mjs`, `traps.mjs`, `trek.mjs`, `road.mjs`, and healing |
| **Tests** | Each gift and limit does what it says, once; "I am an orc", said by an elf, changes nothing but talk |

### 13d. Hidden natures (built 2026-12-29)

| | |
| --- | --- |
| **Build** | `data/natures.json` (the three: when, signs, aims, which kits) and `src/natures.mjs`. The moon's phase in `src/sky.mjs`, and on the page. The nature is kept in `S.masks`. At night a nahual or a werewolf is drawn and met as an animal, and is one person all the while |
| **Change** | `creation.mjs` (the second dial), `people.mjs` (`whereIs` by nature and hour), `factions.mjs` or a sibling of `serve` (their aims, as secret events with traces), `fight.mjs` (a wound goes with them from one body to the other), `scene.mjs` and `master.mjs` (told as a secret, and refused if it slips), `lang/*/reading.js`, `eye/weather.js` |
| **Tests** | Test AH's half by code. **Leaks are the main risk:** everything the server sends (page, map, pictures, tales, telemetry) is compared for the same person with a nature and without one, until it is found out. Nobody is in two places. An animal killed is a person dead |
| **The Commander sees** | A new world with one in the first town, and is not told which or who |

### 13e. The player with a nature (built 2026-12-29)

| | |
| --- | --- |
| **Build** | Becoming one's animal and back, hunger, the three nights, and what may be done in another body (no speech, no carrying) |
| **Change** | `game.mjs`, `natures.mjs`, `scene.mjs`, `index.html`, `eye/main.js`, `eye/desk.js` |
| **Tests** | In 1,000 stories by code nobody dies, nothing carried is lost on changing, no door traps an animal, and at violence 0 a wolf's night harms nobody |

## Order

```
13a  →  13b  →  13c
   \
     →  13d  →  13e
```

**13b and 13d can run side by side** after 13a, each in its own worktree, but both change `scene.mjs`, `fight.mjs` and `creation.mjs`, so one is merged before the other is reviewed. One after the other is simpler, and is what I recommend:
a, b, c, d, e. Stopping after any of them leaves a game that is whole.

## Who does it

By the coordinator's rules, with agy left out to spare its allowance:

| Work | Who |
| --- | --- |
| Core code (`src/`) and its tests | Codex, `standard`, one brief for each row of "Build"; `heavy` for 13d's leaks if `standard` fails |
| Figures, creation page, desk (`eye/`) | Codex, `standard` |
| Names, customs, aims and signs, in English and Spanish | The coordinator, and the Commander reads the Spanish |
| Review, merging, the whole test run | The coordinator. Codex wrote it, so the review is by another vendor, as is required for changes this large |

Codex also paints the portraits, on the same allowance.

## Before starting

- Branch `peoples` from `44130b5`; a worktree for each job.
- Copy `saves/` to `saves.bak-<date>` before a server with new code opens it.
- Write down what 200 worlds look like at `44130b5`, for the comparison in 13a.
- The Commander agreed to all five proposals at the end of §8b on 2026-12-29.
