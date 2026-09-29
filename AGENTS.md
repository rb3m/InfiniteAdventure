# AGENTS.md — Infinite Adventure

Orientation for anyone, human or AI, picking this up. High-level by design: read
this, then go to the file that matters. `PRD.md` holds the full plan and the
reasoning behind every decision here.

## What it is

An AI-run text RPG. You create a world by answering questions, create a character
that fits it, and play — free text, go anywhere, do anything. **agy** is the game
master, driven as a CLI subprocess exactly as SwiftBlade drives it.

The one architectural fact everything else follows from:

> **The model is the narrator, not the database and not the referee.**

Every fact worth keeping is in SQLite. Every number that decides an outcome is
computed in Swift. agy reads a small assembled briefing and writes prose, then
declares what changed in a JSON block — which is **proposed, never trusted**.

## Status: eight phases and a second game mode, all deployed

Phase 0 harvested the reusable half of SwiftBlade and got `doctor` finding the agy
binary. Phase 1 built the schema and the stores. Phase 2 built the turn engine.
Phase 3 built creation. Phase 4 put it behind HTTP and Phase 5 built the browser
interface, so **the whole game is playable from any machine on the LAN**:

```sh
./.build/debug/infinite set-password       # once; the service will not start without one
./.build/debug/infinite serve --port 6868
# then open http://<mini>:6868 in any browser on the LAN
```

The terminal path still works and is still the fastest way to try something:

```sh
swift build
./.build/debug/infinite create chicago        # world -> character -> opening scene
./.build/debug/infinite play chicago -v
```

Creation is three model calls — draft the bible, refine it as often as you like,
outfit the character — and it is resumable at every step, because a browser closes
and it spans several minutes. `campaign.stage` is the marker.

Two very different worlds have been built and played end to end: a 1920s noir port
(Gilded Basin, money called Clams, stats renamed Muscle/Smarts/Charisma/Moxie) and
a comic fantasy shire (Piddlewick Basin, Brawn/Gumption/Blarney/Chicanery, a
monocled philosopher goat). Same code, no shared assumptions.

A turn takes 10–18 seconds against a briefing of roughly 1,500 tokens. Continuity
holds: characters, keys, debts and grudges survive across turns because they are in
the database, not in a context window.

Phase 6 added the two things that make a *long* campaign work: the record folds
itself, and a bad turn can be taken back. A window of 12 turns is folded into one
recap, four windows into a chapter, at the **start** of a turn rather than the end
of the one that completed the window — inside the turn gate, so a fold and a turn
can never want the one agy subprocess at once. Every turn copies the campaign
database first, and `PRD.md` §8.1's ladder thins the copies out behind it.

Phase 7 finished the deployment half: scheduled backups of every campaign, a
Settings page whose numbers take effect without a restart, and export/import in
three scopes — a campaign as a save file, a world to play again as somebody else,
a character to play again somewhere else.

Phase 8 added the thing that makes a scene survivable: you can address the game
master directly and it will **answer without the story moving**. A line beginning
"Game Master," (or `GM`, `DM`, `OOC`) is a question, not a move — nobody acts, no
time passes, no dice are drawn, the turn counter stays where it was. It also gave
the panel foot the two controls it was missing: the way out, and Settings.

**All eight phases are live on the Mini** at http://<server>:6868, merged to
`main` and pushed.

This paragraph said for three weeks that Phase 8 was built but not deployed. It
was wrong: the deploy went out four minutes after the Phase 8 merge, and the
sentence was simply never corrected. Checking cost four commands and is worth
preferring to any claim made here — the machine is the record, this file is a
description of it:

```sh
ssh m1 'ls -la ~/Applications/InfiniteAdventure'          # when the binary shipped
md5 -q Web/index.html && ssh m1 'md5 -q ~/Applications/InfiniteAdventure/Web/index.html'
ssh m1 'sqlite3 "$HOME/Library/Application Support/InfiniteAdventure/campaigns/demo/campaign.sqlite3" "PRAGMA user_version;"'
curl -sf http://<server>:6868/api/health
```

The backup scheduler took its first backup within a second of the service coming
up, which is the "ask the disk, not a timer" rule working on its first real
restart.

Schema migration 2 was exercised three ways before the deploy rather than
discovered afterwards: by hand against a copy of the live campaign, then through
the deployed binary opening that copy for real, and only then left to run on the
live one. It ends at `user_version = 2` with every turn intact and
`PRAGMA integrity_check` clean. The pre-deploy copy is on the Mini at
`~/InfiniteAdventure-pre-phase7-<stamp>`.

**Migration 3 has run on the live campaign** and ended where it should. `demo` is
at `user_version = 3` with the `asides` table present, all 18 turns, 23 entities
and 35 facts intact. Before it ran it had the same two rehearsals as migration 2:
a version-2 database wound back by hand, then opened by the binary for real.

## MugenMonogatari (無限物語) — built, merged and live

A second **game mode**, merged to `main` and **deployed on the Mini**. All seven
milestones are done.

**Migrations 4 and 5 have run on the live campaign**, and they had the full three-way
rehearsal migrations 2 and 3 got — plus a fourth step worth keeping:

1. Each migration run separately against a copy of the live campaign, pulled through
   the backup API, during the milestone that wrote it.
2. Both together, 3 → 5 in one pass, against a fresh copy using the **release**
   binary — the one that was about to ship, not the debug one that wrote them.
3. That migrated copy **served**, and its sheet, history, story and glossary routes
   all fetched, because a database that migrates is not the same claim as a database
   the application can still read.
4. Then the live one, **with the service stopped**, so the CLI was the only writer
   rather than racing whatever the browser happened to ask for.

It ends at `user_version = 5`, `integrity_check` clean, with all 20 turns, 25
entities, 35 facts, 2 checks and 1 recap intact and `demo` still a `standard`
campaign — which is `PRD-MugenMonogatari.md` §9's claim, checked on the one database
that would have mattered.

The pre-deploy copy is on the Mini at `~/InfiniteAdventure-pre-mugen-20260929-0454`,
taken with the service stopped for the `-wal` reason in the traps below. Its
`campaign.sqlite3` is 417 KB with a 0-byte `-wal` beside it, which is what a clean
stop looks like and what makes the copy worth having.

**The migration fires when a campaign is first opened, not when the service starts.**
Deploying and then checking `user_version` immediately shows the *old* number and
looks like a failed migration; nothing has asked for a campaign yet. `infinite
campaigns` is the way to make it happen on purpose — which is most of why that
command opens every store.

Same schema, store, turn engine, ledger, rewind and export; what changes is that
the narration is Japanese at a JLPT level the player sets and can raise
mid-campaign, each turn's vocabulary reaches the panel, and what the player wrote
is corrected out of band. `PRD-MugenMonogatari.md` holds the plan, the four
decisions taken with the Commander, and the risks.

**M1 is done** — the mode and the level exist:

- **Schema migration 4.** `mode` and `jlpt_level` on `campaign`, `corrections` on
  `turns`, and a `glossary` table that is deliberately outside FTS. Exercised
  against a copy of the live 20-turn campaign taken through the backup API: it
  lands on `user_version = 4`, `integrity_check` clean, every turn, entity and
  check intact, and `mode` defaulting to `standard` so nothing had to be
  backfilled.
- **`JapaneseLevel.swift`** holds the whole of what a level means — grammar
  ceiling, kanji range, sentence length, furigana rule, vocabulary count — as
  data in one file rather than prose inside a prompt, for the reason the tone dial
  is a set of numbers.
- **The mode is picked first** in both wizards, because it is the only answer on
  that screen that cannot be changed afterwards. The level beside it can be
  changed whenever, which is the point of the mode.
- Verified end to end against a real `agy`: `POST /api/campaigns` with
  `"mode":"japanese"` wrote the row at version 4, and `infinite campaigns` reports
  `japanese N4`. The bible it drafted was entirely English, with names like
  `Mickey "Tallow" Coyle` — correct for M1, and a good picture of what M2 is for.

**M2 is done** — the game master speaks Japanese:

- **The `language` section** goes in beside the tone dial, because it is the same
  kind of instruction, and it carries **no `dropOrder`** so the trimmer can never
  take it: a briefing that loses it produces a scene in English, which is not a
  thinner turn but the wrong game.
