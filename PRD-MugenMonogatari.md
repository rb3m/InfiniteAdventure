---
title: "MugenMonogatari (無限物語) — Product Requirements Document"
author: "Quartermaster"
created: 2026-09-28
last_modified: 2026-09-28
description: "A Japanese-study game mode for Infinite Adventure, where the language level is a dial the player turns as they improve"
tags:
  - "infinite-adventure"
  - "mugen-monogatari"
  - "japanese"
  - "jlpt"
  - "swift"
  - "prd"
---

## 1. Purpose

**MugenMonogatari** (無限物語, "infinite tale") is a **game mode**, not a second
game. A campaign created in this mode plays by every rule in `PRD.md` — the
server resolves and the game master narrates, the delta is proposed and never
trusted, the record folds itself — with three things added:

1. The narration is **in Japanese, at a JLPT level the player sets** and can
   change mid-campaign, so one story can carry them from N5 to N1.
2. Each turn's **important vocabulary** reaches the side panel, and accumulates
   into a glossary for the campaign.
3. What the player writes is **corrected**, out of band, without the story
   stopping to do it.

The purpose behind the purpose: the Commander is studying Japanese, and the
thing that fails about study material is that it ends. A graded reader is
finished; a textbook chapter is done. A campaign is not, and it is the only
reading material that asks the reader to write something back every few minutes.

### The one fact this document turns on

> **The level is a property of the campaign, not of the text.**

Every past turn stays exactly as it was narrated. Raising the level does not
rewrite history and does not re-gloss it; it changes what the *next* briefing
asks for. This is what makes "the story continues as the player improves"
mean something more than a setting — turn 12 at N5 and turn 60 at N3 are the
same campaign, and the difference between them is a readable record of
progress.

### What this mode is not

- **Not a translation layer.** No English narration is generated and then
  translated. The game master writes Japanese because it was asked for Japanese.
- **Not a separate campaign type.** Same schema, same store, same turn engine,
  same rewind, same export. A mode flag and a level on the campaign row.
- **Not a grader.** Corrections carry no XP, no score, no streak, and no
  mechanical consequence of any kind. See §9.
- **Not an SRS.** The glossary is a record of what this world has taught, not a
  review queue. See §11.

---

## 2. Scope decisions (confirmed with the Commander)

| Question | Decision | Why |
| --- | --- | --- |
| Sensei and game master | **One agy call per turn**, with a `language` block in the same JSON | 8 GB and `TurnGate`'s cap of 1. A second call doubles a 15 s turn, and §3 of `PRD.md` already pays latency for statelessness |
| What the player writes | **Japanese**, with a `先生、` help hatch that costs no turn | Production is where learning happens; a hatch stops "I cannot phrase it" from becoming "I cannot play" |
| Furigana | **Real ruby text**, from a safe notation, scaled by level | The teacher role in the Vault asks for furigana at N5/N4 outright, and inline brackets break every sentence they appear in |
| Vocabulary | **Per turn in the panel, plus a campaign glossary** behind a panel-foot dialog | The words are generated either way; keeping them costs one table |
| Level changes | Mid-campaign, from the panel, taking effect on the very next turn | The whole point of the mode |

### Assumptions made rather than asked

Stated so they can be overturned cheaply rather than discovered late:

- **The world bible is generated in English, with Japanese proper nouns.** The
  digest, `rules_of_the_world` and the tone dial are *prompt material* — they
  are instructions to the model, read on every turn, and English is denser per
  token against a budget §6.2 already measured at its floor. But `naming_style`
  exists for precisely this, so people and places are Japanese from turn one,
  which is what keeps the vocabulary free of invented English proper nouns.
  The bible viewer therefore shows English to a player reading Japanese. That
  is odd, and it is reference material, and it is one line to change.
