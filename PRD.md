---
title: "Infinite Adventure — Product Requirements Document"
author: "Quartermaster"
created: 2026-09-07
last_modified: 2026-09-07
description: "An AI-run text RPG as a Swift launchd service on the Mac Mini, with agy as game master and a SQLite world that outlives the model's context"
tags:
  - "infinite-adventure"
  - "swiftblade"
  - "swift"
  - "prd"
  - "home-server"
  - "rpg"
---

## 1. Purpose

**Infinite Adventure** is a text role-playing game with an AI game master, served
over HTTP from the Mac Mini M1 home server and played from any browser on the LAN.

The player creates a world by answering questions, creates a character that fits
that world, and then plays — free-text, go-anywhere, do-anything. The game master
is **agy**, driven as a CLI subprocess exactly as SwiftBlade drives it today.

The single architectural fact that shapes everything below:

> **The model is the narrator, not the database and not the referee.**

Every fact worth keeping lives in SQLite. Every number that decides an outcome is
computed by Swift. agy's job is to read a small, precisely assembled briefing and
write good prose — and to tell the server, in a structured block, what changed.
This is what makes the game survivable: a context window can be lost, a model can
be swapped, a session can be resumed six weeks later, and the world is still there.

### Deployment target

Mac Mini M1, 8 GB RAM, macOS 26, arm64 — the same machine SwiftBlade already runs
on, and the same build-on-the-workstation-and-ship-the-binary story. Infinite
Adventure listens on **port 6868** (SwiftBlade holds 6767) as its own LaunchAgent,
with its own data root. The two services share code, never state.

### Scope decisions (confirmed with the Commander)

| Question | Decision |
| --- | --- |
| Stack | Swift 6 + Hummingbird, harvesting SwiftBlade's process, store and server layers |
| Model access | `agy` CLI as a subprocess. No API keys, no per-token billing |
| Mechanics authority | **The server resolves, the GM narrates.** See §5 |
| Rules depth | Four stats, d20 checks, HP, XP, levels. See §5.1 |
| Instance scope | Many saved campaigns, one active player at a time |
| Memory | Structured context packet assembled per turn + SQLite FTS5 recall. See §6 |
| Creation flow | Structured wizard → agy drafts the bible → chat refinement → approve |
| Interface | Prose column, live side panel over SSE, free text plus suggested actions |
| Rewind | Full state snapshot every turn; out-of-character rollback on request |
| Death | GTA-style: wake at a healing site, poorer, with some XP shaved off |

### Non-goals

- Multiplayer, shared worlds, party play, accounts. One player, one password.
- Generated images, audio, or maps in v1. See §12 for where they would go.
- Combat as a separate tactical subsystem. A fight is a sequence of checks.
- Any distribution: no App Store, no notarization, no sandboxing.
- Native mobile apps. The UI should not *break* on a phone; it is designed for a
  desktop browser.

---

## 2. What is being reused from SwiftBlade

Roughly half of this project already exists, debugged, on this machine. The plan
is a **new Swift package that copies these files in** — not a dependency on
SwiftBlade, because the two services must be able to drift apart without one
breaking the other. What is copied is copied with its comments, because the
comments are where the debugging is recorded.

| From SwiftBlade | Used for |
| --- | --- |
| `Process/CLIRunner.swift` | Subprocess plumbing, the hand-rolled line reader, the idle heartbeat |
| `Process/Deadline.swift`, `ProcessTree.swift`, `TurnGate.swift`, `Locked.swift` | Timeouts, orphan sweeping, the concurrency cap of 1 |
| `Process/ANSI.swift`, `EchoGuard.swift`, `ModelResponse.swift` | Cleaning what comes back off the pipe |
| `Backends/AgyHandler.swift`, `AgyStreamParser.swift`, `Backend.swift` | **The agy contract.** `result.response` is the answer; `text_delta` is only the live monologue; a non-zero exit *with* a response is housekeeping failing, not failure |
| `Store/SQLiteDatabase.swift`, `BlockingQueue.swift`, `JSONFile.swift` | The database wrapper, the serial-queue discipline, atomic writes and corrupt-file quarantine |
| ~~`Store/BackupManager.swift`~~ | **Planned, and not actually harvested.** Only `SQLiteDatabase.backup(to:)` came across; nothing above it. Phase 6 wrote the snapshot half and Phase 7 the backup half, both from scratch. A plan saying a thing is reused is not evidence that it was |
| `Config/DataRoot.swift`, `Configuration.swift`, `TimeoutSettings.swift`, `BinaryResolver.swift`, `LaunchAgent.swift` | Paths, settings, finding the `agy` binary under launchd's stripped PATH |
| `SwiftBladeServer/Application.swift`, `AuthenticationMiddleware.swift`, `PasswordHash.swift`, `EventHub.swift` | Router assembly, one-password auth with signed cookies, SSE fan-out with a ring buffer |
| `Web/assets/markdown.js`, `app.css`, the SPA shell | Rendering agent output safely; the stylesheet and layout conventions |
| `scripts/deploy.sh`, `install.sh`, `signing-identity.sh`, the plist template | Build → sign → snapshot → ship → install → verify, and the launchd bootstrap |

**Not reused:** `Flows/` (Council, Deliberation, Director, TacticalDebate) — a game
master is one voice, and multi-agent argument has no role here. `Memory/` and its
Ollama embedder are deferred; §6 uses FTS5 first, and §12 says when embeddings
would earn their keep.

### Contracts inherited, not re-derived

These were bought with real debugging and are carried over as-is:

- agy's answer is `result.response`. Never trim a response by length.
- The prompt goes **last** on the argv, and the system block is labelled
  `SYSTEM PROMPT:`, never fenced with `---` — a payload beginning with dashes is
  parsed as a CLI option.
- Every agy tool denied through `--settings`, so none can stop to ask. This replaced
  `--dangerously-skip-permissions` in December 2026: the game master never needed a tool.
- Two deadlines, not one: a wall-clock ceiling and a shorter **idle** deadline.
  A single clock cannot tell productive work from a hang.
- A macOS TCC consent dialog on a headless desktop hangs a syscall forever. Keep
  the data root out of iCloud Drive.

---