- **`Delta.Language`** parses the vocabulary and the corrections, field by field at
  every level, so one unrecognised `kind` costs the kind and not the word.
- **A word count does not survive the trip into Japanese.** There are no spaces, so
  "250 words" is a number the model has to invent a way to measure. Japanese scenes
  are specified in characters, narrowing at the low levels because a scene of
  one-clause sentences says as much in fewer of them.
- **The budget floor rose from 2,500 to 3,500**, because a second never-droppable
  section walked straight back into the bug §6.2 records. Measured, not reasoned:
  the never-droppable floor is **2,001 tokens standard, 2,703 Japanese**, so 2,500
  was below what one mode cannot drop. A test now measures both and asserts they
  fit, so a third section cannot do this again quietly.

Demonstrated against a real game master, on the hand-written fixture at N5 and
then at N2:

```
N5:  ここは[川|かわ]のそばの[店|みせ]、ドラウンド・チャンドラーです。
     [外|そと]で[黒|くろ]い[水|みず]の[音|おと]がします。

N2:  カウンターに滑り出された黄ばんだ[羊皮紙|ようひし]には、青いインクで奇妙な
     [紋章|もんしょう]が記されている。……特殊な[符丁|ふちょう]に違いなかった。
```

One clause and furigana on every kanji at N5; multi-clause, `～に違いなかった` and
`～つつ` — both named in the N2 block — and readings only on the rare kanji at N2.
Raising the level mid-campaign showed up in the very next briefing file, which is
what M2 was for. The `kind` field separated ランプ (`loanword`) from
ドラウンド・チャンドラー and アイヴォリー・ハンド (`coined`, and in katakana), which is
§6.4 working: script alone cannot carry that, because ベッド is katakana and real.

A correction came back in the register the Vault's teaching role asks for — what
the *parts* are doing, not merely what to write:

> **wrote** 紙が読みます · **should be** 紙を読みます · *grammar*
> が marks the subject, so 紙が読みます sounds like "the paper reads". 読む is
> transitive, so を marks the paper as its object.

And correct Japanese came back as `severity: "fine"` with a nuance note rather than
a correction, which is what stops the interface lecturing somebody who was right.

**Found by playing it:** on the opening scene there is no player input — it is
`TurnEngine.play("")` — and the game master corrected the *prompt*, returning a
note on "Open the scene." as though the player had written it. The briefing now
says there is nothing to correct on that turn.

**Not yet stored.** M2 parses the language block; nothing writes it. The
`corrections` column and the `glossary` table are still empty after a played
Japanese turn, by design — M3 stores the vocabulary and M5 the corrections.

**M3 is done** — the words are kept, and they reach the panel:

- **No `turn_vocabulary` join table, deliberately.** A word belongs to the glossary
  once and is met many times, so the normalised shape is a row per appearance — and
  nothing asks the question it would answer. The panel wants the turn just played
  (`last_turn = n`) and the glossary wants where a word was first met
  (`first_turn`); both are columns already there. What is given up is "which words
  did turn 5 teach" *after* one of them reappears on turn 40, and no screen asks it.
- **Filed by `TurnEngine`, not `DeltaApplier`.** The applier decides whether to
  believe a claim about the world, and a word list makes none. The engine is also
  the one place that already knows the mode, which is what stops a standard
  campaign whose game master volunteered a language block from accumulating a
  glossary nobody asked for.
- **`times_seen` counts turns, not mentions** — the number a player would recognise
  as "how often have I seen this". The meaning and kind are overwritten by the newer
  sighting, being a later judgement made with more of the story in view; `first_turn`
  never moves, as the only field here recording something that cannot happen twice.
- **A word with no writing or no meaning is dropped.** An entry the player cannot
  read or cannot learn from is not vocabulary, and this is a study aid before it is
  a log.
- **The briefing asks for reuse.** The glossary's twelve most-met words go in as an
  `ALREADY TAUGHT` line — coinages excluded, because telling the game master to
  reuse its own inventions tightens the story around them rather than around the
  player's Japanese.

It works, against a real game master on the fixture. Two turns produced nine words,
and the panel for turn 2 showed only turn 2's four. The taught-words line then did
its job: told `運河・鯨油・滴る・ランプ`, the next scene reused 運河, 鯨油 and ランプ
rather than reaching for synonyms. That is the glossary steering the story for about
forty tokens.

**The panel was looked at in a real browser, and two things came back:**

- The glossary total sat beside the heading as `今回の語彙 (48 SO FAR)`, which reads
  as a claim that this scene taught forty-eight words. This turn's count is beside
  this turn's heading now, and the total is its own line.
- The block was last in the panel, under the inventory and the quests. In this mode
  the words are what the player came for, and the panel is read top-down — putting
  them below a full bag puts the point of the mode below the fold. It sits directly
  under the conditions now.

Measured rather than eyeballed, for one that turned out **not** to be a bug: the gap
between the conditions and the block is 18px against the panel's own 17.6px
`row-gap`. It reads tight because `⚑ hunted` is a short line above a small uppercase
heading, and it is spaced exactly like every other block. Left alone.

**Known gap for M7:** at phone width `.panel-block { display: none }`, so the
vocabulary is not on screen at all — measured, not assumed. That is the existing
behaviour for every panel block, and it is a worse trade in this mode than in the
standard one, where `AGENTS.md` already argues that "what am I carrying" must never
cost a turn. What a phone should show here is a design question for the interface
pass rather than a bug to patch now.

**The harness in "Looking at the interface without playing a turn" needs one
correction:** a `file://` page cannot load `app.js`, because ES modules are blocked
by CORS on that origin — which is why the note there describes hand-filling the DOM
instead. Serving the scratch copy over `python3 -m http.server` and pointing headless
Chrome at `127.0.0.1` runs the **real** `app.js` against the **real** stylesheet,
with `window.fetch` stubbed in an inline script before the module tag. That is
strictly better than hand-filling, and it is how both findings above were caught.

**M4 is done** — the readings sit over the kanji:

- **`[漢字|かんじ]` becomes `<ruby>`, built here and never sent.** The model supplies
  a bracket notation and `markdown.js` writes the tags out of text `escapeHTML` has
  already made safe — the same order bold, links and code have always used. A model
  that writes a literal `<ruby>` still has it escaped and shown, and there is a test
  for exactly that, including an `onerror` smuggled through each half of the
  notation.
- **After the links**, so a real `[label](url)` is already an `<a>` and cannot be
  read as a reading; and neither half may contain a bracket or a pipe, so nothing
  nests and a malformed `[門|` stays on screen as written. Failing visibly beats
  failing silently — a swallowed notation looks like the game master forgot.
- **Inside inline code it stays literal**, because code spans are lifted out before
  any markup is inserted. A scene can quote the notation itself.
- `rt` is set at 0.55em in `--ink-dim`, a little larger and darker than print
  convention. Furigana in a novel is set for a reader who mostly does not need it;
  at N5 every kanji carries one and the reader needs all of them.
- **`user-select: none` on `rt`**, so copying a sentence gives 門を開ける and not
  門とうを開ける. A player pasting into a dictionary is the ordinary case here.
- `.scene p:has(ruby) { line-height: 2.2 }` — ruby adds a storey above the line, and
  only the paragraphs that carry it are loosened. An English campaign's prose is not
  spaced out to make room for something it will never contain.

Verified at both ends against a real game master: an N4 scene rendered **36 ruby
elements** and reads like a book, and an N1 scene came back with **zero** notation
in it. At N1 the vocabulary block is the only place a reading appears at all, which
is the level doing its job rather than the renderer.

### The harness note above is wrong below 500px

`--window-size=390` does not give a 390px page. **Chrome clamps its own window to a
500px minimum**, so the page lays out at 500 and the screenshot is merely *cropped*
to 390 — which looks exactly like prose overflowing its column, and was read that
way here for several minutes. Measured:

| `--window-size` | 390 | 450 | 500 | 600 | 820 |
| --- | --- | --- | --- | --- | --- |
| `documentElement.clientWidth` | 500 | 500 | 500 | 600 | 820 |