- **The interface chrome is Japanese, with English beneath it.** Panel headings,
  buttons and dialog titles carry Japanese with a smaller English gloss, rather
  than Japanese alone. An N5 player who cannot find the way out of a campaign
  has been failed by the interface, and this project has already learned that
  lesson once, in a scrolling panel foot.
- **Creation happens in English.** The wizard, the draft review, the character
  screens. It is a five-minute one-off about genre and tone sliders, and putting
  it in Japanese means an N5 player cannot make a world at all.
- **English is the gloss language,** not Spanish. Say so if that is wrong; it is
  one field.

---

## 3. What a turn looks like

```
┌─ The player writes Japanese ──────────────────────────────────────┐
│  ベッドの下に隠れます                                              │
└───────────────────────────────┬───────────────────────────────────┘
                                ▼
┌─ The server briefs, as it always does ────────────────────────────┐
│  everything in PRD §6.2, plus: the level, the level's contract,    │
│  the glossary's most-seen words, and the vocabulary/correction     │
│  half of the output contract                                      │
└───────────────────────────────┬───────────────────────────────────┘
                                ▼
┌─ One agy call ────────────────────────────────────────────────────┐
│  Japanese narration with ruby → the ordinary delta → a `language`  │
│  block: this turn's vocabulary, and what was wrong with the input  │
└───────────────────────────────┬───────────────────────────────────┘
                                ▼
┌─ The server applies, records and pushes ──────────────────────────┐
│  delta verified as ever · vocabulary stored and glossed ·          │
│  corrections stored on the turn, never in the world record         │
└───────────────────────────────────────────────────────────────────┘
```

Nothing above changes the order of operations in `TurnEngine`. The language
block is parsed alongside the delta and applied after it, and **a missing or
unparseable language block never fails a turn** — the scene stands, the
vocabulary is empty, and the turn is flagged. This is `PRD.md`'s "nothing fails
a turn" applied to the one new thing that can fail.

---

## 4. Levels

### 4.1 What a level is

Six values: `n5 · n4 · n3 · n2 · n1`, plus `free` for a player who wants no
ceiling at all. Stored on the `campaign` row, so it is per-campaign and travels
with an export.

A level is **not** a token budget or a word count. It is a description of what
the game master may use, written once, quoted verbatim into every briefing in
the same way and for the same reason the tone dial is (`PRD.md` §6.2, §11 — the
strongest argument for a stateless game master is that turn 60 is briefed as
firmly as turn 5).

| Level | Grammar | Kanji | Sentence | Furigana |
| --- | --- | --- | --- | --- |
| **N5** | ます/です, past, negative, てform, basic particles. No passive, no causative, no conditionals beyond たら | ~100, the commonest only | 1 clause, ≤15 characters | **Every kanji** |
| **N4** | Plain form, potential, volitional, なら/ば, ～ている, simple relative clauses | ~300 | 1–2 clauses | Every kanji |
| **N3** | Passive, causative, けれど/のに/ばかり, keigo lightly | ~650 | 2–3 clauses | Uncommon only |
| **N2** | Full causative-passive, ～ざる, ～つつ, written registers | ~1000 | Paragraph-length | Rare only |
| **N1** | Anything, including literary and archaic registers | Unrestricted | Unrestricted | None |
| **free** | No instruction given | — | — | Uncommon only |

These tables live in **one Swift file** (`JapaneseLevel.swift`) as data, not as
prose scattered through prompts, for the reason `PRD.md` gives about the tone
dial: a value that shapes every turn must be inspectable in one place, or the
first time output drifts there is nowhere to look.

### 4.2 Changing it

A `<select>` in the panel, beside the conditions. Changing it:

1. `PUT /api/campaigns/:slug/level` — clamped to the six known values.
2. Writes the campaign row and **records an event**, so the record knows when
   the player levelled up. This is the one place a study milestone becomes part
   of the world's memory rather than a setting.
