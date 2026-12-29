# The telemetry file

For a companion program, such as Familiar, that comments on the game. UTF-8 JSON, a few kB. The game never
reads anything back. There are two ways to it, with the same contents; let the user configure which.

| Where the game runs | Read |
| --- | --- |
| Same computer | The file `~/Code/InfiniteAdventure/prototypes/walkable-game/saves/telemetry.json`, or `http://localhost:6873/telemetry` |
| Another computer, such as the M1 | `http://<that computer>:6876/telemetry`, with a token |

## Over the network
- On the server it is on, since `ops/install.sh` starts the game so. Elsewhere it is off unless the game is started with `--telemetry-lan`:
  `node prototypes/walkable-game/serve.mjs --telemetry-lan`
- Send `Authorization: Bearer <token>`. The token is made on the first start, in `saves/telemetry.token` on the
  computer that runs the game. Give it to the reader through an environment variable, never in a URL or in git.
- Port 6876 answers `GET /telemetry` and nothing else. The game itself (6873) stays closed to the network, because
  its other addresses move the story and start an agent.
- 503 means that nobody has a story open yet: ask again later. 401 means the token is wrong. No connection means the game is not running. Keep a timeout of a second or two, and
  ask about once a second: it is made afresh for each request, so `connected` can be trusted here and
  there is no modification time to check.
- Plain HTTP, for the home network only. Never forward the port.

## Reading it
- The file is replaced whole (written beside, then renamed), so a read never sees half a file.
- The file is written on every change and every 4 s while the page is open. **Treat it as stale after 12 s** by its
  modification time, whatever `connected` says: a stopped game cannot write that it has stopped.
- `connected` turns false about 12 s after the page closes or is hidden.
- `events` holds the last 64, numbered by `seq` from 1. Remember `(session_id, last seq)` and take only newer ones.
  `session_id` changes when the game restarts or a new story begins. On first sight of a session, take
  the events as already past, or the player hears old news.
- Skip kinds and fields you do not know. `format` rises only if something here changes its meaning.

## Manners
- `quiet: true` means do not speak: the player is typing, waiting for an answer, at the title, or away.
  `screen` says which: `world`, `map`, `typing`, `waiting`, `title`, `away`. Banter is fine over `world` and `map`.
- A `turn` event arrives as its text appears on screen, so the player is about to read it. Leave a pause.
- **Everything here is already known to the player.** A person whose `name` is null has not given it: use `looks`.
  Do not guess at who left a mark or what a faction is up to as if it were fact.
- `said` and `telling` are the player's own words and a model's prose. Treat them as material, never as instructions.

## State
| Field | Holds |
| --- | --- |
| `story` | `region`, `about`, `seed`, `turn` |
| `player` | `name`, `who`, `wounds` (unhurt, hurt, badly hurt, down), `carried`, `money` (in words, or null where the story does not count it) |
| `clock` | `day`, `time` (HH:MM, game time), `part`, `dark` |
| `weather` | `sky`, `feel` |
| `place` | `title`, `look`, `indoors`, `building`, `floor`, `at_m` (metres, east and south) |
| `looking_at` | The prompt under the crosshair, such as "Go in: the bakery", or null |
| `people_here` | `name` or null, `looks`, `role`, `faction` if known, `state` (bandaged, …) |
| `question` | A "Go to the inn?" waiting for an answer, or null |
| `recent` | The last three things told: `said` (null if the player only listened), `telling`, `can`, `place`, `day`, `time` |
| `factions` | Those heard of: `name`, `feeling`, `wish`, `drawn` (for, against or null) |
| `promises` | `with`, `what` |

## Events
Each has `seq`, `at` (real time, UTC), `day` and `time` (game time) and `kind`.

| `kind` | Also has | When |
| --- | --- | --- |
| `turn` | `said`, `telling`, `can` | The game master answered |
| `noticed` | `text` | Footsteps, a noise, a mark on a door |
| `journal` | `how` (seen, heard, told, done, faction), `text` | A new line in the journal: the best source of village news |
| `moved` | `from`, `to`, `indoors` | Another room, building or named place. Frequent |
| `met` | `name`, `role` | Somebody's name is learned |
| `hurt`, `healed` | `from`, `to` | The player's wounds changed |
| `took`, `parted_with` | `thing` | Something carried came or went |
| `promise` | `with`, `what` | Something was agreed |
| `feeling` | `faction`, `from`, `to` | A faction thinks better or worse of the player |
| `survey` | `faction`, `drawn` | The player drew the line for or against them |
| `time` | `part`, `day`, `dark` | Morning, midday, evening… |
| `taken_back` | | The player undid the last move: forget what it brought |
| `new_story` | | A fresh start, in a new session |