The CDP route with `Emulation.setDeviceMetricsOverride` is one answer. The cheap one
is an **iframe**: a wrapper page holding `<iframe width="390" src="index.html">`
gives the inner document a true 390px viewport, and it is same-origin so its
`scrollWidth`, `clientWidth` and computed styles are all readable from the outer
page. That is how the narrow layout was actually checked here, and at a real 390 it
does not overflow: the Japanese wraps, the ruby does not break wrapping, and the
composer stays on screen.

**M5 is done** — what the player wrote is corrected, quietly:

- **Stored on the turn**, in the `corrections` column migration 4 added. A
  correction is about one particular turn's input and has no meaning apart from it,
  which is the argument that gave asides their own table read the other way round.
- **Outside FTS**, like the glossary and the asides, and there is a test that tries
  to recall a word planted in a correction and gets nothing. A sentence about the
  player's grammar under a heading meaning "established earlier here; stay
  consistent with it" is how a game master ends up narrating a note about a particle.
- **Under the player's own line, not after the scene.** The dice go below the prose
  because they are about the prose; a correction is about the line above it. The
  shared treatment is the thin rule, not the position — and it is a rule down the
  *left*, because the dice rule separates a scene from what follows while this one
  attaches to the sentence above it.
- **`severity` is what lets the interface be quiet.** `fine` gets a green rule and a
  ✓ and no correction arrow; `grammar` and `wrong` get the mark and the fix. The
  presence of an entry is not the signal, because a turn written correctly should
  still be seen to have been looked at.
- **`Correction` decodes field by field**, so a severity this build does not know
  costs the severity and not the teaching — the same rule that keeps a check whose
  stat cannot be read.

Played against a real game master at N4, which is where the last one came from:

> **wrote** ドアが開けます · *grammar*
> 開ける is transitive and takes を (ドアを開けます = "I open the door"). が pairs with
> the intransitive 開く (ドアが開きます = "the door opens on its own").

and then, the next turn, written correctly:

> ✓ ドアを開けて、外に出ます。 · *fine*
> Accurate and natural. You correctly used the transitive verb 開ける with を, linked
> the actions with the て-form, and marked the destination of 出る with に.

Worth noticing that the second note is the loop closing: the player applied the
previous turn's correction and the game master said so.

**Found by looking at it, and it would have shipped.** That first correction came
back with **no `should_be`** — the game master offered two valid sentences rather
than choosing, because ドアが開けます can become either ドアを開けます or ドアが開きます
and picking one is guessing at what the player meant. The renderer fell through to
its `else` branch and put the player's *wrong* sentence on screen in the colour that
means "this is the correct one" — the worst thing this component could say. There is
a third branch now: `fix-queried`, underlined rather than struck and dimmed rather
than endorsed, with the note carrying the teaching. Nothing supersedes the sentence,
so nothing strikes it out.

**M6 is done** — you write Japanese, and you can ask how:

- **`先生、` reaches the sensei; `Game Master,` still reaches the referee.** Two
  kinds of aside, because the two questions want opposite briefings. Outside the
  Japanese mode a `先生、` line falls back to the referee rather than being refused:
  in an English campaign that is somebody addressing a character, and the referee is
  who answers about characters.
- **The boundary rule needed nothing written for Japanese.** `先生、どうやって…` is a
  question because the boundary is `、`; `先生は市場で本を読んでいる` is an ordinary
  turn because `は` is a letter. That is the same test that separates `GM, …` from
  `Gmork the troll swings at me`, working in a language it was never written for,
  and it works because Japanese has no spaces and the rule never needed them.
- **A turn must contain Japanese**, and `JapaneseInput` is the whole of that rule —
  one place, on the server, exactly as `Aside.question` is. The test is script, not
  correctness: one kana is enough. A rule that judged *how much* Japanese is enough
  would one day refuse a sentence somebody worked hard on.
- **Romaji is refused too**, which is a considered disagreement with the Vault's
  teaching role rather than an oversight — it offers romaji as an N5/N4
  accessibility option, and accepting it here would mean never learning the kana.
- **A refusal is a 200, not a 4xx.** Nothing failed. The player wrote in the wrong
  language and is being told how to write in the right one; an error status files
  that beside "the turn failed", which is where the things nobody chose go. Their
  words go back into the composer, because making them retype a sentence would be a
  second penalty for the same thing.
- **The sensei briefing carries almost no world at all** — the level, the last
  scene, the words already taught, and nothing else. No bag, no hostiles, no quests,
  no ledger, no contract. Every one of those is scene material in front of a model
  that has spent the campaign writing scenes; it is the argument the aside briefing
  makes about the ledger, pushed one step further.
- **Migration 5** puts `kind` on `asides`, defaulting to `world`. Stored rather than
  re-derived from the question's first word, because the rule lives in
  `Aside.addressed` and a second copy in a `WHERE` clause is a second copy — and it
  would be wrong for every aside already on file the moment an address is added.
  It earns its place in one read: `pendingAsides` is what the *turn* briefing quotes
  back, and a question about particles has no business there.

The whole loop, played at N4 against a real game master:

```
> I open the door and walk outside
  日本語で書いてください。  … ask: start a line with 先生、
  — no turn played, words back in the box —

> 先生、how do I say 'I hide under the counter'?
  カウンターの下に隠れます
  に marks the destination you enter into hiding. 隠れる is intransitive
  ("to hide oneself"), not 隠す ("to hide an object").
  — turn counter unmoved: 1 before, 1 after —

> カウンターの下に隠れます
  あなたは[素早|すばや]く[身|み]をかがめて、カウンターの[下|した]の…
  ✓ fine — you correctly marked the target of the hiding action with に
```

Somebody who could not phrase a move learned how and then played it, without
spending a turn on the lesson. And turn 2's briefing file was checked for the
sensei's question afterwards: it is not in it.

Migration 5 has run against a copy of the live campaign, straight from version 3 in
one pass: `user_version = 5`, `integrity_check` clean, all 20 turns, 25 entities and
2 checks intact, `kind` defaulting to `world`.

**M7 is done, and so is the mode** — the interface, read in a real browser:

- **The glossary dialog** is the fifth thing the panel opens, sharing the one
  `<dialog>` the other four already share. Words newest-met first, each with the
  turn it was first met on — which is what makes it a history rather than a pile,
  and what lets a doubtful gloss be checked against the scene that produced it.
- **The level control sits with the words, not in the panel foot.** The foot is the
  set of ways out and ways to read, and it took a real bug to get its two rows
  right; a dial belongs beside what it governs. Changing it writes the row, records
  a `level` **world event** — the one setting that marks something the player did
  rather than something the service was configured to do — and broadcasts a sheet.
  No engine is dropped, unlike a settings change: the level is read when a briefing
  is assembled, so there is nothing cached to invalidate.
- **Japanese chrome over English, never instead of it.** `ここ Here`, `持ち物
  Carrying`, `あなた You`. The HTML stays the English source of truth and the script
  puts the Japanese in front of it, so nothing is translated twice.
- **Leave and Settings stay English, deliberately.** Everything *about* the game is
  translated; the two ways out are not. They are what somebody reaches for when they
  are lost, and this interface has already paid once for making one of those hard to
  find. There is a test that says so, so it reads as a decision rather than an
  oversight.
- **The phone shows the words.** `.panel-block { display: none }` at narrow widths
  was the right call for every other block and the wrong one for this: it hid the
  point of the mode. The block is shown and *compacted* instead — meanings and
  totals drop away, the writings and readings stay as a wrapping row, and 語彙集
  beside it opens the rest.

Driven with CDP against the live service at N4, at 1280px and at a true 390px, with
`Log.enable` on: **no console errors at either width, no horizontal overflow, 81
ruby elements, and the bag count survived the chrome rewriting its own heading.**

**The three creation screens have now been looked at** — the gap `What is not built
yet` has carried for four phases. The world wizard renders correctly, choosing
MugenMonogatari reveals the six level chips, and nothing overflows. That entry can
come off the list.

Worth recording rather than fixing: on a 390px phone the panel strip now takes about
a third of the screen — vitals, stats, the words, the level row and two rows of foot
buttons — and the prose gets the rest. That is the cost of the previous point, and
the trade the mode asks for; if it grates in real play, the compacted list is the
thing to cut down first.

### The CDP driver