## 3. The one departure: the GM is stateless

SwiftBlade's rule is that the CLI holds its own conversation and only the first
turn carries context. **Infinite Adventure inverts this.** Every game turn is a
fresh `agy` invocation with no resume, and the full briefing is assembled by the
server each time.

The reasons are the whole point of the project:

1. **A conversation thread is unbounded; a briefing is not.** Turn 200 costs the
   same as turn 3.
2. **What the GM knows becomes inspectable.** When it contradicts itself, the
   briefing is a file you can read to see exactly what it was told. A CLI thread
   is a black box.
3. **The database becomes the only source of truth**, because there is nowhere
   else for truth to hide. Anything not written down did not happen.
4. Losing, restarting or upgrading agy costs nothing.

The cost is latency — every turn re-processes the whole briefing. Since agy is a
subscription CLI rather than a metered API, this costs seconds, not money, and
§6.2 keeps the briefing small on purpose.

---

## 4. The shape of a game

```
   ┌─ World creation ──────────────────────────────────────────┐
   │  wizard → agy drafts the Bible → chat refinement → approve │
   └───────────────────────────┬────────────────────────────────┘
                               ▼
   ┌─ Character creation ──────────────────────────────────────┐
   │  agy offers genre-appropriate options → pick → approve    │
   └───────────────────────────┬────────────────────────────────┘
                               ▼
   ┌─ Opening scene ───────────────────────────────────────────┐
   │  one hook, one place, one problem. Not the whole plot.    │
   └───────────────────────────┬────────────────────────────────┘
                               ▼
   ┌─ The turn loop ───────────────────────────────────────────┐
   │  player writes → server briefs → agy narrates + declares  │
   │  delta → server validates, applies, snapshots, pushes SSE │
   └────────────────────────────────────────────────────────────┘
```

### 4.1 World creation

**Step 1 — the wizard.** Fixed screens, no model calls, fully resumable:

- **Genre / setting**: medieval fantasy, futuristic dystopia, 1920s gangsters,
  space opera, weird west, cosmic horror, post-apocalypse, historical, or free text.
- **Scale**: a single city · a region · a continent · a planet · a system · a galaxy.
  This sets how far the map is allowed to grow and how much the bible generates.
- **Tone sliders**, 0–10 each: **humour**, **grit**, **darkness**, **weirdness**,
  **magic/tech level**, **combat frequency**. Stored as numbers and quoted back
  into every single briefing, which is what actually keeps tone stable over 200 turns.
- **Free-text wishes**: "there should be a heist", "no dragons", "everyone is tired".
- **Difficulty**: forgiving · standard · harsh. Shifts the DC ladder in §5.2.

**Step 2 — agy drafts the World Bible.** One call, structured output:

| Section | Contents | Budget |
| --- | --- | --- |
| `premise` | What this world is, in two paragraphs | ~150 words |
| `digest` | **The ≤120-word version that goes in every briefing** | hard cap |
| `regions` | 3–6 places, each with a name, feel, and a tension | ~40 words each |
| `factions` | 3–5 powers, what each wants, who each hates | ~40 words each |
| `lore` | 3–5 facts of history that explain the present | ~30 words each |
| `rules_of_the_world` | What is possible here — magic, tech, the supernatural | ~80 words |
| `character_options` | Species/origins, professions, and backgrounds **that fit** | list |
| `naming_style` | Two or three example names per category, so NPCs sound consistent | list |
| `hooks` | 3 possible openings the player never sees | ~30 words each |

`character_options` is the mechanism that stops the magic-wielding gnome turning up
in 1920s Chicago: character creation only ever offers what the bible generated.

**Step 3 — refinement.** The draft is shown in full. The player can say *"make the
northern faction less cartoonish"* or *"add a river city"* in plain language; agy
returns a revised bible; repeat until approved. Each pass is one call. On approval
the bible is written to the campaign database and the regions and factions are
inserted as **entities**, so they are searchable from turn one.

### 4.2 Character creation

Wizard again, but populated from `character_options`: origin, profession,
background, a name (offered or typed), an appearance line, and a motivation.
Then **stat allocation** — a small pool to spread across the four stats, with the
profession suggesting a default spread the player can accept or ignore.

agy writes a 60-word backstory and a starting inventory of 3–5 genre-appropriate
items, and picks a starting location from the bible's regions. All of it is
reviewable and editable before approval.

### 4.3 The opening scene

One call: put this character in one place with one immediate problem, in 200–300
words, ending with something to react to. The prompt explicitly forbids planning
the campaign, naming a villain, or foreshadowing an ending. The adventure is
supposed to grow from play, not be revealed from a script.

---

## 5. Mechanics: the server resolves, the GM narrates

### 5.1 The character sheet

Four stats, **1–10**, renamed per genre by the bible (the underlying keys never
change, so the code never cares):

| Key | Fantasy | 1920s gangsters | Sci-fi | Governs |
| --- | --- | --- | --- | --- |
| `might` | Might | Muscle | Physique | Force, endurance, taking a hit |
| `wits` | Wits | Smarts | Intellect | Knowledge, perception, tech, planning |
| `charm` | Charm | Charisma | Presence | Persuasion, lying well, being liked |
| `guile` | Guile | Moxie | Finesse | Stealth, speed, sleight of hand, precision |

Derived: **HP** = `20 + 3 × might + 2 × level`. **Level** 1–10, from XP thresholds
(`level² × 100`). Each level grants **+1 stat point** and the HP recomputes.
Also tracked: currency (named by the bible), XP, and a short list of **conditions**
(`wounded`, `hunted`, `drunk`, `blessed`) which the server turns into modifiers.

That is the entire system. It is enough to answer *"can I take this guy?"* and
*"can I talk my way past him?"*, which is what the Commander asked for, and small
enough to state in full in every briefing.

### 5.2 The Outcome Ledger — how one round-trip stays server-authoritative

The problem: if the server is to resolve outcomes, it must know a check is coming
*before* the GM writes anything. But only the GM can judge that "I vault the fence
and run" needs a Guile check at hard difficulty. Asking first and narrating second
would mean two model calls per turn.

The solution is to **pre-resolve every check the GM could possibly call for**, and
let it choose from a menu of already-decided outcomes.

