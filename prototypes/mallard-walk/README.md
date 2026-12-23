# The Mallard Walk

A throwaway prototype: can InfiniteAdventure's places be walked through in 3D?
And can the story change them, and be held to what is there?
Two worlds, both from real campaigns. Nothing here is used by the game, or touches its saves:

- **the Mallard** (`medieval-fantasy`, turn 10): tavern, yard, ditch, culvert, marsh
- **the city** (`demo`, turn 20): quay, lane, causeway, gangway, archway, flue

```sh
node prototypes/mallard-walk/tools/serve.mjs     # from the repo root, then http://localhost:6870
cd prototypes/mallard-walk && npm test
```

`?world=city` picks the world; `&seed=42` builds a different one from the same descriptions.

## How it works

1. `worlds/<name>/map.json` holds what the server would own: places, sizes, exits, who is
   present, the seed. `tools/survey.py` has agy draw it from the turn log (`campaign.json`) and
   checks it. The Mallard's was written by hand, before that tool existed.
2. `tools/dress.py` asks agy to dress each place using only the words in `vocab.json`, checks the
   answers and writes `world.json`. Anything outside the vocabulary is dropped.
3. `src/layout.js` turns that into coordinates, on top of a base that depends on the setting:
   open country with channels cut into it (`layout.js`), or solid masonry with streets and
   passages hollowed out (`city.js`). No rendering; this half would move to Swift.
   Same input, same world, and nothing placed may block the route.
4. `src/materials.js` computes every texture on the GPU. `props.js`, `scene.js` and `cityscape.js`
   build everything else from primitives. No image or model files.

## How a turn works

Press Enter and say what you do. `tools/serve.mjs` then:

1. builds the layout for itself and works out what can be seen from where you stand;
2. gives agy that list, the recent story and your action, and gets back prose and a list of changes;
3. checks each change (`src/story.js`): is it in sight, in reach, portable, already so?
   If any fails, agy rewrites the turn once with the reasons; anything still false is dropped;
4. saves the turn to `stories/<world>.story.json`. Changes are kept as a list and replayed onto the
   seeded world, so undo is dropping the last turn.

A turn can open or shut doors, light or put out lamps, take away or put down small things, and
move people to a neighbouring place. The server listens on this machine only, and refuses
requests from any other web page, because a turn starts an agent.

## Limits

- Two settings, nine kinds of place. No interiors in the city, no hills, no vehicles, no space.
- Country channels run east-west only. City places have two levels, upper and lower.
- No connection to the live game: no dice, damage, inventory or quests, so agy decides whether you succeed.
- Checks catch a claimed change that is false. They cannot catch prose that describes a change and fails to claim it.
- People vanish from one place and appear in the next; they do not walk there.
- With `&seed=` the story is off: it belongs to the world as written.
- The "what the game master is told" list accounts for walls and ground, not for one prop hiding another.
- Groups ("Night Constables") are drawn as one person.
- `vendor/` is Three.js 0.188.0 from npm (MIT licence alongside).