3. Pushes a fresh sheet over SSE.
4. Takes effect on the next turn, because the level is read from the campaign
   row when the briefing is assembled — **no cached engine to drop**, unlike the
   Phase 7 settings, because nothing about the level is baked into a `TurnEngine`.

Deliberately *not* behind Settings: Settings holds service tunables that are
global and restart-sensitive, and this is a per-campaign story fact that changes
mid-scene. Putting it there would also mean leaving the scene to change it.

---

## 5. Furigana

### 5.1 The notation

agy is asked to write `[漢字|かんじ]`, and `markdown.js` renders it as
`<ruby>漢字<rt>かんじ</rt></ruby>` — **after** escaping, exactly as the existing
renderer already does for bold, italics, code and links.

This matters more than it looks. `Web/assets/markdown.js` is the single thing in
this project that turns model output into HTML, and its contract is that
**everything is escaped before any markup is inserted**. Ruby does not weaken
that: the model never sends HTML, it sends a bracket notation, and the renderer
constructs the tags itself from text it has already made safe. A `<ruby>` that
arrived as `<ruby>` from the model would be escaped and displayed, which is the
correct behaviour and must stay the correct behaviour.

The existing `Tests/Web/markdown.test.mjs` gets cases for the notation, for a
malformed one (`[漢字|` with no close), and for the attack: a model that sends
real HTML still has it escaped.

### 5.2 How much

By level, per §4.1, and **the game master decides which kanji are uncommon**,
because that judgement is exactly the kind of thing a model is good at and a
lookup table is bad at. At N5 and N4 the instruction is absolute — every kanji,
no exceptions — because "commonest 100" is a claim the player cannot check
mid-sentence.

A reader who no longer needs furigana can ignore it, which is the argument for
ruby over brackets: it sits above the line and out of the way of the prose.

---

## 6. Vocabulary and the glossary

### 6.1 What the game master returns

Per turn, **3–8 words** it judges worth knowing from what it just wrote:

```json
"language": {
  "vocabulary": [
    { "written": "門", "reading": "とう", "meaning": "gate", "level": "n5", "pos": "noun" },
    { "written": "隠れる", "reading": "かくれる", "meaning": "to hide oneself", "level": "n4", "pos": "verb" }
  ]
}
```

`written` may be kana-only, for a word that has no kanji — so it is `written`
rather than `kanji`, because a field named for the script it usually holds is a
field somebody will eventually put the wrong thing in.

### 6.2 The panel

```
┌──────────────────────┐
│  今回の語彙           │
│  THIS TURN'S WORDS   │
│                      │
│  門    とう          │
│    gate              │
│  隠れる  かくれる      │
│    to hide oneself   │
│  ────────────────    │
│  N4 ▾                │
└──────────────────────┘
```

Replaced wholesale each turn, pushed on the existing `sheet` event. No new SSE
event type: the vocabulary is part of the sheet because it changes exactly when
the sheet changes, and a second event would be a second thing to keep in step.

### 6.3 The glossary

Every word ever surfaced, in a new `glossary` table, keyed on
`(written, reading)` with a `times_seen` count, `first_turn`, and `last_turn`.
Readable from the panel foot as a fifth dialog — the same single `<dialog>`
element as the other four, for the reason `AGENTS.md` already gives: four places
to keep the same close button working is three too many.

**The glossary is outside the FTS index**, for the same reason asides are. A hit
on 隠れる in `search` would put a dictionary entry into a later briefing under a
heading meaning "established earlier in this world; keep it consistent", and
"to hide oneself" is not a fact about anybody.

**It does not yet steer the game master.** The briefing carries the glossary's
most-seen words as a short "you have taught these; reuse them" line, because
that costs a handful of tokens and is most of the value. Choosing what to
*introduce* based on what is known is §11.

### 6.4 What this world invented is katakana

A fantasy world coins words. A creature nobody has named, a sect, an ore, a
place that does not exist — and a game master writing Japanese will coin them in
whatever script it happens to reach for, which is how a glossary fills up with
confident-looking words that are not words (§12).