Before the call, the server rolls a deck of three d20s for the turn and computes,
for each stat × each difficulty tier, what those dice already decided:

```
=== OUTCOME LEDGER (turn 47) ===
Difficulty ladder (standard campaign): trivial 6 · easy 10 · standard 14 · hard 18 · extreme 22
Check = d20 + stat + condition modifiers vs DC.

SLOT 1  (use for the first check this turn)
          trivial   easy      standard   hard      extreme
  might   SUCCESS+9 SUCCESS+5 SUCCESS+1  FAIL-3    FAIL-7
  wits    SUCCESS+12 SUCCESS+8 SUCCESS+4 SUCCESS+0 FAIL-4
  charm   SUCCESS+8 SUCCESS+4 SUCCESS+0  FAIL-4    FAIL-8
  guile   SUCCESS+11 SUCCESS+7 SUCCESS+3 FAIL-1    FAIL-5

SLOT 2 ... SLOT 3 ...

If a hostile is present, a SUCCESS at margin m deals: m≥8 heavy (14) · m≥4 solid (9) · m≥0 glancing (5)
A FAIL against "Rustwater Bravo" (threat 3) costs you: -3 or worse → 11 HP · -1..-2 → 6 HP
```

The GM picks the stat and tier the fiction demands, reads the verdict, and writes
prose that agrees with it. It never adds, never compares, never decides. Margins
are supplied so the narration can distinguish a hair's-breadth success from a
crushing one, which is where good scenes come from.

Consequences of this design:

- **One model call per turn.**
- The dice were rolled before the GM saw the player's input, so the GM cannot
  choose an outcome and then reverse-engineer a check that produces it.
- The server logs every check with its slot, stat, tier, roll and margin. The dice
  log is auditable.
- **Everything is verified afterwards anyway.** If the returned delta claims damage
  the ledger did not authorise, the server overrides it with the correct number and
  records a `mechanics_override` — narration stands, arithmetic does not.

Non-consequence: nothing stops the GM from calling for no check at all when the
action is uncontested. That is correct. Most turns should have no roll in them.

### 5.3 Combat

Not a subsystem. A fight is a run of checks against a hostile entity, which carries
`threat` 1–5, its own HP, and a descriptor. The player's HP is the pressure and the
ledger's damage bands are the maths. A fight is fled, talked out of, or cheated
through exactly as readily as it is won, because they all resolve the same way.

### 5.4 Death

No game over. On HP ≤ 0 the server:

1. Freezes the scene and marks the turn `death`.
2. Moves the character to the nearest known healing site — an infirmary, a temple,
   a med-bay, a back-alley doctor. If none is known, the GM is asked to invent one
   and it is added to the map permanently.