`AGENTS.md` describes this route and nobody had written it down as a file. It is
about sixty lines of Node with no dependencies, and the three things that are not
obvious: `Network.setExtraHTTPHeaders` carries the Basic credentials, because Chrome
will not take them from a URL; `Emulation.setDeviceMetricsOverride` is the only way
to a viewport below 500px, since Chrome clamps its own windows; and `Log.enable` is
the half a screenshot cannot show — it is how you know the page had no console
errors while it looked fine.

## What is not built yet

Stated plainly, because these are the things a reader will otherwise assume work:

- **No campaign has been played past turn 20.** One real window is folded —
  turns 1-12 of `demo`, in 751 characters — and it has been read back into a real
  briefing *and* read by the Commander, who judged it to do the job it exists
  for: it says what you would need to know coming back after a long pause. That
  is the window half of the record demonstrated rather than merely wired up.
  The **first chapter fold lands at turn 48** and has still only been exercised
  against fabricated recaps — the arithmetic is tested, the prose it produces has
  never been seen. `PRD.md` §13's second acceptance test wants fifty turns and is
  the one still unmet.
- ~~**Only a *successful* check has ever been recorded.**~~ **A check has now
  failed on a real turn.** The Commander's first MugenMonogatari campaign, turn 2:
  `charm / standard, d20 7 + 6 = 13 vs DC 14, margin −1, failed`. The FAIL branch
  has run. What still has not is an **attack** — every recorded check in the
  project's history has been a skill check, so the damage bands and
  `Progression.apply(damage:)` remain covered only by tests. `PRD.md` §13's third
  criterion wants a fight that goes badly.
- **Nothing restores a backup.** A backup is a directory of campaign databases,
  so restoring is copying it over the data root — but that is a sentence in a
  document rather than something the software does, and the one occasion it
  matters is the one occasion nobody wants to read a document.
- ~~**The visual pass is partial.**~~ **Done.** Every screen has now been looked at
  in a real browser, the three creation screens included — the world wizard was
  driven with CDP during M7 and renders correctly at 1100px, with the mode chips
  revealing the level question and nothing overflowing. What has *not* been seen is
  the draft-review and character screens under a Japanese campaign's content, since
  creation itself stays in English by design.
- **agy reads the operator's own `~/.claude/CLAUDE.md`,** so the game master
  addresses the player by the name that file asks for. Recorded here for four
  phases as a leak to be fixed; **the Commander has ruled that in an aside it is
  wanted.** Being named when you step out of the story reads as the two of you
  sitting at a table with the game between you, which is what a game master at a
  table does.
  So the remaining rule is narrower and better: **narration is second person and
  has no slot for a name.** A form of address inside a scene is a voice from
  outside the world and is still wrong. The aside briefing's "use no form of
  address" line is now working against its reader and should come out —
  `Briefing.swift`, one line, noted in `PRD-MugenMonogatari.md` §12 rather than
  done quietly in a phase that was about something else.

## The interface

`Web/` is three files and no build step. Deploying it is copying the directory.

| File | Holds |
| --- | --- |
| `Web/index.html` | The whole shell. Six views, shown one at a time — no router |
| `Web/assets/app.js` | State, fetching, rendering, SSE |
| `Web/assets/app.css` | One stylesheet. The narration is serif; everything else stays out of its way |
| `Web/assets/markdown.js` | **The only thing that turns model output into HTML.** Escapes before it inserts |

Six screens: campaign picker → world wizard → draft review and refinement →
character wizard → the game, plus Settings off the picker. The game is a prose column with a live side panel,
free text at the bottom, and the game master's three suggestions as buttons that
**fill the box rather than submitting** — a prompt, never a menu.

The panel foot opens four dialogs over the game — **You**, **The story**, **The
world**, **Rewind** — because the panel is a glance and none of those four fit in
one. They are dialogs rather than screens so that reading who you are never costs
you your place in the scene, and they share one `<dialog>` element: four would be
four places to keep the same close button working.

Behind a divider sit the two controls that are *not* about the game: **Leave**,
back to the campaign picker, and **Settings**. Settings returns to wherever it
was opened from, because checking a number must not cost the player their scene.
The divider is a spacer on a wide panel and a hairline rule on a narrow one —
either way it stops the exits reading as a fifth and sixth way to open a dialog.

Under the composer, one line of prose says that a message beginning "Game
Master," is a question. It is prose and not a rule the script enforces: the rule
lives on the server (`Aside.question`) and nowhere else, which is why saying so
here cannot drift from it.

`Tests/Web/` runs under `node --test` and is wired into `scripts/test.sh`. It
checks the markdown renderer, and it checks the shell and the script against each
other: every `$("id")` the script looks up must exist in the HTML, every class it
applies must be styled, and `innerHTML` must be assigned exactly once, from
`renderMarkdown`. That is the class of bug a bundler would catch for free.

## The HTTP surface

Everything except `/api/health` is behind one password (Basic in, signed cookie
after). All of it has been driven end to end with `curl`, including creating a
world and playing turns from the LAN address.

| Route | Does |
| --- | --- |
| `GET /api/health` | Liveness. The only unauthenticated route |
| `GET /api/campaigns` | All campaigns, newest first |
| `POST /api/campaigns` | Wizard answers in, a **draft** world out. Nothing is written yet |
| `POST /api/campaigns/:slug/refine` | One revision pass over the draft |
| `POST /api/campaigns/:slug/approve` | Writes the world. Seeds regions and factions as entities |
| `POST /api/campaigns/:slug/character` | The character **and** the opening scene, in one call |
| `GET /api/campaigns/:slug` | The last scene plus the sheet, for a reconnecting browser |
| `GET /api/campaigns/:slug/history` | Past turns with their checks, and the asides that sit between them |
| `GET /api/campaigns/:slug/sheet` | The side panel |
| `GET /api/campaigns/:slug/bible` | The world, readable in full |
| `POST /api/campaigns/:slug/turn` | Play — **or ask**, **or be handed back**. "Game Master," is answered without the story moving; "先生、" reaches the sensei; a turn with no Japanese in a MugenMonogatari campaign is refused. `kind` is `turn`, `aside` or `refused` |
| `GET /api/campaigns/:slug/character` | Who you are. Kept off `/sheet`, which is pushed every turn |
| `GET /api/campaigns/:slug/story` | The story so far — the briefing's own recap, read back |
| `GET /api/campaigns/:slug/glossary` | Every word a MugenMonogatari campaign has taught. Empty, not 404, for a standard one |
| `PUT /api/campaigns/:slug/level` | Raise or lower the JLPT level mid-campaign. Records a world event and returns the sheet |
| `GET /api/campaigns/:slug/rewind` | Where a rewind could go, and what each would cost |
| `POST /api/campaigns/:slug/rewind` | Takes the turns back. 409 if that snapshot is gone |
| `GET /api/campaigns/:slug/export` | `?scope=campaign\|world\|character`. A download, named by the server |
| `POST /api/import` | A campaign or world archive in. **Always creates**; never overwrites |
| `POST /api/campaigns/:slug/import-character` | A character archive, offered as a wizard prefill |
| `GET /api/settings` · `PUT /api/settings` | The tunables. Clamped, and the answer is what was *stored* |
| `GET /api/backups` · `POST /api/backups` | List them, or take one now |
| `GET /api/events` | SSE: `scene`, `aside`, `sheet`, `monologue`, `busy`, `problem`, `notice`, `ping`. **No `sheet` follows an `aside`** — nothing on it changed |

## Twenty things found by playing, not by reviewing

Worth reading, because each is now a test and each would have come back. Three of
them are the interface, and they came back the first time anyone opened it in a
browser rather than driving it with `curl` — which is the whole argument for
opening it. Two came back the first time a recap was folded and a world imported
for real. The sixteenth came back from nothing at all — from *reading the tables*
after eighteen turns, which no test and no played turn had ever prompted anybody
to do.

**The game master invented a mistake the player had not made, and taught it.**
Found by reading the rows of the Commander's first MugenMonogatari campaign. On
turn 2 it quoted `お金かない` — か, U+304B, no dakuten — and explained at length that
the player had forgotten the voicing mark. They had typed `お金がない`, U+304C,
correctly. Four of the five corrections in that campaign were sound; this one was
about a sentence that did not exist.

For a study tool this is the worst class of failure there is, and worse than the
inverse: a missed error leaves the player where they were, while an invented one
moves them backwards, and they have no way to tell which they are being given.