**So the convention is the language's own: anything this campaign invented is
written in katakana.** Japanese already reserves katakana for what is being
brought in from outside — loanwords, technical terms, names from elsewhere,
emphasis — and a reader parses it that way without being told. A coined name in
katakana is therefore not a compromise for the machine's benefit; it is what a
Japanese author would do, and it happens to solve the problem exactly.

What the player gets from it is a reading rule they can apply in one glance:

| Script | Means | Worth learning |
| --- | --- | --- |
| 漢字・ひらがな | The language | **Yes** |
| カタカナ, and in the dictionary | A loanword — ベッド, コーヒー | Yes |
| カタカナ, and not in the dictionary | **This world made it up** | Only for this campaign |

The middle row is why script alone cannot carry the whole signal, so a vocabulary
entry also declares what kind of word it is:

```json
{ "written": "ベッド",   "reading": "ベッド",     "meaning": "bed",            "kind": "loanword" },
{ "written": "隠れる",   "reading": "かくれる",   "meaning": "to hide oneself", "kind": "real" },
{ "written": "ヌリガネ", "reading": "ヌリガネ",   "meaning": "lacquer-iron, an alloy of the Basin", "kind": "coined" }
```

`kind` is `real · loanword · coined`. The glossary groups by it, so *the words
worth committing to memory are separable from the words this story made up* —
which is the thing a study tool must never confuse, and the thing a game that
invents freely will confuse by default.

This also lands in `naming_style` (§2), so proper nouns obey it from turn one
rather than being corrected into it later.

---

## 7. Corrections

### 7.1 What comes back

```json
"language": {
  "corrections": [
    { "wrote": "ベッドの下に隠れます",
      "should_be": "ベッドの下に隠れます",
      "note": "Correct. 隠れる is the intransitive one — you hide yourself. 隠す would be hiding something else.",
      "severity": "fine" },
    { "wrote": "門を開きます",
      "should_be": "門を開けます",
      "note": "開く is intransitive: the gate opens. You are opening it, so 開ける takes を.",
      "severity": "grammar" }
  ]
}
```

`severity` is one of `fine · nuance · grammar · wrong`. It exists so the
interface can be quiet when there is nothing to say: a turn written correctly
should show a small mark of approval and not a lecture, and only the model can
tell the difference between "unusual but correct" and "wrong".

### 7.2 Where they appear, and where they do not