3. Applies the cost: **−25% currency**, **−10% of XP** (never below the current
   level's floor — you cannot be demoted), all conditions cleared, HP restored to
   half. Inventory: quest-critical items always kept, one random non-critical item
   lost — and *placed where you died*, so it can be gone back for.
4. Writes an event so the world remembers. NPCs who saw it should know.
5. Asks the GM for a short waking-up scene.

All five steps are Swift. The GM narrates the aftermath; it does not decide any of it.

### 5.5 XP

Awarded by the server, not the GM, so it cannot inflate: a solved problem (25), a
significant discovery (15), a survived fight (10 × threat), a quest completed (50 ×
tier), first visit to a new region (20). The GM flags which of these happened in the
delta; the server owns the numbers.

---

## 6. Memory: how the GM stays consistent 200 turns later

### 6.1 The database

**One SQLite file per campaign** — `campaigns/<id>/campaign.sqlite3`. Per-campaign
rather than one shared database, for three reasons: FTS search can never leak facts
from another world into this one, deleting a campaign is deleting a file, and a
snapshot is a single-file copy the SQLite backup API already knows how to make.

| Table | Holds |
| --- | --- |
| `bible` | The §4.1 sections, one row each, revisable |
| `character` | The sheet, one row, plus `conditions` |
| `entities` | **The heart of it.** Every NPC, place, faction, item, creature and organisation. `kind`, `name`, `summary`, `status`, `last_seen_turn`, `importance` 1–3, JSON attributes |
| `entity_facts` | Append-only atomic facts about an entity, each stamped with the turn that established it. Facts are added, never edited — contradictions stay visible |
| `relations` | Directed edges: `subject → verb → object` ("Kestrel · owes money to · the Ivory Hand") |
| `quests` | Title, giver, state (`open`/`done`/`failed`/`abandoned`), tier, notes |
| `inventory` | Item, quantity, `is_quest_item`, notes |
| `turns` | Player input, GM narration, the raw delta, the briefing that produced it, timing |
| `checks` | Every roll: turn, slot, stat, tier, d20, modifiers, DC, margin, outcome |
| `events` | The world's memory of what happened, with participants and location |
| `recaps` | Rolling summaries: per 12 turns, and per chapter |
| `asides` | Questions put to the game master out of character, and its answers (§9.1). Deliberately outside `search` |
| `snapshots` | Rewind points (§8) |
| `search` | FTS5 external-content index over entities, facts, events and narration |

`importance` is what keeps briefings small: 3 is a recurring character who is always
in scope, 1 is a bartender named once. The GM sets it and the server can promote on
re-appearance.

### 6.2 The briefing

Assembled by Swift on every turn, to a **~4,500 token budget**, in this order.
(The original figure was 2,000. Measured against a real game it was below the
floor: the sections that can never be dropped — the rules, the output contract
and the ledger — come to ~2,025 on their own, so the trimmer was discarding the
story recap on turn *two*. See "corrections" at the end of this section.)

1. **The rules block and the output contract** (§7). Fixed, never dropped.
2. **The tone dial**, verbatim from the wizard. "Humour 7/10, grit 3/10…"
3. **The bible digest** (≤120 words) + `rules_of_the_world`.
4. **The character sheet**, complete and exact.
5. **Where we are**: the location entity in full, plus every NPC present.
6. **On the table**: open quests, active conditions, anything unresolved.
7. **Recent turns**: the last 3 verbatim, then the rolling recap of the 12 before,
   then chapter recaps.
7b. **Asides since the last turn** (§9.1), labelled as things that were said
   rather than things that happened.
8. **Recalled context**: FTS5 over the player's input plus the proper nouns in the
   last two turns, top 5 entity records with their facts and relations.
9. **The Outcome Ledger** (§5.2).
10. **The player's input.**

Sections 6, 7, 7b and 8 are the droppable ones, and they are surrendered in a
fixed order — quests, then recalled facts, then the asides, then the recap. An
aside is above the recap in the order for the same reason a quest is: a question
can simply be asked again. The recap goes last because
the world restates a quest and a fact can be retrieved again next turn, whereas a
stretch of story never shown is simply forgotten. **A trimmed briefing says so**,
as a warning on the turn: a briefing quietly missing its recap looks exactly like
a game master with a poor memory, and only the trimmer can tell the difference.

Every assembled briefing is stored on its turn row *and* written to
`campaigns/<slug>/briefings/NNNN.txt`. When the GM contradicts itself, the first
question is *what was it told* — and that is a `cat` away.

**Corrections made during Phase 3, from measurement:** the token budget rose from
2,000 to 4,500 (above), the drop order became an explicit priority rather than
array position (it was positional, and dropped the recap *first* — the opposite of
the intent), and the trimmer began reporting what it removed.

### 6.3 Why FTS5 before embeddings

Keyword search over a database whose rows the GM itself wrote is a much better fit
than it sounds: the GM names things, then later asks about them by name. Embeddings
solve the "that old man in the swamp" problem, where the player's words never match
what was written down — a real problem, but a second-order one, and one that costs a
resident Ollama process on an 8 GB machine. The schema leaves room for a `chunks`
table and SwiftBlade's `Embedder`/`MemoryRanking` port straight in when the recall
misses become annoying enough to measure. See §12.

---

## 7. The turn contract

What agy is required to return: **narration, then one fenced JSON block, nothing
after it.**

```
The lock gives with a sound like a held breath...

(200–400 words of prose)

```json
{
  "check": { "slot": 1, "stat": "guile", "tier": "hard", "what": "picking the vault lock" },
  "narration_summary": "Failed to pick the vault lock; the alarm woke the house.",
  "location": { "id": "loc_ivory_hand_vault", "moved": false },
  "entities": [
    { "op": "upsert", "kind": "npc", "id": "npc_kestrel", "name": "Kestrel",
      "summary": "House guard, insomniac, resents the Ivory Hand", "importance": 2,
      "facts": ["Recognised the player from the docks"] }
  ],
  "relations": [ { "subject": "npc_kestrel", "verb": "suspects", "object": "player" } ],
  "inventory": [ { "op": "remove", "item": "brass picks", "qty": 1 } ],
  "quests": [ { "op": "update", "id": "q_ledger", "state": "open", "note": "The vault is not the way in" } ],
  "conditions": { "add": ["hunted"], "remove": [] },
  "xp_flags": ["survived_encounter"],
  "hostiles": [ { "id": "npc_kestrel", "threat": 2, "hp": 18 } ],
  "suggested_actions": ["Talk fast", "Go out the window", "Fight"],
  "scene_tags": ["night", "indoors", "alarm raised"]
}
```
```

**How the server treats it.** The delta is *proposed*, never trusted:

- Damage, HP, XP and currency are **computed by the server** from the declared
  check and the ledger. Any number in the delta contradicting the ledger is
  overridden and the discrepancy logged.
- Unknown entity ids are created, not rejected — the GM inventing a character is
  the game working. Ids are slugged and deduplicated by name within a campaign.
- Removing an item that isn't held, or completing a quest that doesn't exist, is
  dropped with a warning rather than failing the turn.
- **If the JSON is missing or unparseable**, the narration is still shown and
  still stored; the turn is flagged `delta_missing` and a single repair call is
  made asking only for the block. If that also fails, the turn stands with prose
  only — the game must never lose a scene to a syntax error.

`narration_summary` is what feeds the rolling recap, so the recap is the GM's own
account rather than a re-summarisation of its prose.

---

## 8. Taking a campaign out of the moment

Section number kept, and split rather than renumbered, because §8 is cited from
`AGENTS.md` and from the code.

### 8.1 Rewind

Every turn writes a snapshot before applying its delta — a copy-on-write copy of
the campaign database using the SQLite online backup API already wrapped in
`SQLiteDatabase.Mode.snapshot`. Retention: **every turn for the last 20, every
10th turn for the last 200, every chapter forever.**

Rewind is deliberately **out of character**: a small control in the side panel, not
a spell, not a time-travel mechanic. It is for when the GM misreads an instruction
or a scene goes sideways — a debugging tool for a story. Rewinding shows what will
be discarded and asks for confirmation.

### 8.2 Export and import

Three scopes, because they answer three different wishes:

| Scope | Carries | For |
| --- | --- | --- |
| **Campaign** | Everything: bible, character, entities, facts, relations, quests, inventory, turns, checks, events, recaps | Moving a game to another machine, or keeping it before an experiment |
| **World** | The bible sections, `character_options`, the tone dial, and the entities seeded at approval — no character, no turns | Playing the same world again as somebody else |
| **Character** | The sheet, the four stat values, and the prose fields: origin, profession, background, appearance, motivation, backstory | Playing the same person somewhere else |

**A JSON envelope, not the SQLite file.** Shipping the database is one line and
the wrong artefact: it is opaque to the player, it version-locks the import to the
exact migration that wrote it, and it cannot express a partial scope at all — a
world export is a *subset*, which a file copy has no way to be. The envelope
carries a schema version and the scope, and an importer that does not recognise
the version says so rather than guessing.

**An import is a browser upload, so nothing in it is trusted.** It goes through
the same bounding as every other number arriving from a client: stats clamped and
summed against the pool, tone clamped to 0-10, HP recomputed from the formula
rather than read, level derived from XP. A slug in the file is a suggestion —
`Slug.unique` picks the name it actually lands on, exactly as a derived slug does
today. An import can only ever create a campaign; it never writes into one that
already exists, so there is no merge to reason about and no way to corrupt a game
in progress.

**An imported character arrives as a draft, not as a fact.** This is the sharp
edge, and the reason the character scope is not simply an insert. The stat *keys*
never change (§5.1), so the four numbers carry into any world cleanly — but
"Prohibition-era fixer" is not a profession the shire has heard of, and
`character_options` is generated per world and creation offers nothing else,
which is the whole mechanism keeping a magic-wielding gnome out of 1920s Chicago.
So an imported character lands **on the character wizard, pre-filled**: the name,
motivation, appearance and stat spread come across as typed, and origin,
profession and background are offered against *this* world's options with the
imported values shown as what they were. The player reconciles it. The invariant
survives, and the thing the player actually wanted — this person, here — is what
they get.

A world import is the mirror: it skips creation entirely and lands on the
character wizard with the world already approved, because a world that was
already refined has nothing left to review.

---

## 9. Interface

Reusing SwiftBlade's SPA conventions: vanilla JS, one stylesheet, SSE, no build step.

```
┌──────────────────────────────────────────────┬──────────────────────┐
│  Ravensmoor · The Ivory Hand's cellar        │  KESTREL'S LUCK      │
│                                              │  Level 3 · 1,240 XP  │
│  The lock gives with a sound like a held      │  ▓▓▓▓▓▓▓░░░ 31/44 HP │
│  breath, and then the house wakes up...      │                      │
│                                              │  Might  5  Charm  6  │
│  ─ Guile · hard · failed by 1 ──────────     │  Wits   7  Guile  8  │
│                                              │                      │
│  (scrolling narrative, newest at the bottom) │  ⚑ hunted            │
│                                              │  ────────────────    │
│                                              │  INVENTORY (6)       │
│                                              │  brass picks ×2      │
│                                              │  the forged ledger ★ │
│                                              │  ────────────────    │
│                                              │  QUESTS              │
│                                              │  ▸ The Ivory Ledger  │
│                                              │  ────────────────    │
│                                              │  HERE: Kestrel       │
├──────────────────────────────────────────────┤  ────────────────    │
│ [Talk fast] [Out the window] [Fight]         │  ⟲ rewind  ⚙ campaign│
│ > _                                          │                      │
└──────────────────────────────────────────────┴──────────────────────┘
```

- The **prose column** is the game. Markdown-rendered through `markdown.js`, with
  the check result shown as a thin rule beneath the scene rather than a popup — the
  dice are visible but never interrupt.
- The **side panel** is pushed over SSE as the delta applies; a changed value pulses
  briefly. It exists so that "what am I carrying" never costs a turn.
- **Suggested actions** are the GM's three offers, rendered as buttons that fill the
  input rather than submitting it — a prompt, never a menu. The free-text field is
  always the real interface.
- A **campaign menu** for switching worlds, and the world bible readable in full at
  any time.
- **Four things readable in full from the panel foot**, all of them dialogs over
  the game rather than screens away from it: the world, the campaign list, **your
  character** and **the story so far**. The panel is a glance — level, HP, four
  stats, what is in the bag — and it is deliberately too small to hold who this
  person is. Origin, profession, background, motivation, appearance and backstory
  are all on the `character` row already and none of them reach the browser; a
  player several weeks away from a campaign has forgotten them, and so has the
  panel.
- **"The story so far"** is the rolling recap read back to the player. It is the
  same text the briefing already assembles for the GM (§6.2 §7) — the recap of
  finished turns and the chapter summaries, newest last — shown rather than
  regenerated. Making it its own model call would put a second account of the
  story in the world, which could disagree with the one the GM is being told;
  showing the briefing's own memory means what the player reads is exactly what
  the game master knows. It costs nothing, it cannot drift, and it doubles as the
  only honest way to see whether the recaps are any good.
- **Two ways out, held apart from the four ways to read.** The panel foot's four
  dialogs are all *about* the game; leaving it and reaching Settings are not, so
  they sit behind a divider. Settings returns to wherever it was opened from,
  because checking a number must not cost the player their scene.
- Whilst agy is thinking, `text_delta` chunks stream a faint live monologue, exactly
  as SwiftBlade does — a turn takes seconds and silence feels like a hang.

### 9.1 Addressing the game master

A line beginning **"Game Master,"** — or `GM`, `DM`, `OOC`, "out of character" —
is a question, not a move. The game master answers it and **nothing happens**:
no time passes, nobody acts, no dice are rolled, the turn counter does not move.
Someone about to strike is still about to strike; someone waiting for an answer
is still waiting, and this was not it.

This exists because the alternative is worse than not asking. *"How big is the
box I just found?"* typed as an ordinary turn spends a turn, and the game master
— correctly, under the turn contract — has the room react to a question the
player never meant anyone in it to hear.

Four decisions make it work:

- **The rule is on the server and nowhere else.** Whether a line advances the
  story is a mechanical decision, and this design does not let the model make
  those (§5). `Aside.question` is the whole rule; the browser is told the answer
  in the response's `kind` and never works it out. The address must be leading
  and followed by a boundary, so "GM, is the door locked?" is a question and
  "Gmork the troll swings at me" is a turn.
- **An aside is testimony, not record.** It is stored in its own table, never in
  `turns`, and deliberately **not** indexed in FTS. An entry there would put a
  sentence the game master said *about* the world into a later briefing under a
  heading that means "established earlier; keep it consistent".
- **It is quoted back once, then falls out.** The next turn's briefing carries
  the asides taken since the last one, framed as things that were *said* and did
  not happen, so the game master cannot contradict an answer it gave a minute
  ago. After a real turn they leave the briefing and stay in the record. Quoting
  them forever would make an aside a second, permanent story channel.
- **No dice are drawn.** The deck is a sequence; a draw here would shift every
  roll after it, so asking a question before kicking a door would change what
  the door did. A player must never be able to feel that a question cost them
  something.

---

## 10. Build phases

Each phase ends somewhere it is safe to stop.

| Phase | Delivers | Done when |
| --- | --- | --- |
| **0 · Foundation** | Package skeleton, the §2 harvest, `doctor`, `--data-root` on every command | ✅ Done |
| **1 · The world in a file** | Full schema, stores on the `BlockingQueue` pattern, FTS5, entity/fact/relation CRUD, campaign create/list/delete | ✅ Done |
| **2 · The turn engine** | Briefing assembly, the Outcome Ledger, the agy call, delta parse → validate → apply, dice log, XP, death | ✅ Done — and it did prove the design; three mechanics bugs surfaced only by playing |
| **3 · Creation flows** | The wizard, bible generation, the refinement loop, character creation, the opening scene | ✅ Done — noir, comic fantasy, deep-sea horror and weird west all built and played |
| **4 · The service** | Hummingbird server, auth, SSE, REST surface, campaign switching | ✅ Done |
| **5 · The interface** | The §9 SPA — prose column, live panel, suggestions, bible viewer, wizard screens | ✅ Built. Every request sequence the UI makes has been walked end to end against the live service; a visual pass in a real browser is still outstanding |
| **6 · Continuity** | Snapshots, rewind UI, rolling recaps, chapter summaries, retention, and the two panel controls that read them back — **your character** and **the story so far** (§9) | ✅ Done. Folds run inside the turn gate; rewind restores through the live connection and reports what it cost; the panel foot now opens four dialogs and survives on a phone |
| **7 · Deployment** | LaunchAgent, `deploy.sh` adapted, port 6868, backups, Settings page, **export and import** (§8.2) | ✅ Done. Backups run on a schedule that survives a restart; settings are live rather than restart-only; all three archive scopes go out and come back |
| **8 · Asking rather than acting** | Addressing the game master out of character (§9.1), and the two navigation controls the panel foot was missing | ✅ Done and **deployed**. Schema 3 has run on the live campaign; answered end to end against a real game master, and the answer reaches the next briefing and then falls out of it |

**Why the character panel is Phase 6 and not a Phase 5 fix.** It needs nothing
Phase 6 builds — the fields are on the `character` row and it is a presenter and a
dialog. But it and "the story so far" are the same footer, the same dialog
element and the same pass over `Presenters.swift`, and the recap half genuinely
cannot exist until something writes recaps. Splitting them would mean editing the
panel foot twice. The character half has no dependency and should land first
inside the phase, so there is something to look at before the recaps arrive.

**Why export/import is Phase 7 and not Phase 6.** It is the same machinery as
backups and it belongs on the same Settings page — serialising a campaign to a
portable file, and a screen to do it from. Putting it in Phase 6 would mean
building that screen twice.

**Phase 2 before Phase 3** is deliberate, and it is the same instinct that put
SwiftBlade's CLI contracts first: the turn loop is the part most likely to be
subtly wrong, and it can be exercised against a hand-written campaign fixture in
minutes. Creation flows are one-shot calls whose output a human reads and judges —
they are much easier to get right, and much less useful, before there is a game to
play.

### What Phase 6 decided that the plan did not

- **The fold runs at the start of a turn, not the end of one.** It is then
  inside the turn gate, so a fold can never contend with a turn for the one agy
  subprocess the Mini can afford; a service killed mid-fold or a rewind that
  rewrote history is repaired by the next turn rather than leaving a permanent
  hole; and the briefing being assembled already contains what was just folded.
  One turn in twelve carries two model calls — measured at 56 s against 20 s for
  a turn alone — and says so through the monologue.
- **A chapter is four windows, so 48 turns.** Chosen against the briefing rather
  than against the story: it renders the last four recaps, so four is exactly
  where the oldest would start falling off the bottom unread.
- **A recap that cannot be generated falls back to the turn summaries joined.**
  Worse prose, the same facts. A gap in the record is silent and permanent, and
  nothing ever comes back to fill it — this is "nothing fails a turn" applied to
  what a turn is eventually made of.
- **A window folded into a chapter stays in the table and leaves the briefing.**
  Showing both spends the budget saying one thing twice at two resolutions,
  which is the cost folding exists to avoid. A rewind may still want the finer
  grain, so nothing is deleted.
- **Rewind restores through the backup API run backwards into the live
  connection**, not through the filesystem: a file landing under an open WAL
  connection leaves a `-wal` describing pages that no longer exist.
- **The snapshot index is rebuilt after a restore rather than trusted.** The
  `snapshots` table is inside the database being restored, so a rewind rolled
  the list of rewind points back with it — and further than the truth, since a
  row is written after its file is copied and so is never in its own file. The
  files on disk are the record; the table is an index, and an index must not be
  rewound by the thing it indexes.
- **The engine is dropped on a rewind**, because it holds the dice sequence.
  Replaying a rewound turn against the same sequence deals the same roll again,
  which is not a rewind but a slower way to lose the same way twice.

### What Phase 7 decided that the plan did not

- **Settings are live, not restart-only.** `TimeoutSettings` was harvested as a
  locked box for exactly this. The briefing and snapshot values are read when a
  `TurnEngine` is *built*, so cached engines are dropped on a change, and the
  backup scheduler rebuilds its manager on every tick. A settings change that is
  written to `config.json` and then does nothing until the next restart is the
  worst of the three possible behaviours, because it looks like it worked.
- **Every value is clamped and the answer says what was stored**, not what was
  sent. The briefing floor is 2,500 rather than the old 2,000 on purpose: the
  sections a briefing can never drop come to ~2,025 on their own, so a Settings
  page that allowed 2,000 back would silently reintroduce the bug §6.2 records.
  **Raised again to 3,500** when `PRD-MugenMonogatari.md` added a second
  never-droppable section: measured against a realistic world, the floor is 2,001
  tokens for a standard campaign and **2,703 for a Japanese one**, so 2,500 was
  below what one of the two modes cannot drop — the same bug, through a new door,
  eight phases later. One number covers both modes because the budget is global
  configuration and the mode is per campaign, so a setting validated as it is
  written cannot know which campaigns it will meet. Both floors are now measured
  by a test rather than reasoned about, which is what should have happened the
  first time.
- **The credentials sit outside the mutable configuration.** They are checked on
  every request, so hopping onto an actor for a value that cannot change costs
  something for nothing — and splitting them out is what lets the rest of the
  configuration be mutable without the one part that must never be also becoming
  so. The Settings page has no access to them at all.
- **A backup is not a snapshot.** Snapshots are a game mechanic: one campaign,
  one turn, so a scene can be taken back. A backup is operational: every campaign
  at once. Backups deliberately exclude the snapshots — the §8.1 ladder keeps up
  to forty per campaign, and including them would multiply every backup by forty
  to protect data whose only purpose is protecting other data — and the
  briefings, which belong to turns that already happened.
- **Whether a backup is due is a question about the files**, not about a timer.
  A timer started at launch means a service restarted every few hours — deploys,
  reboots, a crash loop — never reaches its own interval and never backs anything
  up at all.
- **An import always creates.** Never writes into an existing campaign, so there
  is no merge to reason about; and a failed import deletes the directory it was
  building, because a half-written campaign appears in the list, opens, and is
  missing whatever the import had not reached.
- **A world archive with no `character_options` is refused at the door.** It
  would import perfectly and then strand the player on a wizard with nothing on
  it, which fails later and says less.

### What Phase 8 decided that the plan did not

- **One route, not two.** `POST /turn` decides whether the line was a question.
  A second endpoint would be a way to play a turn beginning "Game Master," — and,
  worse, a way for a client to insist that a question was a move. `kind` in the
  response says which happened, so the browser reads the answer rather than
  inferring it from which field came back null.
- **An aside gets its own briefing type, not a `Briefing` with an empty ledger.**
  The difference between the two *is* the ledger. A type that could hold one and
  happens not to is a type somebody will eventually read one out of.
- **The absence is the instruction.** The aside briefing omits the ledger and the
  output contract entirely rather than telling the model to ignore them. Either
  one, sitting in front of a model that has spent the whole campaign writing
  scenes, is an invitation to write another.
- **No sheet is broadcast after one.** Nothing on it changed, and pushing an
  identical sheet would make every open tab pulse its values as though something
  had — the interface contradicting the one promise the feature makes.
- **The panel foot wraps on a phone rather than scrolling.** It was
  `flex-wrap: nowrap` with `overflow-x: auto` and the scrollbar suppressed, which
  put its last button — the only way out of the campaign — past the right edge
  with nothing on screen to suggest it was there. A row that has to be discovered
  is a row that is not there. Two rows cost about 30px of prose; one scrolling
  row cost the exit.

### What was found after Phase 8 shipped

- **Nothing had ever checked that a check was recorded.** `checks` held zero rows
  after eighteen played turns, because `OutcomeLedger.render` labels its rows with
  the bible's renamed stats and the delta contract wants the canonical key. The
  game master read `Sinew`, wrote `"stat": "sinew"`, the whole `Check` failed to
  decode, and `resolveCheck` returned silently — a shape indistinguishable from
  the commonest correct outcome, which is a turn with no roll in it. §5.2's design
  was never wrong and was never once exercised in a real campaign.

  Three repairs, one per layer: the ledger prints `Sinew (might)` so reading the
  row and obeying the contract are the same act; `Delta.Check` decodes field by
  field like `Delta` already did, keeping the word it could not read; and a
  declared check that cannot be resolved now warns instead of vanishing. The
  eighteen played turns are left alone — the dice are gone, and inventing rows
  would put fabricated numbers in the one table that exists to hold none.

  The lesson is about tests, not about stats: the fixture has never renamed
  anything, so every green test drove the one path no real campaign takes.

  Turns 19 and 20, the first played after the repair, each put a row in `checks`
  that reconciles exactly against the ledger the game master was handed. It also
  wrote the canonical key having read `Sinew (might)`, and picked `might` for two
  actions that are pure force — so the hint is read without being tripped over.

- **A name was required to do anything to an entity, including the one thing that
  needs only an id.** Found on turn 20, in those same two turns, and found the
  same way — by reading the rows. The game master shut a gate on a patrol it had
  introduced a turn earlier: `{"op": "upsert", "id": "npc_weepers_arch_patrol",
  "present": false}`. Correct, and dropped whole, because `applyEntities` guarded
  its whole body on a non-empty `name` — and presence is precisely the half that
  needs none, since the id names a row already on file.

  Nothing was lost this time, by luck: the same turn moved the player elsewhere,
  and presence is keyed to a location rather than a flag. The case that bites is
  the player standing still while somebody walks out, leaving the `is at` edge
  active so the next briefing puts them in the room and the game master narrates
  someone who left — the contradiction §6.1's presence rule exists to prevent.

  Both findings are the same shape: **a field one operation needs, gating another
  operation that does not**, and both warned in words that read as the game master
  being careless when the server had dropped something it could have applied.

### Known gaps at the end of Phase 7

Worth stating plainly rather than leaving to be discovered:

- **`serve` must be started by hand on a fresh machine.** A new host still needs
  the `install.sh` dance in `AGENTS.md`; the Mini itself survives a reboot.
- **No campaign has yet been played past turn 18.** The chronicler has folded
  one real window — turns 1-12 — and it has been read back into a real briefing
  and then read by a human, who judged the prose to do its job: it tells you what
  you need to know if you are coming back after a long pause. Worth recording
  because it is the only part of the record that has been judged on the thing it
  is *for* rather than on whether it ran. The first chapter fold, at turn 48, has
  still been tested only against fabricated recaps — the arithmetic is covered,
  the prose it produces is not. §13's second acceptance test asks for fifty turns
  and is therefore still unmet.
- **agy reads the operator's own `~/.claude/CLAUDE.md`,** so the game master
  addresses the player by the name that file asks to be called. Listed here as a
  leak since it was found, mid-answer, in a 1920s noir campaign — **and it is not
  one.** The Commander's ruling: in an aside, being addressed by name reads as the
  two of you sitting across a table with the game between you, which is exactly
  what a game master does. The mode that made it worth re-examining is
  `PRD-MugenMonogatari.md`, where the sensei is a second voice that legitimately
  speaks to the player.
  What survives is the sharper half of the rule: **narration is second person and
  has no slot for a name**, so a form of address inside a scene is a voice from
  outside the world and remains wrong. That distinction now sits between the two
  voices rather than between leaking and not leaking, which is where it belongs —
  and it is why the aside and the scene are separate code paths at all. The aside
  briefing's "no form of address" line should come out.
- **There is no restore-from-backup command.** A backup is a directory of
  campaign databases, so restoring one is copying it over the data root — but
  that is a sentence in a document rather than something the software does, and
  the one time it matters is the one time nobody wants to read a document.
- **`isEarly` is the only thing the story dialog says about a half-finished
  window.** Turns since the last fold are listed as their one-line summaries,
  which is honest but reads thinner than the folded prose beside it.
- **The three creation screens have still never been looked at** in a browser.
  Every other screen has.

### What was true at the end of Phase 5

Kept because each of these was the reason for a Phase 6 decision:

- Nothing wrote rolling recaps. The `recaps` table existed and the briefing read
  it, and that was never the same as done — the briefing's own filter dropped a
  fresh recap on the floor, and could not be seen to until something wrote one.
- No rewind, though `SQLiteDatabase` already had the online-backup call.
- The interface had never been looked at. Two layout bugs and three wording
  problems came back the first time it was.

---

## 11. Risks

**The GM narrates a state change it doesn't declare.** The prose says you took the
sword; the delta doesn't. The database drifts from the story and the player believes
the story. *Mitigation:* the delta contract is stated in every briefing with examples;
the panel shows state live so drift is visible within one turn; rewind fixes it. A
periodic audit pass — asking the GM to reconcile the last chapter's prose against the
inventory — is a Phase 6+ option if this proves common.

**Tone drift.** Turn 5 is funny, turn 60 is grimdark. *Mitigation:* the tone dial is
numeric and appears verbatim in every briefing, and the stateless design means turn
60 is briefed exactly as firmly as turn 5. This is the single strongest argument for §3.

**Latency.** A stateless turn re-processes ~2,400 tokens in practice, against a
4,500 ceiling. Measured: 10–18 seconds per turn. *Mitigation:* the budget is
enforced; the live monologue streams; the panel and input stay responsive. If turns
land above ~20 seconds, the first lever is briefing size, the second is prompt
caching, which is only available on the API path (§12).

**Invented consistency.** The GM confidently reuses a name for a different person.
*Mitigation:* entity ids are supplied in the briefing for everything in scope, and the
delta must reference them; a new name matching an existing entity is deduplicated at
apply time.

**agy timeouts and TCC.** Inherited and already understood: two deadlines, orphan
sweeping, the data root outside iCloud Drive. A failed turn is recorded, not vanished.

**8 GB of RAM.** One agy subprocess at a time, enforced by `TurnGate` with a cap of
one. Ollama stays out until §12 says otherwise.

**The world grows without bound.** 500 turns of entities is a large briefing candidate
set. *Mitigation:* `importance` tiers, `last_seen_turn` decay, and a hard cap of 5
recalled entities regardless of match count.

---

## 12. Deliberately deferred

- **Semantic recall.** Port `Memory/Embedder.swift`, `MemoryRanking.swift` and the
  chunk tables when FTS5 recall misses become measurable. `RecallBenchmark` gives the
  measuring stick.
- **Illustrations.** A scene image per chapter via the nanobanana MCP, cached to disk.
  Cheap to add against the existing schema; adds latency and files, and is worth
  nothing until the prose is good.
- **The API path.** If latency or narration quality disappoints, `Backend.swift` is
  already a protocol with a registry. A `ClaudeAPIHandler` alongside `AgyHandler`
  would bring prompt caching (the briefing's fixed prefix is ideal for it) and native
  tool use — at a metered cost per turn. The game logic would not change.
- **Multiplayer, party members as real entities, a rendered map, mobile layout,
  campaign export as a readable novel.** Now with a reason to exist beyond
  novelty: the first chapter recap was read and judged good *at recall* and
  deliberately unliterary — dense, comma-chained, built for getting going again.
  That is the right shape for a recap and the wrong one for reading, so the prose
  version is a separate artefact rather than a change to the chronicler, whose
  output the game master also reads. The novel is not §8.2 and does not
  overlap with it: §8.2 exports a campaign so it can be *played* elsewhere and
  read back by this code, and a novel is prose for a human, which is a
  presentation problem with no import side.

---

## 13. Acceptance

Infinite Adventure is finished, for v1, when:

| | | |
| --- | --- | --- |
| 1 | A world and a character can be created from scratch in under ten minutes, and the character could not plausibly exist in a different world's setting. | ✅ Four worlds built end to end; `character_options` is generated per world and creation offers nothing else |
| 2 | A 50-turn campaign holds together: names, places, grudges and promises all survive, and the GM refers back to something from turn 4 without being prompted. | ⏳ **The one still open**, but no longer only on paper. One real window (turns 1-12) is folded, read back into a real briefing, and judged good prose by a reader coming to it cold. Nothing has been played past turn 18, and the chapter fold at 48 has never been seen |
| 3 | Every number that mattered can be accounted for from the `checks` and `events` tables. Nothing was fudged. | ⏳ **Reopened, and now half shown.** It was ticked for five phases on a table holding **0 rows after 18 played turns**: the ledger labelled its rows with the bible's renamed stats, so every declared check failed to decode and was dropped in silence. Fixed — rows read `Sinew (might)`, a check survives a bad field, an unreadable one warns. Turns 19 and 20 each recorded a check that reconciles exactly against the briefing the GM was given (`18+4` vs DC 14 → `+8`, matching the row's `SUCCESS +8`). Both succeeded and neither was an attack, so the FAIL branch and the damage bands remain unwitnessed in the record |
| 4 | Death happens, costs something, and the story continues. | ✅ `Progression.die`, tested and played |
| 5 | The service comes back after a reboot of the Mini with the campaign exactly where it was, and the browser reconnects from any machine on the LAN. | ✅ LaunchAgent, and the campaign is on disk rather than in a context window |

**Number 2 is not a coding task.** It needs a long game played, which is why the
gaps list above says plainly that the first chapter fold at turn 48 has never
produced prose anybody has read. Everything up to that point is exercised; past
it, the arithmetic is tested and the writing is not.

**Number 3 is why this table should be read with suspicion.** It was ticked for
five phases on the strength of the design being correct — the ledger *does*
pre-resolve every check before the game master writes, and the code *does* store
every roll, modifier and DC. Both sentences were true and the table was empty,
because nothing had ever asked whether a row arrived. A criterion about what the
record contains can only be met by looking in the record; satisfying yourself that
the code which writes it is right is a different claim, and this document made it
while calling it the other one. The same reading applies to 1, 4 and 5.
