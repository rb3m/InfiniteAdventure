# AGENTS.md — Infinite Adventure

Orientation for whoever picks this up next. Deliberately short: this file says what
the project is, where it stands, what is left and what will bite you. It does not
recount what was built — `git log` does that better, and the commit messages were
written at length for exactly this reason. See **Finding the reasoning** at the foot.

## What it is

An AI-run text RPG, served from a Mac Mini and played from any browser on the LAN.
You answer questions to build a world, make a character that fits it, and play — free
text, go anywhere. **agy** is the game master, driven as a CLI subprocess.

It has two **modes**, which share everything but the language:

- **Infinite Adventure** — the original. English.
- **MugenMonogatari** (無限物語) — the same game in Japanese at a JLPT level you set
  and raise mid-campaign, with per-turn vocabulary, a glossary, furigana, and your own
  sentences corrected out of band. `PRD-MugenMonogatari.md`.

The one architectural fact everything follows from:

> **The model is the narrator, not the database and not the referee.**

Every fact worth keeping is in SQLite. Every number that decides an outcome is
computed in Swift. agy reads a small assembled briefing and writes prose, then
declares what changed in a JSON block — which is **proposed, never trusted**.

## Where it stands

Eight phases and all seven MugenMonogatari milestones are **built, merged and live**
on `m1` at http://<server>:6868.

**Anything countable is deliberately not written here.** How many campaigns there
are, how many turns each has played, what schema version the live data is at — every
one of those rots the next time somebody plays, and a stale number in an orientation
document is worse than no number, because it is believed. This file opened a session
claiming Phase 8 was undeployed; it had been live for three weeks. Ask instead:

```sh
ssh m1 '~/Applications/InfiniteAdventure/infinite campaigns'   # mode, level, turn, stage
curl -sf http://<server>:6868/api/health                  # is it up
git log --oneline -5                                            # what shipped last
```

And when the code and this file disagree about how something works, the code is
right. The schema version lives in `CampaignSchema.currentVersion`; the live
databases should match it, and `infinite campaigns` is what makes them.

Three deeper checks, for when a deploy is in doubt:

```sh
ssh m1 'ls -la ~/Applications/InfiniteAdventure'               # when the binary shipped
md5 -q Web/index.html && ssh m1 'md5 -q ~/Applications/InfiniteAdventure/Web/index.html'
ssh m1 'sqlite3 "$HOME/Library/Application Support/InfiniteAdventure/campaigns/demo/campaign.sqlite3" "PRAGMA user_version;"'
```

## What is not done, and what to do next

In the order they are worth doing:

1. ~~**No campaign has reached turn 48.**~~ **Done, and it works.** A campaign has
   passed it: four windows folded, then a chapter covering all forty-eight, and the
   prose was read and judged to do its job — named people, live obligations, ending on
   the situation actually in play. The briefing carries the chapter and has dropped
   the four windows it folded, which is the rule about not saying one thing twice at
   two resolutions, confirmed in the wild. `PRD.md` §13's second acceptance test is
   met. What has *not* been seen is a second chapter, at turn 96.

   The recap reads like a **docket** — comma-chained, very high facts-per-word —
   and the Commander has ruled that this is **right**: what a recap is for is getting
   going again quickly and remembering what happened, and it does that. Prose for
   reading is a different artefact, and it already has a home in `PRD.md` §12's
   deferred list as a campaign exported as a readable novel. Do not make the
   chronicler more literary; the two audiences want opposite things, and this one is
   also what the game master reads.
2. ~~**No attack has ever been resolved on a real turn.**~~ **Done.** Four attacks
   resolved in the long campaign, and an NPC died of the accumulated damage — the FAIL
   branch, the damage bands and entity death are all witnessed now, with the audit
   trail to recompute them from. What remains unseen is the *player* dying:
   `Progression.die` and the whole §5.4 toll have still never run outside a test.
3. **Nothing restores a backup.** A backup is a directory of campaign databases, so
   restoring is copying it over the data root — a sentence in a document rather than
   something the software does, and the one occasion it matters is the one occasion
   nobody wants to read a document.
4. **One line should come out of `Briefing.swift`.** The aside briefing tells agy to
   use no form of address. The Commander has ruled that being named *in an aside* is
   wanted — it reads as two people at a table with the game between them. Narration
   is second person and still has no slot for a name.
5. **Creation screens are English by design** in both modes, and the draft-review and
   character screens have never been seen carrying a Japanese campaign's content.

## Why it is built this way

The cross-cutting ones — properties of the whole that no single file can tell you.
Everything else is a comment beside the code it governs.

- **The game master is stateless.** Every turn is a fresh `agy` call with a briefing
  assembled from the database. Turn 200 costs what turn 3 costs, the tone dial is
  re-asserted with identical force at both, and what the GM knew is a file on disk
  rather than a black box. `PRD.md` §3.
- **The server resolves, the GM narrates — in one call.** The Outcome Ledger
  pre-computes every stat × tier verdict from dice rolled *before* the GM sees the
  player's input, so it chooses from a menu rather than deciding. It cannot pick an
  outcome and reverse-engineer a check that yields it. `PRD.md` §5.2.