The fix is the project's own rule applied to a place it had not reached. **The delta
is proposed, never trusted** — so `TurnEngine.verify` now checks each correction's
`wrote` against what the player actually typed, and drops the ones that quote
something else with a warning naming the phantom. The contract also says the quote
must be copied character for character rather than re-typed from memory.

**And the check very nearly false-positived on its first real test.** A quote came
back as か + U+3099 COMBINING VOICED SOUND MARK where the input held が as one
character — identical text in a different normal form, and indistinguishable at a
glance from the か/が substitution above. Swift compares `String`s by canonical
equivalence, so it passes for free; there is a test for it because it will not
survive anyone moving the comparison onto `utf8` or `unicodeScalars`, and the
breakage would be silent — real teaching dropped as invented.

**A severity nobody anticipated rendered as approval.** A real game master reached
for `"severity": "spelling"` — for もいました where おもいました was meant — which was
not one of the four cases this build knew. It decoded to nil, the presenter defaulted
nil to `fine`, and the interface put a **green tick over a misspelling**, telling the
player they had got right the very thing being corrected.

`spelling` is a case now, because it is a real category and calling it grammar
teaches the wrong lesson about what went wrong. But the rule the fallback encodes is
the general one: **`fine` is the only severity that tells the player they were right,
so it is the only one that must never be guessed.** An unreadable severity defaults
to `grammar` — a correction that says less than it meant, rather than one that says
the opposite.

**`should_be` was never missing; the query was wrong.** Written down because the
wrong conclusion was reported before the right one, and the mistake is easy to repeat:
the stored column holds **camelCase** keys, because `encodeJSON` uses a plain
`JSONEncoder`, while the game master's own delta in `delta_json` holds **snake_case**,
because that is what the contract asks for and `convertFromSnakeCase` handles on the
way in. Querying `json_extract(corrections, '$[0].should_be')` returns null and looks
exactly like a model that will not fill the field in; the key is `shouldBe`. Three
rewordings of the contract were spent chasing a field that was arriving correctly the
whole time.

**Suggested actions were in English, and they fill the composer.** Five turns of
`["Pay the docking fee", "Draw your flechette pistol", …]` in a campaign where a
turn without Japanese in it is refused — so every suggestion was a button that
handed the player something the game would then hand straight back. Not a cosmetic
miss: M6 made it a functional break and nothing connected the two. The language
section says so now, in those terms. They come back as `紙を見ます`・`男と話します`,
short, in ます form, ready to type.

**The ledger asked for one word and the contract wanted another, and nobody
noticed for eight phases.** `OutcomeLedger.render` labels its rows with the
bible's renamed stats, because the renamed word is what makes the right stat
obvious in a world that uses it. So the noir game master read `Sinew` and declared
`"stat": "sinew"` — which is not a `Stat`, so the synthesised decoder threw the
*whole* check away, `DeltaApplier.resolveCheck` returned on its first `guard`
without a word, and the `checks` table held **zero rows after eighteen played
turns**. A declared attack on turn 14 dealt no damage to anybody.

Three things had to line up to hide it this long, and each is worth its own
lesson:

- **The flavour and the wire disagreed in a place where only the model could
  see.** The ledger the GM reads is assembled at runtime from a bible written at
  runtime; no fixture renames anything, so every test drove the one path a real
  campaign never takes. Rows now read `Sinew (might)` and the contract says to
  write the key.
- **A field that will not decode took its whole struct with it.** `Delta` decodes
  field by field for exactly this reason and `Delta.Check` did not, so one bad
  word cost the tier, the target and the intent as well. `Check` has its own
  `init(from:)` now, and keeps the word it could not read in `unreadableStat`.
- **The failure was shaped exactly like the success.** "No check this turn" is
  the commonest correct outcome — most turns should have no roll in them — so an
  unreadable check arriving as a nil was indistinguishable from a quiet turn, and
  `warnings` stayed `[]` on every one of them. A silent `return` in the one
  routine whose whole purpose is that nothing was fudged. It warns now.

The eighteen played turns are left as they are. The dice that would have decided
them are gone, and back-filling `checks` now would put invented numbers in the
only table whose value is that none of them are.

**This is the one finding on the list that is not fully a test.** `DeltaTests`
covers the decode half — a bad stat keeps its check, and the unreadable word is
kept — and `MechanicsTests` asserts the ledger prints the declarable key. What is
*not* covered is the path that actually broke: a bible that renames the stats,
rendered, declared against, and resolved end to end. The fixture has never renamed
anything, which is precisely why eight phases of green tests meant nothing here.
Anyone touching `OutcomeLedger.render`, `Bible.label(for:)` or `Delta.Check`
should assume this bug is still reachable and check the live briefings.

**A name was required to do anything to an entity, including the one thing that
needs only an id.** Found on turn 20, in the first two turns played after the
ledger fix above — and found the same way, by reading the rows rather than the
prose. The game master shut a damper-gate on a patrol it had introduced a turn
earlier and wrote `{"op": "upsert", "id": "npc_weepers_arch_patrol", "present":
false}`: correct, economical, and dropped whole, because `applyEntities` guarded
its entire body on a non-empty `name`. Presence is the half that needs no name at
all — the id was right there, and the row it names was on file.

No harm landed, and only by luck: the same turn moved the player somewhere else,
and presence is keyed to a location rather than a flag, so the patrol's `is at`
edge stayed true where it was. The case that bites is the player standing still
while somebody walks out — the edge stays active, the next briefing lists them in
the room, and the game master narrates someone who left. Exactly what "presence is
explicit, not inferred from mention" exists to prevent.

It resolves by id when there is no name now, and only insists on a name when it is
actually about to *create* somebody. Two warnings instead of one, because "no name
and no such entity" and "no name and no id either" send a reader to different
places. `DeltaApplier.applyEntities`.

The shape is worth more than the fix: **a field one operation needs gating another
operation that does not.** That is the second time in two findings — the stat that
was unreadable took the tier, the target and the intent down with it — and both
warned in words that sounded like the game master had been careless when the server
had dropped something it could have applied.

**A skill check is not an attack.** The game master used the check's `target` field
to mean "who this check is about", so shadowing a man through fog took five HP off
him. Damage now requires an explicit `"intent": "attack"`; naming somebody in a
skill check does nothing to them. `Delta.Check.intent`.

**Anyone present must be fightable.** A clerk introduced without a `threat`
attribute was not in the ledger, so a player who walked up and punched him hit
nothing at all. Everyone in the room is now in the ledger, with a default threat of
1. `TurnEngine.gather`.

**The ledger cannot contain somebody invented this turn.** "Punch the nearest
stranger" creates the stranger and attacks them in one turn, and the ledger was
rolled before either happened. The attack now falls back to the stored entity for
threat and health — the roll, DC and margin still come from the pre-cast ledger, so
nothing about the *outcome* is decided after the fact. `DeltaApplier.resolveCheck`.

**A derived slug collided with an existing campaign.** With no name given, the
slug came from the genre — so a second "weird west" campaign landed on the first
one's directory and was refused as already having a world, which reads as the game
declining to let you play a genre twice. Derived names now take the first free
variant (`weird-west-2`); a name the player *typed* is still respected as-is,
because renaming that would put their campaign somewhere they did not ask for.
`Slug.unique`.

**Creation was not resumable in a browser.** The draft world lives in memory until
approved, which is right — an abandoned creation should leave nothing behind. But
a campaign already at the `character` stage has a world that was invented, refined
and approved, and closing the tab stranded it with no way back. `GET
/api/campaigns/:slug/creation` hands the options back from the stored bible.

**Addressed events lost the live monologue.** Inherited from SwiftBlade, whose hub
routes each event to one client because it runs many conversations at once. Here
there is one player and one game, and the first `curl` test watched a whole turn
in silence because the tab holding the SSE stream had a different client cookie
from the one that posted the turn. The hub is now **broadcast-only** with a single
replay buffer — the failure is removed rather than documented. `EventHub`.