Beneath the player's own line in the prose column, as a thin rule — **the same
treatment the dice already get** (`PRD.md` §9: "the check result shown as a thin
rule beneath the scene rather than a popup — the dice are visible but never
interrupt"). A correction is the same kind of thing: information about a turn
that must not stop the turn.

They are stored on the turn row, in their own column. **Not** in `entity_facts`,
**not** in `events`, **not** in `search` — for the third time in this document
and for the same reason each time: a sentence *about* the language is not a
sentence about the world, and the briefing must never be able to recall one as
though it were.

### 7.3 What a correction never does

- It never blocks the turn. The game master acts on what the player *meant*,
  including when what they wrote does not mean it. A turn is never refused for
  being wrong, only for not being Japanese (§8).
- It never costs or grants XP, currency, HP or anything else. The mechanics do
  not know this mode exists.
- It never appears in the narration. The prose is the world's voice; a
  correction is the sensei's, and mixing them is the failure mode of the
  one-call design (§2) — the briefing says so explicitly.

---

## 8. Writing in Japanese, and the help hatch

### 8.1 The rule

A turn must contain Japanese. The test is script-based: the input must hold at
least one character in Hiragana, Katakana or CJK ideographs. An input that is
entirely Latin is refused — not as an error, but as a line from the sensei:

> 日本語で書いてください。 *Write it in Japanese — or ask me how, with* 先生、

This is a **server rule**, in one place, exactly as `Aside.question` is, and for
the identical reason: whether a line advances the story is mechanical, and this
codebase does not let the model make those decisions. The browser is told which
happened in the response's `kind` and never works it out.

Romaji is deliberately *not* accepted and not transliterated. A romaji input is
Latin, so it is refused with the same line. Transliterating it would mean the
player never learns the kana, and a mode whose purpose is study should not
offer the shortcut past its own first lesson.

### 8.2 The hatch

`先生、` — or `sensei,` for a player who cannot yet type Japanese at all, which
is a real state on day one — asks the sensei a question. It is **an aside**, in
the `PRD.md` §9.1 sense and through the same machinery: no time passes, nobody
acts, no dice are drawn, the turn counter does not move.

The existing boundary rule handles Japanese correctly without modification, and
this is worth recording because it was not designed for it:

- `先生、どうやって…` — the boundary after 先生 is `、`, not a letter. A question.
- `先生は市場で本を読んでいる` — the boundary is `は`, a letter. An ordinary turn
  about a teacher in a market, which is what the player meant.

That is `Aside.question`'s existing "the address must be leading and followed by
a boundary" test, arriving intact in a language it had never seen. A new address
in the list, and a new kind of aside briefing — because the sensei's answer is
*how to say something*, which is a different question from *how big is the box*.

### 8.3 Two kinds of aside

| Address | Answers | Briefed with |
| --- | --- | --- |
| `Game Master,` / `GM,` | Questions about the world | The world, no ledger, no contract (§9.1) |
| `先生、` / `sensei,` | Questions about the language | The level, the glossary, the last scene — **and no world state at all** |

The sensei briefing gets the scene for context and nothing else. It does not
need to know who is hostile or what is in the bag, and a briefing that carries
world state is a briefing that will eventually narrate with it.

---

## 9. What does not change

Worth a section of its own, because the value of this mode being a *mode* is
the length of this list:

- Mechanics. The four stats, the ledger, the DC ladder, damage, death, XP.
- The delta contract, and every rule about it being proposed and not trusted.
- Snapshots, rewind, the retention ladder.
- The chronicler. Recaps and chapters fold identically — **in Japanese**, since
  they summarise Japanese turns, which is free and correct.
- Backups, export, import. A MugenMonogatari campaign exports and imports as a
  campaign, because the mode and level are two columns on a row that already
  travels.
- `EventHub`, auth, the SSE contract but for what rides on `sheet`.

The only file in `Sources/AdventureCore/Game/` that gains a *decision* rather
than a field is `Briefing.swift`. Everything else gains data.

---

## 10. Build phases

Each ends somewhere it is safe to stop, and each is playable.

| Phase | Delivers | Done when |
| --- | --- | --- |
| **M1 · The level exists** | Schema migration 4: `mode` and `jlpt_level` on `campaign`, the `glossary` table, `corrections` on `turns`. `JapaneseLevel.swift` with the §4.1 table. Mode picked in the creation wizard | A campaign can be created in the mode, and `infinite campaigns` says which mode each is |
| **M2 · The game master speaks Japanese** | The level block in `Briefing.swift`, the `language` half of the output contract, `Delta.Language` parsed independently of everything else | A turn played from the terminal comes back in Japanese at the level asked for, and the level can be changed and the change is visible in the next briefing file |
| **M3 · Vocabulary** | Storage, the glossary table and its reads, the panel block, the `sheet` payload | Words from a played turn reach the panel, and the glossary accumulates across turns |
| **M4 · Furigana** | The notation in `markdown.js`, the ruby CSS, the tests including the escaping attack | Ruby renders at N5 and is absent at N1, and real HTML in narration is still escaped |
| **M5 · Corrections** | The correction rule, storage, the thin rule under the player's line, `severity` styling | A wrong particle comes back as a correction, and a correct sentence comes back as a quiet mark |
| **M6 · The hatch** | `先生、` recognised, the sensei briefing, the Japanese-required rule and its refusal | A question in Japanese is answered without the turn counter moving, and an all-Latin turn is refused with the sensei's line |
| **M7 · The interface in Japanese** | Chrome, the glossary dialog, the level control, the narrow layout | Every screen read in a real browser at N5 and at N1 |

**M2 before M3** for the same reason `PRD.md` puts Phase 2 before Phase 3: the
part most likely to be subtly wrong is the prompt, and it can be judged from a
briefing file and one terminal turn in minutes. Vocabulary is storage and a
presenter, which is easy and worth nothing until there is Japanese to gloss.

**M4 after M3** because the vocabulary block gives every reading in the panel,
so the prose is *readable* before the ruby exists. That means M4 can be judged
on whether it reads well rather than on whether it works.

**M6 last of the mechanisms** because it is the only one that can refuse a turn,
and a bug there stops the game rather than degrading it.

---

## 11. Deliberately deferred

- **A glossary that steers the game master.** Marking words known and telling
  the briefing to reuse them and introduce at most *n* new ones per turn. The
  most valuable idea in this document and the largest change to §6.2's budget,
  which is why it waits until the plain glossary has shown what it collects.
- **Spaced repetition.** The glossary has `times_seen` and turn numbers, so an
  SRS is derivable later. It is a different application wearing this one's data.
- **Pitch accent, audio, handwriting.** All three need something the browser
  cannot do for free.
- **A reading-difficulty measurement.** Asserting the level was obeyed rather
  than trusting the model to have obeyed it — a kanji-frequency and
  grammar-pattern check over the narration, scoring drift. The honest version of
  §12's first risk, and it needs a corpus.
- **Exporting the glossary** as Anki or CSV. One presenter, no new reads, and
  worth nothing until the glossary has enough in it to be worth reviewing.

---

## 12. Risks

**The level is an instruction, and instructions drift.** Turn 5 is N5 and turn
60 is quietly N3, exactly as tone drifts in `PRD.md` §11. *Mitigation:* the same
one — the level is a named value quoted verbatim into every briefing, and the
stateless design means turn 60 is told as firmly as turn 5. *Unmitigated:*
nothing measures whether it was obeyed. The player will notice before any code
does, which is why the level control is one click away in the panel. §11 holds
the real answer.

**One call doing two jobs.** A game master told to correct grammar may start
correcting inside the prose, or narrating inside the correction. *Mitigation:*
the contract says which voice goes where, and the two are separate fields so a
mix is visible rather than subtle. *Watch for:* narration that explains itself.
If it appears, §2's second option — two calls — is the fallback, and the
`language` block's shape does not change when it moves.

**Vocabulary the game master invents.** A plausible word that is not a word, or
a reading that is wrong, glossed with total confidence and then stored in a
glossary the player trusts. This is the sharpest risk in the document, because
the player is by definition not yet able to catch it.

*Mitigation, and it is the language's own:* **anything this world coined is
written in katakana**, as Japanese already does for what arrives from outside it.
A fantasy world needs invented words — a creature, a sect, a substance, a place
that does not exist — and the mode gets them for free by obeying a convention a
Japanese reader already reads fluently: 漢字 and ひらがな are the language,
カタカナ is what is being brought into it. See §6.4. That turns an invisible
hazard into a visible one: a word in katakana is a word this campaign made up,
and the player can see at a glance which words are worth committing to memory.

*Mitigation, partial, for the rest:* `level` and `pos` on every entry give a
reader something to be suspicious of, and the glossary names the turn a word came
from so it can be checked against the scene.

*Real mitigation:* a dictionary. Jisho has an API and this is the one place in
the project where an outside lookup would earn its keep — deferred, and named
here so it is not discovered as a surprise. Note what the katakana convention
does to that deferral: it shrinks what needs checking to the words that *claim*
to be real, which is exactly the set a dictionary can answer for.

**Furigana in the one file that must not be wrong.** `markdown.js` is the
escaping boundary. *Mitigation:* the notation is text, the tags are constructed
by the renderer from already-escaped content, and the test suite gets the
"model sends real HTML" case explicitly. The existing `Tests/Web` shape — every
class applied must be styled, `innerHTML` assigned exactly once — already
covers the rest.

**The interface becomes unusable at the level it is for.** Japanese chrome read
by an N5 player who then cannot find the way out. *Mitigation:* §2's assumption
— Japanese with English beneath — and the lesson this project already paid for
once, that the control somebody reaches for when lost must never be the one that
has to be discovered.

**agy reads the operator's `~/.claude/CLAUDE.md`,** which asks to be addressed as
Commander — and the Commander has ruled that **in an aside this is wanted, not a
leak**: being addressed by name when you step out of the story reads as the two
of you sitting across a table with the game between you, which is what a game
master at a table does. So this mode does not fight it. The sensei is a person you
are talking to, and a teacher who addresses you is a teacher.

The boundary still holds where it always did: **narration is second person and
has no slot for a name.** A form of address inside a scene is a voice from outside
the world, and that remains wrong at any level. The distinction is now between the
two voices rather than between leaking and not leaking, which is a better place
for it to sit — and it is the reason the aside and the scene are separate code
paths in the first place.

*What this changes:* `PRD.md`'s gap list and `AGENTS.md`'s findings both record
this as an unfixed leak, and both should now record it as an accepted behaviour in
asides. The aside briefing's "use no form of address" line is working against the
Commander and should come out; it is one line in `Briefing.swift`, and it is not
M1's business, so it is written down here instead of done quietly.

---

## 13. Acceptance

MugenMonogatari is done, for v1, when:

| | |
| --- | --- |
| 1 | A campaign can be created in the mode, and an existing English campaign is untouched by every change this document makes |
| 2 | A turn played at N5 comes back in Japanese a beginner can read, with furigana over every kanji, and the same scene at N2 does not |
| 3 | The level can be changed mid-campaign, and the very next briefing file on disk shows the new one |
| 4 | A wrong particle comes back as a correction that names the particle and says what it should have been — and the scene still happened |
| 5 | `先生、` is answered with the turn counter unmoved, and an all-Latin turn is refused rather than played |
| 6 | The glossary holds every word the campaign has taught, and none of it is reachable from `search` |
| 7 | A campaign in this mode exports, imports, rewinds and folds a recap exactly as an English one does |

**Number 2 is the one that cannot be tested.** Whether prose is readable at N5
is a judgement a reader makes, and the only instrument is the Commander reading
it. Everything else here is checkable; this one needs a turn played and looked
at, and it is the only criterion that matters if the rest pass and the Japanese
is bad.

---

## 14. Sources

The pedagogical shape comes from the Vault's teaching role, which is the reason
this document asks for readings *and* structure rather than translation:

- `Agents/Roles/JapaneseTeaching.md` — the Master Japanese Sensei role. Its
  directives are load-bearing here: **furigana at N5/N4 without exception**,
  JLPT-keyed vocabulary, and "provide the Japanese text, the reading, the
  interpretation, and the translation for every example" — which is precisely
  the shape of §6.1's vocabulary entry and §7.1's correction.
- Its own cited authorities, for level boundaries and grammar explanations:
  `guidetojapanese.org`, `jisho.org`, `tofugu.com/japanese-grammar`,
  `wasabi-jpn.com`, and Cure Dolly's structural approach — which is the
  argument for §7.1's `note` field explaining *what the particle is doing*
  rather than only what the sentence means.
- `Japanese/Grammar - *.md` in the Vault — worked examples of the explanation
  style the corrections should imitate, by the same author.

The one thing taken from the role and **not** implemented: it offers romaji as
an accessibility option for N5/N4. §8.1 refuses it deliberately, and that is a
disagreement with the source rather than an oversight.