- **The delta is proposed, never trusted.** Damage, HP, XP and currency are
  recomputed; a contradiction is overridden and logged. This now extends to the
  teaching: a correction quoting words the player did not type is dropped.
- **Nothing fails a turn.** Missing JSON, an item removed that was never held, a
  quest that does not exist — all warn and carry on. The scene has been written and
  read; losing it to a bookkeeping dispute is the worst outcome available.
- **Every field decodes independently.** The synthesised decoder is all-or-nothing,
  and one bad enum value has now cost this project three separate bugs. Every
  optional field is attempted on its own.
- **One SQLite file per campaign.** FTS cannot leak a fact between worlds, deleting a
  campaign is deleting a directory, a snapshot is a single-file copy.
- **A mode is not a second game.** `PRD-MugenMonogatari.md` §9 lists what the
  Japanese mode leaves alone, which is nearly everything. A standard campaign must be
  untouched by every change made for the other, and there are tests asserting it.
- **Three things stay out of the FTS index** — asides, the glossary and corrections.
  Everything indexed is something the world established and the GM must stay
  consistent with. "To hide oneself" is a fact about Japanese, not about anybody.

## The shape of the code

Three targets under `Sources/`: **AdventureCore** (the game), **AdventureServer**
(HTTP and SSE) and **infinite** (the CLI). Paths below are relative to each.

| Path | Role |
| --- | --- |
| `Game/OutcomeLedger.swift` | Every check pre-resolved before the GM writes. The heart of it |
| `Game/Briefing.swift` | Everything the GM is told: turn, aside and sensei briefings, and the output contract |
| `Game/TurnEngine.swift` | One turn: snapshot → fold → roll → brief → call → parse → verify → apply → record |
| `Game/DeltaApplier.swift` | Where the GM's claims are verified rather than believed |
| `Game/Delta.swift` | The turn contract, and a parser that never loses a scene to bad JSON |
| `Game/Chronicler.swift` | Folding finished turns into recaps and chapters |
| `Game/WorldSmith.swift` | The three creation calls, and the prompts that shape a world |
| `Game/JapaneseLevel.swift`, `JapaneseInput.swift`, `Aside.swift` | The mode, what a JLPT level means, what counts as Japanese, and who a question is addressed to |
| `Game/Dice.swift`, `Progression.swift` | Seedable rolls and the ladder; XP, levels, damage, death |
| `Store/CampaignSchema.swift` | The whole shape of a campaign, in numbered migrations |
| `Store/CampaignStore*.swift` | One actor per campaign database, on a serial queue |
| `Backends/Agy*.swift`, `Process/` | The agy CLI contract and subprocess plumbing. Copied from SwiftBlade; do not re-derive |
| `Server: Routes/` | One file per area of the HTTP surface |
| `Server: Presenters.swift` | Model types in, wire shapes out, all in one file |
| `Server: EventHub.swift` | SSE fan-out. Broadcast-only |
| `Web/` (repo root) | Four files, no build step. `markdown.js` is the only thing that turns model output into HTML, and it escapes before it inserts |
| `infinite/` | The CLI: creation wizard, play loop, and a hand-written fixture |

`POST /api/campaigns/:slug/turn` is the one route worth knowing before reading it: it
plays a turn, *or* answers a question without the story moving, *or* hands the turn
back untouched. `kind` in the response says which. Everything except `/api/health` is
behind one password.

## Traps

Things that will cost you an afternoon, and that you cannot discover by reading.

**Do not re-derive the agy contract.** `result.response` is the answer; `text_delta`
is only the live monologue; a non-zero exit *with* a response is housekeeping
failing, not the answer. The prompt goes last on the argv, the system block is
labelled `SYSTEM PROMPT:` and never fenced with `---`. Every tool is denied through
`--settings` (`AgyHandler.toolRefusals`): a denied tool fails at once and never asks, so
nothing wedges. Never go back to `--dangerously-skip-permissions`; it also lets commands
out of `--sandbox`.

**Run the tests through `scripts/test.sh`, never a bare `swift test`.** swift-testing's
macros live one directory deeper than the plugins the build finds on its own, so
without `-plugin-path` every `@Test` in the package fails to expand — and it reads as
the suite being broken rather than unbuilt.

**A segfault in the test suite is a stale build before it is anything else.**
`rm -rf .build` and run again *before* believing the backtrace.

**A live campaign is almost entirely in its `-wal`.** WAL only checkpoints on a clean
close, so a `cp` of the `.sqlite3` alone can "back up" an empty world and look like it
worked. `infinite backup` goes through the backup API; if you copy by hand, stop the
service first and check the file grew.

**A migration fires when a campaign is first opened, not when the service starts.**
Checking `user_version` straight after a deploy shows the *old* number and looks like
a failed migration. `infinite campaigns` with the service stopped makes it happen
deliberately, under a single writer, where it can be checked before anyone plays.