**The token budget was below its own floor.** The PRD specified 2,000; the sections
that can never be dropped — rules, contract and ledger — come to ~2,025 on their
own. So the trimmer was discarding the story recap on turn *two* of a real game,
and whether it did depended on how many people happened to be in the room. The
budget is now 4,500 (a real turn measures ~2,400), the drop order is an explicit
priority rather than array position — it was positional, and dropped the recap
*first*, the opposite of the comment above it — and **a trimmed briefing now says
what it lost**, because silence there is indistinguishable from a forgetful game
master. `Configuration.Briefing.tokenBudget`, `BriefingBuilder.Section`.

**`hidden` loses to an id.** `<div id="boot" hidden>` stayed on screen over the
whole game, because `hidden` is a UA stylesheet rule with the specificity of a
type selector and `#boot { display: grid }` outranks it. Nothing about this is
visible in either file on its own — the HTML says hidden, the CSS says grid, and
only the cascade says which wins. Both elements the script toggles now restore
the attribute explicitly, and the test asks the general question: if the script
sets `.hidden` on an id the stylesheet gives a `display`, there had better be an
`[hidden]` rule.

**The page scrolled, not the scene column.** `#view-play` is a 100dvh grid with a
scrolling column and a fixed composer, and it still scrolled as a page and took
the input off the bottom of the screen. Two causes, both invisible until content
was long: the grid had no explicit row, so its single implicit `auto` row grew to
fit whatever the panel held; and a grid item's automatic minimum size is its
content, so `.prose` and `.panel` pushed the grid open from the inside regardless.
An explicit `minmax(0, 1fr)` row and `min-height: 0` on both children. The scene
column is the only thing that scrolls now, which is the rule the layout was
always trying to state.

**The panel foot scrolled away under a full bag.** The way out of a campaign and
the world bible live in the panel foot, and the panel is its own scrolling
element — so two dozen items in the inventory put both controls below the fold.
It is the panel's toolbar, so it is now `position: sticky` at the bottom of it.
This one matters more than it looks, because `PRD.md` §9 adds two more buttons
there.

**The briefing dropped nine turns the moment there was a recap to drop.** Found
by playing turn 13 against a real game master: the window covering 1-12 was
folded, the story dialog showed it, and the briefing written for that same turn
held three verbatim turns and nothing else. `recaps(before:)` tested where a
recap *ended* — at turn 13 it asked for recaps ending before turn 9, and one
ending at 12 does not qualify — but it *began* at 1, and turns 1 to 9 were
covered by nothing else at all. The test is on where a recap begins now. Three
duplicated summary lines is a cheap price; nine turns of missing story is not.
The bug is as old as the briefing and could not fire until something wrote a
recap, which is the whole argument against "the table exists and the briefing
reads it" ever counting as done.

**The only way out of a campaign was off the right edge of the screen.** The
panel foot held five buttons and the fifth was the campaign list. On a narrow
screen the foot was `flex-wrap: nowrap` with `overflow-x: auto` and the scrollbar
suppressed — deliberately, to save 70px of prose — so on a phone or an iPad in
portrait the last button sat past the edge with nothing on screen to suggest it
was there. Reported as "there is no way back to the start screen", which is what
it was: a row that has to be discovered is a row that is not there. It wraps now.
The lesson is not about flexbox: the control somebody reaches for when they are
lost is the one that must never be the one that scrolled away.

**The game master calls the player by a name from outside the world.** agy reads
the operator's own `~/.claude/CLAUDE.md`, so a persona preference set for an
entirely different purpose arrived in a 1920s noir campaign as a term of address.
It affects every call this project makes and was invisible for eight phases,
because narration is second person and has no slot for a name — the first aside
had one and filled it immediately. The briefing now says to open with the answer
and use no form of address, which helps and does not always win.

**A world without character options imported fine and then stranded the player.**
`character_options` is generated per world and creation offers nothing else, so a
world archive without them produces a wizard with an empty screen. It is refused
at the door now, which fails earlier and says why.

**And the route that exists to stop a campaign being stranded stranded one.**
`GET /creation` tested "has professions" as a proxy for "has a world", so an
imported world with no options was refused with "this campaign has no world yet"
— which was not true, and sent anybody debugging it to look at the bible. It
tests the premise now and reports the missing options separately. A guard that
gives the wrong reason is worse than one that is merely wrong. Both of these hid
for four phases because the hand-written fixture had no character options either;
it has them now.

## Looking at the interface without playing a turn

A real turn costs a model call and several seconds, and the layout questions —
does the boot screen clear, does the page scroll instead of the scene column, is
the composer still on screen — need long content rather than *good* content. The
cheap way is a static harness: copy `Web/` to a scratch directory, rewrite the
`/assets/` links to relative ones, drop the `<script type="module">` and replace
it with one that does what `app.js` does on a successful first fetch — unhide
`#app`, add `.active` to `#view-play`, and fill the scene column and the bag with
as much filler as it takes. Then measure in headless Chrome:

```sh
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
    --headless --disable-gpu --window-size=1440,900 --virtual-time-budget=3000 \
    --screenshot=play.png "file://$SCRATCH/harness/index.html"
```

`--dump-dom` carries measurements back out if the harness writes them into
`document.title` — `scrollHeight > clientHeight` on `document.scrollingElement`
is the whole of the second bug above. Point the harness at
`git show HEAD:Web/assets/app.css` to confirm it reproduces what you are fixing;
a harness that shows green on the broken stylesheet is measuring nothing.

**For anything that needs the real data, drive the real page instead.** Chrome's
remote debugging protocol reaches a live service, and the whole client is 60
lines of node — no dependency, because Node has a global `WebSocket`:

```sh
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless \
    --remote-debugging-port=9222 --user-data-dir="$SCRATCH/chrome-profile" about:blank &
```

Then `PUT http://127.0.0.1:9222/json/new?<url>` for a tab (newer Chrome refuses
`GET` there), connect to its `webSocketDebuggerUrl`, and drive it:
`Network.setExtraHTTPHeaders` puts the Basic credentials in — the service is
behind one password and Chrome will not take them from the URL —
`Emulation.setDeviceMetricsOverride` sets the viewport, `Runtime.evaluate` runs
`document.querySelector(…).click()`, and `Page.captureScreenshot` gets the
picture. `Log.enable` is the half a screenshot cannot show: it is how you know
the page had no console errors while it looked fine. That loop is how the
character, story and rewind dialogs were checked, and how a whole rewind was
clicked through end to end against a live game.

## Layout

| Path | Role |
| --- | --- |
| `Sources/AdventureCore/Game/OutcomeLedger.swift` | **Every check pre-resolved before the GM writes.** The heart of the design |
| `Sources/AdventureCore/Game/Briefing.swift` | **Everything the GM is told, and the output contract.** All it knows — and the aside briefing, which is the same world with the ledger and the contract deliberately absent |
| `Sources/AdventureCore/Game/Aside.swift` | **What counts as addressing the game master, and why an aside is not a turn** |
| `Sources/AdventureCore/Game/DeltaApplier.swift` | **Where the GM's claims are verified rather than believed** |
| `Sources/AdventureCore/Game/TurnEngine.swift` | One turn: snapshot → fold → roll → brief → call → parse → verify → apply → record |
| `Sources/AdventureCore/Game/Chronicler.swift` | **Folding finished turns into the record.** What outstanding work is, is a pure function |
| `Sources/AdventureCore/Store/CampaignStore+Snapshots.swift` | Taking a rewind point, the retention ladder, and restoring one |
| `Sources/AdventureCore/Game/Archive.swift` | **The export envelope, and what it refuses to read** |
| `Sources/AdventureCore/Game/Archivist.swift` | Export is a read; import is where nothing is trusted |
| `Sources/AdventureCore/Store/CampaignStore+Archive.swift` | The *unfiltered* reads. Every other read in the store is narrowed |
| `Sources/AdventureCore/Store/BackupManager.swift` | Copies of every campaign, and the retention behind them |
| `Sources/AdventureServer/BackupScheduler.swift` | The loop. Asks the disk whether one is due, never a timer |
| `Sources/AdventureServer/Routes/SettingsRoutes.swift` | Settings, backups, export and import |
| `Sources/AdventureCore/Game/Delta.swift` | The turn contract, and a parser that never loses a scene to bad JSON |
| `Sources/AdventureCore/Game/WorldSmith.swift` | **The three creation calls, and the prompts that shape a world** |
| `Sources/AdventureCore/Game/JSONBlock.swift` | Finding the JSON a model buried in prose. Shared by turns and creation |
| `Sources/AdventureCore/Game/Dice.swift` | Seedable rolls, the difficulty ladder, condition modifiers |
| `Sources/AdventureCore/Game/Progression.swift` | XP, levels, damage, and what dying costs |
| `Sources/AdventureCore/Game/Models.swift`, `Bible.swift` | The world's types. `Bible.digest` is the load-bearing field |
| `Sources/AdventureCore/Store/CampaignSchema.swift` | **The whole shape of a campaign, in one migration** |
| `Sources/AdventureCore/Game/JapaneseLevel.swift` | **The game mode, and the whole of what a JLPT level means.** Data, not prompt prose — see `PRD-MugenMonogatari.md` |
| `Sources/AdventureCore/Store/CampaignStore*.swift` | One actor per campaign database, on a serial queue |
| `Sources/AdventureCore/Backends/Agy*.swift` | The agy CLI contract. Copied from SwiftBlade; do not re-derive |
| `Sources/AdventureCore/Process/` | Subprocess plumbing, deadlines, orphan sweeping. Copied |
| `Sources/AdventureServer/Application.swift` | Router assembly; what is behind auth and what is not |
| `Sources/AdventureServer/EventHub.swift` | **SSE fan-out. Broadcast-only — read the note above** |
| `Sources/AdventureServer/API.swift` | The wire shapes. Deliberately not the model types |
| `Sources/AdventureServer/Presenters.swift` | Model types in, wire shapes out, all in one file |
| `Sources/AdventureServer/Services.swift` | The service bag, and the campaign-store cache |
| `Sources/AdventureServer/Routes/` | One file per area of the surface |
| `Sources/AdventureServer/AuthenticationMiddleware.swift` | Basic auth, two cookies, the throttle. Copied |
| `Web/` | The interface. Three files, no build step — see above |
| `Sources/infinite/Create.swift` | The terminal creation wizard. Fixed screens, no model calls of its own |
| `Sources/infinite/Play.swift` | The terminal game loop |
| `Sources/infinite/Fixture.swift` | A hand-written campaign, so the engine is testable without the wizard |

## Key decisions and their rationale

**The game master is stateless.** Every turn is a fresh `agy` invocation with no
resume — the opposite of SwiftBlade's rule, and deliberately. Turn 200 costs what
turn 3 costs; the tone dial is re-asserted with identical force at both; and what
the GM knew is a file on disk rather than a black box. The cost is latency, which
is seconds rather than money on a subscription CLI. `PRD.md` §3.

**The server resolves, the GM narrates — in one call.** The ledger pre-computes
every stat × tier outcome from dice rolled *before* the GM sees the player's input,
so it chooses from a menu of already-decided verdicts rather than deciding
anything. It cannot pick an outcome and reverse-engineer a check that yields it.
`PRD.md` §5.2.

**The delta is proposed, never trusted.** Damage, HP, XP and currency are all
recomputed. A contradiction is overridden and logged rather than believed or thrown
away. An invented NPC is created, not rejected — that is the game working.

**Nothing fails a turn.** A missing JSON block, an item removed that was never
held, a quest updated that does not exist: all produce warnings and carry on. The
scene has already been written and read; losing it to a bookkeeping dispute would
be the worst outcome available.

**Delta fields decode independently.** The synthesised decoder is all-or-nothing,
so one bad enum value (`"stat": "strength"`) threw away a whole turn's inventory.
Every field is now attempted on its own. `Delta.init(from:)`.

**One SQLite file per campaign.** Full-text search cannot leak a fact from another
world, deleting a campaign is deleting a directory, and a snapshot is a single-file
copy. Structural rather than a `WHERE` clause somebody has to remember.

**Facts are append-only.** When the world contradicts itself the contradiction
stays visible. An edited fact leaves no trace there was ever a conflict.

**Importance ratchets up, never down.** A character introduced as scenery and later
revealed as central must not be demoted by a careless upsert — the GM cannot know
on turn 4 what will matter on turn 40.

**Presence is explicit, not inferred from mention.** A scene routinely names
somebody who is not there ("Halvard Mire sent me"), and placing them in the room
would have the GM narrating them as present next turn, contradicting itself.

**FTS5 before embeddings.** Keyword search works better than it sounds because the
GM *named* these things and later asks for them by name. Where it fails is "that
old man in the swamp" — real, second-order, and worth an Ollama process only once
the misses can be measured. `PRD.md` §12.

**The wizard holds no model calls, and the smith holds no questions.** Everything
that talks to agy is in `WorldSmith`; everything that asks the player something is
in the presentation layer. Phase 5 then replaces a terminal menu with a `<select>`
rather than redesigning anything.

**`character_options` is generated per world, and creation offers nothing else.**
That is the whole mechanism keeping a magic-wielding gnome out of 1920s Chicago —
the option was never on the list, rather than being filtered out later.

**The opening scene is an ordinary turn.** `TurnEngine.play("")`, not a special
path. Giving it its own would mean two places to keep the tone and the delta
contract right.

**Every number arriving from a browser is bounded before it reaches the game.**
Tone sliders clamp to 0-10; a stat spread that does not total the pool is refused
in favour of the model's suggestion, then an even spread. Not only against a
malicious client: a browser holding a stale pool size would otherwise create a
character permanently and invisibly stronger than the rules allow. `Spend.stats`.

**A slug is a directory name, so it is sanitised, not trusted.** `../../etc/passwd`
becomes `etc-passwd`. There is no path traversal to reason about because there is
no path.

**The draft world is held in memory until approved.** An abandoned creation then
leaves nothing behind but an empty campaign row, rather than a half-built world in
the campaign list.

**The slug is returned, never re-derived.** The browser had its own copy of the
slug rule for exactly one commit. One rule in two places drifts silently the first
time the server's version changes, so `DraftView.slug` carries it.

**Suggestions fill the input; they do not submit it.** The free-text field is the
real interface and a suggestion is a prompt. Making them submit would quietly turn
a go-anywhere game into a three-button one.

**The panel never collapses on a phone — it moves above the prose.** "What am I
carrying" must never cost a turn, and a panel behind a toggle makes it cost a tap
and a decision, which is the same thing.

**The record folds itself before a turn, never after one.** A fold at the end of
the turn that completed a window would run outside the gate, contend with the
next turn for the one agy subprocess, leave a permanent hole if the service died
mid-fold, and brief *this* turn on a record one window out of date. Folding at
the top fixes all four, and costs the same total work moved by one turn. What is
owed is a pure function of the turn count and what is stored, which is also why a
rewind needs no special case anywhere: afterwards it simply reports fewer jobs.

**A recap that will not generate falls back to the summaries joined.** Worse
prose, the same facts. Everywhere else "nothing fails a turn"; here, nothing
leaves a gap — because a gap in the record is silent, permanent, and nothing ever
comes back to fill it.

**The snapshot index is rebuilt after a restore, never trusted.** The `snapshots`
table lives inside the database being restored, so a rewind rolled the list of
rewind points back with the world — and further back than the truth, since a row
is written after its file is copied and so is never in its own file. The files on
disk are the record. An index must not be rewound by the thing it indexes.

**A rewind drops the engine but keeps the store.** The engine holds no view of
the world; it holds the dice. Replaying a rewound turn against the same sequence
deals the same roll again, which is not a rewind but a slower way to lose twice.

**The browser never trims the prose column itself.** After a rewind it re-reads
the history. Removing the discarded scenes locally would mean the browser holding
its own opinion about what happened, which is the one thing this design keeps out
of it.

**An export is a JSON envelope, never the SQLite file.** The file copy is one
line and the wrong artefact: opaque to the player, version-locked to the
migration that wrote it, and unable to express a partial scope — a world export
is a *subset*, which a file copy has no way to be. `PRD.md` §8.2.

**Export reads; import trusts nothing.** An archive is a browser upload, so every
number goes through the same bounding as one from the character wizard, HP
maximum comes from the formula and the level from the XP rather than from fields
claiming them, and the slug inside the file is a suggestion `Slug.unique` decides
on. An import only ever *creates* a campaign, so there is no merge to reason
about — and a failed one deletes the directory it was building, because a
half-written campaign appears in the list, opens, and is missing whatever the
import never reached.