**An example in the contract outranks a rule in the contract.** The output contract
told agy `Never write HP, damage or XP numbers into the JSON` — and three lines above
it, the worked example showed an entity carrying `"attributes": {"threat": "2", "hp":
"18"}`. The game master followed the example, which is the right thing for it to do,
and the applier merged what it proposed, so a beadle the server had beaten down to 8
was written back up to 14 mid-fight and silently healed. Found by reconciling a live
campaign's entity HP against its own `checks` table, forty turns later.

Both halves are fixed — the example no longer shows an `hp`, and `applyEntities`
strips one and warns — but the lesson generalises: **when a prompt demonstrates
something it also forbids, the demonstration wins.** Anything added to that example
is an instruction, whether or not it was meant as one.

**The hand-written fixture never renames the stats.** The bible renames them per
world, so a green test suite can be driving the one path no real campaign takes.
This hid an empty `checks` table for eight phases. Assume anything touching
`OutcomeLedger.render`, `Bible.label(for:)` or `Delta.Check` is still reachable, and
read a live briefing file to check.

**`turns.corrections` stores camelCase; the delta in `turns.delta_json` is
snake_case.** `encodeJSON` uses a plain `JSONEncoder`, while the contract asks agy for
`should_be` and `convertFromSnakeCase` handles it on the way in. Querying
`'$[0].should_be'` on the stored column returns null and looks exactly like a model
refusing to fill the field. It is `shouldBe`.

**`fine` is the only severity that tells the player they were right**, so it is the
only one that must never be guessed. An unreadable severity defaults to `grammar` —
a correction that says less than it meant beats one that says the opposite.

**Keep the data root out of iCloud Drive.** The first access raises a macOS consent
dialog, and on a headless server that dialog waits forever. A hung syscall looks
exactly like a hung model.

**6868 must never be port-forwarded.** Basic auth over plain HTTP, and the service
drives a CLI agent on the owner's account. LAN only.

**Two deadlines, not one.** A wall clock cannot tell productive work from a hang.
`timeouts.idle` is the working deadline and must stay below the ceiling.

**Actor-isolated state cannot be passed `inout` across an `await`.** The dice move
through a local and back in `TurnEngine.run`; giving the applier its own generator
would make the death roll unreproducible from the turn's seed.

**Chrome clamps its own windows to 500px wide.** `--window-size=390` lays the page out
at 500 and merely crops the screenshot, which looks exactly like prose overflowing its
column. Use an iframe of a fixed width, or CDP's `Emulation.setDeviceMetricsOverride`.
For a page needing real data, drive the live service over CDP:
`Network.setExtraHTTPHeaders` carries the Basic credentials because Chrome will not
take them from a URL, and `Log.enable` is the half a screenshot cannot show.

## Running it

```sh
swift build
./.build/debug/infinite doctor                # binaries, data root, campaigns
./.build/debug/infinite create <campaign>     # world, character, opening scene
./.build/debug/infinite seed <campaign>       # ...or the hand-written fixture
./.build/debug/infinite play <campaign> -v    # -v shows the monologue and timings
./.build/debug/infinite campaigns             # also migrates every campaign
./.build/debug/infinite backup | backups
./.build/debug/infinite set-password          # required once before serve will start
./.build/debug/infinite serve [--port n]
./scripts/test.sh
```

Every command takes `--data-root <dir>`, which is the safe way to try anything against
a throwaway copy rather than a real campaign. While playing: `sheet`, `bag`, `log`,
`quit`.

When a scene contradicts itself, the first question is what the game master was
actually told, and the answer is `campaigns/<slug>/briefings/NNNN.txt`.

## Deploying

```sh
./scripts/deploy.sh              # tests, release build, sign, ship, install, verify
```

Runs on the workstation, installs a LaunchAgent on the server, signed with the
`SwiftBlade Signing` identity. Restart with
`launchctl kickstart -k gui/501/com.example.infiniteadventure`; logs at
`~/Library/Logs/InfiniteAdventure/`.

**Before a deploy carrying a schema migration**, rehearse it. The discipline that has
worked four times: take a backup, stop the service, copy the data root, run the
*release* binary against the copy, **serve that copy and fetch its routes** — a
database that migrates is not the same claim as one the application can still read —
and only then the live one, with the service stopped.

## Finding the reasoning

This file is deliberately thin. The detail lives in three places:

- **`PRD.md`** — the full plan, the mechanics, and the reasoning behind every design
  decision. `PRD-MugenMonogatari.md` does the same for the Japanese mode.
- **The code** — rationale lives beside what it explains, as comments. The comments
  are where the debugging is recorded; they came across from SwiftBlade with the code
  for that reason.
- **`git log`** — every bug worth remembering has a commit explaining what broke, how
  it was found, and why the fix took the shape it did. About twenty came from
  *playing* rather than reviewing, and they are searchable:

```sh
git log --grep="found by playing"
git log -S OutcomeLedger.render        # every commit that touched a symbol
git log --oneline --graph              # the phases and milestones, in order
```

If you are about to change something and want to know whether it has bitten before,
that search is faster than reading this file ever was.