**An imported character is a prefill, not an insert.** The stat keys never change
so the numbers travel anywhere; the prose does not. `character_options` is
generated per world and creation offers nothing else — the whole mechanism
keeping a magic-wielding gnome out of 1920s Chicago — so origin, profession and
background arrive as what they *were* and match only on an exact hit. A fuzzy
near-miss is worse than none: the player reads it as a considered equivalent.

**The export needed its own reads.** Every read the game has is *narrowed* —
entities caps at 50, relations drops `is at` and anything retired, events takes a
limit — because a briefing has a budget and the narrowing is the point. Reusing
one leaves things behind silently: without the `is at` edges an imported campaign
resumes in an empty room.

**A backup is not a snapshot.** A snapshot is a game mechanic — one campaign, one
turn, so a scene can be taken back. A backup is operational — every campaign at
once. Backups skip the snapshots, because the ladder keeps up to forty per
campaign and including them would multiply every backup by forty to protect data
whose only purpose is protecting other data.

**Whether a backup is due is a question about the files, not a timer.** A timer
started at launch means a service restarted every few hours — deploys, reboots, a
crash loop — never reaches its interval and never backs anything up at all.

**Settings take effect without a restart, or they are a lie.** A change written
to `config.json` that does nothing until the next start looks exactly like one
that worked. Cached engines are dropped and the backup scheduler rebuilds its
manager each tick. The credentials are the exception and live outside the mutable
configuration entirely: they are read on every request, they cannot change while
the service is up, and the Settings page has no access to them.

**A question is not a move, and the server decides which.** Whether a line
advances the story is mechanical, so it is `Aside.question` on the server and
nowhere else — the browser is told the answer in the response's `kind`. The
address has to be leading and followed by a boundary, so "GM, is the door
locked?" is a question and "Gmork the troll swings at me" is a turn.

**An aside is testimony about the record, never part of it.** Its own table, and
pointedly outside the FTS index: a hit there would put a sentence the game master
said *about* the world into a later briefing under the heading "established
earlier; keep it consistent". It *is* quoted into the very next briefing —
labelled as something said rather than something that happened — because the one
thing worse than forgetting an answer is contradicting it a minute later. After a
real turn it leaves the briefing and stays in the record; quoting it forever
would make an aside a second, permanent story channel.

**An aside draws no dice.** The deck is a sequence, so a draw would shift every
roll after it and asking a question before kicking a door would change what the
door did. A player must never be able to feel that a question cost them
something.

**The aside briefing omits the ledger and the contract rather than forbidding
them.** Either one, in front of a model that has spent the whole campaign writing
scenes, is an invitation to write another. The absence is the instruction.

**Copied from SwiftBlade, not depended on.** The two services must be able to drift
apart without one breaking the other. Comments came across with the code, because
the comments are where the debugging is recorded.

## Traps

**Do not re-derive the agy contract.** `result.response` is the answer; `text_delta`
is only the live monologue; a non-zero exit *with* a response is trailing
housekeeping failing, not the answer. The prompt goes last on the argv and the
system block is labelled `SYSTEM PROMPT:`, never fenced with `---` — a payload
starting with dashes is parsed as a CLI option.

**Keep the data root out of iCloud Drive.** The first access raises a macOS consent
dialog, and on a headless server that dialog waits forever for a click nobody will
make. A hung syscall looks exactly like a hung model.

**6868 must never be port-forwarded.** Basic auth over plain HTTP sends the
password base64-encoded, not encrypted. On a single-user LAN that is the accepted
trade — but the service drives a CLI agent with skip-permissions against the
filesystem, so it must stay on the LAN.

**Run the tests through `scripts/test.sh`, never a bare `swift test`.** The
swift-testing macros are a compiler plugin, and CommandLineTools keeps them one
directory below the plugins the build finds on its own
(`.../swift/host/plugins/testing/libTestingMacros.dylib`). Without that path every
`@Test` and `@Suite` in the package fails to expand — `plugin for module
'TestingMacros' not found`, hundreds of lines of it, naming files nobody has
touched — so it reads as the suite being broken rather than unbuilt. A CLT update
in September started this on a project that had last been tested three weeks
earlier, which is the way it will always arrive: nothing in the repository
changed. `test.sh` passes `-plugin-path` and is inert where the plugin is already
found.

**A segfault in the test suite is a stale build before it is anything else.**
`swift test` after editing across module boundaries can produce a binary that
dies with `signal 11` inside `swift_retain`, pointing at a test that has nothing
to do with what changed — twice here, once at a test that only reads and writes
rows. `rm -rf .build` and run again *before* believing the backtrace. An
afternoon went into bisecting a crash that a clean build made vanish.

**A live campaign is almost entirely in its `-wal`.** Found while taking a safety
copy before a deploy: the Mini's `campaign.sqlite3` was **4 KB with a 3.5 MB
`-wal` beside it**, because WAL mode only checkpoints back into the database on a
clean close or when the log grows past its threshold. A `cp` of the `.sqlite3`
alone would have "backed up" an empty world and looked like it worked. This is
the whole reason `BackupManager` goes through the backup API instead of the
filesystem — and the reason that, if you ever do copy by hand, you stop the
service first and check the file grew.

**Two deadlines, not one.** A wall clock cannot tell productive work from a hang.
The ceiling is the backstop; `timeouts.idle` is the working deadline, and it must
stay below the ceiling or it can never fire.

**Actor-isolated state cannot be passed `inout` across an `await`.** The dice move
through a local and back in `TurnEngine.run`; handing the applier its own generator
would make the death roll unreproducible from the turn's seed.

## Starting from nothing

On a fresh machine, in this order. `doctor` will tell you which of these is
missing at any point.

```sh
swift build -c release
./.build/release/infinite doctor          # is agy findable? is a password set?
./.build/release/infinite set-password    # required — serve refuses to start without one
./.build/release/infinite serve           # then open http://<host>:6868
```

## Deploying

```sh
./scripts/deploy.sh              # tests, release build, sign, ship, install, verify
./scripts/deploy.sh --skip-tests
```

It runs on the workstation and installs a LaunchAgent on the server, so the
service survives a reboot. **It is currently deployed on `m1` at
http://<server>:6868**, signed with the `SwiftBlade Signing` identity under
its own identifier.

The one wrinkle is the first deploy on a new machine: `install.sh` refuses to
bootstrap without a password, and the password cannot be set until the binary is
there. So the first time, ship first, then `ssh <host> '~/Applications/InfiniteAdventure/infinite set-password'`,
then run the deploy. Every deploy after that is one command.

```sh
launchctl kickstart -k gui/501/com.example.infiniteadventure   # restart
tail -f ~/Library/Logs/InfiniteAdventure/infinite.err.log        # on the server
```

All eight phases and the MugenMonogatari mode are built and deployed. Before a
deploy that carries a schema migration, take a copy first — and take it with the
service *stopped*, for the `-wal` reason in the traps above. `infinite backup` does
the right thing while it is running; `cp` does not.

And remember the migration runs when a campaign is first **opened**, not when the
service starts: check `user_version` straight after a deploy and it will still show
the old one. `ssh <host> '~/Applications/InfiniteAdventure/infinite campaigns'` with
the service stopped makes it happen deliberately, under a single writer, where it
can be checked before anybody plays a turn.

## Running it

```sh
swift build
./.build/debug/infinite doctor                # binaries, data root, campaigns
./.build/debug/infinite create <campaign>     # build a world and a character
./.build/debug/infinite seed <campaign>       # ...or the hand-written fixture instead
./.build/debug/infinite play <campaign> -v    # -v shows the monologue and timings
./.build/debug/infinite campaigns
./.build/debug/infinite backup                # every campaign, copied whole, now
./.build/debug/infinite backups               # what has been taken
./.build/debug/infinite set-password          # required once before serve will start
./.build/debug/infinite serve [--port n] [--web-root dir]
./scripts/test.sh
```

Every command takes `--data-root <dir>`, which is the safe way to try something
against a throwaway copy rather than a real campaign. While playing: `sheet`,
`bag`, `log`, `quit`.

When a scene contradicts itself, the first question is what the game master was
actually told — and the answer is `campaigns/<slug>/briefings/NNNN.txt`.
